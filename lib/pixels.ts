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

export interface ScanRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'line' | 'cell' | 'band';
  /** Pixel evidence shows one visual text row inside a ruled cell. */
  singleLine?: boolean;
  /** Ownership bounds for overlapped fallback bands; absolute image y. */
  acceptTop?: number;
  acceptBottom?: number;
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
  // Bilinear canvas upscaling spreads a one-pixel pale rule across adjacent
  // pixels. 237 misses some top borders (and turns the next row into a header).
  // Long repeated runs plus continuous perpendicular rules remain required.
  const ruleLuminance = 245;
  const horizontal: { y: number; x0: number; x1: number }[] = [];
  for (let y = 0; y < height; y++) {
    let start = -1;
    let gap = 0;
    let best: { x0: number; x1: number } | null = null;
    for (let x = 0; x <= width; x++) {
      const dark = x < width && grayAt(raster, x, y) < ruleLuminance;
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
      for (let y = y0; y <= y1; y++) if (grayAt(raster, x, y) < ruleLuminance) dark++;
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

interface InkRun { start: number; end: number }

function inkRuns(values: ArrayLike<number>, minimum: number, allowedGap: number): InkRun[] {
  const result: InkRun[] = [];
  let start = -1;
  let last = -1;
  for (let index = 0; index <= values.length; index++) {
    if (index < values.length && values[index] >= minimum) {
      if (start < 0) start = index;
      last = index;
    } else if (start >= 0 && (index - last > allowedGap || index === values.length)) {
      result.push({ start, end: last + 1 });
      start = -1;
    }
  }
  return result;
}

/**
 * Recognize complete visual lines and individual ruled cells, retaining the
 * context Korean OCR needs. Complex/overfragmented layouts fall back to bounded
 * bands instead of issuing hundreds of tiny recognition jobs.
 */
export function planScanRegions(raster: Raster, grids: TableGrid[] = []): ScanRegion[] {
  validateRaster(raster);
  const { width, height } = raster;
  const fallback = (): ScanRegion[] => planScanBands(raster).map((band) => ({
    x: 0, y: band.cropTop, width, height: band.cropBottom - band.cropTop,
    kind: 'band', acceptTop: band.top, acceptBottom: band.bottom,
  }));
  const validGrids = grids.filter((grid) => Number.isFinite(grid.bbox.x0) && Number.isFinite(grid.bbox.y0)
    && Number.isFinite(grid.bbox.x1) && Number.isFinite(grid.bbox.y1)
    && grid.bbox.x1 > grid.bbox.x0 && grid.bbox.y1 > grid.bbox.y0
    && grid.xBoundaries.length >= 2 && grid.yBoundaries.length >= 2
    && grid.xBoundaries.every((v, i, a) => Number.isFinite(v) && (!i || v > a[i - 1]))
    && grid.yBoundaries.every((v, i, a) => Number.isFinite(v) && (!i || v > a[i - 1])));
  const outside = (x: number, y: number) => !validGrids.some((grid) => x >= grid.bbox.x0 && x <= grid.bbox.x1 && y >= grid.bbox.y0 && y <= grid.bbox.y1);
  const density = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) if (outside(x, y) && grayAt(raster, x, y) < 185) density[y]++;
  }

  const primitive = inkRuns(density, 3, 1);
  const heights = primitive.map((run) => run.end - run.start).filter((value) => value >= 7).sort((a, b) => a - b);
  const typicalHeight = heights[Math.floor(heights.length * 0.75)] ?? 20;
  const innerGap = Math.max(3, Math.min(12, Math.round(typicalHeight * 0.4)));
  const rows: InkRun[] = [];
  // Closing small gaps joins disconnected Hangul jamo while the total-height
  // guard keeps adjacent full text lines from collapsing into one crop.
  for (const run of primitive) {
    const previous = rows.at(-1);
    if (previous && run.start - previous.end <= innerGap && run.end - previous.start <= Math.max(24, typicalHeight * 1.9)) previous.end = run.end;
    else rows.push({ ...run });
  }
  const regions: ScanRegion[] = [];
  const padding = 3;
  for (const row of rows) {
    const rowHeight = row.end - row.start;
    if (rowHeight < 7) continue;
    if (rowHeight > 160) return fallback();
    const columns = new Uint32Array(width);
    for (let x = 0; x < width; x++) {
      for (let y = row.start; y < row.end; y++) if (outside(x, y) && grayAt(raster, x, y) < 185) columns[x]++;
    }
    for (const column of inkRuns(columns, 1, Math.max(35, Math.round(rowHeight * 2.2)))) {
      if (column.end - column.start < 8) continue;
      let x0 = Math.max(0, column.start - padding), x1 = Math.min(width, column.end + padding);
      let y0 = Math.max(0, row.start - padding), y1 = Math.min(height, row.end + padding);
      for (const grid of validGrids) {
        if (x0 >= grid.bbox.x1 || x1 <= grid.bbox.x0 || y0 >= grid.bbox.y1 || y1 <= grid.bbox.y0) continue;
        if (column.end <= grid.bbox.x0) x1 = Math.min(x1, Math.floor(grid.bbox.x0));
        else if (column.start > grid.bbox.x1) x0 = Math.max(x0, Math.floor(grid.bbox.x1) + 1);
        else if (row.end <= grid.bbox.y0) y1 = Math.min(y1, Math.floor(grid.bbox.y0));
        else if (row.start > grid.bbox.y1) y0 = Math.max(y0, Math.floor(grid.bbox.y1) + 1);
        else return fallback();
      }
      if (x1 <= x0 || y1 <= y0) continue;
      regions.push({ x: x0, y: y0, width: x1 - x0, height: y1 - y0, kind: 'line' });
      if (regions.length > 240) return fallback();
    }
  }

  for (const grid of validGrids) {
    for (let row = 0; row < grid.yBoundaries.length - 1; row++) {
      for (let column = 0; column < grid.xBoundaries.length - 1; column++) {
        const x = Math.max(0, Math.ceil(grid.xBoundaries[column] + padding));
        const y = Math.max(0, Math.ceil(grid.yBoundaries[row] + padding));
        const right = Math.min(width, Math.floor(grid.xBoundaries[column + 1] - padding));
        const bottom = Math.min(height, Math.floor(grid.yBoundaries[row + 1] - padding));
        if (right <= x || bottom <= y) continue;
        let ink = 0;
        const cellDensity = new Uint32Array(bottom - y);
        for (let yy = y; yy < bottom; yy++) for (let xx = x; xx < right; xx++) if (grayAt(raster, xx, yy) < 185) {
          ink++;
          cellDensity[yy - y]++;
        }
        if (ink < 12) continue;
        const cellPrimitive = inkRuns(cellDensity, 3, 1);
        const cellHeights = cellPrimitive.map((run) => run.end - run.start).filter((value) => value >= 3).sort((a, b) => a - b);
        const cellHeight = cellHeights[Math.floor(cellHeights.length * 0.75)] ?? typicalHeight;
        const referenceHeight = Math.max(typicalHeight, cellHeight);
        const cellGap = Math.max(3, Math.min(12, Math.round(referenceHeight * 0.4)));
        const cellRows: InkRun[] = [];
        for (const run of cellPrimitive) {
          const previous = cellRows.at(-1);
          if (previous && run.start - previous.end <= cellGap && run.end - previous.start <= Math.max(24, referenceHeight * 1.9)) previous.end = run.end;
          else cellRows.push({ ...run });
        }
        const significantRows = cellRows.filter((run) => run.end - run.start >= 3);
        const singleLine = significantRows.length === 1;
        regions.push({ x, y, width: right - x, height: bottom - y, kind: 'cell', singleLine });
        if (regions.length > 240) return fallback();
      }
    }
  }
  return regions.sort((a, b) => a.y - b.y || a.x - b.x);
}
