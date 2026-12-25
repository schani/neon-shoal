/**
 * What hangs or sits on the inside and outside of a pane, computed: curtains, dried rain, beads of rain.
 *   node tools/assets/windows/cloth.mjs
 * Curtains: grey is light passing through from the room, alpha is how much they hide. One picture is 2.4 m wide and repeats sideways.
 * Rain: grey is the height of the water, alpha its edge. Dust: grey is dust, alpha is dried drops. Both repeat.
 */
import { join, resolve } from 'node:path';
import { shrink, writeWebp } from './image.mjs';

const out = join(resolve(import.meta.dirname, '../../..'), 'public/assets/windows/panes');
const N = 1024;

let state = 1;
const seed = (s) => (state = (s * 2654435761) >>> 0 || 1);
const rnd = () => {
  state ^= state << 13;
  state >>>= 0;
  state ^= state >>> 17;
  state ^= state << 5;
  state >>>= 0;
  return state / 4294967296;
};
/** Smooth noise on a lattice of px × py cells that repeats in both directions. */
const lattice = (px, py) => {
  const g = Float32Array.from({ length: px * py }, rnd);
  const s = (t) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = (((u % 1) + 1) % 1) * px;
    const y = (((v % 1) + 1) % 1) * py;
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [a, b] = [s(x - i), s(y - j)];
    const at = (k, l) => g[((l + py) % py) * px + ((k + px) % px)];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
};
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function save(name, pixel) {
  const p = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [g, a] = pixel((x + 0.5) / N, (y + 0.5) / N, x, y);
      const l = clamp(g);
      const v = Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055));
      p.set([v, v, v, Math.round(255 * clamp(a))], (y * N + x) * 4);
    }
  writeWebp(join(out, `${name}.webp`), N, N, p, { q: 80, alphaQ: 70 });
  const s = shrink(N, N, p, 2);
  writeWebp(join(out, `${name}.s.webp`), s.w, s.h, s.pixels, { q: 70, alphaQ: 60 });
}

/** Gathered cloth: folds of uneven width that wander and merge as they fall. */
function curtain(s, folds, depth, light, hide, weave) {
  seed(s);
  const wander = [lattice(5, 2), lattice(11, 3), lattice(23, 2)];
  const ease = lattice(9, 5);
  const thread = lattice(256, 512);
  const slub = lattice(40, 512);
  const stain = lattice(6, 6);
  // Uneven widths: a phase that runs at a varying speed but closes after one repeat.
  const speed = Array.from({ length: folds }, () => 0.55 + rnd() * 0.9);
  const total = speed.reduce((a, b) => a + b, 0);
  const starts = [];
  speed.reduce((a, b, i) => ((starts[i] = a / total), a + b), 0);
  const phase = (u) => {
    const x = ((u % 1) + 1) % 1;
    let i = folds - 1;
    while (starts[i] > x) i--;
    return i + (x - starts[i]) / (speed[i] / total) + Math.floor(u) * folds;
  };
  const height = (u, v) => {
    const drift = (wander[0](u, v * 0.4) - 0.5) * 0.05 * v + (wander[1](u, v * 0.5) - 0.5) * 0.018 * v;
    const f = phase(u + drift) * Math.PI * 2;
    const loose = 0.55 + 0.75 * ease(u, v * 0.4);
    // Pinched tight at the heading, open below.
    const open = 0.5 + 0.5 * step(0, 0.25, v);
    return (Math.sin(f) + 0.35 * Math.sin(2 * f + 1.1 + 3 * wander[2](u, 0.2))) * depth * loose * open;
  };
  return (u, v) => {
    const e = 1 / N;
    const slope = ((height(u + e, v) - height(u - e, v)) / (2 * e)) * 1;
    const path = Math.sqrt(1 + slope * slope);
    const hem = v > 0.955 ? 1.9 : v < 0.05 ? 2.2 : 1;
    const layers = path * hem * (1 + weave * (thread(u, v) - 0.5) + weave * 0.6 * (slub(u, v) - 0.5));
    const through = Math.exp(-light * (layers - 1) * 0.55);
    // Folds turned towards one side of the room catch more of its lamp.
    const facing = 0.86 + 0.14 * Math.tanh(slope * 0.8);
    const shade = 1 - 0.25 * stain(u, v) * v;
    return [0.62 * through * facing * shade, 1 - Math.exp(-hide * layers)];
  };
}

save('sheer', curtain(11, 26, 0.012, 0.5, 0.85, 0.3));
save('curtain', curtain(29, 15, 0.024, 0.95, 4.5, 0.22));

/** Water beads left by rain, and the clear tracks of those that ran. */
{
  seed(77);
  const h = new Float32Array(N * N);
  const put = (cx, cy, r, sx, sy, tall) => {
    const R = Math.ceil(r * Math.max(sx, sy) + 1);
    const wob = rnd() * 6;
    for (let y = -R; y <= R; y++)
      for (let x = -R; x <= R; x++) {
        const a = Math.atan2(y, x);
        const d = Math.hypot(x / sx, y / (y > 0 ? sy : sy * 0.85)) / (r * (1 + 0.09 * Math.sin(a * 3 + wob) + 0.05 * Math.sin(a * 5 + wob * 2)));
        if (d >= 1) continue;
        const i = ((Math.round(cy + y) + N * 4) % N) * N + ((Math.round(cx + x) + N * 4) % N);
        h[i] = Math.max(h[i], Math.sqrt(1 - d * d) * tall);
      }
  };
  for (let i = 0; i < 5200; i++) put(rnd() * N, rnd() * N, 1.2 + rnd() * 2, 1, 1, 0.25);
  for (let i = 0; i < 1500; i++) put(rnd() * N, rnd() * N, 3 + rnd() * 4, 1, 1 + rnd() * 0.25, 0.5);
  // Runs: a chain of beads that thins out upwards, ending in a heavy drop.
  for (let i = 0; i < 34; i++) {
    let x = rnd() * N;
    const y0 = rnd() * N;
    const len = 120 + rnd() * 420;
    for (let t = 0; t < len; t += 1) {
      x += (rnd() - 0.5) * 0.9;
      const yy = (Math.round(y0 - t) + N * 4) % N;
      for (let k = -7; k <= 7; k++) h[yy * N + ((Math.round(x) + k + N * 2) % N)] *= Math.abs(k) < 5 ? 0 : 0.5;
      if (rnd() < 0.05) put(x, y0 - t, 1.6 + rnd() * 2.6, 0.9, 1.5, 0.4);
    }
    put(x, y0, 7 + rnd() * 5, 0.9, 1.35, 0.9);
  }
  for (let i = 0; i < 260; i++) put(rnd() * N, rnd() * N, 6 + rnd() * 6, 1, 1.1 + rnd() * 0.4, 0.8);
  save('beads', (u, v, x, y) => {
    const c = h[y * N + x];
    return [c * 0.9, step(0, 0.2, c)];
  });
}

/** City dust: wiped arcs, streaks below, rings of dried drops. */
{
  seed(131);
  const [soft, mid, fine, hair] = [lattice(5, 4), lattice(17, 9), lattice(120, 90), lattice(340, 14)];
  const wipes = Array.from({ length: 9 }, () => [rnd(), rnd() * 1.3, 0.25 + rnd() * 0.45, 0.05 + rnd() * 0.05]);
  const rings = new Float32Array(N * N);
  for (let i = 0; i < 900; i++) {
    const [cx, cy, r] = [rnd() * N, rnd() * N, 2 + rnd() ** 2 * 13];
    const p = 0.35 + rnd() * 0.65;
    for (let y = -Math.ceil(r + 2); y <= r + 2; y++)
      for (let x = -Math.ceil(r + 2); x <= r + 2; x++) {
        const d = Math.hypot(x, y * 0.92) - r;
        const v = (Math.exp(-d * d * 0.8) + (d < 0 ? 0.16 : 0)) * p;
        const k = ((Math.round(cy + y) + N) % N) * N + ((Math.round(cx + x) + N) % N);
        rings[k] = Math.max(rings[k], v);
      }
  }
  save('dust', (u, v, x, y) => {
    let wiped = 0;
    for (const [cx, cy, r, w] of wipes) {
      const d = Math.hypot(((u - cx + 1.5) % 1) - 0.5, v - cy) - r;
      wiped = Math.max(wiped, Math.exp(-((d / w) ** 2)) * (0.75 + 0.25 * Math.sin(d * 170 + 5 * soft(u, v))));
    }
    const streak = step(0.5, 0.95, hair(u, v)) * mid(u, v);
    const d = (0.2 + 0.5 * soft(u, v) * mid(u, v) + 0.35 * streak + 0.18 * fine(u, v)) * (1 - 0.65 * wiped);
    return [d, rings[y * N + x]];
  });
}
