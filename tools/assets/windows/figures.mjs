/**
 * Draws the figurative neon signs as lines of bent glass.
 *   node tools/assets/windows/figures.mjs <folder with phylo/svg/ and script/>
 * src/engine/materials/signage/neonLines.ts
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { bands, motifs, words } from './motifs.mjs';
import { things } from './things.mjs';
import { thinOut } from './trace.mjs';

const raw = resolve(process.argv[2]);
const turnAt = (a, b, c) => {
  const [p, q] = [Math.atan2(b[1] - a[1], b[0] - a[0]), Math.atan2(c[1] - b[1], c[0] - b[0])];
  return Math.abs(Math.atan2(Math.sin(q - p), Math.cos(q - p)));
};
/** Control points, a corner given twice. */
const packed = (line) => {
  const p = line.filter((v, i) => !i || Math.hypot(v[0] - line[i - 1][0], v[1] - line[i - 1][1]) > 0.5);
  const cuts = [0, ...p.map((_, i) => i).filter((i) => i && i < p.length - 1 && turnAt(p[i - 1], p[i], p[i + 1]) > 0.6), p.length - 1];
  return cuts.slice(1).flatMap((to, i) => thinOut(p.slice(cuts[i], to + 1), 1.1)).flat();
};
const { names, others } = words(join(raw, 'script'));
const sets = { figure: { ...motifs(join(raw, 'phylo/svg')), ...things() }, name: names, word: others, band: bands() };
const rows = Object.entries(sets).flatMap(([kind, set]) =>
  Object.entries(set).map(([name, { steps = 1, groups }]) => {
    const all = groups.flatMap((g) => g.lines).flat();
    const box = [0, 1].map((k) => Math.floor(Math.min(...all.map((p) => p[k])))).concat([0, 1].map((k) => Math.ceil(Math.max(...all.map((p) => p[k])))));
    const parts = groups.map(({ colour, on, lines }) => `{ ${colour ? `color: 0x${colour}, ` : ''}on: ${on ? on.reduce((s, i) => s | (1 << i), 0) : 15}, lines: ${JSON.stringify(lines.map(packed))} }`);
    return `  ${name}: { kind: '${kind}', box: [${box.join(', ')}], steps: ${steps}, groups: [${parts.join(', ')}] },`;
  }),
);
writeFileSync(
  join(import.meta.dirname, '../../../src/engine/materials/signage/neonLines.ts'),
  `/**
 * Written by tools/assets/windows/figures.mjs: tubes of each figure as control points x, y of a spline on a square of 1000 units, y up; a
 * corner is there twice. Bit n of \`on\`: the group is lit in step n of the cycle.
 */
export interface NeonDrawing {
  kind: 'figure' | 'name' | 'word' | 'band';
  box: readonly [number, number, number, number];
  steps: number;
  groups: readonly { color?: number; on: number; lines: readonly (readonly number[])[] }[];
}
const art = <T extends Record<string, NeonDrawing>>(all: T): T => all;
export const NEON_ART = art({
${rows.join('\n')}
});
`,
);
