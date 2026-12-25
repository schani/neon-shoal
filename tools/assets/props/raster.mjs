/** Orthographic software renderer that turns pieces of a scan into cards: colour, opacity, normal, occlusion. */
import { decode } from './images.mjs';

const TEX = 1024;
const pictures = new Map();
const picture = (file, channels) => {
  if (!file) return null;
  const key = `${file}|${channels}`;
  if (!pictures.has(key)) pictures.set(key, decode(file, TEX, TEX, channels));
  return pictures.get(key);
};
const wrap = (t) => t - Math.floor(t);

/** A square canvas of several tiles. */
export class Sheet {
  constructor(size) {
    this.size = size;
    this.color = Buffer.alloc(size * size * 3);
    this.alpha = Buffer.alloc(size * size);
    this.normal = Buffer.alloc(size * size * 3, 128);
    this.arm = Buffer.alloc(size * size * 3);
  }

  /**
   * Render triangles of `parts` (optionally only those in `pick`, a list of first-index offsets) into a tile.
   * view: { center, right, up, half: [hx, hy] }. Supersampled 4×.
   */
  draw(parts, { center, right, up, half }, x0, y0, w, h, { rough = 0.55, translucency = 0.6 } = {}) {
    const S = 4;
    const [W, H] = [w * S, h * S];
    const depth = new Float32Array(W * H).fill(-Infinity);
    const rgb = new Uint8Array(W * H * 3);
    const nrm = new Float32Array(W * H * 2);
    const dir = [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];
    const dot = (v, i, a) => v[i] * a[0] + v[i + 1] * a[1] + v[i + 2] * a[2];
    const c = [center[0] * right[0] + center[1] * right[1] + center[2] * right[2], center[0] * up[0] + center[1] * up[1] + center[2] * up[2], center[0] * dir[0] + center[1] * dir[1] + center[2] * dir[2]];
    let [near, far] = [-Infinity, Infinity];
    for (const s of parts) {
      const m = s.material;
      const col = picture(m.files.color, 3);
      const alp = picture(m.files.alpha, 1);
      const list = s.pick ?? Array.from({ length: s.index.length / 3 }, (_, i) => i * 3);
      for (const t of list) {
        const ix = [s.index[t], s.index[t + 1], s.index[t + 2]];
        const P = ix.map((i) => [((dot(s.position, i * 3, right) - c[0]) / half[0] + 1) * 0.5 * W, (1 - (dot(s.position, i * 3, up) - c[1]) / half[1]) * 0.5 * H, dot(s.position, i * 3, dir) - c[2]]);
        const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]);
        if (Math.abs(area) < 1e-9) continue;
        const [xa, xb] = [Math.max(0, Math.floor(Math.min(P[0][0], P[1][0], P[2][0]))), Math.min(W - 1, Math.ceil(Math.max(P[0][0], P[1][0], P[2][0])))];
        const [ya, yb] = [Math.max(0, Math.floor(Math.min(P[0][1], P[1][1], P[2][1]))), Math.min(H - 1, Math.ceil(Math.max(P[0][1], P[1][1], P[2][1])))];
        for (let y = ya; y <= yb; y++)
          for (let x = xa; x <= xb; x++) {
            const [px, py] = [x + 0.5, y + 0.5];
            const b = ((px - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (py - P[0][1])) / area;
            const d = ((P[1][0] - P[0][0]) * (py - P[0][1]) - (px - P[0][0]) * (P[1][1] - P[0][1])) / area;
            const a = 1 - b - d;
            if (a < 0 || b < 0 || d < 0) continue;
            const z = a * P[0][2] + b * P[1][2] + d * P[2][2];
            const at = y * W + x;
            if (z <= depth[at]) continue;
            const u = wrap(a * s.uv[ix[0] * 2] + b * s.uv[ix[1] * 2] + d * s.uv[ix[2] * 2]);
            const v = wrap(a * s.uv[ix[0] * 2 + 1] + b * s.uv[ix[1] * 2 + 1] + d * s.uv[ix[2] * 2 + 1]);
            const q = Math.min(TEX - 1, Math.floor(v * TEX)) * TEX + Math.min(TEX - 1, Math.floor(u * TEX));
            if (alp && alp[q] < 110) continue;
            depth[at] = z;
            near = Math.max(near, z);
            far = Math.min(far, z);
            for (let k = 0; k < 3; k++) rgb[at * 3 + k] = col[q * 3 + k];
            const n = [0, 1, 2].map((k) => a * s.normal[ix[0] * 3 + k] + b * s.normal[ix[1] * 3 + k] + d * s.normal[ix[2] * 3 + k]);
            const l = Math.hypot(...n) || 1;
            const f = (n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2] < 0 ? -1 : 1) / l;
            nrm[at * 2] = (n[0] * right[0] + n[1] * right[1] + n[2] * right[2]) * f;
            nrm[at * 2 + 1] = (n[0] * up[0] + n[1] * up[1] + n[2] * up[2]) * f;
          }
      }
    }
    const span = Math.max(1e-4, near - far);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let [hit, nx, ny, ao] = [0, 0, 0, 0];
        const sum = [0, 0, 0];
        for (let j = 0; j < S; j++)
          for (let i = 0; i < S; i++) {
            const at = (y * S + j) * W + x * S + i;
            if (depth[at] === -Infinity) continue;
            hit++;
            for (let k = 0; k < 3; k++) sum[k] += rgb[at * 3 + k];
            nx += nrm[at * 2];
            ny += nrm[at * 2 + 1];
            ao += 0.45 + 0.55 * ((depth[at] - far) / span);
          }
        if (!hit) continue;
        const o = (y0 + y) * this.size + x0 + x;
        this.alpha[o] = Math.round((hit / (S * S)) * 255);
        for (let k = 0; k < 3; k++) this.color[o * 3 + k] = Math.round(sum[k] / hit);
        this.normal[o * 3] = Math.round(((nx / hit) * 0.5 + 0.5) * 255);
        this.normal[o * 3 + 1] = Math.round(((ny / hit) * 0.5 + 0.5) * 255);
        this.normal[o * 3 + 2] = 255;
        this.arm[o * 3] = Math.round((ao / hit) * 255);
        this.arm[o * 3 + 1] = Math.round(rough * 255);
        this.arm[o * 3 + 2] = Math.round(translucency * 255);
      }
  }

  /** Spread colour, normal and occlusion a few pixels past the opaque edge. */
  bleed(steps = 12) {
    const n = this.size;
    const known = Uint8Array.from(this.alpha, (a) => (a > 0 ? 1 : 0));
    for (let s = 0; s < steps; s++) {
      const add = [];
      for (let y = 1; y < n - 1; y++)
        for (let x = 1; x < n - 1; x++) {
          const o = y * n + x;
          if (known[o]) continue;
          for (const q of [o - 1, o + 1, o - n, o + n]) if (known[q]) { add.push(o, q); break; }
        }
      for (let i = 0; i < add.length; i += 2) {
        const [o, q] = [add[i], add[i + 1]];
        for (const b of [this.color, this.normal, this.arm]) b.copyWithin(o * 3, q * 3, q * 3 + 3);
        known[o] = 1;
      }
    }
  }
}
