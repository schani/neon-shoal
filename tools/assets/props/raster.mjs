/** Orthographic software renderer that turns pieces of a scan into cards: colour, opacity, normal, occlusion. */
import { decode } from './images.mjs';

export const TEX = 1024;
const pictures = new Map();
export const picture = (file, channels) => {
  if (!file) return null;
  const key = `${file}|${channels}`;
  if (!pictures.has(key)) pictures.set(key, decode(file, TEX, TEX, channels));
  return pictures.get(key);
};
const wrap = (t) => t - Math.floor(t);
/** Factor on the stored colour, which is not linear, where only `ao` of the sky reaches. */
export const dim = (ao) => 0.6 + 0.4 * ao;

/** Direction towards the viewer. */
export const facing = ({ right, up }) => [right[1] * up[2] - right[2] * up[1], right[2] * up[0] - right[0] * up[2], right[0] * up[1] - right[1] * up[0]];

/**
 * Walk the pixels of W × H that triangles cover nearer than `depth`, which larger numbers are. `hit` gets the pixel, its depth, the
 * three corners, their weights and the triangle's first index, and returns whether it counts.
 */
export function trace({ position: p, index, pick }, { center, right, up, half }, W, H, depth, hit) {
  const dir = facing({ right, up });
  const n = p.length / 3;
  const [X, Y, Z] = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [p[i * 3] - center[0], p[i * 3 + 1] - center[1], p[i * 3 + 2] - center[2]];
    X[i] = ((x * right[0] + y * right[1] + z * right[2]) / half[0] + 1) * 0.5 * W;
    Y[i] = (1 - (x * up[0] + y * up[1] + z * up[2]) / half[1]) * 0.5 * H;
    Z[i] = x * dir[0] + y * dir[1] + z * dir[2];
  }
  const count = pick ? pick.length : index.length / 3;
  for (let e = 0; e < count; e++) {
    const t = pick ? pick[e] : e * 3;
    const [i, j, k] = [index[t], index[t + 1], index[t + 2]];
    const area = (X[j] - X[i]) * (Y[k] - Y[i]) - (X[k] - X[i]) * (Y[j] - Y[i]);
    if (area < 1e-9 && area > -1e-9) continue;
    const xa = Math.max(0, Math.floor(Math.min(X[i], X[j], X[k])));
    const xb = Math.min(W - 1, Math.ceil(Math.max(X[i], X[j], X[k])));
    const ya = Math.max(0, Math.floor(Math.min(Y[i], Y[j], Y[k])));
    const yb = Math.min(H - 1, Math.ceil(Math.max(Y[i], Y[j], Y[k])));
    for (let y = ya; y <= yb; y++)
      for (let x = xa; x <= xb; x++) {
        const px = x + 0.5 - X[i];
        const py = y + 0.5 - Y[i];
        const b = (px * (Y[k] - Y[i]) - (X[k] - X[i]) * py) / area;
        const d = ((X[j] - X[i]) * py - px * (Y[j] - Y[i])) / area;
        const a = 1 - b - d;
        if (a < 0 || b < 0 || d < 0) continue;
        const z = a * Z[i] + b * Z[j] + d * Z[k];
        const at = y * W + x;
        if (z > depth[at] && hit(at, z, [i, j, k], [a, b, d], t)) depth[at] = z;
      }
  }
}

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
   * view: { center, right, up, half: [hx, hy] }. Supersampled 4×. A part may carry `ao`, light per vertex that also
   * darkens its colour, and `through`, its own translucency.
   */
  draw(parts, { center, right, up, half }, x0, y0, w, h, { rough = 0.55, translucency = 0.6 } = {}) {
    const S = 4;
    const [W, H] = [w * S, h * S];
    const depth = new Float32Array(W * H).fill(-Infinity);
    const rgb = new Uint8Array(W * H * 3);
    const nrm = new Float32Array(W * H * 2);
    const lit = new Float32Array(W * H);
    const pass = new Float32Array(W * H);
    const dir = facing({ right, up });
    let [near, far] = [-Infinity, Infinity];
    for (const s of parts) {
      const { normal: nr, uv: tex, ao } = s;
      const col = picture(s.material.files.color, 3);
      const alp = picture(s.material.files.alpha, 1);
      trace(s, { center, right, up, half }, W, H, depth, (at, z, [i, j, k], [a, b, d]) => {
        const u = wrap(a * tex[i * 2] + b * tex[j * 2] + d * tex[k * 2]);
        const v = wrap(a * tex[i * 2 + 1] + b * tex[j * 2 + 1] + d * tex[k * 2 + 1]);
        const q = Math.min(TEX - 1, Math.floor(v * TEX)) * TEX + Math.min(TEX - 1, Math.floor(u * TEX));
        if (alp && alp[q] < 110) return false;
        near = Math.max(near, z);
        far = Math.min(far, z);
        const light = ao ? a * ao[i] + b * ao[j] + d * ao[k] : 1;
        for (let c = 0; c < 3; c++) rgb[at * 3 + c] = col[q * 3 + c] * dim(light);
        const nx = a * nr[i * 3] + b * nr[j * 3] + d * nr[k * 3];
        const ny = a * nr[i * 3 + 1] + b * nr[j * 3 + 1] + d * nr[k * 3 + 1];
        const nz = a * nr[i * 3 + 2] + b * nr[j * 3 + 2] + d * nr[k * 3 + 2];
        const f = (nx * dir[0] + ny * dir[1] + nz * dir[2] < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
        nrm[at * 2] = (nx * right[0] + ny * right[1] + nz * right[2]) * f;
        nrm[at * 2 + 1] = (nx * up[0] + ny * up[1] + nz * up[2]) * f;
        lit[at] = light;
        pass[at] = s.through ?? translucency;
        return true;
      });
    }
    const span = Math.max(1e-4, near - far);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let [hit, nx, ny, ao, through] = [0, 0, 0, 0, 0];
        const sum = [0, 0, 0];
        for (let j = 0; j < S; j++)
          for (let i = 0; i < S; i++) {
            const at = (y * S + j) * W + x * S + i;
            if (depth[at] === -Infinity) continue;
            hit++;
            for (let k = 0; k < 3; k++) sum[k] += rgb[at * 3 + k];
            nx += nrm[at * 2];
            ny += nrm[at * 2 + 1];
            ao += (0.45 + 0.55 * ((depth[at] - far) / span)) * lit[at];
            through += pass[at];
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
        this.arm[o * 3 + 2] = Math.round((through / hit) * 255);
      }
  }

  /**
   * Bring out clumps `reach` pixels wide that lie in the light or in the shade, for pictures seen too small for real
   * shadows between them: colour and occlusion follow the difference from their surroundings.
   */
  relief(reach, strength) {
    const n = this.size;
    // Mean occlusion of the opaque pixels within r.
    const mean = (r) => {
      const sum = new Float64Array((n + 1) * (n + 1) * 2);
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++)
          for (let k = 0; k < 2; k++) {
            const i = ((y + 1) * (n + 1) + x + 1) * 2 + k;
            const o = y * n + x;
            sum[i] = this.alpha[o] * (k ? 1 : this.arm[o * 3]) + sum[i - 2] + sum[i - 2 * (n + 1)] - sum[i - 2 * (n + 1) - 2];
          }
      return (x, y) => {
        const [xa, xb, ya, yb] = [Math.max(0, x - r), Math.min(n, x + r + 1), Math.max(0, y - r), Math.min(n, y + r + 1)];
        const [s, w] = [0, 1].map((k) => sum[(yb * (n + 1) + xb) * 2 + k] - sum[(yb * (n + 1) + xa) * 2 + k] - sum[(ya * (n + 1) + xb) * 2 + k] + sum[(ya * (n + 1) + xa) * 2 + k]);
        return s / w;
      };
    };
    const [near, wide] = [mean(Math.round(reach / 4)), mean(reach)];
    const gain = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (this.alpha[y * n + x]) gain[y * n + x] = Math.min(1.6, Math.max(0.5, (near(x, y) / wide(x, y)) ** strength));
    for (let i = 0; i < n * n; i++) {
      if (!gain[i]) continue;
      for (let k = 0; k < 3; k++) this.color[i * 3 + k] = Math.min(255, this.color[i * 3 + k] * gain[i]);
      this.arm[i * 3] = Math.min(255, this.arm[i * 3] * gain[i]);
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
