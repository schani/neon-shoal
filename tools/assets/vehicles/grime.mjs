/**
 * Dirt of everything that flies, drawn from the finished models: what gaps, seams, vents and jets leave on the panels around them.
 * Red: streaks blown aft. Green: runs washed down. Blue: soot. One page for all, laid out as in src/engine/vehicles/grime.ts.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unpack, STRIDE } from '../../../src/engine/vehicles/assets.ts';
import { Coat } from '../../../src/engine/vehicles/coats.ts';
import { cellsOf, GRIMY, PAGE } from '../../../src/engine/vehicles/grime.ts';

const { max, min, abs, exp, floor, ceil, round, hypot } = Math;
const PANEL = new Set([Coat.paint, Coat.paint2, Coat.cream, Coat.container]);
const LOOSE = new Set([Coat.glass, Coat.decal, Coat.cloth, Coat.skin, Coat.dash, Coat.spin]);
const clamp = (v) => max(0, min(1, v));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const hash = (a, b = 0, c = 0) => {
  let h = Math.imul(a + 0x9e37, 0x85ebca6b) ^ Math.imul(b + 0x7f4a, 0xc2b2ae35) ^ Math.imul(c + 0x1b87, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};
/** Smooth noise along a line. */
const wave = (x, seed) => {
  const i = floor(x);
  return hash(i, seed) + (hash(i + 1, seed) - hash(i, seed)) * smooth(0, 1, x - i);
};

/** The outermost surface in one projection: depth, how much of a gap it is, whether it is a panel. */
function shoot({ info, vertices, index }, { w, h, at }) {
  const [short, bytes] = [new Int16Array(vertices), new Uint8Array(vertices)];
  const depth = new Float32Array(w * h).fill(-99);
  const gap = new Float32Array(w * h);
  const panel = new Uint8Array(w * h);
  const [from, count] = info.levels[0].solid;
  for (let i = from; i < from + count; i += 3) {
    const v = [0, 1, 2].map((k) => {
      const o = index[i + k];
      const p = [0, 1, 2].map((c) => short[o * (STRIDE / 2) + c] * info.step);
      return { at: at(p), hollow: bytes[o * STRIDE + 14] / 31, coat: bytes[o * STRIDE + 6] };
    });
    if (LOOSE.has(v[0].coat)) continue;
    const [a, b, c] = v.map((e) => e.at);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (abs(area) < 1e-9) continue;
    const [x0, x1, y0, y1] = [max(0, ceil(min(a[0], b[0], c[0]))), min(w - 1, floor(max(a[0], b[0], c[0]))), max(0, ceil(min(a[1], b[1], c[1]))), min(h - 1, floor(max(a[1], b[1], c[1])))];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
        const t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
        if (s < 0 || t < 0 || s + t > 1) continue;
        const d = a[2] + (b[2] - a[2]) * s + (c[2] - a[2]) * t;
        const o = y * w + x;
        if (d <= depth[o]) continue;
        depth[o] = d;
        gap[o] = smooth(0.25, 0.7, v[0].hollow + (v[1].hollow - v[0].hollow) * s + (v[2].hollow - v[0].hollow) * t);
        panel[o] = PANEL.has(v[0].coat) ? 1 : 0;
      }
  }
  // Where something else meets a panel, or one stands behind the other, dirt collects as well.
  const source = gap.slice();
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const o = y * w + x;
      for (const q of [o - 1, o + 1, o - w, o + w]) if (depth[q] > -9 && (panel[q] !== panel[o] || abs(depth[q] - depth[o]) > 0.012)) source[o] = max(source[o], 0.8);
    }
  return { source, panel, depth };
}

/**
 * Dirt picked up at every source and carried along rows (or, `down`, columns), a strand at a time: each has its own strength and length,
 * drawn anew at each source. `lean`: pixels sideways per pixel. `step`: metres per pixel along and across.
 */
function carry(shot, w, h, down, lean, [along, across], reach, share) {
  const out = new Float32Array(w * h);
  const [n, m] = down ? [h, w] : [w, h];
  let load = new Float32Array(m);
  let fade = new Float32Array(m);
  for (let i = 0; i < n; i++) {
    const [was, faded] = [load, fade];
    [load, fade] = [new Float32Array(m), new Float32Array(m)];
    for (let j = 0; j < m; j++) {
      const o = down ? i * w + j : j * w + (w - 1 - i);
      const back = min(m - 1, max(0, j + lean));
      const k = min(m - 2, floor(back));
      const f = back - k;
      let v = was[k] * (1 - f) + was[k + 1] * f;
      const far = faded[k] * (1 - f) + faded[k + 1] * f || 0.05;
      v *= exp(-along / far);
      const g = shot.source[o];
      if (g > 0.05) {
        const cell = floor((i * along) / 0.4);
        const y = j * across;
        const strand = smooth(1 - share, 1, wave(y / 0.011, cell * 7 + 1) * 0.55 + wave(y / 0.045, cell * 7 + 2) * 0.45 + 0.12);
        const got = g * (0.08 + 0.92 * strand);
        if (got > v) {
          v = got;
          fade[j] = reach * (0.12 + 1.5 * strand * wave(y / 0.02, cell * 7 + 3));
        } else fade[j] = far;
      } else fade[j] = far;
      load[j] = v;
      out[o] = shot.depth[o] > -9 ? v : 0;
    }
  }
  return out;
}

/** The page as a PNG of `PAGE` pixels a side. `dir`: where the models are. */
export async function drawGrime(dir, out) {
  const page = Buffer.alloc(PAGE * PAGE * 3);
  for (const name of GRIMY) {
    const shape = await unpack(new Blob([readFileSync(join(dir, `${name}.near.craft`))]));
    const [W, H, L] = shape.info.size;
    const jets = shape.info.lamps.filter((l) => l.kind === 'lift' || l.kind === 'jet').map((l) => ({ ...l, r: min(l.r, 0.25) }));
    const cells = cellsOf(name);
    const views = [
      // Seen from port: z runs to the right, so aft is to the left.
      { cell: cells.side, size: [L, H], at: (p) => [p[2], p[1], p[0]], air: true, slope: 0.25 },
      { cell: cells.top, size: [L, W], at: (p) => [p[2], p[0], p[1]], air: true },
      { cell: cells.tail, size: [W, H], at: (p) => [p[0], p[1], -p[2]], slope: 0 },
    ];
    for (const { cell, size, at, air, slope } of views) {
      const [x0, y0, w, h] = cell;
      const [px, py] = [size[0] / w, size[1] / h];
      const level = size[1] === H ? 0 : W / 2;
      const put = (p) => {
        const [a, b, d] = at(p);
        return [(a + size[0] / 2) / px - 0.5, h - (b + level) / py - 0.5, d];
      };
      const shot = shoot(shape, { w, h, at: put });
      const blown = air ? carry(shot, w, h, false, 0, [px, py], 0.3, 0.5) : new Float32Array(w * h);
      const washed = slope === undefined ? new Float32Array(w * h) : carry(shot, w, h, true, slope, [py, px], 0.15, 0.36);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const o = y * w + x;
          const [a, b] = [(x + 0.5) * px - size[0] / 2, (h - y - 0.5) * py - level];
          // Hot gas clings to the body behind each jet and thins out aft and to the sides.
          let soot = 0;
          for (const { at: p, kind, r } of jets) {
            const [ja, jb] = put(p).map((v, i) => (i ? (h - v - 0.5) * py - level : (v + 0.5) * px - size[0] / 2));
            if (cell === cells.top && kind === 'lift') continue;
            if (!air) soot += exp(-((hypot(a - ja, b - jb) / (r * 2.6)) ** 2));
            else if (kind === 'lift') {
              const aft = ja - a + r;
              if (aft > 0) soot += smooth(0, r, aft) * exp(-aft / (r * 5)) * exp(-(((b - jb) / (r * 1.6 + aft * 0.35)) ** 2));
            } else soot += exp(-max(0, a - ja) / (r * 1.8)) * exp(-(((b - jb) / (r * 2.4)) ** 2));
          }
          const strand = 0.45 + 0.75 * wave(b / 0.02, 91) * wave(b / 0.07 + a * 0.4, 92) * 1.6;
          const t = ((y0 + y) * PAGE + x0 + x) * 3;
          page[t] = round(255 * clamp(blown[o]));
          page[t + 1] = round(255 * clamp(washed[o]));
          page[t + 2] = round(255 * clamp(soot * strand));
        }
    }
  }
  const { status, stderr } = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${PAGE}x${PAGE}`, '-i', '-', out], { input: page });
  if (status) throw new Error(String(stderr));
}

if (process.argv[1] === import.meta.filename) await drawGrime(process.argv[2], process.argv[3]);
