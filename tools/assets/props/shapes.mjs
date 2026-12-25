/** Solid shapes for the models that no scan covers. Metres; every function returns { p, n?, t, i }: positions, uvs in metres, triangles. */
const { cos, sin, PI, hypot, max, min, abs, sqrt } = Math;
export const TAU = PI * 2;
export const rad = (d) => (d * PI) / 180;
export const mix = (a, b, t) => a + (b - a) * t;
/** Repeatable numbers in 0..1. */
export const random = (seed) => () => {
  seed = (Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 7), 61 | seed) ^ seed;
  t = (t + Math.imul(t ^ (t >>> 14), 3 | t)) | 0;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v) => {
  const l = hypot(...v) || 1;
  return v.map((c) => c / l);
};

export const join = (...shapes) => {
  const o = { p: [], t: [], i: [] };
  for (const s of shapes.flat()) {
    const at = o.p.length / 3;
    for (const v of s.p) o.p.push(v);
    for (const v of s.t) o.t.push(v);
    for (const v of s.i) o.i.push(v + at);
  }
  return o;
};
const map = (s, f) => {
  const p = [];
  for (let k = 0; k < s.p.length; k += 3) p.push(...f(s.p[k], s.p[k + 1], s.p[k + 2]));
  return { ...s, p };
};
export const move = (s, x, y, z) => map(s, (a, b, c) => [a + x, b + y, c + z]);
export const scale = (s, x, y = x, z = x) => {
  const o = map(s, (a, b, c) => [a * x, b * y, c * z]);
  if (x * y * z < 0) for (let k = 0; k < o.i.length; k += 3) o === s || ([o.i[k + 1], o.i[k + 2]] = [s.i[k + 2], s.i[k + 1]]);
  return o;
};
/** Rotate by degrees about x, then y, then z. */
export const spin = (s, x, y = 0, z = 0) => {
  const [a, b, c] = [x, y, z].map(rad);
  return map(s, (px, py, pz) => {
    let [u, v, w] = [px, py * cos(a) - pz * sin(a), py * sin(a) + pz * cos(a)];
    [u, w] = [u * cos(b) + w * sin(b), -u * sin(b) + w * cos(b)];
    return [u * cos(c) - v * sin(c), u * sin(c) + v * cos(c), w];
  });
};
export const warp = map;
export const around = (n, make) => join(Array.from({ length: n }, (_, k) => spin(make(k), 0, (k * 360) / n, 0)));

/** Grid of (nu + 1) × (nv + 1) points; \`at(u, v)\` with both 0..1 returns [x, y, z, s, t]. Faces look along du × dv. */
export function grid(nu, nv, at) {
  const o = { p: [], t: [], i: [] };
  for (let j = 0; j <= nv; j++)
    for (let k = 0; k <= nu; k++) {
      const [x, y, z, s, t] = at(k / nu, j / nv);
      o.p.push(x, y, z);
      o.t.push(s, t);
    }
  const w = nu + 1;
  for (let j = 0; j < nv; j++)
    for (let k = 0; k < nu; k++) {
      const a = j * w + k;
      o.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w);
    }
  return o;
}

/** Turn a profile of [radius, height] points about the y axis; the outside is to the right of the way up. */
export function lathe(profile, seg = 24, turns = 1) {
  const run = [0];
  for (let k = 1; k < profile.length; k++) run.push(run[k - 1] + hypot(profile[k][0] - profile[k - 1][0], profile[k][1] - profile[k - 1][1]));
  const wide = max(...profile.map((q) => q[0])) * TAU * turns;
  return grid(seg, profile.length - 1, (u, v) => {
    const k = Math.round(v * (profile.length - 1));
    const a = -u * TAU * turns;
    const [r, y] = profile[k];
    return [cos(a) * r, y, sin(a) * r, u * wide, -run[k]];
  });
}
/** Upright cylinder with rounded rims, from y0 to y1. */
export const rod = (r, y0, y1, seg = 16, bevel = min(r * 0.25, 0.01)) =>
  lathe([[0, y0], [r - bevel, y0], [r - bevel * 0.3, y0 + bevel * 0.3], [r, y0 + bevel], [r, y1 - bevel], [r - bevel * 0.3, y1 - bevel * 0.3], [r - bevel, y1], [0, y1]], seg);
/** Hollow cylinder open at the top. */
export const cup = (r0, r1, h, wall, seg = 28) =>
  lathe([[0, 0], [r0 - wall, 0], [r0, wall], [r1, h - wall * 0.5], [r1 - wall * 0.5, h], [r1 - wall, h - wall * 0.5], [r0 - wall, wall * 1.5], [0, wall * 1.5]], seg);

/** Box between two corners with rounded edges, \`round\` metres in \`seg\` steps. */
export function box(x0, y0, z0, x1, y1, z1, round = 0.004, seg = 2) {
  const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
  const h = [abs(x1 - x0) / 2, abs(y1 - y0) / 2, abs(z1 - z0) / 2];
  const r = min(round, ...h.map((v) => v * 0.999));
  const steps = [-1, ...Array.from({ length: seg }, (_, k) => -1 + ((k + 1) * 1) / seg).map((v) => [v]).flat()];
  // Every face is a grid whose outer cells curve round the edge.
  const line = (half) => {
    const inner = half - r;
    const a = Array.from({ length: seg + 1 }, (_, k) => (k / seg) * (PI / 4));
    const arc = a.map((q) => [inner + r * sin(q), cos(q)]);
    return [...arc.map(([v]) => -v).reverse(), ...arc.map(([v]) => v)];
  };
  void steps;
  const faces = [];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [-1, 1]) {
      const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
      const [ua, ub] = [line(h[a]), line(h[b])];
      const n = ua.length - 1;
      faces.push(
        grid(n, n, (u, v) => {
          const i = Math.round((side > 0 ? u : 1 - u) * n);
          const j = Math.round(v * n);
          const q = [0, 0, 0];
          const da = max(0, abs(ua[i]) - (h[a] - r));
          const db = max(0, abs(ub[j]) - (h[b] - r));
          q[a] = ua[i];
          q[b] = ub[j];
          q[axis] = side * (h[axis] - r + sqrt(max(0, r * r - da * da - db * db)));
          const flat = [q[0] + c[0], q[1] + c[1], q[2] + c[2]];
          // Pictures stand upright on the sides and lie along x on top.
          const s = axis === 1 ? flat[0] : axis === 0 ? -side * flat[2] : side * flat[0];
          return [...flat, s, axis === 1 ? flat[2] : -flat[1]];
        }),
      );
    }
  return join(faces);
}

/** Pipe along a path, optionally with a radius per point; ends are closed. */
export function tube(path, radius, seg = 10, { closed = false, cap = true } = {}) {
  const n = path.length;
  const r = (k) => (typeof radius === 'function' ? radius(k / (n - 1)) : radius);
  const dir = path.map((_, k) => unit(sub(path[closed ? (k + 1) % n : min(n - 1, k + 1)], path[closed ? (k + n - 1) % n : max(0, k - 1)])));
  let side = unit(cross(dir[0], abs(dir[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const frames = dir.map((d) => {
    side = unit(sub(side, d.map((c) => c * (side[0] * d[0] + side[1] * d[1] + side[2] * d[2]))));
    return [side, cross(d, side)];
  });
  let run = 0;
  const along = path.map((q, k) => (run += k ? hypot(...sub(q, path[k - 1])) : 0));
  const rows = closed ? n : n - 1;
  const body = grid(seg, rows, (u, v) => {
    const k = Math.round(v * rows);
    const [a, b] = frames[k % n];
    const w = -u * TAU;
    const q = path[k % n];
    const [x, y] = [cos(w) * r(k % n), sin(w) * r(k % n)];
    return [q[0] + a[0] * x + b[0] * y, q[1] + a[1] * x + b[1] * y, q[2] + a[2] * x + b[2] * y, u * TAU * r(k % n), k === n ? run + hypot(...sub(path[0], path[n - 1])) : along[k]];
  });
  if (closed || !cap) return body;
  const end = (k, flip) => {
    const o = { p: [...path[k]], t: [0, 0], i: [] };
    for (let j = 0; j <= seg; j++) {
      const at = (flip ? 0 : (n - 1) * (seg + 1)) + j;
      o.p.push(...body.p.slice(at * 3, at * 3 + 3));
      o.t.push(cos((j / seg) * TAU) * r(k), sin((j / seg) * TAU) * r(k));
      if (j) o.i.push(0, flip ? j + 1 : j, flip ? j : j + 1);
    }
    return o;
  };
  return join(body, end(0, true), end(n - 1, false));
}
/** Smooth curve through points, \`n\` steps between two. */
export function curve(points, n = 6, closed = false) {
  const out = [];
  const m = points.length;
  const at = (k) => (closed ? points[(k + m) % m] : points[max(0, min(m - 1, k))]);
  for (let k = 0; k < (closed ? m : m - 1); k++)
    for (let j = 0; j < n; j++) {
      const t = j / n;
      const [a, b, c, d] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
      out.push(b.map((_, q) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)));
    }
  if (!closed) out.push(points[m - 1]);
  return out;
}
export const ring = (r, tr, seg = 28, sides = 8) => tube(Array.from({ length: seg }, (_, k) => [cos((k / seg) * TAU) * r, 0, sin((k / seg) * TAU) * r]), tr, sides, { closed: true });
/** Flat outline [x, y] (counter-clockwise, star-shaped about its middle) with thickness along z, edges rounded by \`round\`. */
export function plate(outline, depth, round = 0.003) {
  const n = outline.length;
  const mid = [0, 1].map((k) => outline.reduce((s, q) => s + q[k], 0) / n);
  const inset = (d) => outline.map(([x, y]) => { const l = hypot(x - mid[0], y - mid[1]) || 1; return [x - ((x - mid[0]) / l) * d, y - ((y - mid[1]) / l) * d]; });
  const h = depth / 2;
  const rows = [[inset(round), -h], [inset(round * 0.3), -h + round * 0.3], [outline, -h + round], [outline, h - round], [inset(round * 0.3), h - round * 0.3], [inset(round), h]];
  const o = { p: [], t: [], i: [] };
  let run = 0;
  for (const [k, [line, z]] of rows.entries()) {
    run = 0;
    for (let j = 0; j <= n; j++) {
      const q = line[j % n];
      if (j) run += hypot(outline[j % n][0] - outline[j - 1][0], outline[j % n][1] - outline[j - 1][1]);
      o.p.push(q[0], q[1], z);
      o.t.push(run, z);
      if (k && j) {
        const [a, b] = [(k - 1) * (n + 1) + j - 1, k * (n + 1) + j - 1];
        o.i.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }
  for (const [side, [line, z]] of [[-1, rows[0]], [1, rows[5]]]) {
    const at = o.p.length / 3;
    o.p.push(mid[0], mid[1], z);
    o.t.push(mid[0] * side, -mid[1]);
    for (let j = 0; j < n; j++) {
      o.p.push(line[j][0], line[j][1], z);
      o.t.push(line[j][0] * side, -line[j][1]);
      const [a, b] = [at + 1 + j, at + 1 + ((j + 1) % n)];
      o.i.push(at, side > 0 ? a : b, side > 0 ? b : a);
    }
  }
  return o;
}

/** Normals weighted by area, shared across edges softer than \`crease\` degrees; uv divided by the tile size. */
export function finish(s, tile = 1, crease = 42) {
  const count = s.i.length;
  const face = [];
  const key = (k) => `${Math.round(s.p[k * 3] * 2e4)},${Math.round(s.p[k * 3 + 1] * 2e4)},${Math.round(s.p[k * 3 + 2] * 2e4)}`;
  const at = new Map();
  const tris = [];
  for (let f = 0; f < count; f += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => s.p.slice(s.i[f + q] * 3, s.i[f + q] * 3 + 3));
    const n = cross(sub(b, a), sub(c, a));
    if (hypot(...n) < 1e-12) continue;
    const id = face.push(n) - 1;
    tris.push([s.i[f], s.i[f + 1], s.i[f + 2]]);
    for (let q = 0; q < 3; q++) {
      const k = key(s.i[f + q]);
      at.has(k) ? at.get(k).push(id) : at.set(k, [id]);
    }
  }
  const soft = cos(rad(crease));
  const units = face.map(unit);
  const position = [];
  const normal = [];
  const uv = [];
  tris.forEach((tri, id) => {
    for (const k of tri) {
      const n = [0, 0, 0];
      for (const o of at.get(key(k))) {
        const [u, w] = [units[id], units[o]];
        if (u[0] * w[0] + u[1] * w[1] + u[2] * w[2] >= soft) for (let q = 0; q < 3; q++) n[q] += face[o][q];
      }
      position.push(s.p[k * 3], s.p[k * 3 + 1], s.p[k * 3 + 2]);
      normal.push(...unit(n));
      uv.push(s.t[k * 2] / tile, s.t[k * 2 + 1] / tile);
    }
  });
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from({ length: position.length / 3 }, (_, k) => k) };
}
