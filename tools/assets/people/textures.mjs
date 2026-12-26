// One avatar's pictures: colour, with the dyeable cloth of the body and the hair of the head in alpha; normal and gloss as three grey planes; cut-out hair.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Region } from './bodies.mjs';
import { FOLDS } from './folds.mjs';
import { bleed, encode, groom, groomCards, softened } from './groom.mjs';
import { pixels, smooth, toLinear } from './pix.mjs';
import { random } from './shell.mjs';

/** Pictures come in three sizes: everybody's first, everybody's, and the colours of whoever stands close. */
const SIZE = 1024;
const SMALL = 256;
const LARGE = 2048;

/** Writes `out`.avif. */
export function avif(rgba, w, h, out, { quality, scale = 1, gray = false }) {
  const dir = mkdtempSync(join(tmpdir(), 'people-'));
  const raw = join(dir, 'a.raw');
  const png = join(dir, 'a.png');
  writeFileSync(raw, rgba);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', gray ? 'gray' : 'rgba', '-s', `${w}x${h}`, '-i', raw, '-vf', `scale=${Math.round(w * scale)}:${Math.round(h * scale)}:flags=area`, png]);
  execFileSync('avifenc', ['-s', '6', '-j', '2', '-q', String(quality), '--qalpha', '45', '-y', gray ? '400' : '420', png, `${out}.avif`], { stdio: 'ignore' });
  rmSync(dir, { recursive: true });
  return statSync(`${out}.avif`).size;
}

/** Region of every texel: triangles drawn into the map, then grown over the gaps between them. */
function chart(body, part, size) {
  const map = new Uint8Array(size * size).fill(255);
  const { tris, uv, region } = body;
  for (let i = 0; i < tris.length; i += 3) {
    if (body.part[tris[i]] !== part) continue;
    const p = [0, 1, 2].map((k) => [uv[tris[i + k] * 2] * size, uv[tris[i + k] * 2 + 1] * size]);
    const r = region[tris[i]];
    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const x1 = Math.min(size - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const y1 = Math.min(size - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const e = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    const area = e(p[0], p[1], p[2][0], p[2][1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const s = Math.sign(area);
        if (e(p[0], p[1], x + 0.5, y + 0.5) * s >= -0.5 && e(p[1], p[2], x + 0.5, y + 0.5) * s >= -0.5 && e(p[2], p[0], x + 0.5, y + 0.5) * s >= -0.5) map[y * size + x] = r;
      }
  }
  let edge = [];
  for (let k = 0; k < map.length; k++) if (map[k] !== 255) edge.push(k);
  for (let pass = 0; pass < 48 && edge.length; pass++) {
    const next = [];
    for (const k of edge) {
      const x = k % size;
      for (const n of [x > 0 ? k - 1 : k, x < size - 1 ? k + 1 : k, k - size, k + size]) {
        if (map[n] !== 255) continue;
        map[n] = map[k];
        next.push(n);
      }
    }
    edge = next;
  }
  return map;
}

/** A value of the vertices of a part, for every texel, reaching a little beyond the edges. */
function field(body, part, size, values) {
  const out = new Float32Array(size * size).fill(NaN);
  const { tris, uv } = body;
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    if (body.part[t[0]] !== part) continue;
    const [a, b, c] = t.map((v) => [uv[v * 2] * size, uv[v * 2 + 1] * size]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])) - 1); y <= Math.min(size - 1, Math.max(a[1], b[1], c[1]) + 1); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])) - 1); x <= Math.min(size - 1, Math.max(a[0], b[0], c[0]) + 1); x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const v = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area;
        const w = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
        const off = 1.5 / Math.sqrt(Math.abs(area));
        if (v < -off || w < -off || v + w > 1 + off) continue;
        const strict = v >= 0 && w >= 0 && v + w <= 1;
        if (strict || Number.isNaN(out[y * size + x])) out[y * size + x] = values[t[0]] * (1 - v - w) + values[t[1]] * v + values[t[2]] * w;
      }
  }
  return out;
}

/** Prints and loud pieces under a jacket: greyer and darker. */
function hush(px, k) {
  const c = [toLinear[px[k]], toLinear[px[k + 1]], toLinear[px[k + 2]]];
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const loud = Math.max(...c) - Math.min(...c);
  const down = Math.min(1, (0.4 - loud) / Math.max(l, 1e-4));
  for (let a = 0; a < 3; a++) px[k + a] = encode(Math.max(0, (l + (c[a] - l) * 0.4) * Math.max(0.3, down)));
}

const luma = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** Red and blue of real skin as multiples of green, by brightness: from the lightest to the darkest measured. */
const measured = (l) => {
  const t = smooth(0.05, 0.24, l);
  return [2.0 - 0.33 * t, 0.62 + 0.09 * t];
};

/** Average colour of the marked texels in a coarse grid, blurred, for the slow changes of tone. */
function slow(px, size, weight) {
  const cells = 32;
  const step = size / cells;
  let g = new Float32Array(cells * cells * 4);
  for (let y = 0; y < size; y += 2)
    for (let x = 0; x < size; x += 2) {
      const w = weight(y * size + x);
      if (w < 0.5) continue;
      const k = (y * size + x) * 4;
      const o = (Math.floor(y / step) * cells + Math.floor(x / step)) * 4;
      for (let a = 0; a < 3; a++) g[o + a] += toLinear[px[k + a]];
      g[o + 3]++;
    }
  for (let pass = 0; pass < 2; pass++) {
    const from = g.slice();
    g = new Float32Array(from.length);
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++)
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const [a, b] = [x + i, y + j];
            if (a < 0 || b < 0 || a >= cells || b >= cells) continue;
            for (let c = 0; c < 4; c++) g[(y * cells + x) * 4 + c] += from[(b * cells + a) * 4 + c];
          }
  }
  return (x, y, out) => {
    const [u, v] = [Math.min(cells - 1.001, Math.max(0, x / step - 0.5)), Math.min(cells - 1.001, Math.max(0, y / step - 0.5))];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    out.fill(0);
    for (const [a, b, w] of [[0, 0, (1 - u + i) * (1 - v + j)], [1, 0, (u - i) * (1 - v + j)], [0, 1, (1 - u + i) * (v - j)], [1, 1, (u - i) * (v - j)]]) for (let c = 0; c < 4; c++) out[c] += g[((j + b) * cells + i + a) * 4 + c] * w;
    return out[3] > 0;
  };
}

/** How close texels are to some of the vertices, 0..1. `reach`: in 128ths of the picture. */
function around(body, part, among, reach) {
  const cells = 128;
  const g = new Float32Array(cells * cells);
  for (let i = 0; i < body.count; i++) {
    if (body.part[i] !== part || !among(i)) continue;
    const [u, v] = [body.uv[i * 2] * cells, body.uv[i * 2 + 1] * cells];
    for (let y = Math.max(0, Math.floor(v - reach)); y < Math.min(cells, v + reach); y++)
      for (let x = Math.max(0, Math.floor(u - reach)); x < Math.min(cells, u + reach); x++) g[y * cells + x] = Math.max(g[y * cells + x], smooth(reach, 1, Math.hypot(x + 0.5 - u, y + 0.5 - v)));
  }
  return (u, v) => g[Math.floor(v * cells) * cells + Math.floor(u * cells)];
}

/** Where head and body meet: how close texels are to it, and how light the skin is along it. */
function seam(body, part, px, size) {
  const key = (i) => [0, 1, 2].map((a) => Math.round(body.pos[i * 3 + a] * 1000)).join();
  const other = new Set();
  for (let i = 0; i < body.count; i++) if (body.part[i] === 1 - part && body.region[i] === Region.skin) other.add(key(i));
  const joins = (i) => body.region[i] === Region.skin && other.has(key(i));
  const light = [];
  for (let i = 0; i < body.count; i++) {
    if (body.part[i] !== part || !joins(i)) continue;
    const k = (Math.min(size - 1, Math.floor(body.uv[i * 2 + 1] * size)) * size + Math.min(size - 1, Math.floor(body.uv[i * 2] * size))) * 4;
    light.push(luma([toLinear[px[k]], toLinear[px[k + 1]], toLinear[px[k + 2]]]));
  }
  light.sort((a, b) => a - b);
  return { near: around(body, part, joins, 20), light: light[light.length >> 1] ?? 1 };
}

/** How deep in a crease every texel lies, from the slopes around it at several widths: 1 on the flat. */
function cavity(normal, size) {
  let gx = new Float32Array(size * size);
  let gy = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const z = Math.max(0.3, normal[i * 4 + 2] / 127.5 - 1);
    gx[i] = (normal[i * 4] / 127.5 - 1) / z;
    gy[i] = (normal[i * 4 + 1] / 127.5 - 1) / z;
  }
  const deep = new Float32Array(size * size);
  let n = size;
  for (const w of [0.5, 0.8, 1.1, 1.3]) {
    const bend = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      const [up, down] = [Math.max(0, y - 1) * n, Math.min(n - 1, y + 1) * n];
      for (let x = 0; x < n; x++) {
        const row = y * n;
        bend[row + x] = w * (gx[row + Math.min(n - 1, x + 1)] - gx[row + Math.max(0, x - 1)] - gy[down + x] + gy[up + x]);
      }
    }
    // Between the middles of the texels, or folds get steps.
    const near = Array.from({ length: size }, (_, i) => {
      const at = Math.min(n - 1, Math.max(0, ((i + 0.5) * n) / size - 0.5));
      return [Math.floor(at), Math.min(n - 1, Math.floor(at) + 1), at % 1];
    });
    for (let y = 0; y < size; y++) {
      const [up, down, v] = near[y];
      for (let x = 0; x < size; x++) {
        const [left, right, u] = near[x];
        deep[y * size + x] += (bend[up * n + left] * (1 - u) + bend[up * n + right] * u) * (1 - v) + (bend[down * n + left] * (1 - u) + bend[down * n + right] * u) * v;
      }
    }
    // Half the size for the next.
    const m = n / 2;
    [gx, gy] = [gx, gy].map((a) => Float32Array.from({ length: m * m }, (_, i) => {
      const [x, y] = [(i % m) * 2, Math.floor(i / m) * 2];
      return (a[y * n + x] + a[y * n + x + 1] + a[(y + 1) * n + x] + a[(y + 1) * n + x + 1]) / 4;
    }));
    n = m;
  }
  return deep.map((d) => Math.min(1.12, Math.max(0.35, 1 + d * 0.4)));
}

/** Average of what is marked by `weight` within some texels. */
function blurred(values, weight, size, reach) {
  const soft = (from) => {
    const run = new Float32Array(size);
    for (let pass = 0; pass < 3; pass++) {
      const flat = new Float32Array(from.length);
      for (let y = 0; y < size; y++) {
        const at = y * size;
        let sum = 0;
        for (let x = 0; x < reach; x++) sum += from[at + x];
        for (let x = 0; x < size; x++) {
          if (x + reach < size) sum += from[at + x + reach];
          if (x > reach) sum -= from[at + x - reach - 1];
          flat[at + x] = Math.max(0, sum);
        }
      }
      from = new Float32Array(from.length);
      run.fill(0);
      for (let y = 0; y < reach; y++) for (let x = 0; x < size; x++) run[x] += flat[y * size + x];
      for (let y = 0; y < size; y++) {
        const [at, on, off] = [y * size, (y + reach) * size, (y - reach - 1) * size];
        if (y + reach < size) for (let x = 0; x < size; x++) run[x] += flat[on + x];
        if (y > reach) for (let x = 0; x < size; x++) run[x] -= flat[off + x];
        for (let x = 0; x < size; x++) from[at + x] = Math.max(0, run[x]) / (reach * 2 + 1) ** 2;
      }
    }
    return from;
  };
  const [sum, by] = [soft(values.map((v, i) => v * weight[i])), soft(weight)];
  return sum.map((v, i) => (by[i] > 1e-4 ? v / by[i] : 0));
}

/** Takes the light of the studio out of the marked cloth, for which the relief is there. Threads stay, and with `woven` whatever is as large as a fold. */
function unlit(px, size, weight, woven) {
  // Logarithms, all above zero.
  const light = new Float32Array(size * size);
  let [sum, n] = [0, 0];
  for (let i = 0; i < light.length; i++) {
    if (!weight[i]) continue;
    light[i] = Math.log(Math.max(1e-3, luma([toLinear[px[i * 4]], toLinear[px[i * 4 + 1]], toLinear[px[i * 4 + 2]]]))) + 7;
    (sum += light[i] * weight[i]), (n += weight[i]);
  }
  const [near, wide] = [1, size / 32].map((reach) => blurred(light, weight, size, reach));
  const folds = woven ? 1 : 0.3;
  for (let i = 0; i < light.length; i++) {
    if (!weight[i]) continue;
    const gain = Math.exp((folds * (near[i] - wide[i]) + 0.85 * (wide[i] - sum / n) + sum / n - near[i]) * weight[i]);
    for (let a = 0; a < 3; a++) px[i * 4 + a] = encode(toLinear[px[i * 4 + a]] * gain);
  }
}

/** Texels per metre of the hair on a head, and per vertex which way it would hang there on the picture. */
function lie({ tris, pos, uv, nrm, region, part, count }, size) {
  const [across, down] = [new Float32Array(count), new Float32Array(count)];
  let [flat, real] = [0, 0];
  const at = (a, v, n) => [0, 1, 2].slice(0, n).map((k) => a[v * n + k]);
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    if (part[t[0]] !== 1) continue;
    const [a, b, c] = t.map((v) => at(pos, v, 3));
    const [e, f] = [b, c].map((q) => q.map((v, k) => v - a[k]));
    const [ua, ub, uc] = t.map((v) => at(uv, v, 2));
    const [ue, uf] = [ub, uc].map((q) => q.map((v, k) => v - ua[k]));
    const n = at(nrm, t[0], 3);
    const fall = [0, -1, -0.45];
    const off = fall.reduce((s, v, k) => s + v * n[k], 0);
    const d = fall.map((v, k) => v - n[k] * off);
    const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
    const [ee, ef, ff, de, df] = [dot(e, e), dot(e, f), dot(f, f), dot(d, e), dot(d, f)];
    const det = ee * ff - ef * ef;
    if (det < 1e-14) continue;
    const [x, y] = [(de * ff - df * ef) / det, (df * ee - de * ef) / det];
    for (const v of t) {
      across[v] += ue[0] * x + uf[0] * y;
      down[v] += ue[1] * x + uf[1] * y;
    }
    if (!t.every((v) => region[v] === Region.scalp)) continue;
    real += Math.sqrt(det);
    flat += Math.abs(ue[0] * uf[1] - ue[1] * uf[0]);
  }
  return { across, down, pace: size * Math.sqrt(flat / Math.max(real, 1e-9)) || 2900 };
}

/** Share of hair in every texel of a head. */
function hairOf(px, size, body) {
  const { hair } = body;
  const above = field(body, 1, size / 4, hair.above);
  // Lids are as dark as hair.
  const eyes = [];
  for (let i = 0; i < body.count; i++) if (body.region[i] === Region.eye) eyes.push([body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]]);
  const lids = around(body, 1, (i) => (body.region[i] === Region.skin || body.region[i] === Region.scalp) && eyes.some((e) => Math.hypot(e[0] - body.pos[i * 3], e[1] - body.pos[i * 3 + 1], e[2] - body.pos[i * 3 + 2]) < 0.008), 4);
  // Nor are brows.
  const mean = [0, 1, 2].map((k) => eyes.reduce((s, e) => s + e[k], 0) / Math.max(1, eyes.length));
  const inner = Float32Array.from({ length: body.count }, (_, i) => Math.min(0.057 - Math.abs(body.pos[i * 3]), body.pos[i * 3 + 1] - mean[1] + 0.09, mean[1] + 0.042 - body.pos[i * 3 + 1], body.pos[i * 3 + 2] - mean[2] + 0.04));
  const face = field(body, 1, size / 4, inner);
  /** A field at a texel, smooth except where it ends. */
  const value = (f, x, y) => {
    const n = size / 4;
    const near = f[(y >> 2) * n + (x >> 2)];
    const [u, v] = [Math.max(0, x / 4 - 0.375), Math.max(0, y / 4 - 0.375)];
    const [a, b] = [Math.min(n - 2, u | 0), Math.min(n - 2, v | 0)];
    const [p, q, o] = [Math.min(1, u - a), Math.min(1, v - b), b * n + a];
    const soft = (f[o] * (1 - p) + f[o + 1] * p) * (1 - q) + (f[o + n] * (1 - p) + f[o + n + 1] * p) * q;
    return Number.isNaN(soft) || Math.abs(soft - near) > 0.05 ? near : soft;
  };
  const [shown, share, soft] = [0, 1, 2].map(() => new Float32Array(size * size));
  // One light strand among dark ones is hair.
  const seen = softened(px, size, Math.round(size / 700));
  for (let y = 0, i = 0; y < size; y++)
    for (let x = 0; x < size; x++, i++) {
      const h = value(above, x, y);
      if (Number.isNaN(h)) continue;
      shown[i] = 1;
      // At the temples and the nape hair thins out most.
      soft[i] = smooth(0.03, -0.02, h);
      if (h < -0.16) continue;
      share[i] = hair.share(seen(x, y), h);
      if (h < 5) share[i] *= smooth(-0.16, -0.115, h) * (1 - lids(x / size, y / size)) * smooth(0.004, -0.003, value(face, x, y));
    }
  return { shown, share, soft };
}

/** Draws the hair of a head. Returns its colours. */
function drawn(px, size, body, { shown, share, soft }) {
  const { across, down, pace } = lie(body, size);
  const n = size / 4;
  const fall = [across, down].map((v) => {
    const f = field(body, 1, n, v);
    return Float32Array.from({ length: n * n * 4 }, (_, i) => f[(Math.floor(i / (n * 2)) >> 1) * n + ((i % (n * 2)) >> 1)] || 0);
  });
  const { colours, tone } = groom(px, size, share, shown, soft, fall, pace);
  body.tress = tone;
  return colours;
}

/** Eyebrows, hair by hair, for whoever has next to none in the photograph: upright at the nose, lying flat further out. */
function brows(px, size) {
  const roll = random(9);
  const dark = [0.03, 0.021, 0.016];
  for (const side of [-1, 1])
    for (let k = 0; k < 340; k++) {
      const [t, off, turn] = [roll() ** 1.2, roll() * 2 - 1, roll() - 0.5];
      const wide = 0.006 * (1 - 0.7 * t) * Math.min(1, 0.5 + t * 6);
      let [x, y] = [0.0335 + t * 0.077, 0.2535 - 0.034 * t * (1 - t) + 0.002 * t * t + off * wide];
      const angle = 1.15 * (1 - t) ** 2 - 0.35 * t + turn * 0.5;
      const long = (0.007 + 0.006 * roll()) * size;
      for (let n = 0; n < long; n++) {
        const [u, v] = [(0.5 + side * x) * size, y * size];
        for (let b = Math.floor(v); b < v + 1; b++)
          for (let a = Math.floor(u); a < u + 1; a++) {
            const w = Math.max(0, 1 - Math.abs(a - u)) * Math.max(0, 1 - Math.abs(b - v)) * 0.7 * (1 - n / long);
            for (let c = 0; c < 3; c++) px[(b * size + a) * 4 + c] = encode(toLinear[px[(b * size + a) * 4 + c]] * (1 - w) + dark[c] * w);
          }
        x += Math.cos(angle - (n / long) * 0.5) / size;
        y -= Math.sin(angle - (n / long) * 0.5) / size;
      }
    }
}

/** Stray bright and coloured pixels along cut-out hair take the colour of the strands around them. */
function comb(px, w, h) {
  const light = (i) => Math.max(px[i], px[i + 1], px[i + 2]);
  let [sum, n] = [0, 0];
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200) [sum, n] = [sum + light(i), n + 1];
  const usual = sum / Math.max(1, n);
  const stray = (i) => px[i + 3] < 110 || light(i) > Math.max(60, usual * 1.6) || (light(i) > 60 && Math.min(px[i], px[i + 1], px[i + 2]) < light(i) * 0.25);
  const from = Buffer.from(px);
  const bad = Uint8Array.from({ length: w * h }, (_, k) => (stray(k * 4) ? 1 : 0));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (!bad[k] || !px[k * 4 + 3]) continue;
      for (let r = 3; r < 30; r *= 2) {
        const s = [0, 0, 0, 0];
        for (let b = Math.max(0, y - r); b <= Math.min(h - 1, y + r); b++)
          for (let a = Math.max(0, x - r); a <= Math.min(w - 1, x + r); a++) {
            const j = b * w + a;
            if (bad[j]) continue;
            for (let c = 0; c < 3; c++) s[c] += from[j * 4 + c];
            s[3]++;
          }
        if (!s[3]) continue;
        for (let c = 0; c < 3; c++) px[k * 4 + c] = s[c] / s[3];
        break;
      }
    }
}

/** Black cloth is stored this light, and its shades closer together: dyed, 8 bits of the photograph would show as stains. */
const DIM = 0.06;
/** `mend`: see avatars.mjs. Returns the tones of cloth, skin and hair. */
export function bakeTextures(body, out, mend) {
  const { tex } = body;
  const modelled = mend === 'modelled';
  const dark = modelled ? DIM * 0.7 : DIM;
  const tones = mend === 'grey' ? body.tones.map((t) => t.map(() => luma(t))) : body.tones;
  const write = (rgba, w, h, name, sizes, opts = {}) => {
    for (const [end, high, quality] of sizes) avif(rgba, w, h, join(out, `${name}${end}`), { quality, scale: high / h, ...opts });
  };
  const relief = (t, name, quality) => {
    const normal = pixels(t.normal, SIZE).data;
    const g = t.gloss ? pixels(t.gloss, SIZE).data : null;
    const flat = new Uint8Array(SIZE * 3 * SIZE);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const k = (y * SIZE + x) * 4;
        const row = y * SIZE * 3;
        flat[row + x] = normal[k];
        flat[row + SIZE + x] = normal[k + 1];
        flat[row + SIZE * 2 + x] = g ? Math.round(Math.sqrt((g[k] * 0.3 + g[k + 1] * 0.59 + g[k + 2] * 0.11) / 255) * 255) : 90;
      }
    write(flat, SIZE * 3, SIZE, name, [['', SIZE, quality], ['.s', SMALL, 55]], { gray: true });
  };
  let face = 0;
  let tone = null;
  const colour = (t, part, name, quality) => {
    const size = part === 1 ? LARGE : SIZE;
    const px = Buffer.from(pixels(t.color, size).data);
    const map = chart(body, part, size);
    const head = part === 1 ? hairOf(px, size, body) : null;
    const hair = head?.share;
    const strands = head && drawn(px, size, body, head);
    const deep = cavity(pixels(t.normal, size).data, size);
    const flesh = (i) => (map[i] === Region.skin || map[i] === Region.scalp ? 1 - (hair ? hair[i] : 0) : 0);
    const local = slow(px, size, flesh);
    const joint = seam(body, part, px, size);
    // The tone of the face counts for hands, arms and neck.
    const sum = [0, 0, 0, 0];
    if (part === 1) for (let i = 0; i < body.count; i++) if (body.part[i] === 1 && body.region[i] === Region.skin) {
      const k = (Math.min(size - 1, Math.floor(body.uv[i * 2 + 1] * size)) * size + Math.min(size - 1, Math.floor(body.uv[i * 2] * size))) * 4;
      for (let a = 0; a < 3; a++) sum[a] += toLinear[px[k + a]];
      sum[3]++;
    }
    if (part === 1) face = luma(sum) / Math.max(1, sum[3]);
    let mean = 0;
    let texels = 0;
    for (let i = 0; i < size * size; i += 7) if (flesh(i) > 0.5) (mean += luma([toLinear[px[i * 4]], toLinear[px[i * 4 + 1]], toLinear[px[i * 4 + 2]]])), texels++;
    mean /= Math.max(1, texels);
    const [red, blue] = measured(face);
    tone ??= [red, 1, blue].map((v) => +((v * face) / luma([red, 1, blue])).toFixed(4));
    const to = [red, 1, blue].map((v) => v / luma([red, 1, blue]));
    // A veil is cut from the same cloth as the dress.
    const veil = [0, 0, 0, 0];
    if (part === 1) for (let i = 0; i < size * size; i += 7) if (map[i] === Region.upper) for (let a = 0; a < 4; a++) veil[a] += a < 3 ? toLinear[px[i * 4 + a]] : 1;
    const m = [0, 0, 0, 0];
    for (let i = 0; i < size * size; i++) {
      const r = map[i];
      const k = i * 4;
      let cloth = 0;
      const w = flesh(i);
      if (w > 0.02 && local(i % size, Math.floor(i / size), m)) {
        const own = luma(m) / m[3];
        const bright = part === 0 ? (face / mean) * (own / mean) ** -0.75 : (own / face) ** -0.35;
        // Any head goes with any body: both have the same tone where they meet.
        const j = joint.near((i % size) / size, Math.floor(i / size) / size);
        for (let a = 0; a < 3; a++) {
          const gain = ((to[a] * own * m[3]) / m[a]) ** (0.8 + 0.2 * j) * bright ** (1 - j) * (face / joint.light) ** j;
          px[k + a] = encode(toLinear[px[k + a]] * (1 + (gain - 1) * w) * (0.55 + 0.45 * deep[i]));
        }
      } else if (part === 1 && r === Region.upper) {
        for (let a = 0; a < 3; a++) px[k + a] = encode((toLinear[px[k + a]] * veil[3] * tones[0][a] * deep[i] ** 0.3) / veil[a]);
        cloth = 1;
      } else if (part === 0 && (r === Region.upper || r === Region.lower || r === Region.shoe)) {
        const t0 = tones[r - 1];
        if (mend === 'grey') px.fill(encode(luma([toLinear[px[k]], toLinear[px[k + 1]], toLinear[px[k + 2]]])), k, k + 3);
        const c = [toLinear[px[k]], toLinear[px[k + 1]], toLinear[px[k + 2]]];
        // In the folds of dark cloth the photograph is black.
        const lost = !modelled && r !== Region.shoe && luma(t0) < 0.12 ? smooth(0.004, 0.0015, luma(c)) : 0;
        if (lost) for (let a = 0; a < 3; a++) px[k + a] = encode((c[a] += (t0[a] * 0.25 - c[a]) * lost));
        const sc = c[0] + c[1] + c[2] + 0.004;
        const sm = t0[0] + t0[1] + t0[2] + 0.004;
        const hue = Math.hypot(c[0] / sc - t0[0] / sm, c[1] / sc - t0[1] / sm, c[2] / sc - t0[2] / sm) * Math.min(1, sc / 0.05);
        cloth = smooth(0.2, 0.08, hue) * smooth(2.1, 1.3, Math.abs(Math.log(sc / sm)));
        const [x, y] = [(i % size) / size, i / size / size];
        const gone = mend === 'plainer' ? r !== Region.shoe : r === Region.upper && (mend === 'plain' || (Array.isArray(mend) && x > mend[0] && y > mend[1] && x < mend[2] && y < mend[3]));
        if (gone) {
          cloth = smooth(0.09, 0.04, hue) * smooth(0.6, 0.35, Math.abs(Math.log(sc / sm)));
          for (let a = 0; a < 3; a++) px[k + a] = Math.round(px[k + a] * cloth + encode(t0[a]) * (1 - cloth));
          cloth = 1;
        } else if (!modelled && r === Region.upper && cloth < 0.5) hush(px, k);
        const own = luma([0, 1, 2].map((a) => toLinear[px[k + a]]));
        const dim = luma(t0) < dark && own ? cloth : 0;
        for (let a = 0; a < 3; a++) px[k + a] = encode((toLinear[px[k + a]] * (1 - dim) + ((t0[a] / luma(t0)) * dark * (own / luma(t0)) ** 0.65 || 0) * dim) * deep[i] ** 0.3);
      }
      // Never quite zero: some decoders drop the colour of clear pixels.
      px[k + 3] = Math.round(8 + (cloth || (hair ? hair[i] : 0)) * 247);
    }
    for (const r of modelled ? [] : part ? [Region.upper] : [Region.upper, Region.lower]) {
      const weight = new Float32Array(size * size);
      for (let i = 0; i < weight.length; i++) if (map[i] === r) weight[i] = (px[i * 4 + 3] - 8) / 247;
      unlit(px, size, weight, mend === 'woven' && r === Region.upper);
    }
    if (part === 1 && mend === 'brows') brows(px, size);
    if (strands) {
      for (let i = 0; i < size * size; i++) for (let a = 0; a < 3 && hair[i] > 0; a++) px[i * 4 + a] = encode(toLinear[px[i * 4 + a]] * (1 - hair[i]) + strands[i * 3 + a] * hair[i] * (0.4 + 0.6 * deep[i]));
      bleed(px, head.shown, size, 24);
    }
    write(px, size, size, name, [...(head ? [['.l', LARGE, quality]] : []), ['', SIZE, 62], ['.s', SMALL, 60]]);
  };
  const n = body.name;
  for (const [t, part, name, quality] of [[tex.head, 1, 'head', 42], [tex.body, 0, 'body', 34]]) {
    colour(t, part, `${n}.${name}`, quality);
    relief(t, `${n}.${name}.n`, 47);
  }
  if (tex.extra.color) {
    const px = Buffer.from(pixels(tex.extra.color, SIZE).data);
    if (tex.hard) for (let i = 3; i < px.length; i += 4) px[i] = 255;
    else {
      comb(px, SIZE, SIZE);
      groomCards(px, SIZE, SIZE, body.tress);
    }
    write(px, SIZE, SIZE, `${n}.extra`, [['', SIZE, 46], ['.s', SMALL, 50]]);
  }
  return { tones: tones.map((t) => t.map((v) => +(v * Math.max(1, dark / luma(t))).toFixed(4))), skin: tone, tress: body.tress?.map((v) => +v.toFixed(4)) ?? null };
}

/** Cloth as scanned: slopes, and how light each thread is beside its neighbours. */
export const FABRICS = { wool: 'caban', denim: 'denim_fabric_04', jersey: 'cotton_jersey', sweat: 'jogging_melange', knit: 'knitted_fleece', twill: 'terlenka', poplin: 'stretch_poplin', leather: 'brown_leather' };
export function bakeFabrics(raw, out) {
  for (const [name, scan] of Object.entries(FABRICS)) {
    const n = pixels(join(raw, `${scan}.nor_gl.jpg`), SIZE).data;
    const c = pixels(join(raw, `${scan}.diffuse.jpg`), SIZE).data;
    const light = Float32Array.from({ length: SIZE * SIZE }, (_, i) => luma([toLinear[c[i * 4]], toLinear[c[i * 4 + 1]], toLinear[c[i * 4 + 2]]]));
    const cells = 16;
    const slowly = new Float32Array(cells * cells);
    for (let i = 0; i < SIZE * SIZE; i++) slowly[Math.floor(i / SIZE / (SIZE / cells)) * cells + Math.floor((i % SIZE) / (SIZE / cells))] += light[i] / (SIZE / cells) ** 2;
    const around = (x, y) => {
      const [u, v] = [(x / SIZE) * cells - 0.5, (y / SIZE) * cells - 0.5];
      const [a, b] = [Math.floor(u), Math.floor(v)];
      const at = (i, j) => slowly[((j + cells) % cells) * cells + ((i + cells) % cells)];
      return (at(a, b) * (1 - u + a) + at(a + 1, b) * (u - a)) * (1 - v + b) + (at(a, b + 1) * (1 - u + a) + at(a + 1, b + 1) * (u - a)) * (v - b);
    };
    const flat = new Uint8Array(SIZE * 3 * SIZE);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const [i, row] = [y * SIZE + x, y * SIZE * 3 + x];
        flat[row] = n[i * 4];
        flat[row + SIZE] = n[i * 4 + 1];
        flat[row + SIZE * 2] = Math.min(255, Math.round((light[i] / around(x, y)) * 127));
      }
    for (const [end, quality, scale] of [['', 48, 1], ['.s', 55, SMALL / SIZE]]) avif(flat, SIZE * 3, SIZE, join(out, `${name}.n${end}`), { quality, scale, gray: true });
  }
}

/** Prints for backs, as prints.mjs drew them. */
export function bakePrints(file, out) {
  const flat = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 26 });
  for (const [end, scale] of [['', 1], ['.s', SMALL / SIZE]]) avif(flat, SIZE * 3, SIZE, join(out, `prints.n${end}`), { quality: 55, scale, gray: true });
}

/** Squares that everybody shares: creases and pores of skin, which repeat, and `folds`, which lie as the chart of a coat does. */
export function bakeShared(out, folds) {
  const hash = (x, y, s) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const wrap = (v, n) => ((v % n) + n) % n;
  const noise = (x, y, px, py, s) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
    const at = (a, b) => hash(wrap(i + a, px), wrap(j + b, py), s);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  /** Slopes of a height map, and the height itself as gloss or cavity. */
  const save = (name, gain, tone, fn) => {
    const height = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) height[y * SIZE + x] = fn(x / SIZE, y / SIZE);
    const at = (x, y) => height[wrap(y, SIZE) * SIZE + wrap(x, SIZE)];
    const flat = new Uint8Array(SIZE * 3 * SIZE);
    const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const row = y * SIZE * 3 + x;
        flat[row] = byte(0.5 - (at(x + 2, y) - at(x - 2, y)) * gain);
        flat[row + SIZE] = byte(0.5 + (at(x, y + 2) - at(x, y - 2)) * gain);
        flat[row + SIZE * 2] = byte(tone(at(x, y), x / SIZE, y / SIZE));
      }
    for (const [file, quality, scale] of [[`${name}.n`, 48, 1], [`${name}.n.s`, 55, SMALL / SIZE]]) avif(flat, SIZE * 3, SIZE, join(out, file), { quality, scale, gray: true });
  };

  // Creases run along slanted lines that bend and fade out.
  const CREASES = [[3, 0, 1, 1.1], [4, 1, 0.75, 1.2], [5, -1, 0.6, 1.2], [3, 3, 0.4, 1.5], [-4, 3, 0.38, 1.5], [7, 2, 0.3, 1.6], [6, -5, 0.2, 1.8], [9, 7, 0.13, 2], [-11, 6, 0.12, 2]];
  save('cloth', 4, (h) => 0.4 + h * 0.3, (u, v) => {
    let h = noise(u * 256, v * 256, 256, 256, 8) * 0.01;
    CREASES.forEach(([a, b, w, bend], i) => {
      const n = Math.max(2, Math.round(Math.hypot(a, b) * 0.6));
      const phase = a * u + b * v + (noise(u * n, v * n, n, n, 10 + i) + noise(u * n * 2, v * n * 2, n * 2, n * 2, 30 + i) * 0.4 - 0.7) * bend;
      const here = smooth(0.3, 0.75, noise(u * n + 0.5, v * n, n, n, 50 + i));
      h += w * here * (Math.exp(-((Math.abs(Math.sin(phase * Math.PI)) / 0.42) ** 2)) - 0.3 * Math.exp(-((Math.abs(Math.cos(phase * Math.PI)) / 0.3) ** 2)));
    });
    return h;
  });

  // Leaning by up to 1.2, and light at one half.
  const flat = new Uint8Array(FOLDS * 3 * FOLDS);
  for (let y = 0; y < FOLDS; y++)
    for (let x = 0; x < FOLDS; x++) {
      const i = y * FOLDS + x;
      [folds.x[i] / 2.4 + 0.5, folds.y[i] / 2.4 + 0.5, folds.light[i] / 2].forEach((v, k) => (flat[(y * 3 + k) * FOLDS + x] = Math.max(0, Math.min(255, Math.round(v * 255)))));
    }
  for (const [end, quality, scale] of [['', 55, SIZE / FOLDS], ['.s', 60, SMALL / FOLDS]]) avif(flat, FOLDS * 3, FOLDS, join(out, `folds.n${end}`), { quality, scale, gray: true });

  // Pits at the corners of tiny plates, on skin that is uneven itself, and shines in patches.
  const CELLS = 56;
  const uneven = (u, v) => [[7, 0.55], [15, 0.35], [31, 0.2]].reduce((s, [n, w]) => s + w * noise(u * n, v * n, n, n, n), 0);
  save('pores', 1.5, (h, u, v) => h - uneven(u, v) + (uneven(u + 0.5, v) - 0.55) * 0.7, (u, v) => {
    const [x, y] = [u * CELLS + noise(u * 9, v * 9, 9, 9, 3), v * CELLS + noise(u * 9, v * 9, 9, 9, 4)];
    const near = [9, 9];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [a, b] = [Math.floor(x) + i, Math.floor(y) + j];
        const d = Math.hypot(a + 0.15 + 0.7 * hash(wrap(a, CELLS), wrap(b, CELLS), 1) - x, b + 0.15 + 0.7 * hash(wrap(a, CELLS), wrap(b, CELLS), 2) - y);
        if (d < near[0]) (near[1] = near[0]), (near[0] = d);
        else if (d < near[1]) near[1] = d;
      }
    const depth = 0.4 + 0.6 * noise(u * CELLS, v * CELLS, CELLS, CELLS, 5);
    return 0.9 - depth * (0.6 * Math.exp(-((near[0] / 0.24) ** 2)) + 0.3 * Math.exp(-(((near[1] - near[0]) / 0.12) ** 2))) + uneven(u, v);
  });
}
