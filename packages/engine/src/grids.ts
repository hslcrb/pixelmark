import { boxHeight, confidenceOf, groupVisualRows, unionBoxes, validBox } from './geometry';
import type { BoundingBox, NormalizedLine, OCRWord, TableBlock, TableGrid } from './types';

interface CellToken extends OCRWord {
  sourceId: string;
  sourceWordIndex?: number;
}

interface WorkingGrid {
  grid: TableGrid;
  cells: CellToken[][][];
}

function validBoundaries(values: number[]): boolean {
  return values.length >= 2 && values.every((value, index) => Number.isFinite(value) && (index === 0 || value > values[index - 1]));
}

export function validGrid(grid: TableGrid): boolean {
  if (!validBox(grid.bbox) || !validBoundaries(grid.xBoundaries) || !validBoundaries(grid.yBoundaries)) return false;
  // Guard accidental mismatched coordinate spaces; all separators must lie in
  // the supplied outer box, allowing two pixels for detector rounding.
  return grid.xBoundaries[0] >= grid.bbox.x0 - 2 && grid.xBoundaries.at(-1)! <= grid.bbox.x1 + 2
    && grid.yBoundaries[0] >= grid.bbox.y0 - 2 && grid.yBoundaries.at(-1)! <= grid.bbox.y1 + 2;
}

function coordinateIndex(value: number, boundaries: number[]): number {
  if (value < boundaries[0] || value > boundaries[boundaries.length - 1]) return -1;
  for (let index = 0; index < boundaries.length - 1; index++) {
    if (value >= boundaries[index] && value <= boundaries[index + 1]) return index;
  }
  return -1;
}

function contains(outer: BoundingBox, inner: BoundingBox): boolean {
  return inner.x0 >= outer.x0 - 2 && inner.x1 <= outer.x1 + 2 && inner.y0 >= outer.y0 - 2 && inner.y1 <= outer.y1 + 2;
}

function cellText(tokens: CellToken[]): string {
  if (!tokens.length) return '';
  const byId = new Map<string, CellToken>();
  const lines: NormalizedLine[] = tokens.map((token, index) => ({ ...token,
    id: `${token.sourceId}:word-${index}`, words: [token] }));
  lines.forEach((line, index) => byId.set(line.id, tokens[index]));
  return groupVisualRows(lines).map((row) => {
    let previous: CellToken | undefined;
    return row.lines.map((line, index) => {
      const token = byId.get(line.id)!;
      const consecutive = previous && previous.sourceId === token.sourceId
        && previous.sourceWordIndex !== undefined && token.sourceWordIndex === previous.sourceWordIndex + 1;
      const separator = index === 0 ? '' : consecutive ? token.separatorBefore ?? ' ' : ' ';
      previous = token;
      return separator + token.text;
    }).join('');
  }).join('\n');
}

export interface GridExtraction {
  remainingLines: NormalizedLine[];
  tables: TableBlock[];
  invalidGridCount: number;
}

/**
 * Use actual image separators to retain multi-line cells and empty cells.
 * Word centers choose a cell. A line without word boxes is consumed only if
 * its entire bounding box fits one cell, so an overlapping paragraph is safe.
 */
export function extractGridTables(lines: NormalizedLine[], grids: TableGrid[]): GridExtraction {
  let invalidGridCount = 0;
  const working: WorkingGrid[] = grids.filter((grid) => {
    if (validGrid(grid)) return true;
    invalidGridCount++;
    return false;
  }).map((grid) => ({ grid, cells: Array.from({ length: grid.yBoundaries.length - 1 },
    () => Array.from({ length: grid.xBoundaries.length - 1 }, () => [] as CellToken[])) }));
  const remainingLines: NormalizedLine[] = [];

  for (const line of lines) {
    const hasWords = line.words.length > 0;
    const tokens = hasWords ? line.words : [{ text: line.text, bbox: line.bbox, confidence: line.confidence }];
    const outsideGroups: OCRWord[][] = [];
    let outside: OCRWord[] = [];
    let anyConsumed = false;
    for (let sourceWordIndex = 0; sourceWordIndex < tokens.length; sourceWordIndex++) {
      const token = tokens[sourceWordIndex];
      let consumed = false;
      const x = (token.bbox.x0 + token.bbox.x1) / 2;
      const y = (token.bbox.y0 + token.bbox.y1) / 2;
      for (const target of working) {
        const column = coordinateIndex(x, target.grid.xBoundaries);
        const row = coordinateIndex(y, target.grid.yBoundaries);
        if (column < 0 || row < 0) continue;
        const cellBox = { x0: target.grid.xBoundaries[column], x1: target.grid.xBoundaries[column + 1],
          y0: target.grid.yBoundaries[row], y1: target.grid.yBoundaries[row + 1] };
        // Word boxes may touch a rule; whole text lines must fit a cell fully.
        if (!hasWords && !contains(cellBox, token.bbox)) continue;
        // Reject a malformed word spanning multiple rows/columns even if its
        // center lands inside the grid. Do not silently swallow adjacent text.
        const overlapW = Math.max(0, Math.min(token.bbox.x1, cellBox.x1) - Math.max(token.bbox.x0, cellBox.x0));
        const overlapH = Math.max(0, Math.min(token.bbox.y1, cellBox.y1) - Math.max(token.bbox.y0, cellBox.y0));
        const area = (token.bbox.x1 - token.bbox.x0) * boxHeight(token.bbox);
        if (overlapW * overlapH < area * 0.6) continue;
        target.cells[row][column].push({ ...token, confidence: token.confidence ?? line.confidence, sourceId: line.id, sourceWordIndex });
        consumed = true;
        anyConsumed = true;
        break;
      }
      if (consumed) {
        if (outside.length) outsideGroups.push(outside);
        outside = [];
      } else outside.push(token);
    }
    if (outside.length) outsideGroups.push(outside);
    if (!anyConsumed) {
      remainingLines.push(line);
      continue;
    }
    outsideGroups.forEach((words, index) => remainingLines.push({
      id: `${line.id}:outside-${index}`,
      text: words.map((word, wordIndex) => `${wordIndex === 0 ? '' : word.separatorBefore ?? ' '}${word.text}`).join(''),
      bbox: unionBoxes(words.map((word) => word.bbox)),
      words,
      confidence: confidenceOf(words) ?? line.confidence,
    }));
  }

  const tables: TableBlock[] = [];
  working.forEach(({ grid, cells }, index) => {
    const tokens = cells.flat(2);
    if (!tokens.length) return;
    const matrix = cells.map((row) => row.map(cellText));
    tables.push({
      id: `grid-${index}-${tokens[0].sourceId}`,
      type: 'table',
      bbox: { ...grid.bbox },
      confidence: confidenceOf(tokens),
      sourceLineIds: [...new Set(tokens.map((token) => token.sourceId))],
      header: matrix[0],
      rows: matrix.slice(1),
      columnStarts: grid.xBoundaries.slice(0, -1),
      headerInferred: true,
    });
  });
  return { remainingLines, tables, invalidGridCount };
}
