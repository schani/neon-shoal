// Folds that all raincoats share, as one picture over the chart of one, taken from clothes people were scanned in.
import { Region } from './bodies.mjs';
import { Bvh } from './bvh.mjs';
import { pixels } from './pix.mjs';
import { normalsOf, unit } from './shell.mjs';

/** Texels along an edge; the trunk has the left half, a sleeve the right, each with a margin that repeats what lies beyond its seam. */
export const FOLDS = 1024;
/** Metres up at which every neck is on the chart. */
export const NECK = 1.47;
const [HALF, WIDE, EDGE] = [FOLDS / 2, (FOLDS / 32) * 15, FOLDS / 64];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const three = (a, v) => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Texel of a place on the chart; material.ts reads it by the same rule. */
const texel = ([u, v], arm) => (arm ? [(u / 0.48) * WIDE + EDGE + HALF - 0.5, ((v * 2.2 - 0.16) / 0.88) * FOLDS - 0.5] : [(u / 0.96) * WIDE + EDGE - 0.5, ((v * 2.2 - 0.3) / 1.55) * FOLDS - 0.5]);

/** Looks from a coat straight in at the clothes under it: their normal there, folds and all, and how light they are. */
function scanned(body) {
  const tris = [];
  for (let i = 0; i < body.tris.length; i += 3) if (body.part[body.tris[i]] === 0 && [Region.upper, Region.lower].includes(body.region[body.tris[i]])) tris.push(body.tris[i], body.tris[i + 1], body.tris[i + 2]);
  const bvh = new Bvh(body.pos, tris);
  const [relief, colour] = [pixels(body.tex.body.normal, 2048), pixels(body.tex.body.color, 2048)];
  const pick = ({ size, data }, u, v) => {
    const [x, y] = [u * size - 0.5, v * size - 0.5];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const sum = [0, 0, 0];
    for (const [a, b, w] of [[0, 0, (1 - x + i) * (1 - y + j)], [1, 0, (x - i) * (1 - y + j)], [0, 1, (1 - x + i) * (y - j)], [1, 1, (x - i) * (y - j)]]) {
      const k = (Math.min(size - 1, Math.max(0, j + b)) * size + Math.min(size - 1, Math.max(0, i + a))) * 4;
      for (let c = 0; c < 3; c++) sum[c] += data[k + c] * w;
    }
    return sum;
  };
  return (p, n) => {
    const hits = bvh.cast(p.map((c, k) => c + n[k] * 0.03), n.map((c) => -c), 0.12);
    if (!hits.length) return null;
    const [, t, u, v] = hits.reduce((a, b) => (b[0] < a[0] ? b : a));
    const w = [1 - u - v, u, v];
    const c = [0, 1, 2].map((k) => tris[t * 3 + k]);
    const mix = (a, s) => Array.from({ length: s }, (_, k) => c.reduce((sum, q, i) => sum + a[q * s + k] * w[i], 0));
    const q = mix(body.uv, 2);
    const own = unit(mix(body.nrm, 3));
    if (dot(own, n) < 0.3) return null;
    const [e, f] = [1, 2].map((k) => [0, 1, 2].map((a) => body.pos[c[k] * 3 + a] - body.pos[c[0] * 3 + a]));
    const [[u1, v1], [u2, v2]] = [1, 2].map((k) => [0, 1].map((a) => body.uv[c[k] * 2 + a] - body.uv[c[0] * 2 + a]));
    const flip = Math.sign(u1 * v2 - u2 * v1) || 1;
    const right = unit(e.map((a, k) => (a * v2 - f[k] * v1) * flip));
    const down = unit(e.map((a, k) => (f[k] * u1 - a * u2) * flip));
    const r = pick(relief, ...q).map((a) => a / 127.5 - 1);
    const light = pick(colour, ...q);
    return { n: own.map((a, k) => a * Math.max(r[2], 0.2) + right[k] * r[0] - down[k] * r[1]), light: (light[0] + light[1] + light[2]) / 765 };
  };
}

/** Smooth noise within 0..1 that repeats after `round` steps of x. */
const noise = (x, y, round) => {
  const at = (i, j) => {
    const h = Math.sin(((i % round) + round) % round * 127.1 + j * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [step(0, 1, x - i), step(0, 1, y - j)];
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
};
/** Where the folds of a hood start from the temples, round the head from its front, and how far they lean on their way to the shoulder. */
const FALLS = [[0.95, 0.35], [1.65, 0.1], [2.5, -0.25], [-1.1, -0.3], [-1.85, 0.05], [-2.75, 0.2]];
/** How far a wet hood stands off, `a` round the head from its front and `y` metres up on the chart: soft folds down to the shoulder, gathers under the chin, creases across the nape, crumples all over. */
function hood(a, y) {
  const up = y - NECK;
  if (up < -0.16) return 0;
  let h = 0;
  for (const [from, lean] of FALLS) {
    const off = a - from - lean * (0.18 - up) * 3;
    const near = off - Math.round(off / (Math.PI * 2)) * Math.PI * 2;
    h += 0.016 * Math.exp(-((near / 0.15) ** 2)) * step(0.2, 0.04, up) * step(-0.15, -0.05, up);
  }
  const [x, z] = [a * 0.1, up + 0.005];
  const r = Math.hypot(x, z);
  h += 0.003 * Math.sin(Math.atan2(x, -z) * 9) * step(0, 0.02, r) * Math.exp(-((r / 0.06) ** 2)) * step(0.01, -0.01, z);
  h += 0.004 * Math.exp(-(((noise(a * 0.8 + 9, 3, 1e6) * 0.02 + up - 0.045) / 0.007) ** 2)) * step(2.1, 2.6, Math.abs(a));
  h += 0.003 * Math.exp(-(((noise(a * 0.9 + 5, 7, 1e6) * 0.025 + up - 0.085) / 0.006) ** 2)) * step(2, 2.7, Math.abs(a));
  const u = a / (Math.PI * 2);
  const bend = noise(u * 7, up * 9, 7);
  const ridge = (n) => (1 - Math.abs(n * 2 - 1)) ** 3;
  const [long, cross] = [ridge(noise(u * 26 + bend * 2.5, up * 6 + 3, 26)), ridge(noise(u * 9 + 4, up * 30 + bend * 3, 9))];
  h += (0.0036 * long * step(0.35, 0.6, noise(u * 8 + 2, up * 12, 8)) + 0.0022 * cross * step(0.5, 0.75, noise(u * 10 + 5, up * 10 + 6, 10))) * step(-0.1, 0.05, up) * step(0.34, 0.27, up);
  return h;
}

/** Smooths within one half of the picture, round its seam, where `mask` is set: three running means, which come close to a bell. */
function blurred(v, mask, first, [sx, sy]) {
  let [a, b] = [new Float32Array(WIDE * FOLDS), new Float32Array(WIDE * FOLDS)];
  for (let j = 0; j < FOLDS; j++)
    for (let i = 0; i < WIDE; i++) {
      const k = j * FOLDS + first + EDGE + i;
      [a[j * WIDE + i], b[j * WIDE + i]] = [v[k] * mask[k], mask[k]];
    }
  const mean = (from, s, count, step, lines, next, round) => {
    const to = new Float32Array(from.length);
    const r = Math.max(1, Math.round(s));
    for (let l = 0; l < lines; l++) {
      const at = (i) => (round ? from[l * next + ((i + count * 4) % count) * step] : i < 0 || i >= count ? 0 : from[l * next + i * step]);
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < count; i++) {
        to[l * next + i * step] = sum / (r * 2 + 1);
        sum += at(i + r + 1) - at(i - r);
      }
    }
    return to;
  };
  for (let pass = 0; pass < 3; pass++) {
    [a, b] = [a, b].map((c) => mean(c, sx, WIDE, 1, FOLDS, WIDE, true));
    [a, b] = [a, b].map((c) => mean(c, sy, FOLDS, WIDE, WIDE, 1, false));
  }
  const out = new Float32Array(FOLDS * FOLDS);
  for (let j = 0; j < FOLDS; j++) for (let i = 0; i < WIDE; i++) out[j * FOLDS + first + EDGE + i] = b[j * WIDE + i] > 1e-3 ? a[j * WIDE + i] / b[j * WIDE + i] : 0;
  return out;
}

/** Height whose slopes are `x` and `y`, for one half of the picture, at a quarter of its size: coarse to fine, a few sweeps each. */
function raised(x, y, first, [mx, my]) {
  const fine = FOLDS / 4;
  const [w, h] = [WIDE / 4, fine];
  const mean = (v, i, j) => {
    let s = 0;
    for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) s += v[(j * 4 + b) * FOLDS + first + EDGE + i * 4 + a];
    return s / 16;
  };
  const [sx, sy] = [x, y].map((v) => Float32Array.from({ length: w * h }, (_, k) => mean(v, k % w, Math.floor(k / w))));
  let height = null;
  for (let f = 8; f >= 1; f /= 2) {
    const [W, H] = [Math.ceil(w / f), h / f];
    const at = (v, i, j) => v[Math.min(h - 1, Math.round((j + 0.5) * f - 0.5)) * w + (Math.round((i + 0.5) * f - 0.5) % w)];
    const before = height;
    height = new Float32Array(W * H);
    if (before) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) height[j * W + i] = before.v[Math.min(before.H - 1, j >> 1) * before.W + Math.min(before.W - 1, i >> 1)];
    const [dx, dy] = [mx * 4 * f, my * 4 * f];
    for (let pass = 0; pass < 200; pass++)
      for (let j = 0; j < H; j++)
        for (let i = 0; i < W; i++) {
          const [l, r, u, d] = [(i + W - 1) % W, (i + 1) % W, Math.max(0, j - 1), Math.min(H - 1, j + 1)];
          const bend = ((at(sx, r, j) - at(sx, l, j)) / (2 * dx)) + ((at(sy, i, d) - at(sy, i, u)) / (2 * dy));
          height[j * W + i] = ((height[j * W + l] + height[j * W + r]) / dx ** 2 + (height[u * W + i] + height[d * W + i]) / dy ** 2 + bend) / (2 / dx ** 2 + 2 / dy ** 2 + 4);
        }
    height = { v: height, W, H };
  }
  return (px, py) => {
    const [a, b] = [(((px - first - EDGE + 0.5) / 4 - 0.5) % w + w) % w, Math.min(h - 1.001, Math.max(0, (py + 0.5) / 4 - 0.5))];
    const [i, j] = [Math.floor(a), Math.floor(b)];
    const g = (p, q) => height.v[(j + q) * w + ((i + p) % w)];
    return (g(0, 0) * (1 - a + i) + g(1, 0) * (a - i)) * (1 - b + j) + (g(0, 1) * (1 - a + i) + g(1, 1) * (a - i)) * (b - j);
  };
}

/**
 * The picture from coats cut for people whose own clothes are the model. `cut`: such a coat, `sleeve`: per corner whether it is on an arm, `share`: how
 * much counts at a place. Returns `out`, how far the cloth stands off in metres, `x` and `y`, how it leans along the chart, and `light`, how light it is, 1 on average.
 */
export function crease(models) {
  const make = (v = 0) => new Float32Array(FOLDS * FOLDS).fill(v);
  const [out, x, y, light, all] = [make(), make(), make(), make(), make()];
  for (const { cut: { m, chart }, sleeve, body, share } of models) {
    const nrm = normalsOf(m.pos, m.tris);
    const look = scanned(body);
    const [sx, sy, sl, seen, part] = [make(), make(), make(), make(), make()];
    for (let i = 0; i < m.tris.length; i += 3) {
      const t = [m.tris[i], m.tris[i + 1], m.tris[i + 2]];
      const arm = t.filter((v) => sleeve[v]).length > 1;
      const p = t.map((v) => three(m.pos, v));
      if ((arm && p[0][0] < 0) || !p.some((q) => share(q, arm))) continue;
      const uv = p.map((q) => chart(q, arm));
      const turn = arm ? 0.48 : 0.96;
      if (Math.max(...uv.map((q) => q[0])) - Math.min(...uv.map((q) => q[0])) > turn / 2) for (const q of uv) if (q[0] < turn / 2) q[0] += turn;
      const [e, f] = [1, 2].map((k) => p[k].map((v, a) => v - p[0][a]));
      const [[u1, v1], [u2, v2]] = [1, 2].map((k) => uv[k].map((v, a) => v - uv[0][a]));
      const flip = Math.sign(u1 * v2 - u2 * v1) || 1;
      const right = unit(e.map((v, a) => (v * v2 - f[a] * v1) * flip));
      const up = unit(e.map((v, a) => (f[a] * u1 - v * u2) * flip));
      const [a, b, c] = uv.map((q) => texel(q, arm));
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      if (!area) continue;
      for (let j = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); j <= Math.min(FOLDS - 1, Math.max(a[1], b[1], c[1]) + 1); j++)
        for (let k = Math.floor(Math.min(a[0], b[0], c[0])); k <= Math.max(a[0], b[0], c[0]) + 1; k++) {
          const v = ((k - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (j - a[1])) / area;
          const w = ((b[0] - a[0]) * (j - a[1]) - (k - a[0]) * (b[1] - a[1])) / area;
          if (Math.min(v, w, 1 - v - w) < -0.02) continue;
          const [q, n] = [p, t.map((g) => three(nrm, g))].map((g) => g[0].map((s, d) => s * (1 - v - w) + g[1][d] * v + g[2][d] * w));
          const counts = share(q, arm);
          const s = counts ? look(q, unit(n)) : null;
          if (!s) continue;
          const first = (arm ? HALF : 0) + EDGE;
          const at = j * FOLDS + first + ((((k - first) % WIDE) + WIDE) % WIDE);
          const face = Math.max(dot(s.n, n), 0.2);
          const lean = [right, up].map((d) => dot(s.n, d) / face - dot(n, d));
          // So steep is only the edge of something else.
          if (Math.hypot(...lean) > 2.5) continue;
          [sx[at], sy[at]] = lean.map((c) => Math.max(-1.1, Math.min(1.1, c)));
          [sl[at], seen[at], part[at]] = [s.light, 1, counts];
        }
    }
    for (const first of [0, HALF]) {
      // The coat has a shape of its own: only what is smaller than a hand comes from the scan, and no threads.
      const [slow, quick] = first ? [[40, 45], [2.5, 2.5]] : [[17, 28], [1.2, 1.8]];
      const [there, ...soft] = [make(1), sx, sy, sl].map((c, k) => blurred(k ? c : seen, k ? seen : make(1), first, k ? slow : slow.map((v) => v / 2.5)));
      const [fx, fy, fl] = [sx, sy, sl].map((c) => blurred(c, seen, first, quick));
      for (let i = 0; i < all.length; i++) {
        const w = seen[i] * part[i] * step(0.5, 0.9, there[i]);
        if (!w || i % FOLDS < first || i % FOLDS >= first + HALF) continue;
        x[i] += (fx[i] - soft[0][i]) * w;
        y[i] += (fy[i] - soft[1][i]) * w;
        light[i] += (fl[i] / soft[2][i] - 1) * w;
        all[i] += w;
      }
    }
  }
  for (let i = 0; i < all.length; i++) {
    const w = Math.max(1, all[i]);
    x[i] /= w;
    y[i] /= w;
    light[i] = Math.max(0.4, Math.min(1.6, 1 + light[i] / w));
  }
  for (const first of [0, HALF]) {
    const high = raised(x, y, first, first ? [0.45 / WIDE, (0.88 / FOLDS) * 0.8] : [1.15 / WIDE, 1.55 / FOLDS]);
    for (let j = 0; j < FOLDS; j++) for (let k = first; k < first + HALF; k++) out[j * FOLDS + k] = high(k, j);
    if (!first)
      for (let i = 0; i < all.length; i++) {
        const [k, j] = [i % FOLDS, Math.floor(i / FOLDS)];
        if (k >= HALF) continue;
        const [a, b] = [((k - EDGE + 0.5) / WIDE - 0.5) * Math.PI * 2, ((j + 0.5) / FOLDS) * 1.55 + 0.3];
        const h = hood(a, b);
        // What was scanned there wore no hood.
        out[i] = Math.max(out[i], -0.05 * step(-0.12, -0.25, b - NECK)) + h;
        x[i] -= (hood(a + 0.01, b) - hood(a - 0.01, b)) / 0.0021;
        y[i] -= (hood(a, b + 0.001) - hood(a, b - 0.001)) / 0.002;
        light[i] = Math.min(1.6, light[i] * (1 + h * 25));
        // Flat where sleeves are sewn in, for they have folds of their own.
        const flat = step(0.75, 0.35, Math.abs(Math.abs(a) - Math.PI / 2)) * step(NECK - 0.32, NECK - 0.24, b) * step(NECK + 0.06, NECK, b);
        x[i] *= 1 - flat;
        y[i] *= 1 - flat;
        light[i] += (1 - light[i]) * flat;
      }
    for (const map of [x, y, light])
      for (let j = 0; j < FOLDS; j++)
        for (let k = 0; k < EDGE; k++) {
          map[j * FOLDS + first + k] = map[j * FOLDS + first + k + WIDE];
          map[j * FOLDS + first + EDGE + WIDE + k] = map[j * FOLDS + first + EDGE + k];
        }
  }
  return { out, x, y, light };
}
/** How far out the cloth lies at a place on the chart. */
export function fallen({ out }, q, arm) {
  const [x, y] = texel(q, arm).map((c) => Math.min(FOLDS - 1.001, Math.max(0, c)));
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const at = (a, b) => out[(j + b) * FOLDS + i + a];
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}
