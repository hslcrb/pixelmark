import { boxHeight, confidenceOf, groupVisualRows, median, normalizeLines, unionBoxes } from './geometry';
import type { VisualRow } from './geometry';
import { detectTables } from './tables';
import { extractGridTables } from './grids';
import { sectionParts, splitWideGaps } from './layout';
import { serializeMarkdown, serializePlainText } from './serialize';
import type {
  AnalyzeOptions, DocumentBlock, DocumentModel, EngineIssue,
  ListBlock, ListItem, OCRLine, ParagraphBlock,
} from './types';

interface ParsedList {
  ordered: boolean;
  item: ListItem;
}

function listItem(text: string): ParsedList | null {
  const checkbox = text.match(/^(?:[-*+]\s+)?\[([ xX])\]\s+(.+)$/u);
  if (checkbox) return { ordered: false, item: { text: checkbox[2], checked: checkbox[1].toLowerCase() === 'x' } };
  const symbolCheck = text.match(/^([☐☑✓])\s+(.+)$/u);
  if (symbolCheck) return { ordered: false, item: { text: symbolCheck[2], checked: symbolCheck[1] !== '☐' } };
  const ordered = text.match(/^(\d{1,4})[.)]\s+(.+)$/u);
  if (ordered) return { ordered: true, item: { text: ordered[2], index: Number(ordered[1]) } };
  const bullet = text.match(/^[•●○▪▫◦‣⁃∙·–—*+-]\s+(.+)$/u);
  if (bullet) return { ordered: false, item: { text: bullet[1] } };
  return null;
}

function baseFor(rows: VisualRow[]) {
  const lines = rows.flatMap((row) => row.lines);
  return {
    bbox: unionBoxes(lines.map((line) => line.bbox)),
    confidence: confidenceOf(lines),
    sourceLineIds: lines.map((line) => line.id),
  };
}

/**
 * A deterministic snapshot compiler. Call again as each OCR region completes;
 * an inferred table may replace earlier paragraphs as more evidence arrives.
 * Input is never mutated and no text is generated to fill missing image data.
 */
export function analyzeDocument(source: OCRLine[], options: AnalyzeOptions = {}): DocumentModel {
  const normalized = normalizeLines(source);
  const lines = normalized.lines;
  const gridResult = extractGridTables(lines, options.detectTables === false ? [] : options.tableGrids ?? []);
  const rows = groupVisualRows(splitWideGaps(gridResult.remainingLines));
  const issues: EngineIssue[] = [];
  if (normalized.invalidIds.length) issues.push({ code: 'invalid-geometry', severity: 'warning',
    message: 'Some OCR lines have invalid coordinates and were excluded.', lineIds: normalized.invalidIds });
  if (gridResult.invalidGridCount) issues.push({ code: 'invalid-geometry', severity: 'warning',
    message: `${gridResult.invalidGridCount} table grid(s) had invalid boundaries and were ignored.`, lineIds: [] });
  const lowConfidence = lines.filter((line) => line.confidence != null && line.confidence < (options.confidenceThreshold ?? 70));
  if (lowConfidence.length) issues.push({ code: 'low-confidence', severity: 'warning',
    message: `${lowConfidence.length} source line(s) need review because OCR confidence is low.`, lineIds: lowConfidence.map((line) => line.id) });

  const tables = options.detectTables === false ? [] : detectTables(rows);
  const tableStarts = new Map(tables.map((table) => [table.firstRow, table]));
  const tableRows = new Set(tables.flatMap((table) => Array.from({ length: table.lastRow - table.firstRow + 1 }, (_, index) => table.firstRow + index)));
  const textRows = rows.filter((_, index) => !tableRows.has(index));
  // Longer text lines better represent body type size than isolated titles.
  const textLines = textRows.flatMap((row) => row.lines);
  const bodyCandidates = textLines.filter((line) => [...line.text].length >= 18 && !listItem(line.text));
  const bodyHeight = median((bodyCandidates.length >= 2 ? bodyCandidates : textLines).map((line) => boxHeight(line.bbox))) || 16;
  const blocks: DocumentBlock[] = [];
  let paragraphRows: VisualRow[] = [];
  let listRows: VisualRow[] = [];
  let currentList: ListBlock | null = null;

  const flushParagraph = () => {
    if (!paragraphRows.length) return;
    const parts = paragraphRows.map((row) => row.text);
    const paragraph: ParagraphBlock = { ...baseFor(paragraphRows),
      id: `paragraph-${paragraphRows[0].lines[0].id}`, type: 'paragraph', lines: parts, text: parts.join('\n') };
    blocks.push(paragraph);
    paragraphRows = [];
  };
  const flushList = () => {
    if (currentList) blocks.push({ ...currentList, ...baseFor(listRows) });
    currentList = null;
    listRows = [];
  };

  const appendTextRow = (row: VisualRow, sectionLabel = false) => {
    const parsed = listItem(row.text);
    const heightRatio = boxHeight(row.bbox) / bodyHeight;
    const heading = options.detectHeadings !== false && !parsed && row.text.length <= 160 && (heightRatio >= 1.32 || sectionLabel);
    if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ ...baseFor([row]), id: `heading-${row.lines[0].id}`, type: 'heading',
        level: sectionLabel ? 2 : heightRatio >= 1.85 ? 1 : heightRatio >= 1.48 ? 2 : 3, text: row.text });
      return;
    }
    if (parsed) {
      flushParagraph();
      const previous = listRows[listRows.length - 1];
      if (currentList && (currentList.ordered !== parsed.ordered || (previous && row.bbox.y0 - previous.bbox.y1 > bodyHeight * 1.4))) flushList();
      if (!currentList) currentList = {
        ...baseFor([row]), id: `list-${row.lines[0].id}`, type: 'list', ordered: parsed.ordered,
        ...(parsed.ordered ? { start: parsed.item.index } : {}), items: [],
      };
      currentList.items.push(parsed.item);
      listRows.push(row);
      return;
    }
    if (currentList && listRows.length) {
      const previous = listRows[listRows.length - 1];
      const first = listRows[0];
      if (row.bbox.y0 - previous.bbox.y1 <= bodyHeight * 0.8 && row.bbox.x0 >= first.bbox.x0 + bodyHeight * 0.65) {
        const item = currentList.items[currentList.items.length - 1];
        item.text += `\n${row.text}`;
        listRows.push(row);
        return;
      }
    }
    flushList();
    const previous = paragraphRows[paragraphRows.length - 1];
    if (previous && (row.bbox.y0 - previous.bbox.y1 > bodyHeight * 0.85 || Math.abs(row.bbox.x0 - previous.bbox.x0) > bodyHeight * 2)) flushParagraph();
    paragraphRows.push(row);
  };

  for (let index = 0; index < rows.length; index++) {
    const table = tableStarts.get(index);
    if (table) {
      flushParagraph();
      flushList();
      blocks.push(table.block);
      issues.push({ code: 'table-structure-inferred', severity: 'info',
        message: 'Table columns were inferred from repeated spatial alignment. Review cell boundaries.', lineIds: table.block.sourceLineIds });
      issues.push({ code: 'table-header-assumed', severity: 'info',
        message: 'The first observed table row is used as a Markdown header. Verify it against the image.', lineIds: table.block.sourceLineIds });
      index = table.lastRow;
      continue;
    }
    for (const part of sectionParts(rows[index], bodyHeight)) appendTextRow(part.row, part.sectionLabel);
  }
  flushParagraph();
  flushList();

  for (const table of gridResult.tables) {
    blocks.push(table);
    issues.push({ code: 'table-structure-inferred', severity: 'info',
      message: 'Table cells were assigned from detected image rules. Empty cells have no recognized text.', lineIds: table.sourceLineIds });
    issues.push({ code: 'table-header-assumed', severity: 'info',
      message: 'The first detected table row is used as a Markdown header. Verify it against the image.', lineIds: table.sourceLineIds });
  }
  blocks.sort((a, b) => {
    const sameBaseline = Math.abs(a.bbox.y0 - b.bbox.y0) <= Math.min(boxHeight(a.bbox), boxHeight(b.bbox)) * 0.6;
    return sameBaseline ? a.bbox.x0 - b.bbox.x0 : a.bbox.y0 - b.bbox.y0;
  });

  const markdown = serializeMarkdown(blocks, options.preserveLineBreaks ?? true);
  const plainText = serializePlainText(blocks);
  return { version: 1, blocks, markdown, plainText,
    confidence: confidenceOf(lines), issues,
    stats: {
      sourceLines: lines.length,
      words: lines.reduce((sum, line) => sum + (line.words.length || line.text.split(/\s+/u).length), 0),
      blocks: blocks.length,
      tables: blocks.filter((block) => block.type === 'table').length,
      headings: blocks.filter((block) => block.type === 'heading').length,
      characters: [...plainText].length,
    },
  };
}
