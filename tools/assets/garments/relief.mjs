// node relief.mjs <raw people> <cache> <out> [m,f]   Folds of coats of thin soft cloth as a picture over the chart of raincoats, in the form `crease` in ../people/folds.mjs returns:
// <out>/folds_<sex>/folds_<sex>.bin, four squares of FOLDS² 32 bit numbers one after the other: how far the cloth stands off in metres, how it leans along the chart
// to the right and up, and how light it is, 1 on the flat. Beside it a picture: leans in red and green, 1.2 at the ends, and height in blue, 0.03 metres at the ends.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FOLDS, NECK } from '../people/folds.mjs';
import { INDEX } from '../people/rig.mjs';
import { smooth } from '../people/pix.mjs';
import { matrices, posed } from './body.mjs';
import { raincoat } from './coats.mjs';
import { drape, figure, unposed, worn } from './drape.mjs';
import { chart, finish } from './finish.mjs';
import { dot, unit } from './parts.mjs';
import { normals } from './view.mjs';

const [HALF, WIDE, EDGE] = [FOLDS / 2, (FOLDS / 32) * 15, FOLDS / 64];
const texel = ([u, v], arm) => (arm ? [(u / 0.48) * WIDE + EDGE + HALF - 0.5, ((v * 2.2 - 0.16) / 0.88) * FOLDS - 0.5] : [(u / 0.96) * WIDE + EDGE - 0.5, ((v * 2.2 - 0.3) / 1.55) * FOLDS - 0.5]);
/** Metres between points at last, and up to where a fold is a fold and not the shape of a coat. */
const [STEP, WIDEST] = [0.009, 0.045];
const COARSE = Math.round((4 * WIDEST ** 2) / STEP ** 2);

/** Smooth noise within 0..1. */
const noise = (x, y) => {
  const at = (i, j) => {
    const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
};
/** Thin cloth with too much of it: sleeves pushed up, the rest crumpled here and there. */
const thin = (cut) => (sewn) => ({
  bend: 1.6e-6, weight: 0.12, stretch: 500, gather: (a, b) => {
    const [[u1, v1], [u2, v2]] = [sewn.flat[a], sewn.flat[b]];
    const [s, v] = [(Math.abs(u1) + Math.abs(u2)) / 2, (v1 + v2) / 2];
    const { arm, wrist } = cut.arm;
    const l = Math.hypot(wrist[0] - arm[0], wrist[1] - arm[1]);
    const along = ((Math.abs(u2) - Math.abs(u1)) * (wrist[0] - arm[0]) + (v2 - v1) * (wrist[1] - arm[1])) / l / (Math.hypot(u2 - u1, v2 - v1) || 1);
    const sleeve = cut.sleeve(s, v);
    return 1 + sleeve * 0.11 * along ** 2 + (1 - sleeve) * 0.05 * smooth(0.45, 0.8, noise(u1 * 7 + 40, v1 * 7)) + 0.012;
  },
});

const [raw, cache, out, list = 'm,f'] = process.argv.slice(2);
for (const sex of list.split(',')) {
  const hood = 'none';
  const b = await figure(raw, cache, sex);
  const cut = raincoat(b.m, { hem: 0.42, chest: b.m.arm[0] + 0.14, hood: false });
  const kept = `${cache}/folds-${sex}.json`;
  if (!existsSync(kept)) {
    const got = drape(cut, b, { hood, levels: [[0.028, 10], [0.016, 12], [STEP, 18]], cloth: thin(cut), on: (what, cloth, inside) => console.log('folds', sex, what, cloth.count, JSON.stringify(cloth.state()), 'inside', inside) });
    const { flat, piece, of, tris, count } = got.sewn;
    writeFileSync(kept, JSON.stringify({ x: Array.from(got.x), sewn: { flat, piece, of, tris, count } }));
  }
  const { x: at, sewn } = JSON.parse(readFileSync(kept));
  const stand = matrices(b.bind, b.moves.stand);
  const { fine } = finish(cut, { sewn, x: at, hood, stand }, b, 8000);
  const { pos, nrm, tris } = fine;
  const n = pos.length / 3;
  const near = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) near[tris[i + k]].add(tris[i + ((k + 1) % 3)]).add(tris[i + ((k + 2) % 3)]);
  // Borders only follow borders, or sleeves would shrink out of themselves.
  const uses = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const [p, q] = [tris[i + k], tris[i + ((k + 1) % 3)]];
    const key = Math.min(p, q) * n + Math.max(p, q);
    uses.set(key, (uses.get(key) ?? 0) + 1);
  }
  const rim = new Map();
  for (const [key, c] of uses) if (c === 1) for (const [p, q] of [[Math.floor(key / n), key % n], [key % n, Math.floor(key / n)]]) (rim.get(p) ?? rim.set(p, []).get(p)).push(q);
  const even = (from, size) => {
    let p = Float64Array.from(from);
    for (let s = 0; s < COARSE; s++) {
      const q = p.slice();
      near.forEach((all, v) => {
        const l = rim.get(v) ?? all;
        const count = l.length ?? l.size;
        if (count) for (let k = 0; k < size; k++) {
          let sum = 0;
          for (const o of l) sum += p[o * size + k];
          q[v * size + k] += (sum / count - p[v * size + k]) * 0.5;
        }
      });
      p = q;
    }
    return p;
  };
  const plain = even(pos, 3);
  const face = normals(plain, tris);
  const three = (a, v) => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];
  const high = Float64Array.from({ length: n }, (_, v) => dot(three(pos, v).map((c, k) => c - plain[v * 3 + k]), three(face, v)));
  const slow = even(high, 1);
  const dressed = { ...b.clothed, pos: posed(b.clothed.pos, b.clothed.bone, b.clothed.weight, stand) };
  const pit = posed(b.bind[INDEX.get('L_UpperArm')].slice(0, 3), [INDEX.get('L_Clavicle'), 0, 0, 0], [1, 0, 0, 0], stand)[1] - 0.11;
  const rest = unposed(pos, nrm, worn(pos, tris, dressed, fine.arm, false, pit), stand).pos;
  const place = chart(cut, b.bind[0][2]);

  const [height, x, y, light, seen] = Array.from({ length: 5 }, () => new Float32Array(FOLDS * FOLDS));
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const arm = t.reduce((s, v) => s + fine.arm[v], 0) > 1.5;
    if (arm && rest[t[0] * 3] < 0) continue;
    const uv = t.map((v) => place(three(rest, v), arm));
    const turn = arm ? 0.48 : 0.96;
    if (Math.max(...uv.map((q) => q[0])) - Math.min(...uv.map((q) => q[0])) > turn / 2) for (const q of uv) if (q[0] < turn / 2) q[0] += turn;
    const p = t.map((v) => three(plain, v));
    const [e, f] = [1, 2].map((k) => p[k].map((v, a) => v - p[0][a]));
    const [[u1, v1], [u2, v2]] = [1, 2].map((k) => uv[k].map((v, a) => v - uv[0][a]));
    const flip = Math.sign(u1 * v2 - u2 * v1) || 1;
    const right = unit(e.map((v, a) => (v * v2 - f[a] * v1) * flip));
    const up = unit(e.map((v, a) => (f[a] * u1 - v * u2) * flip));
    const [a, c, d] = uv.map((q) => texel(q, arm));
    const area = (c[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (c[1] - a[1]);
    if (!area) continue;
    const first = (arm ? HALF : 0) + EDGE;
    for (let j = Math.max(0, Math.floor(Math.min(a[1], c[1], d[1]))); j <= Math.min(FOLDS - 1, Math.max(a[1], c[1], d[1]) + 1); j++) for (let k = Math.floor(Math.min(a[0], c[0], d[0])); k <= Math.max(a[0], c[0], d[0]) + 1; k++) {
      const v = ((k - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (j - a[1])) / area;
      const w = ((c[0] - a[0]) * (j - a[1]) - (k - a[0]) * (c[1] - a[1])) / area;
      if (Math.min(v, w, 1 - v - w) < -0.02) continue;
      const mixed = (from) => [0, 1, 2].map((q) => from[t[0] * 3 + q] * (1 - v - w) + from[t[1] * 3 + q] * v + from[t[2] * 3 + q] * w);
      const [own, flat] = [unit(mixed(nrm)), unit(mixed(face))];
      const ahead = Math.max(0.3, dot(own, flat));
      const o = j * FOLDS + first + ((((k - first) % WIDE) + WIDE) % WIDE);
      const h = [0, 1, 2].reduce((s, q) => s + (high[t[q]] - slow[t[q]]) * [1 - v - w, v, w][q], 0);
      const lean = [right, up].map((q) => Math.max(-1.1, Math.min(1.1, dot(own, q) / ahead - dot(flat, q))));
      [height[o], x[o], y[o], seen[o]] = [h, ...lean, 1];
    }
  }
  // Where the coat ends it goes on as it was; over the neck and past the cuffs it is flat.
  for (const first of [0, HALF]) for (let k = first + EDGE; k < first + EDGE + WIDE; k++) {
    let last = -1;
    for (let j = FOLDS - 1; j >= 0; j--) {
      const o = j * FOLDS + k;
      if (seen[o]) last = o;
      else if (last >= 0 && !first) for (const map of [height, x, y]) map[o] = map[last] * (map === y ? 0.5 : 1);
    }
  }
  for (let o = 0; o < height.length; o++) {
    const metres = ((Math.floor(o / FOLDS) + 0.5) / FOLDS) * 1.55 + 0.3;
    if (o % FOLDS < HALF) for (const map of [height, x, y]) map[o] *= smooth(NECK + 0.02, NECK - 0.05, metres);
    light[o] = Math.max(0.5, Math.min(1.35, 1 + height[o] * 22));
  }
  for (const map of [height, x, y, light]) for (const first of [0, HALF]) for (let j = 0; j < FOLDS; j++) for (let k = 0; k < EDGE; k++) {
    map[j * FOLDS + first + k] = map[j * FOLDS + first + k + WIDE];
    map[j * FOLDS + first + EDGE + WIDE + k] = map[j * FOLDS + first + EDGE + k];
  }
  const name = `folds_${sex}`;
  mkdirSync(`${out}/${name}`, { recursive: true });
  writeFileSync(`${out}/${name}/${name}.bin`, Buffer.concat([height, x, y, light].map((m) => Buffer.from(m.buffer))));
  const px = Buffer.alloc(FOLDS * FOLDS * 3);
  for (let j = 0; j < FOLDS; j++) for (let k = 0; k < FOLDS; k++) {
    const [o, q] = [j * FOLDS + k, ((FOLDS - 1 - j) * FOLDS + k) * 3];
    [x[o] / 2.4 + 0.5, y[o] / 2.4 + 0.5, height[o] / 0.06 + 0.5].forEach((v, c) => (px[q + c] = Math.max(0, Math.min(255, Math.round(v * 255)))));
  }
  writeFileSync(`${out}/${name}/${name}.ppm`, Buffer.concat([Buffer.from(`P6\n${FOLDS} ${FOLDS}\n255\n`), px]));
  const all = [...height].sort((p, q) => p - q);
  console.log(name, 'covered', (seen.reduce((s, v) => s + v, 0) / (WIDE * 2 * FOLDS)).toFixed(2), 'metres', all[Math.floor(all.length * 0.02)].toFixed(4), all[Math.floor(all.length * 0.98)].toFixed(4));
}
