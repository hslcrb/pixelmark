import type { BoundingBox, NormalizedLine, OCRLine, OCRWord } from './types';

export const boxWidth = (box: BoundingBox): number => box.x1 - box.x0;
export const boxHeight = (box: BoundingBox): number => box.y1 - box.y0;
export const centerY = (box: BoundingBox): number => (box.y0 + box.y1) / 2;

export function validBox(box: BoundingBox): boolean {
  return !!box && [box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)
    && box.x1 > box.x0 && box.y1 > box.y0;
}

export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function unionBoxes(boxes: BoundingBox[]): BoundingBox {
  if (!boxes.length) return { x0: 0, y0: 0, x1: 0, y1: 0 };
  return {
    x0: Math.min(...boxes.map((box) => box.x0)),
    y0: Math.min(...boxes.map((box) => box.y0)),
    x1: Math.max(...boxes.map((box) => box.x1)),
    y1: Math.max(...boxes.map((box) => box.y1)),
  };
}

export function confidenceOf(values: Array<{ text: string; confidence?: number | null }>): number | null {
  let total = 0;
  let weight = 0;
  for (const value of values) {
    if (value.confidence == null || !Number.isFinite(value.confidence)) continue;
    const length = Math.max(1, [...value.text].length);
    total += Math.max(0, Math.min(100, value.confidence)) * length;
    weight += length;
  }
  return weight ? Math.round((total / weight) * 10) / 10 : null;
}

export function normalizeLines(lines: OCRLine[]): { lines: NormalizedLine[]; invalidIds: string[] } {
  const invalidIds: string[] = [];
  const normalized: NormalizedLine[] = [];
  const ids = new Set<string>();
  lines.forEach((line, index) => {
    const baseId = line.id || `line-${index}`;
    let id = baseId;
    while (ids.has(id)) id = `${id}-${index}`;
    ids.add(id);
    const text = line.text.replace(/\s+/gu, ' ').trim();
    if (!text) return;
    if (!validBox(line.bbox)) {
      invalidIds.push(id);
      return;
    }
    const words = (line.words || [])
      .filter((word) => validBox(word.bbox) && word.text.trim())
      .map((word): OCRWord => ({ ...word, text: word.text.trim() }))
      .sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const derived = confidenceOf(words);
    normalized.push({ ...line, id, text, words,
      confidence: line.confidence != null && Number.isFinite(line.confidence)
        ? Math.min(100, Math.max(0, line.confidence)) : derived ?? undefined });
  });
  normalized.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  return { lines: normalized, invalidIds };
}

export interface VisualRow {
  lines: NormalizedLine[];
  bbox: BoundingBox;
  text: string;
}

/** Coalesce separate OCR lines sharing a baseline (e.g. separate table cells). */
export function groupVisualRows(lines: NormalizedLine[]): VisualRow[] {
  const rows: VisualRow[] = [];
  for (const line of lines) {
    let match: VisualRow | undefined;
    for (let i = rows.length - 1; i >= 0; i--) {
      const row = rows[i];
      const minHeight = Math.min(boxHeight(row.bbox), boxHeight(line.bbox));
      const overlap = Math.min(row.bbox.y1, line.bbox.y1) - Math.max(row.bbox.y0, line.bbox.y0);
      if (overlap >= minHeight * 0.55 && Math.abs(centerY(row.bbox) - centerY(line.bbox)) <= minHeight * 0.65) {
        match = row;
        break;
      }
      if (line.bbox.y0 - row.bbox.y1 > boxHeight(line.bbox) * 1.5) break;
    }
    if (match) {
      match.lines.push(line);
      match.lines.sort((a, b) => a.bbox.x0 - b.bbox.x0);
      match.bbox = unionBoxes(match.lines.map((item) => item.bbox));
      match.text = match.lines.map((item) => item.text).join(' ');
    } else rows.push({ lines: [line], bbox: { ...line.bbox }, text: line.text });
  }
  return rows.sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
}
