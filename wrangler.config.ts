import { defineWranglerConfig } from 'wrangler/experimental-config';

// cfがWorkerのビルドに使う設定（公開の設定はcloudflare.config.ts）
export default defineWranglerConfig({
  assetsDirectory: './dist',
  types: { generate: false },
});
