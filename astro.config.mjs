import { defineConfig } from 'astro/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  outDir: './dist',
  vite: {
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
        '~': fileURLToPath(new URL('./node_modules', import.meta.url)),
        buffer: 'rollup-plugin-node-polyfills/polyfills/buffer-es6',
        url: 'rollup-plugin-node-polyfills/polyfills/url',
      },
    },
    server: {
      fs: {
        allow: ['..'],
      },
    },
    optimizeDeps: {
      esbuildOptions: {
        define: {
          global: 'globalThis',
        },
      },
    },
  },
});
