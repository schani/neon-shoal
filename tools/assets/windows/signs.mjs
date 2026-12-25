/**
 * Paints the signs of signList.ts: artwork drawn by signs/designs.js in Chrome, then lit, bent, dented and dirtied here.
 *   node tools/assets/windows/signs.mjs <font folder> <photo folder> [layer ...]
 * signs/N.webp: picture, with the square root of its emission / 8 as alpha (1 = the white of a lit sign face).
 * relief/N.webp: slope x, slope y, standing height, roughness side by side. src/engine/materials/signage/signLight.ts: mean light of each sign.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { shrink, writeWebp } from './image.mjs';
import { openSheet } from './signs/sheet.mjs';

const root = resolve(import.meta.dirname, '../../..');
const [fonts, photos] = process.argv.slice(2, 4).map((p) => resolve(p));
const only = process.argv.slice(4).map(Number);
const out = join(root, 'public/assets/windows');
const lightFile = join(root, 'src/engine/materials/signage/signLight.ts');
if (!existsSync(lightFile)) writeFileSync(lightFile, 'export const SIGN_LIGHT: Record<string, readonly [number, number]> = {};\n');
const { SIGNS } = await import(join(root, 'src/engine/materials/signage/signList.ts'));
const { packSigns, SIGN_SIZE: N } = await import(join(root, 'src/engine/materials/signage/pack.ts'));
const RECTS = packSigns(SIGNS);

const toLinear = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const toSrgb = (v) => Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const GRID = Float32Array.from({ length: 65536 }, (_, i) => hash(i % 256, i >> 8));
const noise = (x, y) => {
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j];
  const [f, g] = [u * u * (3 - 2 * u), v * v * (3 - 2 * v)];
  const [i0, i1, j0, j1] = [i & 255, (i + 1) & 255, (j & 255) << 8, ((j + 1) & 255) << 8];
  return (GRID[j0 + i0] * (1 - f) + GRID[j0 + i1] * f) * (1 - g) + (GRID[j1 + i0] * (1 - f) + GRID[j1 + i1] * f) * g;
};
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 9, y * 9) * 0.07;

/** Three box passes: close to a Gaussian of sigma r. */
function blur(src, w, h, r) {
  let a = Float32Array.from(src);
  let b = new Float32Array(w * h);
  const n = Math.max(1, Math.round(r));
  const k = 1 / (2 * n + 1);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w;
      let s = a[o] * n;
      for (let x = 0; x <= n; x++) s += a[o + Math.min(x, w - 1)];
      for (let x = 0; x < w; x++) {
        b[o + x] = s * k;
        s += a[o + Math.min(x + n + 1, w - 1)] - a[o + Math.max(x - n, 0)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = b[x] * n;
      for (let y = 0; y <= n; y++) s += b[Math.min(y, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = s * k;
        s += b[Math.min(y + n + 1, h - 1) * w + x] - b[Math.max(y - n, 0) * w + x];
      }
    }
  }
  return a;
}
/** Distance in texels to the nearest texel where the mask is below one half. */
function depth(mask, w, h) {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] < 0.5 ? 0 : 1e6;
  const s = Math.SQRT2;
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : d[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + s, at(x + 1, y - 1) + s);
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) if (d[y * w + x]) d[y * w + x] = Math.min(d[y * w + x], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + s, at(x - 1, y + 1) + s);
  return d;
}
/** Connected pieces of a mask: label per texel from 1, and their count. */
function pieces(mask, w, h) {
  const label = new Int32Array(w * h);
  const stack = [];
  let n = 0;
  for (let i = 0; i < label.length; i++) {
    if (label[i] || mask[i] < 0.5) continue;
    n++;
    stack.push(i);
    label[i] = n;
    while (stack.length) {
      const j = stack.pop();
      const x = j % w;
      for (const k of [x > 0 ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < label.length && !label[k] && mask[k] >= 0.5) { label[k] = n; stack.push(k); }
    }
  }
  return { label, n };
}

/** Turns the drawing of one sign into a lit and worn object. Colours linear; `e` emission relative to a white sign face. */
function build(sign, seed, art, tube, up, dark) {
  const { kind, w, h, shape } = sign;
  const n = w * h;
  const rgb = new Float32Array(n * 3);
  const e = new Float32Array(n);
  const height = new Float32Array(n);
  const rough = new Float32Array(n);
  /** How far the surface stands out for the eye: 1 the front, 0 the board. */
  const level = new Float32Array(n).fill(1);
  const m = Math.min(w, h);
  /** Texels per metre, taking a board as 0.8 m, a blade as 0.7 m, a notice as 0.4 m. */
  const metre = m / (shape === 'label' ? 0.4 : shape === 'icon' ? 0.6 : shape === 'poster' ? 0.7 : 0.75);
  const rnd = (i) => hash(seed * 7.13 + i, seed * 1.7);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) rgb[i * 3 + c] = toLinear[art[i * 4 + c]];
  const upMask = Float32Array.from({ length: n }, (_, i) => up[i * 4 + 3] / 255);
  const edge = (x, y) => Math.min(x, y, w - 1 - x, h - 1 - y);

  if (kind === 'lightbox') {
    // Fluorescent tubes along the long side, behind acrylic.
    const along = w >= h;
    const [len, wide] = along ? [w, h] : [h, w];
    const rows = Math.max(1, Math.round(wide / metre / 0.24));
    const span = Math.max(1, Math.round(len / metre / 1.25));
    const sick = rnd(1) < 0.4 ? Math.floor(rnd(2) * rows * span) : -1;
    const bugs = Array.from({ length: 14 + Math.floor(rnd(3) * 30) }, (_, i) => ({ x: rnd(100 + i) * w, y: rnd(200 + i) < 0.75 ? h - 3 - rnd(300 + i) ** 2 * 0.09 * m : rnd(300 + i) * h, r: (0.002 + 0.004 * rnd(400 + i)) * metre, a: rnd(500 + i) * 3.14 }));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const [p, q] = along ? [x / len, y / wide] : [y / len, x / wide];
        const row = Math.min(rows - 1, Math.floor(q * rows));
        let b = 0;
        for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
          const s = Math.min(span - 1, Math.floor(p * span));
          const own = r * span + s;
          const d = (q - (r + 0.5) / rows) * rows;
          const gap = Math.abs(p * span - Math.round(p * span));
          const ends = p * span < 0.5 || p * span > span - 0.5 ? 1 : 0.72 + 0.28 * smooth(0, 0.07, gap);
          b += Math.exp(-d * d * 4.6) * ends * (own === sick ? 0.3 : 0.9 + 0.2 * hash(own, seed));
        }
        const rim = edge(x, y) / m;
        b = (0.3 + 0.78 * b) * (1 - 0.55 * Math.exp(-rim / 0.035)) * (0.94 + 0.12 * fbm(x / m * 3, y / m * 3 + seed));
        const dust = smooth(0.12, 0, (h - y) / m) * (0.2 + 0.4 * noise(x / m * 9, seed)) + smooth(0.62, 0.8, fbm(x / m * 2.2 + seed * 3, y / m * 1.1)) * 0.22;
        const run = smooth(0.66, 0.9, noise(x / metre * 26, seed * 5)) * smooth(1, 0, y / h) * 0.18;
        const lum = Math.max(0, 1 - dust - run);
        const seam = w / h > 2.4 ? Math.abs(x - w * 0.5) < metre * 0.0022 : h / w > 2.4 ? Math.abs(y - h * 0.5) < metre * 0.0022 : false;
        const k = dark[i * 4 + 3] > 128 || seam ? 0.03 : 1;
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] *= (seam ? 0.3 : 1) * (0.25 + 0.75 * lum) * [1, 1 - 0.05 * dust, 1 - 0.1 - 0.5 * dust][c];
        e[i] = b * lum * k;
        rough[i] = 0.16 + 0.35 * dust + 0.3 * run + 0.05 * noise(x / 40, y / 40);
        height[i] = seam ? 0 : 0.5 + 0.02 * fbm(x / m * 1.5, y / m * 1.5 + seed);
      }
    for (const b of bugs)
      for (let y = Math.max(0, Math.floor(b.y - b.r * 2)); y < Math.min(h, b.y + b.r * 2); y++)
        for (let x = Math.max(0, Math.floor(b.x - b.r * 2)); x < Math.min(w, b.x + b.r * 2); x++) {
          const [dx, dy] = [x - b.x, y - b.y];
          const [u, v] = [dx * Math.cos(b.a) + dy * Math.sin(b.a), dy * Math.cos(b.a) - dx * Math.sin(b.a)];
          e[y * w + x] *= 1 - 0.8 * smooth(1.5, 0.5, Math.hypot(u / b.r, (v / b.r) * 2.2));
        }
  }

  if (kind === 'channel' || kind === 'painted') {
    // Sheet or board, chipped and streaked; letters stand on it.
    const d = depth(upMask, w, h);
    const lit = kind === 'channel';
    const r = Math.max(1.5, Math.min(metre * 0.012, d.reduce((a, v) => Math.max(a, v), 0) * 0.22));
    const shadow = blur(upMask, w, h, metre * 0.012);
    const spill = [0, 1, 2].map((c) => blur(Float32Array.from({ length: n }, (_, i) => upMask[i] * rgb[i * 3 + c]), w, h, metre * 0.05));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const inside = upMask[i];
        const chip = smooth(0.7, 0.74, fbm(x / metre * 9 + seed * 9, y / metre * 9)) * smooth(0.5, 0.7, fbm(x / metre * 1.4, y / metre * 1.4 + seed * 3));
        const rust = clamp(chip + smooth(0.1, 0, edge(x, y) / metre) * smooth(0.45, 0.75, fbm(x / metre * 7, y / metre * 7 + seed)) * 0.9);
        const run = smooth(0.55, 0.95, noise(x / metre * 30, seed * 5 + 2)) * (0.35 + 0.65 * noise(x / metre * 5, y / metre * 1.2)) * 0.5;
        const grime = clamp(run + 0.35 * smooth(0.5, 0.8, fbm(x / metre * 2.4 + seed, y / metre * 2.4)));
        height[i] = lit ? smooth(0, r, d[i]) : inside * smooth(0, r * 0.6, d[i]) * 0.55 + (1 - rust) * 0.06 + 0.05 * fbm(x / metre * 1.8, y / metre * 1.8 + seed);
        if (lit && inside > 0.02) {
          // Dark trim round the acrylic, then rows of LEDs behind it.
          const face = smooth(r * 0.5, r * 1.1, d[i]);
          const hot = 0.95 + 0.05 * Math.cos((x / metre) * 6.283 / 0.06) * Math.cos((y / metre) * 6.283 / 0.06) - 0.25 * smooth(0.6, 0.8, fbm(x / metre * 1.3 + seed, y / metre * 1.3));
          e[i] = inside * face * hot * (0.65 + 0.35 * smooth(0, r * 4, d[i])) * 1.7;
          for (let c = 0; c < 3; c++) rgb[i * 3 + c] = rgb[i * 3 + c] * (0.06 + 0.94 * face);
          rough[i] = 0.2;
        } else {
          const s = [spill[0][i], spill[1][i], spill[2][i]];
          const top = Math.max(...s, 1e-4);
          const shade = 1 - 0.5 * clamp(shadow[i]) * (1 - inside);
          const paint = [0, 1, 2].map((c) => (rgb[i * 3 + c] * (1 - grime * 0.6) * (1 - rust) + [0.13, 0.06, 0.03][c] * rust) * shade);
          if (lit) {
            const glow = top * 0.34;
            const lum = Math.max(...paint);
            e[i] = glow * (0.3 + lum);
            for (let c = 0; c < 3; c++) rgb[i * 3 + c] = paint[c] * 0.5 + 0.5 * (lum + 0.03) * (s[c] / top) * clamp(top * 6) + paint[c] * 0.5 * (1 - clamp(top * 6));
          } else for (let c = 0; c < 3; c++) rgb[i * 3 + c] = paint[c];
          rough[i] = 0.42 + 0.4 * rust + 0.2 * grime;
        }
      }
  }

  if (kind === 'banner') {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const fold = 0.5 + 0.5 * Math.sin((x / w) * 9 + 2.2 * noise((y / h) * 3 + seed, seed) + seed) * (0.35 + 0.65 * (y / h));
        const wrinkle = fbm(x / w * 3 + (y / h) * 4, y / w * 2 + seed);
        height[i] = 0.3 * fold + 0.25 * wrinkle;
        const dirt = 0.25 * smooth(0.4, 0.8, fbm(x / w * 2, y / w * 2 + seed * 4)) + 0.3 * smooth(0.8, 1, y / h) * noise(x / 20, seed);
        const weave = 0.97 + 0.03 * ((x ^ y) & 1);
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = (rgb[i * 3 + c] * 0.86 + 0.02) * (1 - dirt) * weave;
        rough[i] = 0.85;
      }
  }

  if (kind === 'paper') {
    // Oiled paper over a wire spiral, the bulb a little below the middle.
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const v = y / h;
        const rib = Math.abs(((v * 22 + (x / w) * 1) % 1) - 0.5) * 2;
        const fibre = fbm(x / 9, y / 26 + seed) * 0.3 + 0.7 * fbm(x / 60 + seed, y / 60);
        const stain = 0.35 * smooth(0.55, 0.85, fbm(x / 90, y / 60 + seed * 3)) + 0.3 * smooth(0.25, 0, v) * noise(x / 25, seed);
        const k = dark[i * 4 + 3] > 128 ? 0 : 1;
        e[i] = k * (0.16 + 0.95 * Math.exp(-(((v - 0.56) / 0.26) ** 2))) * (0.62 + 0.38 * smooth(1, 0.72, rib)) * (0.8 + 0.4 * fibre) * (1 - stain);
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] *= 1 - stain * [0.3, 0.5, 0.7][c];
        height[i] = 0.35 * rib + 0.1 * fibre;
        rough[i] = 0.7;
      }
  }

  if (kind === 'matrix') {
    // Coarse picture, one round LED to a cell, in black louvred modules.
    const pitch = m / (shape === 'wide' ? 32 : 32);
    const cells = new Map();
    const cell = (cx, cy) => {
      const key = cy * 4096 + cx;
      let c = cells.get(key);
      if (!c) {
        c = [0, 0, 0];
        let k = 0;
        for (let y = Math.floor(cy * pitch); y < Math.min(h, (cy + 1) * pitch); y++) for (let x = Math.floor(cx * pitch); x < Math.min(w, (cx + 1) * pitch); x++) { k++; for (let j = 0; j < 3; j++) c[j] += toLinear[art[(y * w + x) * 4 + j]]; }
        c = c.map((v) => v / Math.max(1, k));
        if (hash(cx + seed, cy) > 0.992) c = c.map((v) => v * 0.05);
        cells.set(key, c);
      }
      return c;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const [cx, cy] = [Math.floor(x / pitch), Math.floor(y / pitch)];
        const c = cell(cx, cy);
        const top = Math.max(...c);
        const d = Math.hypot(x / pitch - cx - 0.5, y / pitch - cy - 0.5);
        const led = smooth(0.42, 0.3, d);
        const on = top > 0.12 ? 1 : 0;
        const module = Math.min((x / pitch) % 16, (y / pitch) % 16) < 0.12 ? 0.4 : 1;
        for (let j = 0; j < 3; j++) rgb[i * 3 + j] = on * (0.02 + 0.98 * (led + 0.12 * Math.exp(-d * 3))) * (c[j] / Math.max(top, 1e-3)) + 0.012 * module * (1 - led) + (1 - on) * led * 0.05;
        e[i] = on * (led * 3.2 + 0.1 * Math.exp(-d * 3)) * smooth(0.05, 0.6, top);
        height[i] = 0.3 + 0.5 * led;
        rough[i] = 0.5 - 0.25 * led;
      }
  }

  if (kind === 'neon') {
    const mask = Float32Array.from({ length: n }, (_, i) => tube[i * 4 + 3] / 255);
    const colour = [0, 1, 2].map((c) => Float32Array.from({ length: n }, (_, i) => (mask[i] > 0.02 ? toLinear[Math.min(255, Math.round(tube[i * 4 + c]))] : 0)));
    const d = depth(mask, w, h);
    const { label, n: count } = pieces(mask, w, h);
    const radius = new Float32Array(count + 1);
    for (let i = 0; i < n; i++) if (label[i]) radius[label[i]] = Math.max(radius[label[i]], d[i]);
    // A tube or two is out or tired, once there are enough of them.
    const life = Float32Array.from({ length: count + 1 }, (_, i) => (count > 5 && rnd(900 + i) > 0.965 ? 0 : count > 5 && rnd(950 + i) > 0.95 ? 0.35 : 0.88 + 0.12 * rnd(970 + i)));
    // Blacked-out bends and electrode caps.
    const caps = [];
    const seen = new Set();
    for (let i = 0; i < n; i += 7) {
      const l = label[i];
      if (!l || d[i] < radius[l] * 0.9 || radius[l] < 2) continue;
      const [x, y] = [i % w, Math.floor(i / w)];
      const zone = `${l} ${Math.floor(x / (metre * 0.35))} ${Math.floor(y / (metre * 0.35))}`;
      if (seen.has(zone)) continue;
      seen.add(zone);
      if (hash(x * 0.31, y * 0.77 + seed) > 0.55) caps.push([x, y, radius[l]]);
    }
    const off = new Float32Array(n);
    const slim = [...radius].slice(1).sort((a, b) => a - b)[Math.floor(count / 2)] ?? 0;
    for (const [cx, cy, own] of caps) {
      const r = Math.min(own, slim);
      for (let y = Math.max(0, Math.floor(cy - r * 3)); y < Math.min(h, cy + r * 3); y++) for (let x = Math.max(0, Math.floor(cx - r * 3)); x < Math.min(w, cx + r * 3); x++) off[y * w + x] = Math.max(off[y * w + x], smooth(r * 1.3, r * 1.05, Math.hypot(x - cx, y - cy)));
    }
    const lit = Float32Array.from({ length: n }, (_, i) => mask[i] * life[label[i]] * (1 - off[i]));
    const near = colour.map((c) => blur(c.map((v, i) => v * lit[i]), w, h, metre * 0.014));
    const wide = colour.map((c) => blur(c.map((v, i) => v * lit[i]), w, h, metre * 0.055));
    const shade = blur(mask, w, h, metre * 0.006);
    // Leads from the tubes to the transformer.
    const wires = new Float32Array(n);
    const lead = (x0, y0, x1, y1, sag) => {
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5);
      const r = metre * 0.0028;
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const [x, y] = [x0 + (x1 - x0) * t + Math.sin(t * 9 + x0) * metre * 0.006, y0 + (y1 - y0) * t + sag * 4 * t * (1 - t)];
        for (let v = Math.max(0, Math.floor(y - r - 1)); v <= Math.min(h - 1, y + r + 1); v++) for (let u = Math.max(0, Math.floor(x - r - 1)); u <= Math.min(w - 1, x + r + 1); u++) wires[v * w + u] = Math.max(wires[v * w + u], clamp(r + 0.7 - Math.hypot(u - x, v - y)));
      }
    };
    const chosen = caps.filter((_, i) => i % Math.max(1, Math.round(caps.length / 7)) === 0);
    chosen.forEach(([x, y], i) => { const [nx, ny] = chosen[i + 1] ?? [w * 0.96, h * 0.97]; lead(x, y, nx, ny, metre * (0.03 + 0.05 * rnd(60 + i))); });
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const grime = 0.4 * smooth(0.4, 0.8, fbm(x / metre * 3, y / metre * 3 + seed));
        const board = [0, 1, 2].map((c) => rgb[i * 3 + c] * (1 - grime) * (1 - 0.5 * clamp(shade[i] * 1.3)) * (1 - 0.85 * wires[i]) + 0.006);
        const haze = [0, 1, 2].map((c) => near[c][i] * 1.1 + wide[c][i] * 0.8);
        const lum = Math.max(...board, 0.02);
        const spill = [0, 1, 2].map((c) => (board[c] * 0.65 + lum * 0.35) * haze[c] * 1.5);
        const top = Math.max(...spill, 1e-5);
        const strong = clamp(top / 0.02);
        const base = [0, 1, 2].map((c) => board[c] * (1 - 0.7 * strong) + 0.7 * strong * Math.max(lum, 0.06) * (spill[c] / top));
        let power = top / Math.max(...base, 1e-4);
        let col = base;
        rough[i] = 0.45 + 0.4 * grime - 0.2 * wires[i];
        height[i] = 0.08 * wires[i];
        if (mask[i] > 0.02) {
          const l = label[i] || label[Math.min(n - 1, i + 1)] || label[Math.max(0, i - 1)] || 0;
          const r = Math.max(1.5, radius[l]);
          const t = clamp(d[i] / r);
          const on = life[l] * (1 - off[i]);
          const hue = [0, 1, 2].map((c) => colour[c][i]);
          const core = smooth(0.35, 0.95, t) * on;
          const glass = on > 0.05 ? hue.map((v) => v * (1 - 0.72 * core) + 0.72 * core) : off[i] > 0.5 ? [0.008, 0.008, 0.009] : hue.map((v) => 0.1 + 0.06 * v);
          const p = on * (1.6 + 5.6 * core);
          const a = mask[i];
          const mixed = [0, 1, 2].map((c) => base[c] * power * (1 - a) + glass[c] * p * a);
          col = [0, 1, 2].map((c) => (on > 0.05 && a < 1 ? mixed[c] / Math.max(...mixed, 1e-4) * Math.max(...glass) : base[c] * (1 - a) + glass[c] * a));
          power = Math.max(...mixed) / Math.max(...col, 1e-4);
          height[i] = Math.max(height[i], a * Math.sqrt(1 - (1 - t) ** 2));
          rough[i] = 0.08 + 0.3 * off[i];
        }
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = col[c];
        e[i] = power;
      }
  }
  if (kind !== 'lightbox' && kind !== 'banner' && kind !== 'matrix' && kind !== 'paper') {
    // The case stands proud of the board all round.
    const lip = Math.max(4, metre * 0.012);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        level[i] = kind === 'painted' ? 0.86 + 0.14 * upMask[i] : kind === 'channel' ? clamp(height[i] * 1.6) : height[i];
        if (kind === 'painted' || edge(x, y) >= lip) continue;
        level[i] = 1;
        height[i] = 1;
        rough[i] = 0.5;
        e[i] = 0;
        for (let c = 0; c < 3; c++) rgb[i * 3 + c] = 0.02 + 0.03 * noise(x / 30, y / 30);
      }
  }
  return { rgb, e, height: blur(height, w, h, 1), rough, level };
}

const readLights = () => JSON.parse(`{${[...readFileSync(lightFile, 'utf8').matchAll(/^ {2}('[^']+'|\w+): (\[.*\]),$/gm)].map(([, k, v]) => `"${k.replaceAll("'", '')}":${v.replace(/0x\w+/, (x) => Number(x))}`).join(',')}}`);
/** Halve a picture, keeping its light. */
const dim = ({ w, h, pixels }) => {
  const o = Buffer.alloc(w * h);
  for (let y = 0; y < h / 2; y++)
    for (let x = 0; x < w / 2; x++) {
      const sum = [0, 0, 0];
      let [light, weight] = [0, 0];
      for (const i of [0, 1, w, w + 1]) {
        const p = (y * 2 * w + x * 2 + i) * 4;
        const e = (pixels[p + 3] / 255) ** 2;
        for (let c = 0; c < 3; c++) sum[c] += toLinear[pixels[p + c]] * (e + 0.004);
        light += e / 4;
        weight += e + 0.004;
      }
      const q = ((y * w) / 2 + x) * 4;
      for (let c = 0; c < 3; c++) o[q + c] = toSrgb(sum[c] / weight);
      o[q + 3] = Math.round(255 * Math.sqrt(light));
    }
  return { w: w / 2, h: h / 2, pixels: o };
};
/** Four channels as grey pictures side by side. */
const planes = ({ w, h, pixels }) => {
  const o = Buffer.alloc(w * 4 * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) o.fill(pixels[(y * w + x) * 4 + c], (y * w * 4 + c * w + x) * 3, (y * w * 4 + c * w + x) * 3 + 3);
  return o;
};
const fresh = {};
const sheet = await openSheet(join(import.meta.dirname, 'signs/designs.js'), fonts, photos, N);
try {
  for (let layer = 0; layer <= Math.max(...RECTS.map((r) => r.layer)); layer++) {
    if (only.length && !only.includes(layer)) continue;
    const here = SIGNS.flatMap((s, i) => (RECTS[i].layer === layer ? [{ ...s, ...RECTS[i], i }] : []));
    await sheet.paint(here);
    const passes = {};
    for (const p of ['art', 'tube', 'up', 'dark']) passes[p] = await sheet.shot(p);
    const picture = Buffer.alloc(N * N * 4);
    const relief = Buffer.alloc(N * N * 4, 128);
    for (const s of here) {
      const cut = (src) => {
        const o = new Uint8Array(s.w * s.h * 4);
        for (let y = 0; y < s.h; y++) o.set(src.subarray(((s.y + y) * N + s.x) * 4, ((s.y + y) * N + s.x + s.w) * 4), y * s.w * 4);
        return o;
      };
      const { rgb, e, height, rough, level } = build(s, s.i + 1, cut(passes.art), cut(passes.tube), cut(passes.up), cut(passes.dark));
      const steep = s.kind === 'neon' ? 5 : s.kind === 'channel' ? 6 : s.kind === 'banner' ? 26 : 4;
      const sum = [0, 0, 0];
      for (let y = 0; y < s.h; y++)
        for (let x = 0; x < s.w; x++) {
          const i = y * s.w + x;
          const o = ((s.y + y) * N + s.x + x) * 4;
          for (let c = 0; c < 3; c++) {
            picture[o + c] = toSrgb(rgb[i * 3 + c]);
            sum[c] += rgb[i * 3 + c] * e[i];
          }
          picture[o + 3] = Math.round(255 * Math.sqrt(clamp(e[i] / 8)));
          const dx = height[y * s.w + Math.min(x + 1, s.w - 1)] - height[y * s.w + Math.max(x - 1, 0)];
          const dy = height[Math.min(y + 1, s.h - 1) * s.w + x] - height[Math.max(y - 1, 0) * s.w + x];
          relief[o] = clamp(Math.round(128 - dx * steep * 32), 0, 255);
          relief[o + 1] = clamp(Math.round(128 + dy * steep * 32), 0, 255);
          relief[o + 2] = Math.round(255 * level[i]);
          relief[o + 3] = Math.round(255 * clamp(rough[i]));
        }
      const mean = sum.map((v) => v / (s.w * s.h));
      const top = Math.max(...mean, 1e-6);
      const lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2];
      fresh[s.id] = [mean.reduce((a, v) => a * 256 + toSrgb(v / top), 0), lum < 0.004 ? 0 : Math.round(lum * 560)];
    }
    writeWebp(join(out, `signs/${layer}.webp`), N, N, picture, { q: 82, alphaQ: 85 });
    const s = dim(dim({ w: N, h: N, pixels: picture }));
    writeWebp(join(out, `signs/${layer}.s.webp`), s.w, s.h, s.pixels, { q: 72, alphaQ: 70 });
    for (const [tier, times, q] of [['', 1, 80], ['.s', 3, 70]]) {
      const r = shrink(N, N, relief, times);
      writeWebp(join(out, `relief/${layer}${tier}.webp`), r.w * 4, r.h, planes(r), { q });
    }
    console.log(`layer ${layer}: ${here.map((s) => s.id).join(' ')}`);
  }
} finally {
  await sheet.close();
}
const lights = { ...readLights(), ...fresh };
const row = (id) => `  ${/^\w+$/.test(id) ? id : `'${id}'`}: [0x${lights[id][0].toString(16).padStart(6, '0')}, ${lights[id][1]}],`;
writeFileSync(lightFile, `/** Written by tools/assets/windows/signs.mjs: colour of a sign's light, sRGB, and its mean luminance at glow 0.42, nits. */\nexport const SIGN_LIGHT: Record<string, readonly [number, number]> = {\n${SIGNS.filter((s) => lights[s.id]).map((s) => row(s.id)).join('\n')}\n};\n`);
