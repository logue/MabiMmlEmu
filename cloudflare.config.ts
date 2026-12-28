import { bindings, defineConfig } from 'cf/config';

// 音源は別のWorkerがassets.logue.devで配信する
export default defineConfig({
  worker: {
    name: 'mabinogi',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-12-28',
    domains: ['mabinogi.logue.dev'],
    assets: {
      // 書庫は、同梱のファイルよりR2を優先する
      runWorkerFirst: ['/files/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      BUCKET: bindings.r2({ name: 'logue-dev-assets' }),
    },
  },
});
