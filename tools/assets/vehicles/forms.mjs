/** Small parts as plain triangles: tubes, turned pieces, bevelled bars, bolts. All return { position, normal, uv, index }. */
const { cos, sin, hypot, PI, max, min } = Math;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const l = hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const pack = (p, n, u, i) => ({ position: Float32Array.from(p.flat()), normal: Float32Array.from(n.flat()), uv: Float32Array.from(u.flat()), index: Uint32Array.from(i.flat()) });

/** Round bar bent through points; `r` may be one radius or one per point. */
export function tube(points, r, seg = 8) {
  const radius = (i) => (Array.isArray(r) ? r[i] : r);
  const [p, n, u, idx] = [[], [], [], []];
  let side = null;
  let along = 0;
  points.forEach((q, i) => {
    const a = i ? unit(sub(q, points[i - 1])) : null;
    const b = i < points.length - 1 ? unit(sub(points[i + 1], q)) : null;
    const t = unit(a && b ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : (a ?? b));
    const wide = a && b ? 1 / max(0.5, cos(Math.acos(max(-1, min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) / 2)) : 1;
    side = unit(cross(t, side ? cross(side, t) : Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, t);
    if (i) along += hypot(...sub(q, points[i - 1]));
    for (let k = 0; k <= seg; k++) {
      const w = (k / seg) * 2 * PI;
      const d = [0, 1, 2].map((c) => side[c] * cos(w) + up[c] * sin(w));
      p.push(d.map((v, c) => q[c] + v * radius(i) * wide));
      n.push(d);
      u.push([k / seg, along]);
      if (i && k) {
        const s = (seg + 1) * i + k;
        idx.push([s - 1, s, s - seg - 2, s, s - seg - 1, s - seg - 2]);
      }
    }
  });
  for (const end of [0, points.length - 1]) {
    const t = unit(end ? sub(points[end], points[end - 1]) : sub(points[0], points[1]));
    const c = p.length;
    p.push(points[end]);
    n.push(t);
    u.push([0, 0]);
    for (let k = 0; k <= seg; k++) {
      p.push(p[(seg + 1) * end + k]);
      n.push(t);
      u.push([0, 0]);
      if (k) idx.push(end ? [c, c + k + 1, c + k] : [c, c + k, c + k + 1]);
    }
  }
  return pack(p, n, u, idx);
}

/** Turned about +z from a profile of [radius, z]; edges sharper than 40° stay crisp. */
export function lathe(profile, seg = 24) {
  const [p, n, u, idx] = [[], [], [], []];
  const flat = profile.slice(1).map((b, i) => {
    const a = profile[i];
    const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l];
  });
  flat.forEach((f, i) => {
    const soft = (g) => (g && f[0] * g[0] + f[1] * g[1] > 0.76 ? [(f[0] + g[0]) / 2, (f[1] + g[1]) / 2] : f);
    const base = p.length;
    [soft(flat[i - 1]), soft(flat[i + 1])].forEach((m, e) => {
      const [r, z] = profile[i + e];
      const l = hypot(...m) || 1;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * 2 * PI;
        p.push([cos(a) * r, sin(a) * r, z]);
        n.push([(cos(a) * m[0]) / l, (sin(a) * m[0]) / l, m[1] / l]);
        u.push([k / seg, z]);
        if (e && k) {
          const s = base + seg + 1 + k;
          idx.push([s - seg - 2, s - seg - 1, s, s - seg - 2, s, s - 1]);
        }
      }
    });
  });
  return pack(p, n, u, idx);
}

/** Box from its size with chamfered edges, shaded as if they were round. */
export function bar(w, h, d, c = 0.004) {
  const half = [w / 2, h / 2, d / 2];
  c = min(c, ...half.map((v) => v * 0.9));
  const [p, n, u, idx] = [[], [], [], []];
  const at = (axis, s, a, b) => {
    const [i, j, k] = [axis, (axis + 1) % 3, (axis + 2) % 3];
    const q = [0, 0, 0];
    q[i] = s * half[i];
    q[j] = a * (half[j] - c);
    q[k] = b * (half[k] - c);
    const m = [0, 0, 0];
    m[i] = s;
    p.push(q);
    n.push(m);
    u.push([q[j], q[k]]);
    return p.length - 1;
  };
  const face = {};
  for (let axis = 0; axis < 3; axis++)
    for (const s of [-1, 1]) {
      const v = [at(axis, s, -1, -1), at(axis, s, 1, -1), at(axis, s, 1, 1), at(axis, s, -1, 1)];
      face[axis + ':' + s] = v;
      idx.push(s > 0 ? [v[0], v[1], v[2], v[0], v[2], v[3]] : [v[0], v[2], v[1], v[0], v[3], v[2]]);
    }
  const pick = (axis, signs) => {
    const [j, k] = [(axis + 1) % 3, (axis + 2) % 3];
    return face[axis + ':' + signs[axis]][signs[j] > 0 ? (signs[k] > 0 ? 2 : 1) : signs[k] > 0 ? 3 : 0];
  };
  const tri = (a, b, d3, out) => {
    const m = cross(sub(p[b], p[a]), sub(p[d3], p[a]));
    idx.push(m[0] * out[0] + m[1] * out[1] + m[2] * out[2] > 0 ? [a, b, d3] : [a, d3, b]);
  };
  for (let e = 0; e < 3; e++)
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const s0 = [0, 0, 0];
        s0[(e + 1) % 3] = a;
        s0[(e + 2) % 3] = b;
        const [lo, hi] = [[...s0], [...s0]];
        lo[e] = -1;
        hi[e] = 1;
        const [i, j] = [(e + 1) % 3, (e + 2) % 3];
        tri(pick(i, lo), pick(i, hi), pick(j, hi), s0);
        tri(pick(i, lo), pick(j, hi), pick(j, lo), s0);
      }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(pick(0, [x, y, z]), pick(1, [x, y, z]), pick(2, [x, y, z]), [x, y, z]);
  return pack(p, n, u, idx);
}

/** Hexagonal bolt head on +z. */
export const bolt = (r = 0.009, h = 0.006) => lathe([[r, 0], [r, h * 0.7], [r * 0.8, h], [0, h]], 6);

/** Flat rectangle facing +z, uv 0..1. */
export const card = (w, h) => pack([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]], [[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, 1]], [[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 1, 2, 0, 2, 3]]);

const turnBy = { x: ([x, y, z], c, s) => [x, y * c - z * s, z * c + y * s], y: ([x, y, z], c, s) => [x * c + z * s, y, z * c - x * s], z: ([x, y, z], c, s) => [x * c - y * s, y * c + x * s, z] };
const each = (m, fp, fn = (v) => v) => {
  const position = new Float32Array(m.position.length);
  const normal = new Float32Array(m.normal.length);
  for (let i = 0; i < position.length; i += 3) {
    position.set(fp([m.position[i], m.position[i + 1], m.position[i + 2]]), i);
    normal.set(fn([m.normal[i], m.normal[i + 1], m.normal[i + 2]]), i);
  }
  return { ...m, position, normal };
};
export const move = (m, x, y, z) => each(m, (p) => [p[0] + x, p[1] + y, p[2] + z]);
export const spin = (m, axis, deg) => {
  const [c, s] = [cos((deg * PI) / 180), sin((deg * PI) / 180)];
  const f = (v) => turnBy[axis](v, c, s);
  return each(m, f, f);
};
export const flip = (m) => {
  const f = ([x, y, z]) => [-x, y, z];
  const out = each(m, f, f);
  out.index = m.index.slice();
  for (let i = 0; i < out.index.length; i += 3) [out.index[i + 1], out.index[i + 2]] = [out.index[i + 2], out.index[i + 1]];
  return out;
};
/** Point +z of a form along a direction. */
export const aim = (m, d) => {
  const z = unit(d);
  const x = unit(cross(Math.abs(z[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], z));
  const y = cross(z, x);
  const f = (v) => [0, 1, 2].map((c) => x[c] * v[0] + y[c] * v[1] + z[c] * v[2]);
  return each(m, f, f);
};

/** Surface through `f(u, v)`, both 0..1, `nu` × `nv` cells; its outside is where ∂u × ∂v points. */
export function surface(f, nu, nv) {
  const [p, n, u, idx] = [[], [], [], []];
  const e = 1e-3;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const [a, b] = [i / nu, j / nv];
      p.push(f(a, b));
      n.push(unit(cross(sub(f(a + e, b), f(a - e, b)), sub(f(a, b + e), f(a, b - e)))));
      u.push([a, b]);
      if (i && j) {
        const s = j * (nu + 1) + i;
        idx.push([s - nu - 2, s - nu - 1, s, s - nu - 2, s, s - 1]);
      }
    }
  return pack(p, n, u, idx);
}
