import type { Worker as OCRWorker, Page, Bbox } from 'tesseract.js';
import { analyzeDocument, type DocumentModel, type OCRLine, type TableGrid } from '@pixelmark/engine';
import { detectTableGrids, eraseTableRules, planScanRegions, type ScanRegion } from './pixels';

export type DocumentLanguage = 'kor+eng' | 'eng';
export interface PreparedImage {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  tableGrids: TableGrid[];
  warnings: string[];
}
export interface RecognitionUpdate {
  stage: string;
  progress: number;
  message?: string;
  document?: DocumentModel;
  lines?: OCRLine[];
}

export function abortError() { return new DOMException('작업을 중지했어요.', 'AbortError'); }
function checkAbort(signal: AbortSignal) { if (signal.aborted) throw abortError(); }

/**
 * Finish asynchronous canvas encoding before handing bytes to Tesseract.
 * Its canvas loader otherwise dispatches after toBlob/FileReader completes,
 * even when the OCR worker was terminated while those callbacks were pending.
 */
export function encodeCanvasForOcr(canvas: Pick<HTMLCanvasElement, 'toBlob'>, signal: AbortSignal): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    let settled = false;
    const rejectOnce = (error: unknown) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', stop);
      reject(error);
    };
    const stop = () => rejectOnce(abortError());
    signal.addEventListener('abort', stop, { once: true });
    try {
      canvas.toBlob(blob => {
        if (settled) return;
        if (signal.aborted) { stop(); return; }
        if (!blob) { rejectOnce(new Error('이미지 영역을 읽기 좋은 형식으로 준비하지 못했어요. 다시 시도해 주세요.')); return; }
        // arrayBuffer cannot itself be cancelled; a late result is discarded.
        void blob.arrayBuffer().then(buffer => {
          if (settled) return;
          if (signal.aborted) { stop(); return; }
          settled = true;
          signal.removeEventListener('abort', stop);
          resolve(new Uint8Array(buffer));
        }, rejectOnce);
      }, 'image/png');
    } catch (error) { rejectOnce(error); }
  });
}

/** File content is decoded locally and never sent to a server. */
export async function prepareImage(file: File, signal: AbortSignal): Promise<PreparedImage> {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/bmp'].includes(file.type)) {
    throw new Error('PNG, JPG, WebP 또는 BMP 이미지를 선택해 주세요. PDF는 이미지로 변환한 뒤 열 수 있어요.');
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('이미지 크기가 20 MB를 넘어요. 크기를 줄여 다시 선택해 주세요.');
  if (file.size === 0) throw new Error('빈 파일이에요. 이미지 파일을 다시 선택해 주세요.');
  checkAbort(signal);
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('이 이미지 파일을 읽을 수 없어요. PNG나 JPG로 다시 저장해 주세요.'); }
  try {
    checkAbort(signal);
    if (bitmap.width * bitmap.height > 48_000_000) throw new Error('이미지 해상도가 너무 커요. 4,800만 픽셀 이하로 줄여 주세요.');
    const scale = Math.min(bitmap.width < 1700 ? 1.5 : 1, 2600 / bitmap.width, 8000 / bitmap.height, Math.sqrt(12_000_000 / (bitmap.width * bitmap.height)));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('이 브라우저에서 이미지 분석을 시작할 수 없어요. 최신 Chrome이나 Edge로 열어 주세요.');
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const data = context.getImageData(0, 0, width, height);
    const warnings: string[] = [];
    // Estimate the background from the perimeter, then normalize dark screenshots.
    let sum = 0; let count = 0;
    for (let y = 0; y < height; y += Math.max(1, Math.floor(height / 100))) {
      for (const x of [0, width - 1]) {
        const index = (y * width + x) * 4;
        sum += (data.data[index] + data.data[index + 1] + data.data[index + 2]) / 3;
        count++;
      }
    }
    const invert = sum / count < 110;
    for (let index = 0; index < data.data.length; index += 4) {
      let gray = (data.data[index] * 77 + data.data[index + 1] * 150 + data.data[index + 2] * 29) >> 8;
      if (invert) gray = 255 - gray;
      data.data[index] = data.data[index + 1] = data.data[index + 2] = gray;
    }
    const tableGrids = detectTableGrids(data);
    eraseTableRules(data, tableGrids);
    context.putImageData(data, 0, 0);
    if (scale < 1) warnings.push('기기 메모리를 보호하기 위해 큰 이미지를 축소했어요. 아주 작은 글자는 잘 안 읽힐 수 있어요.');
    if (invert) warnings.push('어두운 배경을 감지해 밝기를 반전하여 읽었어요.');
    checkAbort(signal);
    return { canvas, width, height, tableGrids, warnings };
  } finally { bitmap.close(); }
}

function shiftBox(box: Bbox, x: number, y: number, padding: number) {
  return { x0: Math.max(0, box.x0 + x - padding), x1: Math.max(0, box.x1 + x - padding), y0: Math.max(0, box.y0 + y - padding), y1: Math.max(0, box.y1 + y - padding) };
}

/** Normalize geometry into full-image coordinates and discard overlap duplicates. */
export function normalizePage(page: Page, region: ScanRegion, regionIndex: number, padding = 16): OCRLine[] {
  const lines: OCRLine[] = [];
  for (const block of page.blocks ?? []) for (const paragraph of block.paragraphs ?? []) for (const line of paragraph.lines ?? []) {
    const bbox = shiftBox(line.bbox, region.x, region.y, padding);
    const center = (bbox.y0 + bbox.y1) / 2;
    if (center < (region.acceptTop ?? region.y) || center >= (region.acceptBottom ?? region.y + region.height) || !line.text.trim()) continue;
    let cursor = 0;
    const words = (line.words ?? []).filter(word => word.text.trim()).map(word => {
      const position = line.text.indexOf(word.text, cursor);
      const separatorBefore: '' | ' ' | undefined = position < 0 ? undefined : position === cursor ? '' : ' ';
      if (position >= 0) cursor = position + word.text.length;
      return { text: word.text, bbox: shiftBox(word.bbox, region.x, region.y, padding), confidence: word.confidence, separatorBefore };
    });
    lines.push({
      id: `region-${regionIndex}-line-${lines.length}`,
      text: line.text.trim(), bbox, confidence: line.confidence,
      words,
    });
  }
  return lines;
}

/** Actual incremental OCR: pixel-derived lines and table cells publish as they finish. */
export async function recognizeIncrementally(
  image: PreparedImage,
  language: DocumentLanguage,
  signal: AbortSignal,
  onUpdate: (update: RecognitionUpdate) => void,
): Promise<DocumentModel> {
  checkAbort(signal);
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  checkAbort(signal);
  let worker: OCRWorker | null = null;
  let activeRegion = -1;
  let disposed = false;
  let lastModelStatus = '';
  const raster = image.canvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, image.width, image.height);
  const regions = planScanRegions(raster, image.tableGrids);
  if (regions.length === 0) return analyzeDocument([], { width: image.width, height: image.height });
  let rejectAbort: (error: Error) => void = () => {};
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  let rejectWorkerFailure: (error: Error) => void = () => {};
  const failed = new Promise<never>((_, reject) => { rejectWorkerFailure = reject; });
  const stop = () => {
    disposed = true;
    if (worker) void worker.terminate().catch(() => {});
    rejectAbort(abortError());
  };
  signal.addEventListener('abort', stop, { once: true });
  const bootStatuses: Record<string, string> = {
    'loading tesseract core': '문자 인식 엔진 준비 중',
    'initializing tesseract': '문자 인식 엔진 초기화 중',
    'loading language traineddata': '한글·영문 언어 데이터 준비 중',
    'initializing api': '문서 언어 설정 중',
    'loading tesseract core complete': '문자 인식 엔진 준비 완료',
  };
  let startupTimeout: ReturnType<typeof setTimeout> | undefined;
  try {
    onUpdate({ stage: '문자 인식 엔진 준비 중', progress: 0.04, message: `이미지의 글줄과 표 셀을 ${regions.length}개 영역으로 나누어 읽어요.` });
    const root = new URL('/ocr/', window.location.origin).href;
    const startup = createWorker(language, OEM.LSTM_ONLY, {
      workerPath: `${root}worker.min.js`, corePath: `${root}core`, langPath: `${root}lang`,
      workerBlobURL: false, cachePath: 'pixelmark-v1',
      logger: event => {
        if (disposed || signal.aborted) return;
        if (activeRegion < 0) {
          const stage = bootStatuses[event.status] ?? '문자 인식 엔진 준비 중';
          const message = stage !== lastModelStatus ? stage : undefined;
          lastModelStatus = stage;
          onUpdate({ stage, progress: 0.04 + event.progress * 0.14, message });
        } else if (event.status === 'recognizing text') {
          onUpdate({ stage: `${activeRegion + 1} / ${regions.length} 영역의 글자를 읽는 중`, progress: 0.2 + 0.75 * ((activeRegion + event.progress) / regions.length) });
        }
      },
      errorHandler: error => {
        if (disposed || signal.aborted) return;
        const detail = error instanceof Error ? error.message : String(error);
        rejectWorkerFailure(new Error(`인식 엔진을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요. (${detail.slice(0, 160)})`));
      },
    });
    // A late worker is disposed even if the user cancels while assets are loading.
    void startup.then(value => { if (disposed) void value.terminate().catch(() => {}); }).catch(() => {});
    const startupLimit = new Promise<never>((_, reject) => {
      startupTimeout = setTimeout(() => reject(new Error('인식 엔진을 준비하는 시간이 길어졌어요. 인터넷 연결을 확인하고 다시 시도해 주세요.')), 90_000);
    });
    worker = await Promise.race([startup, aborted, failed, startupLimit]);
    checkAbort(signal);
    await Promise.race([worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: '1', user_defined_dpi: '200' }), aborted, failed, startupLimit]);
    clearTimeout(startupTimeout);
    const allLines: OCRLine[] = [];
    let result = analyzeDocument([], { width: image.width, height: image.height, tableGrids: image.tableGrids });
    let previousMode = PSM.SPARSE_TEXT;
    for (let index = 0; index < regions.length; index++) {
      checkAbort(signal);
      activeRegion = index;
      const region = regions[index];
      const mode = region.kind === 'line' || region.singleLine ? PSM.SINGLE_LINE : region.kind === 'cell' ? PSM.SINGLE_BLOCK : PSM.SPARSE_TEXT;
      const padding = 16;
      const crop = document.createElement('canvas');
      crop.width = region.width + padding * 2;
      crop.height = region.height + padding * 2;
      const context = crop.getContext('2d')!;
      context.fillStyle = '#ffffff'; context.fillRect(0, 0, crop.width, crop.height);
      context.drawImage(image.canvas, region.x, region.y, region.width, region.height, padding, padding, region.width, region.height);
      onUpdate({ stage: `${index + 1} / ${regions.length} 영역의 글자를 읽는 중`, progress: 0.2 + 0.75 * index / regions.length });
      let recognitionTimeout: ReturnType<typeof setTimeout> | undefined;
      let page: Page;
      try {
        const limit = new Promise<never>((_, reject) => {
          recognitionTimeout = setTimeout(() => reject(new Error('한 영역의 인식 시간이 너무 길어졌어요. 이미지를 작게 나누어 다시 시도해 주세요.')), 60_000);
        });
        checkAbort(signal);
        if (mode !== previousMode) {
          await Promise.race([worker.setParameters({ tessedit_pageseg_mode: mode }), aborted, failed, limit]);
          previousMode = mode;
        }
        const bytes = await Promise.race([encodeCanvasForOcr(crop, signal), aborted, failed, limit]);
        // Tesseract 7's browser loadImage accepts Uint8Array directly, although
        // its ImageLike declaration omits that supported runtime input.
        const encodedInput = bytes as unknown as Parameters<OCRWorker['recognize']>[0];
        checkAbort(signal);
        const response = await Promise.race([worker.recognize(encodedInput, {}, { blocks: true, text: true }), aborted, failed, limit]);
        page = response.data;
      } finally { clearTimeout(recognitionTimeout); crop.width = 1; crop.height = 1; }
      checkAbort(signal);
      allLines.push(...normalizePage(page, region, index, padding));
      result = analyzeDocument(allLines, { width: image.width, height: image.height, tableGrids: image.tableGrids });
      onUpdate({
        stage: `${index + 1} / ${regions.length} 영역을 문서에 반영했어요`, progress: 0.2 + 0.75 * ((index + 1) / regions.length),
        message: `${index + 1}번째 영역 완료: 누적 ${allLines.length}줄 인식`, document: result, lines: [...allLines],
      });
      // Yield to painting. This is not a simulated typewriter or artificial delay.
      if (document.visibilityState !== 'hidden') {
        let frame = 0;
        try { await Promise.race([new Promise<void>(resolve => { frame = requestAnimationFrame(() => resolve()); }), aborted, failed]); }
        finally { cancelAnimationFrame(frame); }
      }
    }
    return result;
  } finally {
    disposed = true;
    clearTimeout(startupTimeout);
    signal.removeEventListener('abort', stop);
    if (worker) await worker.terminate().catch(() => {});
  }
}
