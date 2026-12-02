import { createRequire } from 'node:module';
import { cp, mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Reproducible same-origin assets: all versions are pinned by package-lock.json.
// OCR never needs a third-party CDN or an image upload endpoint at runtime.
const require = createRequire(import.meta.url);
const destination = path.resolve('public/ocr');
await mkdir(path.join(destination, 'core'), { recursive: true });
await mkdir(path.join(destination, 'lang'), { recursive: true });
const tesseractRoot = path.dirname(require.resolve('tesseract.js/package.json'));
const coreRoot = path.dirname(require.resolve('tesseract.js-core/package.json'));
await cp(path.join(tesseractRoot, 'dist/worker.min.js'), path.join(destination, 'worker.min.js'));
for (const filename of await readdir(coreRoot)) {
  // OEM.LSTM_ONLY selects one of the scalar, SIMD or relaxed-SIMD LSTM cores.
  if (/^tesseract-core.*-lstm\.wasm(?:\.js)?$/.test(filename)) {
    await cp(path.join(coreRoot, filename), path.join(destination, 'core', filename));
  }
}
for (const language of ['eng', 'kor']) {
  const root = path.dirname(require.resolve(`@tesseract.js-data/${language}/package.json`));
  await cp(path.join(root, `4.0.0_best_int/${language}.traineddata.gz`), path.join(destination, 'lang', `${language}.traineddata.gz`));
}
await cp(path.join(tesseractRoot, 'LICENSE.md'), path.join(destination, 'TESSERACT_JS_LICENSE.txt'));
await cp(path.join(coreRoot, 'LICENSE'), path.join(destination, 'TESSERACT_CORE_LICENSE.txt'));
await writeFile(path.join(destination, 'manifest.json'), JSON.stringify({
  tesseract: require('tesseract.js/package.json').version,
  core: require('tesseract.js-core/package.json').version,
  languages: ['eng', 'kor'],
  models: '4.0.0_best_int',
  modelPackageVersion: '1.0.0',
}, null, 2));
console.log('Prepared local OCR worker, WASM cores and Korean/English models.');
