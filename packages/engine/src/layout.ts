import { boxHeight, boxWidth, confidenceOf, median, unionBoxes } from './geometry';
import type { VisualRow } from './geometry';
import type { NormalizedLine, OCRWord } from './types';

/** Separate very widely spaced sections of a line before reading-order work. */
export function splitWideGaps(lines: NormalizedLine[]): NormalizedLine[] {
  const bodyHeight = median(lines.map((line) => boxHeight(line.bbox))) || 16;
  return lines.flatMap((line) => {
    if (line.words.length < 2) return [line];
    const groups: OCRWord[][] = [];
    let current = [line.words[0]];
    for (const word of line.words.slice(1)) {
      const previous = current[current.length - 1];
      if (word.bbox.x0 - previous.bbox.x1 > bodyHeight * 3.5) {
        groups.push(current);
        current = [word];
      } else current.push(word);
    }
    groups.push(current);
    if (groups.length === 1) return [line];
    return groups.map((words, index) => ({
      id: `${line.id}:part-${index}`,
      text: words.map((word) => word.text).join(' '),
      bbox: unionBoxes(words.map((word) => word.bbox)),
      words,
      confidence: confidenceOf(words) ?? line.confidence,
    }));
  });
}

/**
 * Label/value pages often place a short, bold section name in a left rail.
 * Keep that label ahead of the right-side content instead of concatenating it
 * into the first sentence. Call only after table rows have been accounted for.
 */
export function sectionParts(row: VisualRow, bodyHeight: number): Array<{ row: VisualRow; sectionLabel?: boolean }> {
  if (row.lines.length < 2) return [{ row }];
  const first = row.lines[0];
  const second = row.lines[1];
  const gap = second.bbox.x0 - first.bbox.x1;
  const isLabel = [...first.text].length <= 24 && boxHeight(first.bbox) >= bodyHeight * 1.05
    && [...second.text].length >= Math.max(12, [...first.text].length * 1.5)
    && gap >= bodyHeight * 3 && boxWidth(first.bbox) <= gap * 2;
  if (!isLabel) return [{ row }];
  const rest = row.lines.slice(1);
  return [
    { row: { lines: [first], bbox: first.bbox, text: first.text }, sectionLabel: true },
    { row: { lines: rest, bbox: unionBoxes(rest.map((line) => line.bbox)), text: rest.map((line) => line.text).join(' ') } },
  ];
}
