// Hair as strands: which way it runs and how it lies in locks is read off the photograph, every strand is drawn anew.
import { toLinear } from './pix.mjs';

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Black hair is not black. */
const DARKEST = 0.024;

/** Running mean over 2r + 1 texels both ways, twice. */
function blur(a, w, h, r) {
  let [from, to] = [Float32Array.from(a), new Float32Array(a.length)];
  const k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++)
    for (const [n, m, step, row] of [[w, h, 1, w], [h, w, w, 1]]) {
      for (let j = 0; j < m; j++) {
        const o = j * row;
        const [first, last] = [from[o], from[o + (n - 1) * step]];
        let s = first * (r + 1);
        for (let i = 1; i <= r; i++) s += i < n ? from[o + i * step] : last;
        for (let i = 0, p = o; i < n; i++, p += step) {
          to[p] = s * k;
          s += (i + r + 1 < n ? from[p + (r + 1) * step] : last) - (i - r > 0 ? from[p - r * step] : first);
        }
      }
      [from, to] = [to, from];
    }
  return from;
}

/** Mean of `a` where `w` is, around every texel. */
function local(a, w, W, H, r) {
  const [s, n] = [new Float32Array(a.length), blur(w, W, H, r)];
  for (let i = 0; i < s.length; i++) s[i] = a[i] * w[i];
  const out = blur(s, W, H, r);
  for (let i = 0; i < s.length; i++) out[i] /= Math.max(n[i], 1e-5);
  return out;
}

/** Everything that changes slowly is looked at in half the size: value of four texels. */
function half(w, h, f) {
  const [W, H] = [w >> 1, h >> 1];
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * w + x) * 2;
    out[y * W + x] = (f(i) + f(i + 1) + f(i + w) + f(i + w + 1)) / 4;
  }
  return out;
}
/** Smooth value of a half-sized field at a texel. */
const between = (a, W, H, x, y) => {
  const [u, v] = [Math.max(0, x / 2 - 0.25), Math.max(0, y / 2 - 0.25)];
  const [i, j] = [Math.min(W - 2, u | 0), Math.min(H - 2, v | 0)];
  const [p, q, o] = [Math.min(1, u - i), Math.min(1, v - j), j * W + i];
  return (a[o] * (1 - p) + a[o + 1] * p) * (1 - q) + (a[o + W] * (1 - p) + a[o + W + 1] * p) * q;
};

/** Colour of a picture as seen from further off, linear. */
export function softened(px, size, r) {
  const N = size >> 1;
  const soft = [0, 1, 2].map((c) => blur(half(size, size, (i) => toLinear[px[i * 4 + c]]), N, N, r));
  return (x, y) => soft.map((a) => between(a, N, N, x, y));
}

/**
 * Noise drawn out along the hair, about 0 and within 2.5 of it: fine strands, and bundles of them. `light`, `hair` (its share) and `fall`
 * (which way it would hang, across and down) are half as large as the picture of `w` by `h`; `wanted`: whether a texel shows hair.
 */
function strands(light, hair, fall, w, h, pace, wanted) {
  const [W, H] = [w >> 1, h >> 1];
  const n = W * H;
  const r = (v) => Math.max(1, Math.round((v * pace) / 5800));
  const dark = light.map((v) => Math.log(v + 0.01));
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
  // Where they cross or curl on it, they lie as they would fall.
  const [va, vb, ve] = [a, b, e].map((v) => blur(v, W, H, r(13)));
  for (let i = 0; i < n; i++) {
    const [fx, fy] = [fall[0][i], fall[1][i]];
    const l = fx * fx + fy * fy || 1;
    const clear = Math.hypot(va[i], vb[i]) / (ve[i] + 1e-7);
    const trust = smooth(0.2, 0.6, clear) / (Math.hypot(va[i], vb[i]) + 1e-9);
    va[i] = va[i] * trust + (0.45 * (fx * fx - fy * fy)) / l;
    vb[i] = vb[i] * trust + (0.9 * fx * fy) / l;
  }
  const [sa, sb] = [va, vb].map((v) => blur(v, W, H, r(12)));
  const [cx, cy] = [new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const t = Math.atan2(sb[i], sa[i]) / 2;
    cx[i] = Math.cos(t);
    cy[i] = Math.sin(t);
  }
  let seed = 7;
  const speck = new Float32Array(w * h);
  for (let i = 0; i < speck.length; i++) speck[i] = ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0xffffff - 0.5;
  const smear = (from, length) => {
    const out = new Float32Array(w * h);
    let sum = 0;
    let count = 0;
    for (let i = 0; i < out.length; i++) {
      if (!wanted(i)) continue;
      let s = from[i];
      for (let way = -1; way < 2; way += 2) {
        let x = (i % w) + 0.5;
        let y = ((i / w) | 0) + 0.5;
        const at = (y >> 1) * W + (x >> 1);
        let dx = cx[at] * way;
        let dy = cy[at] * way;
        for (let q = 0; q < length; q++) {
          x += dx;
          y += dy;
          if (x < 0 || y < 0 || x >= w || y >= h) break;
          s += from[(y | 0) * w + (x | 0)];
          const j = (y >> 1) * W + (x >> 1);
          const turn = cx[j] * dx + cy[j] * dy < 0 ? -1 : 1;
          dx = cx[j] * turn;
          dy = cy[j] * turn;
        }
      }
      out[i] = s;
      sum += s * s;
      count++;
    }
    const unit = 1 / Math.sqrt(sum / Math.max(1, count));
    for (let i = 0; i < out.length; i++) out[i] = Math.min(2.5, Math.max(-2.5, out[i] * unit));
    return out;
  };
  const long = Math.max(6, Math.round((26 * pace) / 2900));
  return [smear(speck, long), smear(blur(speck, w, h, 1), Math.round(long * 1.4))];
}

/** Slow noise within about -1..1, a wave as long as `r` texels. */
function drift(n, r) {
  let seed = 11;
  const a = blur(Float32Array.from({ length: n * n }, () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 8) / 0xffffff - 0.5), n, n, r);
  let most = 0;
  for (let i = 0; i < a.length; i += 7) most += a[i] * a[i];
  const unit = 0.6 / Math.sqrt((most * 7) / a.length);
  return a.map((v) => v * unit);
}

/** Redraws hair in one colour `tone`, locks and strands lighter and darker around it. */
function paint(light, hair, [fine, bundles], tone, w, h, pace, wanted) {
  const [W, H] = [w >> 1, h >> 1];
  const r = (v) => Math.max(1, Math.round((v * pace) / 5800));
  const [near, far] = [local(light, hair, W, H, r(4)), local(light, hair, W, H, r(60))];
  let [sum, all] = [0, 0];
  for (let i = 0; i < light.length; i++) {
    sum += light[i] * hair[i];
    all += hair[i];
  }
  const mean = sum / Math.max(1e-6, all);
  const lies = near.map((v, i) => Math.min(1.7, Math.max(0.45, ((v + 0.004) / (far[i] + 0.004)) ** 0.7)) * Math.min(1.25, Math.max(0.8, ((far[i] + 0.004) / (mean + 0.004)) ** 0.3)));
  const out = new Float32Array(w * h * 3);
  // Pale hair lets light through: its strands stand out less.
  const crisp = 1 - 0.5 * smooth(0.04, 0.22, tone[1]);
  for (let i = 0; i < w * h; i++) {
    if (!wanted(i)) continue;
    const own = between(lies, W, H, i % w, (i / w) | 0) * Math.exp((0.33 * fine[i] + 0.18 * bundles[i] - 0.07) * crisp);
    for (let c = 0; c < 3; c++) out[i * 3 + c] = tone[c] * own;
  }
  return out;
}

const luma = (px, i) => toLinear[px[i * 4]] * 0.2126 + toLinear[px[i * 4 + 1]] * 0.7152 + toLinear[px[i * 4 + 2]] * 0.0722;
/** The usual colour of what counts, no darker than hair is and no redder. */
function toneOf(px, share) {
  const s = [0, 0, 0, 0];
  for (let i = 0; i * 4 < px.length; i += 3) if (share(i) > 0.7) for (let c = 0; c < 4; c++) s[c] += c < 3 ? toLinear[px[i * 4 + c]] : 1;
  if (!s[3]) return null;
  const c = s.slice(0, 3).map((v) => v / s[3]);
  const up = Math.max(1, DARKEST / (c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722));
  return [Math.min(c[0], c[1] * 2) * up, c[1] * up, Math.max(c[2], c[1] * 0.35) * up];
}

/**
 * The hair of a head: draws its strands into `px`, with skin between them along the hairline. `share`: of hair in every texel, which
 * thins out into single strands over tinted skin, further where `soft` is 1; `shown`: 1 where the picture shows any of the head; `fall`: see
 * `strands`; `pace`: texels per metre.
 * Returns its colours, to be laid over the skin by `share`, and the usual one, linear.
 */
export function groom(px, size, share, shown, soft, fall, pace) {
  const tone = toneOf(px, (i) => share[i]);
  if (!tone) return { colours: null, tone };
  const N = size >> 1;
  const r = (metres) => Math.max(1, Math.round((metres * pace) / 2));
  const [own, there, light] = [half(size, size, (i) => share[i]), half(size, size, (i) => shown[i]), half(size, size, (i) => luma(px, i))];
  // Beyond the edge the strands go on, so that some of them can stick out.
  const [narrow, broad, thin] = [local(own, there, N, N, r(0.004)), local(own, there, N, N, r(0.008)), half(size, size, (i) => soft[i])];
  const wide = narrow.map((v, i) => v + (broad[i] - v) * thin[i]);
  const ragged = drift(N, r(0.005));
  const reach = new Float32Array(size * size);
  for (let i = 0; i < reach.length; i++) reach[i] = shown[i] ? between(wide, N, N, i % size, (i / size) | 0) : 0;
  const wanted = (i) => reach[i] > 0.03;
  const drawn = strands(light, own, fall, size, size, pace, wanted);
  const colours = paint(light, own.map((v, i) => Math.max(v, wide[i] * 0.02)), drawn, tone, size, size, pace, wanted);
  const bare = own.map((v, i) => (v < 0.02 ? there[i] : 0));
  const beside = blur(bare, N, N, r(0.01));
  const skin = [0, 1, 2].map((c) => local(half(size, size, (i) => toLinear[px[i * 4 + c]]), bare, N, N, r(0.01)));
  for (let i = 0; i < reach.length; i++) {
    const v = reach[i];
    if (v < 0.01) {
      share[i] = 0;
      continue;
    }
    const [x, y] = [i % size, (i / size) | 0];
    const edge = smooth(0, 0.2, v) * smooth(1, 0.8, v);
    const single = smooth(0.34, 0.66, v + (drawn[0][i] * 0.2 + drawn[1][i] * 0.16 + between(ragged, N, N, x, y) * 0.16) * edge);
    share[i] = single + (1 - single) * 0.42 * smooth(0.08, 0.7, v);
    const clear = smooth(0, 0.03, beside[(y >> 1) * N + (x >> 1)]);
    if (share[i] < 0.99 && clear) for (let c = 0; c < 3; c++) px[i * 4 + c] = encode(toLinear[px[i * 4 + c]] * (1 - clear) + between(skin[c], N, N, x, y) * clear);
  }
  return { colours, tone };
}

/** Redraws cut-out hair in the colour of the rest of it. */
export function groomCards(px, w, h, tone) {
  const hair = half(w, h, (i) => px[i * 4 + 3] / 255);
  const light = half(w, h, (i) => luma(px, i));
  const fall = [new Float32Array(hair.length), new Float32Array(hair.length).fill(1)];
  const wanted = (i) => px[i * 4 + 3] > 2;
  const pace = 2 * w;
  const colours = paint(light, hair, strands(light, hair, fall, w, h, pace, wanted), tone ?? toneOf(px, (i) => px[i * 4 + 3] / 255) ?? [DARKEST, DARKEST, DARKEST], w, h, pace, wanted);
  for (let i = 0; i < w * h; i++) if (wanted(i)) for (let c = 0; c < 3; c++) px[i * 4 + c] = encode(colours[i * 3 + c]);
}

export const encode = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

/** Lets what is `shown` run out by `far` texels, which keeps seams of the picture from showing when it shrinks. */
export function bleed(px, shown, size, far) {
  const done = Uint8Array.from(shown);
  const words = new Uint32Array(px.buffer, px.byteOffset, size * size);
  let edge = [];
  for (let i = 0; i < done.length; i++) if (done[i] && (!done[i - 1] || !done[i + 1] || !done[i - size] || !done[i + size])) edge.push(i);
  for (let pass = 0; pass < far && edge.length; pass++) {
    const next = [];
    for (const i of edge) {
      const x = i % size;
      for (const j of [x > 0 ? i - 1 : i, x < size - 1 ? i + 1 : i, i - size, i + size]) {
        if (j < 0 || j >= done.length || done[j]) continue;
        done[j] = 1;
        words[j] = words[i];
        next.push(j);
      }
    }
    edge = next;
  }
}
