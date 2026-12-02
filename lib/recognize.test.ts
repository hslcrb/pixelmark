import test from 'node:test';
import assert from 'node:assert/strict';
import type { Page } from 'tesseract.js';
import { encodeCanvasForOcr, normalizePage } from './recognize';

function pageWithLine(y0: number, y1: number): Page {
  return {
    blocks: [{ paragraphs: [{ lines: [{
      text: '서면 심사\n', confidence: 91,
      bbox: { x0: 21, y0, x1: 111, y1 },
      words: [
        { text: '서', confidence: 92, bbox: { x0: 21, y0, x1: 39, y1 } },
        { text: '면', confidence: 93, bbox: { x0: 40, y0, x1: 58, y1 } },
        { text: '심사', confidence: 94, bbox: { x0: 70, y0, x1: 111, y1 } },
      ],
    }] }] }],
  } as unknown as Page;
}

test('cell OCR maps both axes to the original image and preserves Korean word spacing', () => {
  const lines = normalizePage(pageWithLine(26, 46), {
    x: 100, y: 200, width: 200, height: 80, kind: 'cell',
  }, 7);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].id, 'region-7-line-0');
  assert.equal(lines[0].text, '서면 심사');
  assert.deepEqual(lines[0].bbox, { x0: 105, y0: 210, x1: 195, y1: 230 });
  assert.deepEqual(lines[0].words?.map(word => word.separatorBefore), ['', '', ' ']);
  assert.deepEqual(lines[0].words?.[2].bbox, { x0: 154, y0: 210, x1: 195, y1: 230 });
});

test('band fallback retains context but assigns an overlapping line to one region only', () => {
  const page = pageWithLine(26, 46); // center = 220 in the full image
  const region = { x: 0, y: 200, width: 500, height: 100, kind: 'band' as const };
  assert.equal(normalizePage(page, { ...region, acceptTop: 200, acceptBottom: 220 }, 0).length, 0);
  assert.equal(normalizePage(page, { ...region, acceptTop: 220, acceptBottom: 300 }, 1).length, 1);
});

test('canvas encoding returns bytes before OCR dispatch rather than passing a live canvas', async () => {
  const controller = new AbortController();
  let requestedType: string | undefined;
  const canvas = {
    toBlob(callback: BlobCallback, type?: string) {
      requestedType = type;
      callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }));
    },
  };
  const bytes = await encodeCanvasForOcr(canvas, controller.signal);
  assert.ok(bytes instanceof Uint8Array);
  assert.deepEqual([...bytes], [137, 80, 78, 71]);
  assert.equal(requestedType, 'image/png');
});

test('late toBlob callback after cancellation cannot dispatch OCR or begin reading a blob', async () => {
  const controller = new AbortController();
  let complete!: BlobCallback;
  let blobReads = 0;
  let dispatches = 0;
  const canvas = { toBlob(callback: BlobCallback) { complete = callback; } };
  const pending = encodeCanvasForOcr(canvas, controller.signal).then(() => { dispatches++; });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  complete({ arrayBuffer() { blobReads++; return Promise.resolve(new ArrayBuffer(4)); } } as Blob);
  await Promise.resolve();
  assert.equal(blobReads, 0);
  assert.equal(dispatches, 0);
});

test('late blob bytes after cancellation are discarded without OCR dispatch', async () => {
  const controller = new AbortController();
  let finishRead!: (buffer: ArrayBuffer) => void;
  let dispatches = 0;
  const canvas = {
    toBlob(callback: BlobCallback) {
      callback({ arrayBuffer: () => new Promise<ArrayBuffer>(resolve => { finishRead = resolve; }) } as Blob);
    },
  };
  const pending = encodeCanvasForOcr(canvas, controller.signal).then(() => { dispatches++; });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  finishRead(new ArrayBuffer(4));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(dispatches, 0);
});

test('already cancelled encoding never starts and null canvas output rejects cleanly', async () => {
  const controller = new AbortController();
  controller.abort();
  let calls = 0;
  await assert.rejects(encodeCanvasForOcr({ toBlob() { calls++; } }, controller.signal), { name: 'AbortError' });
  assert.equal(calls, 0);
  await assert.rejects(encodeCanvasForOcr({ toBlob(callback: BlobCallback) { callback(null); } }, new AbortController().signal), /이미지 영역/);
});
