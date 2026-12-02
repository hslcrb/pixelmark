import { boxHeight, boxWidth, confidenceOf, median, unionBoxes } from './geometry';
import type { VisualRow } from './geometry';
import type { BoundingBox, TableBlock } from './types';

interface CellFragment {
  text: string;
  bbox: BoundingBox;
}

interface TableCandidate {
  row: VisualRow;
  fragments: CellFragment[];
}

export interface TableDetection {
  firstRow: number;
  lastRow: number;
  block: TableBlock;
}

/** Wide gaps are evidence of columns; ordinary word spacing is never enough. */
function fragmentsOf(row: VisualRow): CellFragment[] {
  const result: CellFragment[] = [];
  for (const line of row.lines) {
    if (line.words.length < 2) {
      result.push({ text: line.text, bbox: line.bbox });
      continue;
    }
    const glyphWidth = median(line.words.map((word) => boxWidth(word.bbox) / Math.max(1, [...word.text].length)));
    const threshold = Math.max(boxHeight(line.bbox) * 1.05, glyphWidth * 2.75);
    let group = [line.words[0]];
    for (const word of line.words.slice(1)) {
      const previous = group[group.length - 1];
      if (word.bbox.x0 - previous.bbox.x1 >= threshold) {
        result.push({ text: group.map((item) => item.text).join(' '), bbox: unionBoxes(group.map((item) => item.bbox)) });
        group = [word];
      } else group.push(word);
    }
    result.push({ text: group.map((item) => item.text).join(' '), bbox: unionBoxes(group.map((item) => item.bbox)) });
  }
  return result.sort((a, b) => a.bbox.x0 - b.bbox.x0);
}

function alignments(fragments: CellFragment[], anchors: number[], tolerance: number): number[] {
  const used = new Set<number>();
  return fragments.map((fragment) => {
    let best = -1;
    let distance = tolerance;
    anchors.forEach((anchor, index) => {
      const delta = Math.abs(fragment.bbox.x0 - anchor);
      if (!used.has(index) && delta <= distance) {
        best = index;
        distance = delta;
      }
    });
    if (best >= 0) used.add(best);
    return best;
  });
}

/**
 * Infer tables only after at least three consecutive rows repeat two or more
 * column starts. This intentionally leaves uncertain two-row layouts as text.
 * No contents, headers, or missing cells are invented.
 */
export function detectTables(rows: VisualRow[]): TableDetection[] {
  const detections: TableDetection[] = [];
  const candidates: TableCandidate[] = rows.map((row) => ({ row, fragments: fragmentsOf(row) }));
  for (let start = 0; start < candidates.length; start++) {
    const first = candidates[start];
    if (first.fragments.length < 2 || first.fragments.length > 12) continue;
    if (/^[•●○▪▫◦‣⁃∙·–—*+-]$/u.test(first.fragments[0].text.trim())) continue;
    const anchors = first.fragments.map((fragment) => fragment.bbox.x0);
    const tolerance = Math.max(8, boxHeight(first.row.bbox) * 0.85);
    let end = start;
    const matches: number[][] = [anchors.map((_, index) => index)];
    for (let cursor = start + 1; cursor < candidates.length; cursor++) {
      const candidate = candidates[cursor];
      const previous = candidates[cursor - 1];
      const gap = candidate.row.bbox.y0 - previous.row.bbox.y1;
      if (gap > Math.max(boxHeight(previous.row.bbox), boxHeight(candidate.row.bbox)) * 2.5) break;
      if (candidate.fragments.length < 2 || candidate.fragments.length !== anchors.length) break;
      const map = alignments(candidate.fragments, anchors, tolerance);
      // Every column must repeat. Partial matches often indicate a paragraph.
      if (map.some((index) => index < 0) || map.some((value, index) => index > 0 && value <= map[index - 1])) break;
      matches.push(map);
      end = cursor;
    }
    if (end - start < 2) continue;
    const sequence = candidates.slice(start, end + 1);
    // Reject overlapping columns: word gaps within prose are not a table.
    const safeColumns = anchors.slice(0, -1).every((_, column) => {
      const nextStart = median(sequence.map((candidate) => candidate.fragments[column + 1].bbox.x0));
      return sequence.every((candidate) => candidate.fragments[column].bbox.x1 <= nextStart - 2);
    });
    if (!safeColumns) continue;
    const lines = sequence.flatMap((candidate) => candidate.row.lines);
    const matrix = sequence.map((candidate, rowIndex) => {
      const cells = Array.from({ length: anchors.length }, () => '');
      candidate.fragments.forEach((fragment, index) => { cells[matches[rowIndex][index]] = fragment.text; });
      return cells;
    });
    detections.push({ firstRow: start, lastRow: end,
      block: {
        id: `table-${lines[0].id}`,
        type: 'table',
        bbox: unionBoxes(lines.map((line) => line.bbox)),
        confidence: confidenceOf(lines),
        sourceLineIds: lines.map((line) => line.id),
        header: matrix[0],
        rows: matrix.slice(1),
        columnStarts: anchors.map((_, index) => median(sequence.map((candidate) => candidate.fragments[index].bbox.x0))),
        headerInferred: true,
      } });
    start = end;
  }
  return detections;
}
