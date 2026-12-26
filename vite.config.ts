import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

/** Changes with the pictures and the way they are compressed, both of which browsers keep (src/engine/textures/pantry.ts). */
const version = (): string => {
  const hash = createHash('sha1');
  for (const folder of ['public/assets', 'src/engine/textures'].map((f) => join(import.meta.dirname, f)))
    for (const e of readdirSync(folder, { recursive: true, withFileTypes: true }).sort((a, b) => join(a.parentPath, a.name).localeCompare(join(b.parentPath, b.name))))
      if (e.isFile()) hash.update(e.name).update(readFileSync(join(e.parentPath, e.name)));
  return hash.digest('hex').slice(0, 12);
};

export default defineConfig(({ command }) => {
  if (command === 'build') process.env.VITE_ASSETS = version();
  return {
    base: './',
    build: { target: 'es2023', chunkSizeWarningLimit: 4000, assetsInlineLimit: 0 },
    // A worker takes along only what it uses of the engine.
    worker: { format: 'es', rolldownOptions: { treeshake: { moduleSideEffects: false } } },
    // Listed up front: a dependency found late makes the dev server drop the page that is loading.
    optimizeDeps: {
      include: ['three/webgpu', 'three/tsl', 'three/addons/libs/meshopt_decoder.module.js', 'three/addons/lights/RectAreaLightTexturesLib.js', 'three/addons/math/Halton.js'],
    },
    test: { testTimeout: 30_000 },
  };
});
