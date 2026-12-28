import { defineConfig } from 'cf/config';

// 静的サイトのみ（音源は別のWorkerがassets.logue.devで配信する）
export default defineConfig({
  worker: {
    name: 'mabinogi',
    compatibilityDate: '2026-12-28',
    domains: ['mabinogi.logue.dev'],
  },
});
