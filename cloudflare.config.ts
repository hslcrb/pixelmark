import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'pixelmark',
    compatibilityDate: '2026-12-02',
    workersDev: true,
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
    },
  },
});
