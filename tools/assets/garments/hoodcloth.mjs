// Cloth for a hood out of the pictures of its jacket: plain places of them laid together at random, then seams, stitches and a channel for the cord drawn where the pattern has them.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { pixels, smooth } from '../people/pix.mjs';
import { random } from '../people/shell.mjs';

/** Points across the pictures, and to the metre: as many as jackets have. */
const [SIZE, SCALE] = [1024, 1100];
/** Where the outside of a jacket is plain, and its lining, as [x0, y0, x1, y1]; the colour of thread, and of worn edges. */
const CLOTHS = {
  leatherhood_f: { outer: [[98, 150, 244, 420], [830, 610, 955, 690], [830, 830, 950, 950], [835, 350, 960, 530]], inner: [[270, 680, 565, 790]], thread: [104, 104, 102], worn: [92, 90, 88] },
  parka_f: { outer: [[210, 110, 335, 300], [390, 150, 525, 300], [215, 355, 520, 560], [745, 570, 985, 780]], inner: [[235, 868, 530, 972]], thread: [172, 143, 98], worn: [158, 134, 98] },
};
/** Each side of a hood has a place of its own, its lining below: how wide and high these are, and what of the pattern is at their edges, in metres. */
const [WIDE, HIGH, BACK, FRONT, TOP] = [0.44, 0.455, -0.215, 0.175, 1.785];

/** Where a point of the pattern lies in the pictures, seen from the outside or the inside. */
export const place = ([u, v], side, inside) => [(side > 0 ? 0 : WIDE) + (side > 0 === inside ? u - BACK : FRONT - u), (inside ? HIGH : 0) + TOP - v].map((c) => (c * SCALE) / SIZE);

/** Lays pieces of `from` together to `w` by `h` points; `from` has `deep` numbers a point. Each piece is the best of some at random for where it overlaps. */
function quilt(from, deep, rects, w, h, r, [size, lap, tries] = [72, 22, 90]) {
  const out = new Float32Array(w * h * deep);
  const areas = rects.map(([a, b, c, d]) => (c - a - size) * (d - b - size));
  const all = areas.reduce((s, a) => s + a, 0);
  for (let y0 = 0; y0 < h; y0 += size - lap) for (let x0 = 0; x0 < w; x0 += size - lap) {
    let best = [Infinity];
    for (let t = 0; t < tries; t++) {
      let pick = r() * all;
      const [a, b, c, d] = rects[areas.findIndex((s) => (pick -= s) <= 0)] ?? rects[0];
      const [sx, sy] = [Math.floor(a + r() * (c - a - size)), Math.floor(b + r() * (d - b - size))];
      let sum = 0;
      for (let y = 0; y < size && y0 + y < h; y += 2) for (let x = 0; x < size && x0 + x < w; x += 2) {
        if (!((x < lap && x0) || (y < lap && y0))) continue;
        const [o, i] = [((y0 + y) * w + x0 + x) * deep, ((sy + y) * SIZE + sx + x) * deep];
        for (let k = 0; k < deep; k++) sum += (out[o + k] - from[i + k]) ** 2;
      }
      if (sum < best[0]) best = [sum, sx, sy];
    }
    const [, sx, sy] = best;
    for (let y = 0; y < size && y0 + y < h; y++) for (let x = 0; x < size && x0 + x < w; x++) {
      const by = Math.min(x0 ? smooth(0, lap, x + 0.5) : 1, y0 ? smooth(0, lap, y + 0.5) : 1);
      const [o, i] = [((y0 + y) * w + x0 + x) * deep, ((sy + y) * SIZE + sx + x) * deep];
      for (let k = 0; k < deep; k++) out[o + k] += (from[i + k] - out[o + k]) * by;
    }
  }
  return out;
}

/** Distance to a line, and how far along it that is. */
function near(line, u, v) {
  let [best, at, sum] = [Infinity, 0, 0];
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1];
    const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
    const l = Math.hypot(dx, dy) || 1e-9;
    const t = Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / l / l));
    const d = Math.hypot(u - ax - dx * t, v - ay - dy * t);
    if (d < best) (best = d), (at = sum + l * t);
    sum += l;
  }
  return [best, at];
}
const bump = (x, w) => Math.exp(-((x / w) ** 2));
/** Smooth noise along a line, by its place in metres. */
const wave = (r) => {
  const own = Array.from({ length: 512 }, () => r() * 2 - 1);
  return (x) => {
    const i = Math.floor(x);
    return own[i & 511] + (own[(i + 1) & 511] - own[i & 511]) * smooth(0, 1, x - i);
  };
};

/** Writes colour, relief and [occlusion, roughness, metal] of the hood of a jacket into `dir`, from those of the jacket; returns the files. `cap`: the pattern of each side. */
export function hoodCloth(name, files, cap, dir) {
  const { outer, inner, thread, worn } = CLOTHS[name];
  const r = random(11);
  const [color, normal, rough] = files.map((f) => pixels(f, SIZE).data);
  const from = new Float32Array(SIZE * SIZE * 8);
  for (let i = 0; i < SIZE * SIZE; i++) from.set([color[i * 4], color[i * 4 + 1], color[i * 4 + 2], normal[i * 4], normal[i * 4 + 1], rough[i * 4], rough[i * 4 + 1], rough[i * 4 + 2]], i * 8);
  const [w, h] = [WIDE, HIGH].map((m) => Math.floor(m * SCALE));
  const [soft, pucker, patchy] = [wave(r), wave(r), wave(r)];
  const out = [0, 1, 2].map(() => Buffer.alloc(SIZE * SIZE * 3, 128));
  for (const side of [1, -1]) {
    const { low, crown, face } = cap[side];
    const cloth = quilt(from, 8, outer, w, h, r);
    const lining = quilt(from, 8, inner, w, h, r);
    for (const inside of [false, true]) {
      const relief = new Float32Array(w * h);
      const paint = new Float32Array(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const [a, v] = [(x + 0.5) / SCALE, TOP - (y + 0.5) / SCALE];
        const u = side > 0 === inside ? a + BACK : FRONT - a;
        const [[f, fs], [c, cs], [n, ns]] = [face, crown, low].map((line) => near(line, u, v));
        const o = y * w + x;
        let [up, sewn, dark, used] = [0, 0, 0, 0];
        // Two rows beside a seam, one behind the cord, one where the lining begins.
        const rows = inside ? [[f, fs, 0.034]] : [[f, fs, 0.0225], [c, cs, 0.0055], [n, ns, 0.0055]];
        for (const [d, s, at] of rows) {
          const off = Math.abs(d - at);
          const step = (s / 0.0042) % 1;
          const stitch = bump(off, 0.0007) * smooth(0, 0.14, step) * smooth(0.82, 0.68, step);
          up += -0.0005 * bump(off, 0.0016) + 0.00045 * stitch;
          sewn = Math.max(sewn, stitch);
          dark += 0.3 * bump(off, 0.0016);
        }
        for (const [d, s, deep] of inside ? [[c, cs, 1]] : [[c, cs, 1], [n, ns, 0.8]]) {
          up += -0.0011 * deep * bump(d, 0.0011) + 0.0005 * pucker(s / 0.0055 + deep * 40) * Math.exp(-d / 0.008);
          dark += 0.55 * bump(d, 0.0014);
          used += 0.5 * bump(d - 0.0028, 0.0016);
        }
        if (!inside) {
          up += 0.0013 * Math.sin(Math.PI * Math.min(1, f / 0.0225)) ** 0.8 + 0.0011 * bump(f - 0.011, 0.0032) + 0.00035 * soft(fs / 0.007) * smooth(0.028, 0.012, f);
          used += bump(f, 0.0024) + 0.5 * bump(f - 0.011, 0.0018) * smooth(-0.2, 0.7, patchy(fs / 0.021));
        } else used += 0.6 * bump(f, 0.002);
        relief[o] = up;
        paint.set([sewn, Math.min(0.75, dark), Math.min(1, used * smooth(-0.6, 0.6, patchy((fs + cs * 2) / 0.012 + 77))), f], o * 4);
      }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = y * w + x;
        const [sewn, dark, used, f] = paint.subarray(o * 4, o * 4 + 4);
        const own = inside && f > 0.034 ? lining : cloth;
        const q = own.subarray(o * 8, o * 8 + 8);
        const [l, e, t, d] = [relief[y * w + Math.max(0, x - 1)], relief[y * w + Math.min(w - 1, x + 1)], relief[Math.max(0, y - 1) * w + x], relief[Math.min(h - 1, y + 1) * w + x]];
        const n = [q[3] / 127.5 - 1 - ((e - l) * SCALE) / 2, q[4] / 127.5 - 1 + ((d - t) * SCALE) / 2];
        const k = 1 / Math.hypot(...n, 1);
        const at = ((y + (inside ? h : 0)) * SIZE + x + (side > 0 ? 0 : w)) * 3;
        for (let c = 0; c < 3; c++) out[0][at + c] = ((q[c] + (worn[c] - q[c]) * used * 0.55) * (1 - dark * 0.7) * (1 - sewn)) + thread[c] * sewn;
        out[1].set([(n[0] * k + 1) * 127.5, (n[1] * k + 1) * 127.5, (k + 1) * 127.5].map(Math.round), at);
        out[2].set([q[5] * (1 - dark), q[6] + (165 - q[6]) * Math.max(sewn, used * 0.35), q[7] * (1 - sewn)].map((c) => Math.round(Math.min(255, Math.max(0, c)))), at);
      }
    }
  }
  return ['color.jpg', 'normal.png', 'rough.jpg'].map((file, i) => {
    const path = join(dir, `hood-${file}`);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${SIZE}x${SIZE}`, '-i', '-', '-frames:v', '1', '-pix_fmt', i === 1 ? 'rgb24' : 'yuvj444p', '-q:v', '2', path], { input: out[i] });
    return path;
  });
}
