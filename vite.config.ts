import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2023', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  test: { testTimeout: 30_000 },
});
