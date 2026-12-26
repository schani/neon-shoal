import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { expect, it } from 'vitest';

/** ui → game → scene → engine. Each layer sees only the next one down; `model` is the shared vocabulary, and main.ts puts them together. */
const ALLOWED: Record<string, readonly string[]> = {
  model: [],
  engine: ['model'],
  scene: ['engine', 'model'],
  game: ['scene', 'model'],
  ui: ['game', 'model'],
  'main.ts': ['ui', 'game', 'scene', 'engine', 'model'],
};
/** What a file names in `from '…'`, `import '…'`, `import('…')` and `new URL('…')`. */
const NAMED = /\b(?:from|import|import\(|new URL\()\s*['"`](\.[^'"`]+)/g;
const src = resolve(import.meta.dirname, '../src');

it('no layer reaches past its neighbour', () => {
  const bad: string[] = [];
  for (const f of readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))) {
    const layer = f.split('/')[0]!;
    for (const [, spec] of readFileSync(join(src, f), 'utf8').matchAll(NAMED)) {
      const target = relative(src, resolve(src, dirname(f), spec!)).split('/')[0]!;
      if (target !== layer && !ALLOWED[layer]?.includes(target)) bad.push(`${f} → ${spec}`);
    }
  }
  expect(bad).toEqual([]);
});
