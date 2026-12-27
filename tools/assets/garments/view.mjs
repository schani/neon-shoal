// Pictures of meshes without a browser: a depth buffer, three lamps and highlights, for judging shapes.
import { writeFileSync } from 'node:fs';

/** `things`: { pos, tris, color, shine, clear }; `cams`: { yaw, up, at, far, tall }. Side by side in one PPM. */
export function view(file, things, cams, [w, h] = [520, 900], smooth = 1) {
  const W = w * cams.length;
  const out = new Float32Array(W * h * 3);
  const SS = smooth;
  cams.forEach(({ yaw, up = 0.05, at = [0, 0.95, 0], tall = 2, far = 6 }, c) => {
    const [sw, sh] = [w * SS, h * SS];
    const f = [Math.sin(yaw) * Math.cos(up), Math.sin(up), Math.cos(yaw) * Math.cos(up)];
    const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const depth = new Float32Array(sw * sh).fill(-1e9);
    const rgb = new Float32Array(sw * sh * 3);
    for (let i = 0; i < sw * sh; i++) rgb.set([0.09, 0.1, 0.11], i * 3);
    const lamps = [[0.5, 0.75, 0.45, 0.9, 0.85, 0.8], [-0.85, 0.35, 0.2, 0.25, 0.4, 0.6], [0.3, 0.5, -0.8, 0.5, 0.35, 0.3]].map(([a, b, d, ...k]) => {
      const l = Math.hypot(a, b, d);
      return [...[0, 1, 2].map((n) => (r[n] * a + u[n] * b + f[n] * d) / l), ...k];
    });
    for (const { pos, tris, color = [0.5, 0.5, 0.5], shine = 0.2, clear = 0, nrm } of [...things].sort((a, b) => (a.clear ?? 0) - (b.clear ?? 0))) {
      const n = pos.length / 3;
      const s = new Float32Array(n * 3);
      const N = nrm ?? normals(pos, tris);
      for (let v = 0; v < n; v++) {
        const d = [0, 1, 2].map((k) => pos[v * 3 + k] - at[k]);
        const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
        const k = ((far / (far - z)) * sh) / tall;
        s[v * 3] = sw / 2 + (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * k;
        s[v * 3 + 1] = sh / 2 - (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * k;
        s[v * 3 + 2] = z;
      }
      for (let i = 0; i < tris.length; i += 3) {
        const [a, b, d] = [tris[i], tris[i + 1], tris[i + 2]];
        const [x0, y0, x1, y1, x2, y2] = [s[a * 3], s[a * 3 + 1], s[b * 3], s[b * 3 + 1], s[d * 3], s[d * 3 + 1]];
        const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (Math.abs(det) < 1e-9) continue;
        const [lx, hx, ly, hy] = [Math.max(0, Math.ceil(Math.min(x0, x1, x2))), Math.min(sw - 1, Math.floor(Math.max(x0, x1, x2))), Math.max(0, Math.ceil(Math.min(y0, y1, y2))), Math.min(sh - 1, Math.floor(Math.max(y0, y1, y2)))];
        for (let y = ly; y <= hy; y++) for (let x = lx; x <= hx; x++) {
          const v = ((x - x0) * (y2 - y0) - (x2 - x0) * (y - y0)) / det;
          const q = ((x1 - x0) * (y - y0) - (x - x0) * (y1 - y0)) / det;
          if (v < 0 || q < 0 || v + q > 1) continue;
          const z = s[a * 3 + 2] * (1 - v - q) + s[b * 3 + 2] * v + s[d * 3 + 2] * q;
          const o = y * sw + x;
          if (z < depth[o]) continue;
          if (!clear) depth[o] = z;
          const w0 = 1 - v - q;
          let nx = N[a * 3] * w0 + N[b * 3] * v + N[d * 3] * q, ny = N[a * 3 + 1] * w0 + N[b * 3 + 1] * v + N[d * 3 + 1] * q, nz = N[a * 3 + 2] * w0 + N[b * 3 + 2] * v + N[d * 3 + 2] * q;
          const l = (nx * f[0] + ny * f[1] + nz * f[2] < 0 ? -1 : 1) * (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
          const back = l < 0 ? 0.6 : 1;
          (nx /= l), (ny /= l), (nz /= l);
          let lr = 0.05, lg = 0.055, lb = 0.06, gr = 0, gg = 0, gb = 0;
          for (const e of lamps) {
            const nl = Math.max(0, nx * e[0] + ny * e[1] + nz * e[2]);
            const hx = e[0] + f[0], hy = e[1] + f[1], hz = e[2] + f[2];
            const nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / Math.sqrt(hx * hx + hy * hy + hz * hz));
            const g = shine * (nh ** 60 * 2 + nh ** 12 * 0.15);
            (lr += nl * e[3]), (lg += nl * e[4]), (lb += nl * e[5]);
            (gr += g * e[3]), (gg += g * e[4]), (gb += g * e[5]);
          }
          const nv = nx * f[0] + ny * f[1] + nz * f[2];
          const cover = clear ? 0.1 + 0.5 * (1 - nv) ** 3 : 1;
          rgb[o * 3] = rgb[o * 3] * (1 - cover) + color[0] * lr * back * cover + gr;
          rgb[o * 3 + 1] = rgb[o * 3 + 1] * (1 - cover) + color[1] * lg * back * cover + gg;
          rgb[o * 3 + 2] = rgb[o * 3 + 2] * (1 - cover) + color[2] * lb * back * cover + gb;
        }
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let e = 0; e < 3; e++) {
      let t = 0;
      for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) t += Math.min(1, rgb[((y * SS + a) * sw + x * SS + b) * 3 + e]);
      out[(y * W + c * w + x) * 3 + e] = t / SS / SS;
    }
  });
  const px = Buffer.alloc(out.length);
  for (let i = 0; i < out.length; i++) px[i] = Math.round(255 * Math.min(1, out[i]) ** (1 / 2.2));
  writeFileSync(file, Buffer.concat([Buffer.from(`P6\n${W} ${h}\n255\n`), px]));
}

export function normals(pos, tris) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i] * 3, tris[i + 1] * 3, tris[i + 2] * 3];
    const [ux, uy, uz, vx, vy, vz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2], pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
    const f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, c]) for (let e = 0; e < 3; e++) n[k + e] += f[e];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    for (let e = 0; e < 3; e++) n[i + e] /= l;
  }
  return n;
}
