// Clothes cut from a distance field around a body: offset, draped, meshed, trimmed and skinned like the body under them.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';

/** Closest point of a triangle, as squared distance and weights of its corners. */
function nearest([px, py, pz], [ax, ay, az], [bx, by, bz], [cx, cy, cz], out) {
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
  const qx = px - ax, qy = py - ay, qz = pz - az;
  const d1 = ux * qx + uy * qy + uz * qz, d2 = vx * qx + vy * qy + vz * qz;
  let v = 0;
  let w = 0;
  if (d1 > 0 || d2 > 0) {
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz;
    const d3 = d1 - uu, d4 = d2 - uv, d5 = d1 - uv, d6 = d2 - vv;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) (w = (d4 - d3) / (d4 - d3 + (d5 - d6))), (v = 1 - w);
    else {
      const s = 1 / (va + vb + vc);
      v = vb * s;
      w = vc * s;
    }
  }
  const x = qx - ux * v - vx * w, y = qy - uy * v - vy * w, z = qz - uz * v - vz * w;
  out[0] = x * x + y * y + z * z;
  out[1] = 1 - v - w;
  out[2] = v;
  out[3] = w;
  return out;
}

const corner = (pos, v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];

/** Rounded union. */
export const join = (a, b, k) => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};

/** Distance fields on a grid of `N` cells of `H` metres from the corner `LO`, trusted up to `FAR` from a surface. */
export function grid({ H, LO, N, FAR }) {
  const [NX, NY, NZ] = N;
  const TOTAL = NX * NY * NZ;
  const at = (x, y, z) => (z * NY + y) * NX + x;

  /** Signed field: zero `gap(x, y, z)` metres outside the triangles, holes narrower than that closed. */
  function around(pos, tris, gap) {
    const d = new Float32Array(TOTAL).fill(FAR);
    const hit = [0, 0, 0, 0];
    const p = [0, 0, 0];
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [corner(pos, tris[i]), corner(pos, tris[i + 1]), corner(pos, tris[i + 2])];
      const mid = [0, 1, 2].map((k) => (a[k] + b[k] + c[k]) / 3);
      const wide = Math.max(...[a, b, c].map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2])));
      const lo = [0, 1, 2].map((k) => Math.max(0, Math.ceil((Math.min(a[k], b[k], c[k]) - FAR - LO[k]) / H)));
      const hi = [0, 1, 2].map((k) => Math.min(N[k] - 1, Math.floor((Math.max(a[k], b[k], c[k]) + FAR - LO[k]) / H)));
      for (let z = lo[2]; z <= hi[2]; z++)
        for (let y = lo[1]; y <= hi[1]; y++)
          for (let x = lo[0]; x <= hi[0]; x++) {
            const k = at(x, y, z);
            p[0] = LO[0] + x * H;
            p[1] = LO[1] + y * H;
            p[2] = LO[2] + z * H;
            const r = d[k] + wide;
            if ((p[0] - mid[0]) ** 2 + (p[1] - mid[1]) ** 2 + (p[2] - mid[2]) ** 2 > r * r) continue;
            const v = Math.sqrt(nearest(p, a, b, c, hit)[0]);
            if (v < d[k]) d[k] = v;
          }
    }
    for (let z = 0, k = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++, k++) d[k] -= gap(LO[0] + x * H, LO[1] + y * H, LO[2] + z * H);
    // Whatever the outside cannot reach is inside.
    const open = new Uint8Array(TOTAL);
    const queue = new Int32Array(TOTAL);
    let n = 1;
    open[0] = 1;
    for (let q = 0; q < n; q++) {
      const k = queue[q];
      const x = k % NX, y = ((k / NX) | 0) % NY, z = (k / (NX * NY)) | 0;
      const go = (j) => {
        if (!open[j] && d[j] > 0) {
          open[j] = 1;
          queue[n++] = j;
        }
      };
      if (x > 0) go(k - 1);
      if (x < NX - 1) go(k + 1);
      if (y > 0) go(k - NX);
      if (y < NY - 1) go(k + NX);
      if (z > 0) go(k - NX * NY);
      if (z < NZ - 1) go(k + NX * NY);
    }
    for (let k = 0; k < TOTAL; k++) if (!open[k] && d[k] > 0) d[k] = -0.03;
    // Distance further out, step by step from the shell.
    for (let k = 0; k < TOTAL; k++) if (d[k] > 0.045) d[k] = 9;
    const steps = [];
    for (const dz of [-1, 0]) for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) if (dz < 0 || dy < 0 || (dy === 0 && dx < 0)) steps.push([dx, dy, dz, H * Math.hypot(dx, dy, dz)]);
    for (const s of [1, -1])
      for (let i = 0; i < TOTAL; i++) {
        const k = s > 0 ? i : TOTAL - 1 - i;
        if (d[k] < 0.03) continue;
        const x = k % NX, y = ((k / NX) | 0) % NY, z = (k / (NX * NY)) | 0;
        for (const [dx, dy, dz, l] of steps) {
          const [a, b, c] = [x + dx * s, y + dy * s, z + dz * s];
          if (a < 0 || b < 0 || c < 0 || a >= NX || b >= NY || c >= NZ) continue;
          const v = d[at(a, b, c)] + l;
          if (v < d[k]) d[k] = v;
        }
      }
    return d;
  }

  /** Cloth hangs: below `from`, and down to `to`, it falls straight, widening by `flare(x, z)` per metre. */
  function drape(d, from, flare, to = LO[1]) {
    for (let y = Math.floor((from - LO[1]) / H); y >= (to - LO[1]) / H; y--) for (let z = 0; z < NZ; z++) for (let x = 0; x < NX; x++) d[at(x, y, z)] = Math.min(d[at(x, y, z)], d[at(x, y + 1, z)] - flare(LO[0] + x * H, LO[2] + z * H) * H);
  }

  function alter(d, f) {
    for (let z = 0, k = 0; z < NZ; z++) for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++, k++) d[k] = f(d[k], LO[0] + x * H, LO[1] + y * H, LO[2] + z * H, k);
  }

  function blur(d, passes) {
    const from = new Float32Array(TOTAL);
    for (let i = 0; i < passes; i++)
      for (const step of [1, NX, NX * NY]) {
        from.set(d);
        for (let z = 1; z < NZ - 1; z++)
          for (let y = 1; y < NY - 1; y++)
            for (let x = 1; x < NX - 1; x++) {
              const k = at(x, y, z);
              d[k] = from[k] * 0.5 + (from[k - step] + from[k + step]) * 0.25;
            }
      }
  }

  /** Smooth value of the field anywhere. */
  function value(d, x, y, z) {
    const g = [(x - LO[0]) / H, (y - LO[1]) / H, (z - LO[2]) / H].map((v, k) => Math.min(N[k] - 1.001, Math.max(0, v)));
    const [i, j, k] = g.map(Math.floor);
    const [u, v, w] = [g[0] - i, g[1] - j, g[2] - k];
    let s = 0;
    for (const c of [0, 1]) for (const b of [0, 1]) for (const a of [0, 1]) s += d[at(i + a, j + b, k + c)] * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
    return s;
  }

  /** The zero surface as one vertex per crossed cell, facing outwards. */
  function surface(d) {
    const id = new Int32Array(TOTAL).fill(-1);
    const pos = [];
    const tris = [];
    for (let z = 0; z < NZ - 1; z++)
      for (let y = 0; y < NY - 1; y++)
        for (let x = 0; x < NX - 1; x++) {
          const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => d[at(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]);
          const inside = c.filter((v) => v < 0).length;
          if (!inside || inside === 8) continue;
          const sum = [0, 0, 0];
          let n = 0;
          for (let i = 0; i < 8; i++)
            for (const b of [1, 2, 4]) {
              const j = i | b;
              if (i & b || c[i] < 0 === c[j] < 0) continue;
              const t = c[i] / (c[i] - c[j]);
              [1, 2, 4].forEach((m, k) => (sum[k] += (i & m ? 1 : 0) + (b === m ? t : 0)));
              n++;
            }
          id[at(x, y, z)] = pos.length / 3;
          pos.push(LO[0] + (x + sum[0] / n) * H, LO[1] + (y + sum[1] / n) * H, LO[2] + (z + sum[2] / n) * H);
        }
    const S = [1, NX, NX * NY];
    for (let z = 1; z < NZ - 1; z++)
      for (let y = 1; y < NY - 1; y++)
        for (let x = 1; x < NX - 1; x++) {
          const k = at(x, y, z);
          for (let a = 0; a < 3; a++) {
            const b = k + S[a];
            if (d[k] < 0 === d[b] < 0) continue;
            const [u, v] = [S[(a + 1) % 3], S[(a + 2) % 3]];
            const q = [id[k - u - v], id[k - v], id[k], id[k - u]];
            if (d[k] >= 0) q.reverse();
            tris.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          }
        }
    return { pos, tris };
  }

  /** A field from a formula. */
  const fill = (f) => {
    const d = new Float32Array(TOTAL);
    alter(d, (_, x, y, z) => f(x, y, z));
    return d;
  };

  return { around, drape, alter, blur, value, surface, fill };
}

/** Relaxes a mesh, keeping its volume. */
export function relax({ pos, tris }, passes) {
  const near = Array.from({ length: pos.length / 3 }, () => new Set());
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) near[tris[i + k]].add(tris[i + ((k + 1) % 3)]).add(tris[i + ((k + 2) % 3)]);
  for (let p = 0; p < passes; p++)
    for (const pull of [0.5, -0.52]) {
      const from = pos.slice();
      near.forEach((set, i) => {
        for (let a = 0; a < 3; a++) {
          let s = 0;
          for (const j of set) s += from[j * 3 + a];
          pos[i * 3 + a] += (s / set.size - from[i * 3 + a]) * pull;
        }
      });
    }
  return near;
}

/** Cuts away everything where `keep` is negative, with a clean edge. */
export function trim({ pos, tris }, keep) {
  const f = Array.from({ length: pos.length / 3 }, (_, i) => keep(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]));
  const made = new Map();
  const cut = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!made.has(key)) {
      const t = f[a] / (f[a] - f[b]);
      made.set(key, pos.length / 3);
      for (let k = 0; k < 3; k++) pos.push(pos[a * 3 + k] + (pos[b * 3 + k] - pos[a * 3 + k]) * t);
    }
    return made.get(key);
  };
  const out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const poly = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [t[k], t[(k + 1) % 3]];
      if (f[a] >= 0) poly.push(a);
      if (f[a] >= 0 !== f[b] >= 0) poly.push(cut(a, b));
    }
    for (let k = 2; k < poly.length; k++) out.push(poly[0], poly[k - 1], poly[k]);
  }
  return { pos, tris: out };
}

/** Drops vertices nobody uses and slivers. */
export function tidy({ pos, tris }) {
  const to = new Map();
  const seen = new Map();
  const out = [];
  const one = (v) => {
    if (to.has(v)) return to.get(v);
    const key = [0, 1, 2].map((k) => Math.round(pos[v * 3 + k] * 2e4)).join();
    if (!seen.has(key)) {
      seen.set(key, out.length / 3);
      out.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
    }
    to.set(v, seen.get(key));
    return seen.get(key);
  };
  const list = [];
  for (let i = 0; i < tris.length; i += 3) {
    const t = [one(tris[i]), one(tris[i + 1]), one(tris[i + 2])];
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) list.push(...t);
  }
  return { pos: out, tris: list };
}

/** Bone weights of the nearest body triangle, evened out over the cloth. */
export function dress(pos, tris, body, from, passes) {
  const cells = new Map();
  const SIZE = 0.05;
  const key = (x, y, z) => ((x + 64) * 128 + y) * 128 + z + 64;
  for (let i = 0; i < from.length; i += 3) {
    const c = [0, 1, 2].map((k) => corner(body.pos, from[i + k]));
    const [lo, hi] = [Math.min, Math.max].map((m) => [0, 1, 2].map((k) => Math.floor(m(c[0][k], c[1][k], c[2][k]) / SIZE)));
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) (cells.get(key(x, y, z)) ?? cells.set(key(x, y, z), []).get(key(x, y, z))).push(i);
  }
  const n = pos.length / 3;
  let weights = Array.from({ length: n }, (_, v) => {
    const p = corner(pos, v);
    const c = p.map((x) => Math.floor(x / SIZE));
    let best = [9];
    let tri = -1;
    for (let r = 1; r < 9 && best[0] > ((r - 1) * SIZE) ** 2; r += 1)
      for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) {
        if (r > 1 && Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < r) continue;
        for (const i of cells.get(key(c[0] + x, c[1] + y, c[2] + z)) ?? []) {
          const h = nearest(p, corner(body.pos, from[i]), corner(body.pos, from[i + 1]), corner(body.pos, from[i + 2]), [0, 0, 0, 0]);
          if (h[0] < best[0]) [best, tri] = [h, i];
        }
      }
    const w = new Map();
    if (tri < 0) return w.set(0, 1);
    for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) if (body.weight[from[tri + k] * 4 + j]) w.set(body.bone[from[tri + k] * 4 + j], (w.get(body.bone[from[tri + k] * 4 + j]) ?? 0) + best[k + 1] * body.weight[from[tri + k] * 4 + j]);
    return w;
  });
  const near = Array.from({ length: n }, () => new Set());
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) near[tris[i + k]].add(tris[i + ((k + 1) % 3)]).add(tris[i + ((k + 2) % 3)]);
  for (let p = 0; p < passes; p++)
    weights = weights.map((w, v) => {
      const out = new Map([...w].map(([b, x]) => [b, x * 0.4]));
      for (const j of near[v]) for (const [b, x] of weights[j]) out.set(b, (out.get(b) ?? 0) + (x * 0.6) / near[v].size);
      return out;
    });
  return weights;
}

export function normalsOf(pos, tris) {
  const n = new Float32Array(pos.length);
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [corner(pos, tris[i]), corner(pos, tris[i + 1]), corner(pos, tris[i + 2])];
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) n[tris[i + k] * 3 + j] += f[j];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    for (let k = 0; k < 3; k++) n[i + k] /= l;
  }
  return n;
}

/** Numbers from 0 to 1 that are the same every time. */
export const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));

/** A number for every connected piece of the picture, for each corner. */
function pieces({ pos, uv }, tris) {
  const parent = Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const same = new Map();
  for (const i of new Set(tris)) {
    const key = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]].map((v) => Math.round(v * 2e3)).join();
    if (same.has(key)) parent[i] = find(same.get(key));
    else same.set(key, i);
  }
  for (let i = 0; i < tris.length; i += 3) for (const k of [1, 2]) parent[find(tris[i + k])] = find(tris[i]);
  return parent.map(find);
}

/** The part of the picture around any point of a surface: its place there, how far the picture runs per metre, and what is shown. */
function atlas({ pos, uv, kind, open, piece }, tris) {
  const spots = [];
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const p = t.map((v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]);
    const [e, f] = [sub(p[1], p[0]), sub(p[2], p[0])];
    const face = unit(cross(e, f));
    const pace = Math.max(...[[0, 1], [1, 2], [2, 0]].map(([a, b]) => Math.hypot(uv[t[a] * 2] - uv[t[b] * 2], uv[t[a] * 2 + 1] - uv[t[b] * 2 + 1]) / Math.max(Math.hypot(...sub(p[a], p[b])), 1e-3)));
    for (const w of [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]]) {
      const mean = (at, k, size) => w[0] * at[t[0] * size + k] + w[1] * at[t[1] * size + k] + w[2] * at[t[2] * size + k];
      spots.push([mean(pos, 0, 3), mean(pos, 1, 3), mean(pos, 2, 3), ...face, mean(uv, 0, 2), mean(uv, 1, 2), pace, kind ? kind[t[0]] : 0, open ? 9e-4 * (1 - Math.min(1, mean(open, 0, 1) * 1.6)) : 0, piece[t[0]]]);
    }
  }
  const all = Float32Array.from(spots.sort((a, b) => a[1] - b[1]).flat());
  const ROW = 12;
  return (p, face, kinds, own) => {
    let [best, at] = [Infinity, 0];
    let [low, high] = [0, spots.length];
    while (low < high) {
      const m = (low + high) >> 1;
      if (all[m * ROW + 1] < p[1]) low = m + 1;
      else high = m;
    }
    // Upwards and downwards from the same height, until height alone is further than the best.
    for (const pace of [ROW, -ROW]) for (let i = (pace > 0 ? low : low - 1) * ROW; i >= 0 && i < all.length && (all[i + 1] - p[1]) ** 2 < best; i += pace) {
      // A jacket lies close to the trousers under it.
      if (kind && !kinds.includes(all[i + 9])) continue;
      // What lies beneath or behind faces elsewhere, no light gets there, or it is another garment.
      const d = all[i + 10] + (own.includes(all[i + 11]) ? 0 : 6e-4) + (all[i] - p[0]) ** 2 + (all[i + 1] - p[1]) ** 2 + (all[i + 2] - p[2]) ** 2 + 4e-4 * (1 - (all[i + 3] * face[0] + all[i + 4] * face[1] + all[i + 5] * face[2]));
      if (d < best) [best, at] = [d, i];
    }
    return all.subarray(at + 6, at + 10);
  };
}

/** Which point of the surface every spot of the pictures shows, if any. */
function plate({ pos, uv }, tris) {
  const N = 512;
  const pages = new Map();
  const page = (u) => {
    const k = Math.floor(u / 8 + 0.5);
    if (!pages.has(k)) pages.set(k, new Float32Array(N * N * 3).fill(NaN));
    return pages.get(k);
  };
  const wrap = (i) => ((i % N) + N) % N;
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const to = page(uv[t[0] * 2]);
    const [[ax, ay], [bx, by], [cx, cy]] = t.map((v) => [uv[v * 2] * N - 0.5, uv[v * 2 + 1] * N - 0.5]);
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (!area) continue;
    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.max(ay, by, cy) + 1; y++) {
      for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.max(ax, bx, cx) + 1; x++) {
        const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
        const w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (Math.min(v, w, 1 - v - w) < -0.05) continue;
        for (let k = 0; k < 3; k++) to[(wrap(y) * N + wrap(x)) * 3 + k] = (1 - v - w) * pos[t[0] * 3 + k] + v * pos[t[1] * 3 + k] + w * pos[t[2] * 3 + k];
      }
    }
  }
  return ([u, v]) => page(u).subarray((wrap(Math.round(v * N - 0.5)) * N + wrap(Math.round(u * N - 0.5))) * 3).subarray(0, 3);
}
const best = (list, cost) => list[list.map(cost).reduce((b, c, i, all) => (c < all[b] ? i : b), 0)];
/** Metres a corner may move. */
const ASTRAY = 0.02;
/** Metres around an eye that are looked at closer, and how much. */
const SOCKET = 0.028;
const LOOK = 1.6;
/** Where to look inside a triangle. */
const INSIDE = [[1, 1, 1], [8, 1, 1], [1, 8, 1], [1, 1, 8], [5, 5, 1], [1, 5, 5], [5, 1, 5]].map((w) => w.map((v) => v / (w[0] + w[1] + w[2])));

/** Triangles but for those of parts that hang by themselves and are no larger than a hand. */
function large({ pos }, tris) {
  const parent = new Map();
  const key = (v) => pos.subarray(v * 3, v * 3 + 3).join();
  const find = (k) => {
    while (parent.get(k) !== k) k = parent.set(k, parent.get(parent.get(k))).get(k);
    return k;
  };
  const keys = Array.from(tris, key);
  for (const k of keys) if (!parent.has(k)) parent.set(k, k);
  for (let i = 0; i < keys.length; i += 3) for (const j of [1, 2]) parent.set(find(keys[i + j]), find(keys[i]));
  const size = new Map();
  for (let i = 0; i < keys.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pos.subarray(tris[i + k] * 3, tris[i + k] * 3 + 3));
    size.set(find(keys[i]), (size.get(find(keys[i])) ?? 0) + Math.hypot(...cross(sub(b, a), sub(c, a))) / 2);
  }
  return Uint32Array.from(tris).filter((_, i) => size.get(find(keys[i - (i % 3)])) > 0.025);
}

/**
 * The mesh with `count` triangles, its corners moved to where the outline changes least. `weights`: what normals, charts and colours count beside
 * positions; `head`: heads get so many times more detail, and the hollows of the `eyes` even more. `kind`: what a triangle shows, the same at
 * all its corners; `open`: how much light gets there; `shows(part, u, v)`: colour of the picture. Returns triangles, the old number of every corner, and what is new about them.
 */
export function settle({ pos, nrm, uv: chart, part, kind, open, shows, eyes = [] }, tris, count, [bent, spread, tint = 0], head = 1) {
  const EACH = 8;
  const n = pos.length / 3;
  // Every picture has its own place on the chart.
  const page = (v) => (part ? part[v] * 8 : 0);
  const uv = Float32Array.from(chart, (c, i) => (i % 2 ? c : c + page(i / 2)));
  const piece = pieces({ pos, uv }, tris);
  const [around, used] = [atlas({ pos, uv, kind, open, piece }, tris), [...new Set(tris)]];
  const shown = part && plate({ pos, uv }, tris);
  // Corners in one place must agree to the last bit.
  const at = Float32Array.from(pos, (v) => Math.round(v * 2e4) / 2e4);
  let top = 0;
  for (let i = 0; i < n; i++) top = Math.max(top, at[i * 3 + 1]);
  const neck = top - 0.27;
  const swell = (by) => {
    for (let i = 0; i < n; i++) if (at[i * 3 + 1] > neck) [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]] = [at[i * 3] * by, neck + (at[i * 3 + 1] - neck) * by, at[i * 3 + 2] * by];
  };
  // Lids lie in a hollow that must not be bridged.
  const bulge = (out) => {
    for (const e of out ? eyes : eyes.toReversed())
      for (let i = 0; i < n; i++) {
        const d = [0, 1, 2].map((k) => at[i * 3 + k] - e[k]);
        const r = Math.hypot(...d);
        const s = out ? (r < SOCKET ? LOOK : 1 + (SOCKET * (LOOK - 1)) / r) : r < SOCKET * LOOK ? 1 / LOOK : 1 - (SOCKET * (LOOK - 1)) / r;
        for (let k = 0; k < 3; k++) at[i * 3 + k] = e[k] + d[k] * s;
      }
  };
  bulge(true);
  swell(head);
  const more = new Float32Array(n * EACH);
  for (let i = 0; i < n; i++) more.set([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1], ...(part ? shows(part[i], chart[i * 2], chart[i * 2 + 1]).slice(0, 3).map(Math.cbrt) : [])], i * EACH);
  let list = Uint32Array.from(tris);
  const simpler = (...how) => MeshoptSimplifier.simplifyWithUpdate(list, at, 3, more, EACH, [bent, bent, bent, spread, spread, tint, tint, tint], null, Math.min(count * 3, list.length), 1, ['Permissive', ...how])[0];
  const before = [list, at, more].map((a) => a.slice());
  let kept = simpler('Prune');
  if (kept < count) {
    // Layers of clothes have been thrown away one by one: only small things may go.
    list = large({ pos }, before[0]);
    at.set(before[1]);
    more.set(before[2]);
    kept = simpler();
  }
  swell(1 / head);
  bulge(false);
  // Round a hole a corner may fly off: then it goes back to where it was.
  const home = new Map();
  for (const v of new Set(list.subarray(0, kept))) {
    const key = at.subarray(v * 3, v * 3 + 3).join();
    if (!home.has(key)) home.set(key, Math.hypot(at[v * 3] - pos[v * 3], at[v * 3 + 1] - pos[v * 3 + 1], at[v * 3 + 2] - pos[v * 3 + 2]) > ASTRAY ? pos.slice(v * 3, v * 3 + 3) : null);
    if (home.get(key)) at.set(home.get(key), v * 3);
  }
  const made = new Map();
  const [from, kinds] = [[], []];
  const [p, m, u] = [[], [], []];
  const corner = (v, like, is, [x, y], face) => {
    // At a hem inside and outside have become one: its normal must not point away from the side one sees.
    const n = unit([more[v * EACH], more[v * EACH + 1], more[v * EACH + 2]]);
    const off = n[0] * face[0] + n[1] * face[1] + n[2] * face[2];
    const turned = off < 0.1;
    const key = `${v},${like},${is},${x},${y},${turned ? face : ''}`;
    if (!made.has(key)) {
      made.set(key, from.push(like) - 1);
      kinds.push(is);
      p.push(at[v * 3], at[v * 3 + 1], at[v * 3 + 2]);
      m.push(...(turned ? unit(n.map((c, k) => c + face[k] * (0.6 - off))) : n));
      u.push(x - page(like), y);
    }
    return made.get(key);
  };
  const out = [];
  for (let i = 0; i < kept; i += 3) {
    const t = [list[i], list[i + 1], list[i + 2]];
    const p = t.map((v) => [at[v * 3], at[v * 3 + 1], at[v * 3 + 2]]);
    const mid = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
    const face = unit(cross(sub(p[1], p[0]), sub(p[2], p[0])));
    const [might, own] = [kind && t.map((v) => kind[v]), t.map((v) => piece[v])];
    const [x, y, pace, is] = around(mid, face, might, own);
    // Across a seam of the picture a triangle lies on one side of it, and so must its corners.
    const reach = (q) => Math.hypot(...sub(q, mid)) * pace * 2 + 0.02;
    const likes = t.map((v, k) => {
      let like = v;
      if (Math.hypot(more[v * EACH + 3] - x, more[v * EACH + 4] - y) > reach(p[k])) {
        let best = Infinity;
        for (const j of used) {
          const q = [pos[j * 3], pos[j * 3 + 1], pos[j * 3 + 2]];
          const d = Math.hypot(...sub(q, p[k])) + Math.max(Math.hypot(uv[j * 2] - x, uv[j * 2 + 1] - y) - reach(q), 0);
          if (d < best) [best, like] = [d, j];
        }
      }
      return like;
    });
    const spots = likes.map((l, k) => (l === t[k] ? [more[l * EACH + 3], more[l * EACH + 4]] : [uv[l * 2], uv[l * 2 + 1]]));
    // Between the islands of a picture there is nothing to show, and beside a lip lies the dark of the mouth: such a triangle takes a smaller piece around its middle.
    const wide = Math.max(...p.map((q) => Math.hypot(...sub(q, mid))));
    const mean = (of, k, w) => w[0] * of[0][k] + w[1] * of[1][k] + w[2] * of[2][k];
    const paint = ([u, v]) => shows(part[likes[0]], u - page(likes[0]), v);
    const meant = shown && INSIDE.map((w) => paint(around([0, 1, 2].map((k) => mean(p, k, w)), face, might, own)));
    const wrong = (at) =>
      INSIDE.reduce((sum, w, i) => {
        const [u, v] = [mean(at, 0, w), mean(at, 1, w)];
        const there = shown([u, v]);
        if (!(Math.hypot(there[0] - mean(p, 0, w), there[1] - mean(p, 1, w), there[2] - mean(p, 2, w)) < 0.015 + wide * 0.6)) return sum + 1;
        // Cloth is as dark as its folds.
        if (!part[likes[0]]) return sum;
        const c = paint([u, v]);
        return sum + Math.min(1, [0, 1, 2].reduce((s, k) => s + Math.abs(Math.log((c[k] + 0.02) / (meant[i][k] + 0.02))), 0) / 4);
      }, 0);
    const smaller = (s) => spots.map(([u, v]) => [x + (u - x) * s, y + (v - y) * s]);
    const patch = shown ? best([1, 0.7, 0.45, 0.25, 0.1, 0.02].map(smaller), (q, i) => wrong(q) + i * 0.12) : spots;
    t.forEach((v, k) => out.push(corner(v, likes[k], is, patch[k], face)));
  }
  return { tris: out, from, kind: kinds, pos: p, nrm: m, uv: u };
}

/** The mesh at several triangle counts. */
export function levels(pos, nrm, tris, counts) {
  const all = Uint32Array.from(tris);
  return counts.map((n) => (all.length / 3 <= n ? all : MeshoptSimplifier.simplifyWithAttributes(all, Float32Array.from(pos), 3, nrm, 3, [0.25, 0.25, 0.25], null, n * 3, 1, [])[0]));
}
