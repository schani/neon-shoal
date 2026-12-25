/**
 * Cuts the capitals and figures of sign makers' typefaces out as meshes: letters of sheet steel, plastic and paint.
 *   node tools/assets/windows/outlines.mjs <font folder>
 * src/scene/architecture/parts/common/typefaces.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Earcut } from 'three/src/extras/Earcut.js';

const root = resolve(import.meta.dirname, '../../..');
const fonts = resolve(process.argv[2]);
/** File, and how far a chord may leave its curve, in 1/1000 of a capital's height. */
const FACES = { poster: ['Anton-Regular.ttf', 5], plain: ['BarlowCondensed-Bold.ttf', 5], deco: ['Righteous-Regular.ttf', 2] };
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&.'-:"];

/** Glyphs of a TrueType font as contours of points on and off the curve. */
function open(file) {
  const b = readFileSync(file);
  const tables = Object.fromEntries(Array.from({ length: b.readUInt16BE(4) }, (_, i) => [b.toString('latin1', 12 + i * 16, 16 + i * 16), b.readUInt32BE(20 + i * 16)]));
  const long = b.readInt16BE(tables.head + 50);
  const at = (g) => tables.glyf + (long ? b.readUInt32BE(tables.loca + g * 4) : b.readUInt16BE(tables.loca + g * 2) * 2);
  const cmap = Array.from({ length: b.readUInt16BE(tables.cmap + 2) }, (_, i) => tables.cmap + b.readUInt32BE(tables.cmap + 8 + i * 8)).find((t) => b.readUInt16BE(t) === 4);
  const segments = b.readUInt16BE(cmap + 6);
  const glyphOf = (code) => {
    for (let o = cmap + 14; ; o += 2) {
      if (b.readUInt16BE(o) < code) continue;
      const start = b.readUInt16BE(o + segments + 2);
      const range = o + 3 * segments + 2;
      const offset = b.readUInt16BE(range);
      if (code < start) return 0;
      return offset ? b.readUInt16BE(range + offset + 2 * (code - start)) : (code + b.readUInt16BE(o + 2 * segments + 2)) & 0xffff;
    }
  };
  const metrics = b.readUInt16BE(tables.hhea + 34);
  const advance = (g) => b.readUInt16BE(tables.hmtx + 4 * Math.min(g, metrics - 1));
  const outline = (g) => {
    let o = at(g);
    if (at(g + 1) === o) return [];
    const count = b.readInt16BE(o);
    o += 10;
    if (count < 0) {
      const parts = [];
      for (let more = true; more; ) {
        const [flags, part] = [b.readUInt16BE(o), b.readUInt16BE(o + 2)];
        if (!(flags & 2) || flags & 0xc8) throw new Error(`${file}: part of glyph ${g} is scaled`);
        const [dx, dy] = flags & 1 ? [b.readInt16BE(o + 4), b.readInt16BE(o + 6)] : [b.readInt8(o + 4), b.readInt8(o + 5)];
        o += flags & 1 ? 8 : 6;
        parts.push(...outline(part).map((c) => c.map(([x, y, on]) => [x + dx, y + dy, on])));
        more = flags & 32;
      }
      return parts;
    }
    const ends = Array.from({ length: count }, (_, i) => b.readUInt16BE(o + i * 2));
    o += count * 2;
    o += 2 + b.readUInt16BE(o);
    const total = ends.at(-1) + 1;
    const flags = [];
    while (flags.length < total) {
      const f = b[o++];
      flags.push(f, ...Array(f & 8 ? b[o++] : 0).fill(f));
    }
    const read = (short, same) => {
      let v = 0;
      return flags.map((f) => {
        if (f & short) v += f & same ? b[o++] : -b[o++];
        else if (!(f & same)) (v += b.readInt16BE(o)), (o += 2);
        return v;
      });
    };
    const xs = read(2, 16);
    const ys = read(4, 32);
    return ends.map((end, i) => flags.slice(i ? ends[i - 1] + 1 : 0, end + 1).map((f, j) => [xs[(i ? ends[i - 1] + 1 : 0) + j], ys[(i ? ends[i - 1] + 1 : 0) + j], f & 1]));
  };
  return { glyphOf, advance, outline };
}

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 1];
/** Chords of a contour of quadratic curves. */
function flatten(contour, k, slack) {
  const full = contour.flatMap((p, i) => {
    const q = contour[(i + 1) % contour.length];
    return p[2] || q[2] ? [p] : [p, mid(p, q)];
  });
  const first = full.findIndex((p) => p[2]);
  const ring = [...full.slice(first), ...full.slice(0, first)].map(([x, y, on]) => [x * k, y * k, on]);
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const [a, c, b] = [ring[i], ring[(i + 1) % ring.length], ring[(i + 2) % ring.length]];
    if (!a[2]) continue;
    out.push([a[0], a[1]]);
    if (c[2]) continue;
    const n = Math.max(1, Math.ceil(Math.sqrt(Math.hypot(a[0] - 2 * c[0] + b[0], a[1] - 2 * c[1] + b[1]) / (4 * slack))));
    for (let j = 1; j < n; j++) {
      const t = j / n;
      out.push([0, 1].map((d) => (1 - t) ** 2 * a[d] + 2 * t * (1 - t) * c[d] + t * t * b[d]));
    }
  }
  // Points that lie on the line between their neighbours, or upon one another.
  let clean = out.map((p) => p.map(Math.round));
  for (let was = 0; was !== clean.length; ) {
    was = clean.length;
    clean = clean.filter((p, i) => {
      const [a, b] = [clean.at(i - 1), clean[(i + 1) % clean.length]];
      return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.6 * slack * Math.hypot(b[0] - a[0], b[1] - a[1]) || i % 2;
    });
  }
  return clean;
}
const area = (c) => c.reduce((s, [x, y], i) => s + x * c[(i + 1) % c.length][1] - y * c[(i + 1) % c.length][0], 0) / 2;
const inside = ([x, y], c) => c.reduce((odd, [ax, ay], i) => {
  const [bx, by] = c[(i + 1) % c.length];
  return ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay) ? !odd : odd;
}, false);

const faces = Object.entries(FACES).map(([name, [file, slack]]) => {
  const font = open(join(fonts, file));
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
