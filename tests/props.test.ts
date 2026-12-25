import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/engine/props/catalog';
import library from '../src/engine/props/library.json';

const ROOT = join(import.meta.dirname, '../public/assets/props');
const size = (file: string): number => statSync(join(ROOT, file)).size;
type Level = readonly [vertices: number, indices: number, error: number, vertexBytes: number, indexBytes: number];
const models = Object.entries(library.models as unknown as Record<string, { hash: string; solid?: Level[]; cut?: Level[] }>);

describe('prop library', () => {
  it('has a model for every name in the catalogue', () => {
    expect(models.map(([n]) => n).sort()).toEqual(Object.keys(CATALOG).sort());
  });

  it('has no model that nobody names', () => {
    const src = join(import.meta.dirname, '../src');
    const named = new Set(readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !f.endsWith('props/catalog.ts')).flatMap((f) => readFileSync(join(src, f), 'utf8').match(/(?<=')\w+(?=')/g) ?? []));
    expect(Object.keys(CATALOG).filter((n) => !named.has(n))).toEqual([]);
  });

  it('gets coarser from level to level', () => {
    for (const [name, m] of models)
      for (const levels of [m.solid ?? [], m.cut ?? []])
        levels.slice(1).forEach((l, i) => {
          expect(l[1], name).toBeLessThan(levels[i]![1]);
          if (l[1]) expect(l[2], name).toBeGreaterThanOrEqual(levels[i]![2]);
        });
  });

  it('has all its files, 60 MB at most', () => {
    let total = 0;
    for (const [name, m] of models) {
      const finer = [m.solid, m.cut].some((l) => (l?.length ?? 0) > 1);
      total += size(`m/${name}.${m.hash}.bin`) + (finer ? size(`m/${name}.${m.hash}.fine.bin`) : 0);
    }
    for (const l of [...library.solid, ...library.cut]) for (const k of ['c', 'n', 'm']) for (const s of ['', '.s']) total += size(`t/${l.key}.${k}${s}.avif`);
    expect(total).toBeLessThan(60e6);
  });
});
