import type { BoundingBox, TableGrid } from '@pixelmark/engine';

export interface Raster {
  width: number;
  height: number;
  /** Interleaved RGBA, exactly width × height × 4 bytes (like ImageData). */
  data: Uint8ClampedArray;
}

export interface ScanBand {
  top: number;
  bottom: number;
  cropTop: number;
  cropBottom: number;
}

const grayAt = (raster: Raster, x: number, y: number) => {
  const p = (y * raster.width + x) * 4;
  return (raster.data[p] * 77 + raster.data[p + 1] * 150 + raster.data[p + 2] * 29) >> 8;
};

function validateRaster(raster: Raster): void {
  if (!Number.isInteger(raster.width) || !Number.isInteger(raster.height) || raster.width <= 0 || raster.height <= 0) {
    throw new RangeError('Raster width and height must be positive integers.');
  }
  if (raster.data.length !== raster.width * raster.height * 4) {
    throw new RangeError('Raster data must contain interleaved RGBA bytes (width × height × 4). Expand grayscale data before analysis.');
  }
}

/** Detect long, thin, repeated rules. No neural layout model or semantic guesses. */
export function detectTableGrids(raster: Raster): TableGrid[] {
  validateRaster(raster);
  const { width, height } = raster;
  const minRun = Math.max(120, width * 0.24);
  const horizontal: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    let gap = 0;
    let best: { x0: number; x1: number } | null = null;
    for (let x = 0; x <= width; x++) {
      const dark = x < width && grayAt(raster, x, y) < 237;
      if (dark) { if (start < 0) start = x; gap = 0; }
      else if (start >= 0) {
        gap++;
        if (gap > 2 || x === width) {
          const end = x - gap;
          if (end - start >= minRun && (!best || end - start > best.x1 - best.x0)) best = { x0: start, x1: end };
          start = -1; gap = 0;
        }
      }
    }
    if (best) {
      const previous = horizontal.at(-1);
      if (previous && y - previous.y <= 3 && Math.abs(previous.x0 - best.x0) < 6) previous.y = y;
      else horizontal.push({ y, ...best });
    }
  }
  const groups: typeof horizontal[] = [];
  for (const rule of horizontal) {
    const group = groups.find(items => Math.abs(items[0].x0 - rule.x0) < 8 && Math.abs(items[0].x1 - rule.x1) < 8);
    if (group) group.push(rule); else groups.push([rule]);
  }
  const tables: TableGrid[] = [];
  for (const rules of groups) {
    if (rules.length < 3 || rules.length > 100) continue;
    const y0 = rules[0].y;
    const y1 = rules.at(-1)!.y;
    if (y1 - y0 < 50) continue;
    const x0 = Math.max(0, Math.min(...rules.map(rule => rule.x0)) - 3);
    const x1 = Math.min(width - 1, Math.max(...rules.map(rule => rule.x1)) + 3);
    const columns: number[] = [];
    for (let x = x0; x <= x1; x++) {
      let dark = 0;
      for (let y = y0; y <= y1; y++) if (grayAt(raster, x, y) < 237) dark++;
      if (dark / (y1 - y0 + 1) > 0.87) {
        const prev = columns.at(-1);
        if (prev !== undefined && x - prev <= 4) columns[columns.length - 1] = x;
        else columns.push(x);
      }
    }
    if (columns.length < 3 || columns.length > 20) continue;
    if (columns.some((value, index) => index > 0 && value - columns[index - 1] < 24)) continue;
    const bbox: BoundingBox = { x0: columns[0], y0, x1: columns.at(-1)!, y1 };
    tables.push({ bbox, xBoundaries: columns, yBoundaries: rules.map(rule => rule.y) });
  }
  return tables;
}

/** Remove only detected table rules from the OCR copy, after preserving geometry. */
export function eraseTableRules(raster: Raster, grids: TableGrid[]): void {
  const whiten = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= raster.width || y >= raster.height) return;
    const index = (y * raster.width + x) * 4;
    raster.data[index] = raster.data[index + 1] = raster.data[index + 2] = 255;
  };
  for (const grid of grids) {
    for (const y of grid.yBoundaries) for (let dy = -2; dy <= 2; dy++) {
      for (let x = Math.floor(grid.bbox.x0); x <= Math.ceil(grid.bbox.x1); x++) whiten(x, Math.round(y) + dy);
    }
    for (const x of grid.xBoundaries) for (let dx = -2; dx <= 2; dx++) {
      for (let y = Math.floor(grid.bbox.y0); y <= Math.ceil(grid.bbox.y1); y++) whiten(Math.round(x) + dx, y);
    }
  }
}

/** Partition at whitespace so results arrive before recognition of the entire page. */
export function planScanBands(raster: Raster): ScanBand[] {
  validateRaster(raster);
  const { width, height } = raster;
  if (height <= 180) return [{ top: 0, bottom: height, cropTop: 0, cropBottom: height }];
  const desired = Math.min(420, Math.max(180, Math.round(height / 4)));
  const cuts = [0];
  const density = new Float32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x += 3) if (grayAt(raster, x, y) < 185) density[y]++;
  }
  while (cuts.at(-1)! + desired < height - 90) {
    const target = cuts.at(-1)! + desired;
    let best = target;
    let score = Infinity;
    for (let y = Math.max(cuts.at(-1)! + 90, target - 65); y < Math.min(height - 90, target + 65); y++) {
      const area = density[y - 1] + density[y] + density[y + 1];
      const candidate = area * 20 + Math.abs(y - target);
      if (candidate < score) { score = candidate; best = y; }
    }
    cuts.push(best);
  }
  cuts.push(height);
  return cuts.slice(0, -1).map((top, index) => ({
    top, bottom: cuts[index + 1], cropTop: Math.max(0, top - 24), cropBottom: Math.min(height, cuts[index + 1] + 24),
  }));
}
