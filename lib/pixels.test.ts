import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTableGrids, planScanBands, planScanRegions, type Raster } from './pixels';

function white(width: number, height: number): Raster {
  return { width, height, data: new Uint8ClampedArray(width * height * 4).fill(255) };
}
function pixel(raster: Raster, x: number, y: number, value = 220) {
  const p = (y * raster.width + x) * 4;
  raster.data[p] = raster.data[p + 1] = raster.data[p + 2] = value;
}
test('finds light ruled table and ignores a lone document separator', () => {
  const r = white(600, 500);
  for (const y of [100, 180, 260, 340]) for (let x = 100; x <= 550; x++) pixel(r, x, y);
  for (const x of [100, 250, 400, 550]) for (let y = 100; y <= 340; y++) pixel(r, x, y);
  for (let x = 0; x < 600; x++) pixel(r, x, 40);
  const grids = detectTableGrids(r);
  assert.equal(grids.length, 1);
  assert.deepEqual(grids[0].xBoundaries, [100, 250, 400, 550]);
  assert.deepEqual(grids[0].yBoundaries, [100, 180, 260, 340]);
});
test('bands cover every row once, with overlap only in crop context', () => {
  const bands = planScanBands(white(400, 1400));
  assert.ok(bands.length > 1);
  assert.equal(bands[0].top, 0);
  assert.equal(bands.at(-1)!.bottom, 1400);
  for (let i = 1; i < bands.length; i++) assert.equal(bands[i - 1].bottom, bands[i].top);
  assert.ok(bands.every(band => band.cropTop <= band.top && band.cropBottom >= band.bottom));
});
test('no fabricated grid for a blank page', () => {
  assert.deepEqual(detectTableGrids(white(600, 400)), []);
});
test('rejects a one-channel grayscale buffer instead of silently reporting no table', () => {
  const wrong = { width: 600, height: 400, data: new Uint8ClampedArray(600 * 400).fill(255) };
  assert.throws(() => detectTableGrids(wrong), /interleaved RGBA/);
  assert.throws(() => planScanBands(wrong), /interleaved RGBA/);
});
test('retains thin light rules surrounded by subpixel antialiasing halos', () => {
  const r = white(900, 750);
  for (const y of [150, 270, 390, 510]) {
    for (let x = 150; x <= 825; x++) {
      pixel(r, x, y - 1, 247);
      pixel(r, x, y + 1, 249);
      pixel(r, x, y, 234);
    }
  }
  for (const x of [150, 375, 600, 825]) {
    for (let y = 150; y <= 510; y++) {
      pixel(r, x - 1, y, 247);
      pixel(r, x + 1, y, 249);
      pixel(r, x, y, 234);
    }
  }
  const grids = detectTableGrids(r);
  assert.equal(grids.length, 1);
  assert.deepEqual(grids[0].xBoundaries, [150, 375, 600, 825]);
  assert.deepEqual(grids[0].yBoundaries, [150, 270, 390, 510]);
});
test('aligned text-like strokes without continuous rules do not create a grid', () => {
  const r = white(600, 500);
  for (const top of [80, 140, 200, 260, 320]) {
    for (const left of [80, 250, 420]) {
      for (let y = top; y < top + 18; y++) {
        for (let x = left; x < left + 70; x += 9) pixel(r, x, y, 60);
      }
    }
  }
  assert.deepEqual(detectTableGrids(r), []);
});

test('regions keep complete disconnected Hangul-like glyphs together', () => {
  const r = white(600, 360);
  // Upper and lower jamo have a real white gap; they are one line, not two.
  for (const top of [60, 160]) for (let x = 80; x < 300; x += 30) {
    for (let y = top; y < top + 8; y++) for (let dx = 0; dx < 14; dx++) pixel(r, x + dx, y, 60);
    for (let y = top + 16; y < top + 36; y++) for (let dx = 0; dx < 14; dx++) pixel(r, x + dx, y, 60);
  }
  const regions = planScanRegions(r);
  assert.equal(regions.length, 2);
  assert.ok(regions.every(region => region.kind === 'line' && region.height === 42));
});

test('table cells and outside text are separate non-overlapping regions', () => {
  const r = white(600, 500);
  const grid = { bbox: { x0: 200, y0: 100, x1: 550, y1: 400 }, xBoundaries: [200, 375, 550], yBoundaries: [100, 200, 300, 400] };
  for (let y = 130; y < 150; y++) for (let x = 20; x < 100; x++) pixel(r, x, y, 60);
  for (const y0 of [130, 230, 330]) for (const x0 of [230, 410]) {
    for (let y = y0; y < y0 + 20; y++) for (let x = x0; x < x0 + 70; x++) pixel(r, x, y, 60);
  }
  const regions = planScanRegions(r, [grid]);
  assert.equal(regions.filter(region => region.kind === 'line').length, 1);
  assert.equal(regions.filter(region => region.kind === 'cell').length, 6);
  const line = regions.find(region => region.kind === 'line')!;
  assert.ok(line.x + line.width < grid.bbox.x0);
  assert.ok(regions.every(region => region.x >= 0 && region.y >= 0 && region.x + region.width <= r.width && region.y + region.height <= r.height));
});

test('dense tall image content falls back to bands with disjoint ownership', () => {
  const r = white(400, 1100);
  for (let y = 50; y < 900; y++) for (let x = 70; x < 330; x++) pixel(r, x, y, 60);
  const regions = planScanRegions(r);
  assert.ok(regions.length > 1);
  assert.ok(regions.every(region => region.kind === 'band'));
  for (let i = 1; i < regions.length; i++) assert.equal(regions[i - 1].acceptBottom, regions[i].acceptTop);
});

test('more than 240 fragments fall back instead of flooding the OCR queue', () => {
  const r = white(1000, 1400);
  for (let y0 = 10; y0 < 1380; y0 += 28) for (let x0 = 10; x0 < 990; x0 += 100) {
    for (let y = y0; y < y0 + 10; y++) for (let x = x0; x < x0 + 15; x++) pixel(r, x, y, 60);
  }
  const regions = planScanRegions(r);
  assert.ok(regions.length <= 240);
  assert.ok(regions.every(region => region.kind === 'band'));
});

test('a blank image has no invented recognition regions', () => {
  assert.deepEqual(planScanRegions(white(600, 400)), []);
});

test('pale antialiased top rule is retained instead of promoting a data row to header', () => {
  const r = white(600, 500);
  for (const y of [100, 180, 260, 340]) for (let x = 100; x <= 550; x++) pixel(r, x, y, y === 100 ? 242 : 230);
  for (const x of [100, 250, 400, 550]) for (let y = 100; y <= 340; y++) pixel(r, x, y, 234);
  const grids = detectTableGrids(r);
  assert.equal(grids.length, 1);
  assert.equal(grids[0].bbox.y0, 100);
  assert.deepEqual(grids[0].yBoundaries, [100, 180, 260, 340]);
});

test('single-line cell jamo stays one row while multiline cells keep block mode', () => {
  const r = white(700, 500);
  const grid = { bbox: { x0: 100, y0: 100, x1: 650, y1: 450 }, xBoundaries: [100, 375, 650], yBoundaries: [100, 270, 450] };
  // A normal outside text row gives the page's approximate type height.
  for (let y = 30; y < 68; y++) for (let x = 30; x < 250; x += 12) pixel(r, x, y, 60);
  const glyphs = (x0: number, y0: number) => {
    for (let x = x0; x < x0 + 130; x += 30) {
      for (let y = y0; y < y0 + 10; y++) for (let dx = 0; dx < 16; dx++) pixel(r, x + dx, y, 60);
      for (let y = y0 + 18; y < y0 + 36; y++) for (let dx = 0; dx < 16; dx++) pixel(r, x + dx, y, 60);
    }
  };
  glyphs(140, 150);
  glyphs(420, 135); glyphs(420, 200);
  glyphs(140, 320);
  glyphs(420, 305); glyphs(420, 370);
  const cells = planScanRegions(r, [grid]).filter(region => region.kind === 'cell');
  assert.equal(cells.length, 4);
  assert.deepEqual(cells.map(cell => cell.singleLine), [true, false, true, false]);
});
