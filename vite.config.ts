import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2023', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
  worker: { format: 'es' },
  // Listed up front: a dependency found late makes the dev server drop the page that is loading.
  optimizeDeps: {
    include: ['three/webgpu', 'three/tsl', 'three/addons/libs/meshopt_decoder.module.js', 'three/addons/lights/RectAreaLightTexturesLib.js', 'three/addons/math/Halton.js'],
  },
  test: { testTimeout: 30_000 },
});
