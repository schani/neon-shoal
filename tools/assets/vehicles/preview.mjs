/** Software renderer for looking at models while shaping them; no browser, no GPU. */
import { spawnSync } from 'node:child_process';

const { sqrt, max, min, hypot, floor, ceil, cos, sin, abs } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => {
  const t = max(0, min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A photographer's studio: long softboxes overhead and to the side, dark floor. */
function studio(x, y, z) {
  let l = mix(0.05, 0.22, smooth(-0.2, 0.9, y));
  const strip = (nx, ny, nz, ux, uy, uz, w, h, k) => {
    const c = x * nx + y * ny + z * nz;
    if (c <= 0.05) return;
    const u = (x * ux + y * uy + z * uz) / c;
    const v = (x * (ny * uz - nz * uy) + y * (nz * ux - nx * uz) + z * (nx * uy - ny * ux)) / c;
    l += k * smooth(w * 1.12, w, abs(u)) * smooth(h * 1.12, h, abs(v));
  };
  strip(0, 1, 0, 0, 0, 1, 1.6, 0.28, 2.6);
  strip(0.8, 0.5, 0.33, 0, 0.55, -0.83, 0.25, 0.9, 1.6);
  strip(-0.9, 0.3, 0.3, 0.3, 0, 0.95, 0.5, 0.18, 1.1);
  strip(0, 0.35, 0.94, 1, 0, 0, 0.8, 0.12, 1.3);
  return y < 0 ? mix(l, 0.1, smooth(0, -0.15, y)) : l;
}

/** Rows `top` to `end` of a picture of a mesh. `look(material, wear, uv)` → { rgb, rough, metal, glow, clear }. */
export function render(m, look, { eye, target, fov = 28, w, h, ss = 2 }, top = 0, end = h) {
  const [W, H] = [w * ss, h * ss];
  const f = [0, 1, 2].map((i) => target[i] - eye[i]);
  const fl = hypot(...f);
  f.forEach((v, i) => (f[i] = v / fl));
  const rl = hypot(f[0], f[2]) || 1;
  const r = rl < 1e-4 ? [-1, 0, 0] : [-f[2] / rl, 0, f[0] / rl];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const k = H / 2 / Math.tan((fov * Math.PI) / 360);
  const n = m.position.length / 3;
  const s = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [m.position[i * 3] - eye[0], m.position[i * 3 + 1] - eye[1], m.position[i * 3 + 2] - eye[2]];
    const d = x * f[0] + y * f[1] + z * f[2];
    s[i * 3] = W / 2 + ((x * r[0] + y * r[1] + z * r[2]) / d) * k;
    s[i * 3 + 1] = H / 2 - ((x * u[0] + y * u[1] + z * u[2]) / d) * k;
    s[i * 3 + 2] = 1 / d;
  }
  const I = m.index;
  const layer = () => ({ depth: new Float32Array(W * H), face: new Int32Array(W * H).fill(-1), bary: new Float32Array(W * H * 2) });
  const raster = (to, clear, behind) => {
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]];
      if (!!look(m.material[a]).clear !== clear) continue;
      const [ax, ay, bx, by, cx, cy] = [s[a * 3], s[a * 3 + 1], s[b * 3], s[b * 3 + 1], s[c * 3], s[c * 3 + 1]];
      if (s[a * 3 + 2] <= 0 || s[b * 3 + 2] <= 0 || s[c * 3 + 2] <= 0) continue;
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (area >= 0) continue;
      const [x0, x1] = [max(0, ceil(min(ax, bx, cx) - 0.5)), min(W - 1, floor(max(ax, bx, cx) - 0.5))];
      const [y0, y1] = [max(top * ss, ceil(min(ay, by, cy) - 0.5)), min(end * ss - 1, floor(max(ay, by, cy) - 0.5))];
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const [px, py] = [x + 0.5, y + 0.5];
          const wb = ((px - ax) * (cy - ay) - (py - ay) * (cx - ax)) / area;
          const wc = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) / area;
          const wa = 1 - wb - wc;
          if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
          const z = wa * s[a * 3 + 2] + wb * s[b * 3 + 2] + wc * s[c * 3 + 2];
          const p = y * W + x;
          if (z <= to.depth[p] || (behind && z <= behind.depth[p])) continue;
          to.depth[p] = z;
          to.face[p] = t;
          to.bary[p * 2] = wb;
          to.bary[p * 2 + 1] = wc;
        }
    }
  };
  const solid = layer();
  const glass = layer();
  raster(solid, false);
  raster(glass, true, solid);
  const shade = ({ face, bary }, p, under) => {
    const t = face[p];
    if (t < 0) return under;
    const v = [I[t], I[t + 1], I[t + 2]];
    const q = v.map((i, e) => (e === 0 ? 1 - bary[p * 2] - bary[p * 2 + 1] : bary[p * 2 + e - 1]) * s[i * 3 + 2]);
    const ql = q[0] + q[1] + q[2];
    const get = (arr, size, o) => (arr[v[0] * size + o] * q[0] + arr[v[1] * size + o] * q[1] + arr[v[2] * size + o] * q[2]) / ql;
    let N = [0, 1, 2].map((o) => get(m.normal, 3, o));
    const nl = hypot(...N) || 1;
    N = N.map((e) => e / nl);
    const V = [0, 1, 2].map((o) => eye[o] - get(m.position, 3, o));
    const vl = hypot(...V);
    V.forEach((e, i) => (V[i] = e / vl));
    const wear = [0, 1, 2, 3].map((o) => get(m.wear, 4, o));
    const l = look(m.material[v[0]], wear, m.uv ? [get(m.uv, 2, 0), get(m.uv, 2, 1)] : [0, 0]);
    const nv = max(0, N[0] * V[0] + N[1] * V[1] + N[2] * V[2]);
    const R = N.map((e, i) => 2 * nv * e - V[i]);
    // A few taps stand in for a rough reflection.
    const taps = l.rough > 0.15 ? 5 : 1;
    let env = 0;
    for (let i = 0; i < taps; i++) {
      const a = i * 2.4 + p;
      const o = taps > 1 ? l.rough * l.rough * 0.9 * sqrt((i + 0.5) / taps) : 0;
      const d = [R[0] + cos(a) * o, R[1] + sin(a) * o, R[2] + cos(a * 1.7) * o];
      const dl = hypot(...d);
      env += studio(d[0] / dl, d[1] / dl, d[2] / dl) / taps;
    }
    const fres = 0.04 + 0.96 * (1 - nv) ** 5 * (1 - l.rough * 0.6);
    if (l.clear) return under.map((e, i) => e * l.rgb[i] * (1 - fres) + env * fres * 1.4);
    const ao = wear[0];
    const dif = (0.35 + 0.45 * max(0, N[1]) + 0.5 * max(0, N[0] * 0.5 + N[1] * 0.6 + N[2] * 0.6) + 0.12 * max(0, -N[0])) * ao;
    const spec = env * (0.25 + 0.75 * ao);
    return l.rgb.map((e) => e * (1 - l.metal) * dif + spec * mix(fres, e, l.metal) + e * (l.glow ?? 0));
  };
  const out = new Float32Array(W * H * 3);
  for (let p = top * ss * W; p < end * ss * W; p++) {
    const bg = 0.16 + 0.1 * (1 - floor(p / W) / H);
    out.set(shade(glass, p, shade(solid, p, [bg, bg, bg])), p * 3);
  }
  const data = new Uint8Array(w * (end - top) * 3);
  for (let y = top; y < end; y++)
    for (let x = 0; x < w; x++)
      for (let o = 0; o < 3; o++) {
        let v = 0;
        for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) v += min(4, out[((y * ss + j) * W + x * ss + i) * 3 + o]);
        v = (v / (ss * ss)) * 1.15;
        v = (v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14);
        data[((y - top) * w + x) * 3 + o] = max(0, min(255, 255 * v ** (1 / 2.2)));
      }
  return { w, h: end - top, data };
}

export function save(image, file) {
  const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${image.w}x${image.h}`, '-i', '-', '-q:v', '2', file], { input: image.data, maxBuffer: 1e9 });
  if (r.status) throw new Error(String(r.stderr));
}

export function sheet(images, cols) {
  const [w, h] = [images[0].w, images[0].h];
  const rows = ceil(images.length / cols);
  const data = new Uint8Array(w * cols * h * rows * 3);
  images.forEach((im, i) => {
    const [cx, cy] = [(i % cols) * w, floor(i / cols) * h];
    for (let y = 0; y < h; y++) data.set(im.data.subarray(y * w * 3, (y + 1) * w * 3), ((cy + y) * w * cols + cx) * 3);
  });
  return { w: w * cols, h: h * rows, data };
}
