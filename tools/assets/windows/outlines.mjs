/**
 * Cuts the capitals and figures of sign makers' typefaces out as meshes: letters of sheet steel, plastic and paint.
 *   node tools/assets/windows/outlines.mjs <font folder>
 * src/scene/architecture/parts/common/typefaces.ts
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Earcut } from 'three/src/extras/Earcut.js';
import { flatten, openFont } from './ttf.mjs';

const root = resolve(import.meta.dirname, '../../..');
const fonts = resolve(process.argv[2]);
/** File, and how far a chord may leave its curve, in 1/1000 of a capital's height. */
const FACES = { poster: ['Anton-Regular.ttf', 5], plain: ['BarlowCondensed-Bold.ttf', 5], deco: ['Righteous-Regular.ttf', 2] };
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&.'-:"];

const area = (c) => c.reduce((s, [x, y], i) => s + x * c[(i + 1) % c.length][1] - y * c[(i + 1) % c.length][0], 0) / 2;
const inside = ([x, y], c) => c.reduce((odd, [ax, ay], i) => {
  const [bx, by] = c[(i + 1) % c.length];
  return ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay) ? !odd : odd;
}, false);

const faces = Object.entries(FACES).map(([name, [file, slack]]) => {
  const font = openFont(join(fonts, file));
  const k = 1000 / Math.max(...font.outline(font.glyphOf(72)).flat().map((p) => p[1]));
  const letters = LETTERS.map((ch) => {
    const g = font.glyphOf(ch.codePointAt(0));
    const contours = font.outline(g).map((c) => flatten(c, k, slack)).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    const solid = contours.filter((c) => area(c) < 0);
    const ordered = solid.flatMap((s) => [s, ...contours.filter((c) => area(c) > 0 && inside(c[0], s))]);
    const triangles = [];
    let from = 0;
    for (const s of solid) {
      const holes = ordered.filter((c) => area(c) > 0 && inside(c[0], s));
      const points = [s, ...holes].flat();
      const starts = holes.map((_, i) => [s, ...holes].slice(0, i + 1).flat().length);
      const cut = Earcut.triangulate(points.flat(), starts);
      for (let i = 0; i < cut.length; i += 3) {
        const [a, b, c] = cut.slice(i, i + 3);
        const turn = area([points[a], points[b], points[c]]);
        triangles.push(...(turn > 0 ? [a, b, c] : [a, c, b]).map((v) => v + from));
      }
      from += points.length;
    }
    return `    ${JSON.stringify(ch)}: [${Math.round(font.advance(g) * k)}, ${JSON.stringify(ordered.map((c) => c.flat()))}, ${JSON.stringify(triangles)}],`;
  });
  return `  ${name}: {\n${letters.join('\n')}\n  },`;
});
writeFileSync(
  join(root, 'src/scene/architecture/parts/common/typefaces.ts'),
  `/** Width, outlines and triangles of a letter, in 1/1000 of the height of a capital. Outlines are x, y pairs: clockwise round the letter, the other way round its holes. */
export type Cut = readonly [width: number, outlines: readonly (readonly number[])[], triangles: readonly number[]];

/** Written by tools/assets/windows/outlines.mjs from Anton, Barlow Condensed and Righteous (OFL). */
export const TYPEFACES = {
${faces.join('\n')}
} as const satisfies Record<string, Record<string, Cut>>;
`,
);
