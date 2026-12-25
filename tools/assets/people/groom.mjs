// Hair as strands: which way it runs and how it lies in locks is read off the photograph, every strand is drawn anew.
import { toLinear } from './pix.mjs';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const luma = (px, i) => toLinear[px[i * 4]] * 0.2126 + toLinear[px[i * 4 + 1]] * 0.7152 + toLinear[px[i * 4 + 2]] * 0.0722;
/** Black hair is not black. */
const DARKEST = 0.024;

/** Running mean over 2r + 1 texels both ways, twice. */
function blur(a, w, h, r) {
  let [from, to] = [Float32Array.from(a), new Float32Array(a.length)];
  for (let pass = 0; pass < 2; pass++)
    for (const [n, m, step, row] of [[w, h, 1, w], [h, w, w, 1]]) {
      for (let j = 0; j < m; j++) {
        const o = j * row;
        const at = (i) => from[o + Math.min(n - 1, Math.max(0, i)) * step];
        let s = 0;
        for (let i = -r; i <= r; i++) s += at(i);
        for (let i = 0; i < n; i++) {
          to[o + i * step] = s / (2 * r + 1);
          s += at(i + r + 1) - at(i - r);
        }
      }
      [from, to] = [to, from];
    }
  return from;
}

/** Mean of `a` where `w` is, around every texel. */
export function local(a, w, W, H, r) {
  const [s, n] = [blur(a.map((v, i) => v * w[i]), W, H, r), blur(w, W, H, r)];
  return s.map((v, i) => v / Math.max(n[i], 1e-5));
}

/**
 * `hair`: its share in every texel; `known`: 1 where the picture shows something; `fall`: which way it would hang there, across and down;
 * `pace`: texels per metre. Returns the strands, about 0 and within 2.5 of it, fine ones and bundles.
 */
function strands(px, W, H, hair, fall, pace) {
  const n = W * H;
  const k = pace / 2900;
  const r = (v) => Math.max(1, Math.round(v * k));
  const dark = Float32Array.from({ length: n }, (_, i) => Math.log(luma(px, i) + 0.01));
  const mean = local(dark, hair, W, H, r(12));
  const d = blur(dark.map((v, i) => (v - mean[i]) * hair[i]), W, H, 1);
  // Strands run across the steepest change of light.
  const [a, b, e] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const [gx, gy] = [d[i + 1] - d[i - 1], d[i + W] - d[i - W]];
      a[i] = gy * gy - gx * gx;
      b[i] = -2 * gx * gy;
      e[i] = gx * gx + gy * gy;
    }
  const [va, vb, ve] = [a, b, e].map((v) => blur(v, W, H, r(11)));
  for (let i = 0; i < n; i++) {
    const [fx, fy] = [fall[0][i], fall[1][i]];
    const l = fx * fx + fy * fy || 1;
    va[i] = va[i] / (ve[i] + 1e-6) + (0.3 * (fx * fx - fy * fy)) / l;
    vb[i] = vb[i] / (ve[i] + 1e-6) + (0.3 * 2 * fx * fy) / l;
  }
  const [sa, sb] = [va, vb].map((v) => blur(v, W, H, r(7)));
  const [cx, cy] = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const t = Math.atan2(sb[i], sa[i]) / 2;
    [cx[i], cy[i]] = [Math.cos(t), Math.sin(t)];
  }
  let seed = 7;
  const speck = Float32Array.from({ length: n }, () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0xffffff - 0.5);
  /** Noise smeared along the strands. */
  const smear = (from, length) => {
    const out = new Float32Array(n);
    let [sum, count] = [0, 0];
    for (let i = 0; i < n; i++) {
      if (hair[i] < 0.02) continue;
      let s = from[i];
      for (const way of [1, -1]) {
        let [x, y, dx, dy] = [(i % W) + 0.5, Math.floor(i / W) + 0.5, cx[i] * way, cy[i] * way];
        for (let q = 0; q < length; q++) {
          x += dx;
          y += dy;
          if (x < 0 || y < 0 || x >= W || y >= H) break;
          const j = (y | 0) * W + (x | 0);
          s += from[j];
          const turn = cx[j] * dx + cy[j] * dy < 0 ? -1 : 1;
          [dx, dy] = [cx[j] * turn, cy[j] * turn];
        }
      }
      out[i] = s;
      sum += s * s;
      count++;
    }
    const unit = 1 / Math.sqrt(sum / Math.max(1, count));
    return out.map((v) => Math.min(2.5, Math.max(-2.5, v * unit)));
  };
  return [smear(speck, r(26)), smear(blur(speck, W, H, r(2)), r(34))];
}

/** Redraws hair in one colour `tone`, locks and strands lighter and darker around it. */
function paint(px, W, H, weight, [fine, bundles], tone, pace, into) {
  const r = (v) => Math.max(1, Math.round((v * pace) / 2900));
  const light = Float32Array.from({ length: W * H }, (_, i) => luma(px, i));
  const [near, far] = [local(light, weight, W, H, r(4)), local(light, weight, W, H, r(60))];
  let [sum, all] = [0, 0];
  for (let i = 0; i < light.length; i++) [sum, all] = [sum + light[i] * weight[i], all + weight[i]];
  const mean = sum / Math.max(1e-6, all);
  for (let i = 0; i < light.length; i++) {
    if (weight[i] < 0.01) continue;
    const lock = Math.min(1.7, Math.max(0.45, ((near[i] + 0.004) / (far[i] + 0.004)) ** 0.7));
    const patch = Math.min(1.25, Math.max(0.8, ((far[i] + 0.004) / (mean + 0.004)) ** 0.3));
    const own = lock * patch * Math.exp(0.3 * fine[i] + 0.26 * bundles[i] - 0.08);
    for (let c = 0; c < 3; c++) into[i * 3 + c] = tone[c] * own;
  }
}

/** The usual colour of what counts, no darker than hair is and no redder. */
function toneOf(px, weight) {
  const s = [0, 0, 0, 0];
  for (let i = 0; i < weight.length; i += 3) if (weight[i] > 0.7) for (let c = 0; c < 4; c++) s[c] += c < 3 ? toLinear[px[i * 4 + c]] : 1;
  if (!s[3]) return null;
  const c = s.slice(0, 3).map((v) => v / s[3]);
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const up = Math.max(1, DARKEST / l);
  return [Math.min(c[0], c[1] * 2) * up, c[1] * up, Math.max(c[2], c[1] * 0.35) * up];
}

/**
 * The hair of a head. `shown`: 1 where the picture shows any of the head. Fills `hair` with a line of single strands along its edge.
 * Returns its colours, linear, and their mean.
 */
export function groom(px, size, hair, shown, fall, pace) {
  const n = size * size;
  const r = (m) => Math.max(1, Math.round(m * pace));
  const tone = toneOf(px, hair);
  const colours = new Float32Array(n * 3);
  if (!tone) return { colours, tone: null };
  // Beyond the edge the strands go on, so that some of them can stick out.
  const wide = local(hair, shown, size, size, r(0.0035));
  const reach = wide.map((v, i) => (shown[i] && v > 0.03 ? 1 : 0));
  const drawn = strands(px, size, size, reach, fall, pace);
  paint(px, size, size, reach.map((v, i) => v * Math.max(0.02, hair[i])), drawn, tone, pace, colours);
  for (let i = 0; i < n; i++) hair[i] = shown[i] ? smooth(0.36, 0.64, wide[i] + (drawn[0][i] * 0.09 + drawn[1][i] * 0.07) * smooth(0, 0.15, wide[i]) * smooth(1, 0.85, wide[i])) : 0;
  return { colours, tone };
}

/** Colours of cut-out hair, like the rest of it. */
export function groomCards(px, w, h, tone) {
  const n = w * h;
  const pace = 2900 * (w / 2048) * 1.4;
  const hair = Float32Array.from({ length: n }, (_, i) => px[i * 4 + 3] / 255);
  const down = [new Float32Array(n), new Float32Array(n).fill(1)];
  const drawn = strands(px, w, h, hair, down, pace);
  const colours = new Float32Array(n * 3);
  paint(px, w, h, hair, drawn, tone ?? toneOf(px, hair) ?? [DARKEST, DARKEST, DARKEST], pace, colours);
  return colours;
}

/** Lets the edge of what is `shown` run out by `far` texels, which keeps seams of the picture from showing when it shrinks. `each`: takes over texel `from` at `to`. */
export function bleed(shown, size, far, each) {
  const done = Uint8Array.from(shown);
  let edge = [];
  for (let i = 0; i < done.length; i++) if (done[i]) edge.push(i);
  for (let pass = 0; pass < far && edge.length; pass++) {
    const next = [];
    for (const i of edge) {
      const x = i % size;
      for (const j of [x > 0 ? i - 1 : i, x < size - 1 ? i + 1 : i, i - size, i + size]) {
        if (j < 0 || j >= done.length || done[j]) continue;
        done[j] = 1;
        each(j, i);
        next.push(j);
      }
    }
    edge = next;
  }
}
