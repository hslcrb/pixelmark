import test from 'node:test';
import assert from 'node:assert/strict';
import { detectTableGrids, planScanBands, type Raster } from './pixels';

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
