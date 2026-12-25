/**
 * Solids as signed distance functions: metres, y up, +z forward, x to the side.
 * A solid does not compute, it writes code: `emit(e, x, y, z)` adds statements to a program and returns the name of the
 * distance. `f()` runs them as JavaScript for single points; net.c runs them on whole grids by way of tape.mjs.
 */
const { hypot, cos, sin, PI, min: least, acos, tan } = Math;
const num = (v) => {
  if (!Number.isFinite(v)) throw new Error('not a number in a solid');
  const s = String(Number(v.toFixed(6)));
  return v < 0 ? `(${s})` : s;
};

/** A straight-line program in the making. Equal expressions are computed once. */
export class Program {
  lines = [];
  known = new Map();
  let(expr) {
    let v = this.known.get(expr);
    if (!v) {
      v = `v${this.lines.length}`;
      this.lines.push(`${v} = ${expr};`);
      this.known.set(expr, v);
    }
    return v;
  }
  /** Distance of a solid at named coordinates. */
  of(solid, x, y, z) {
    const key = `${solid.id}:${x}:${y}:${z}`;
    let v = this.known.get(key);
    if (!v) this.known.set(key, (v = solid.emit(this, x, y, z)));
    return v;
  }
}

let ids = 0;
export class Solid {
  id = ids++;
  constructor(emit) {
    this.emit = emit;
  }
  /** Distance at a point. */
  f(x, y, z) {
    if (!this.run) {
      const e = new Program();
      const d = e.of(this, 'x', 'y', 'z');
      this.run = new Function('x', 'y', 'z', `const { min, max, abs, sqrt, floor } = Math; ${e.lines.map((l) => 'const ' + l).join('\n')} return ${d};`);
    }
    return this.run(x, y, z);
  }
  /** Move. */
  at(x = 0, y = 0, z = 0) {
    return new Solid((e, a, b, c) => e.of(this, x ? e.let(`${a} - ${num(x)}`) : a, y ? e.let(`${b} - ${num(y)}`) : b, z ? e.let(`${c} - ${num(z)}`) : c));
  }
  /** Turn about an axis through the origin, degrees, right-handed. */
  turn(axis, deg) {
    const c = num(cos((deg * PI) / 180));
    const s = num(sin((deg * PI) / 180));
    return new Solid((e, x, y, z) => {
      if (axis === 'x') return e.of(this, x, e.let(`${y} * ${c} + ${z} * ${s}`), e.let(`${z} * ${c} - ${y} * ${s}`));
      if (axis === 'y') return e.of(this, e.let(`${x} * ${c} - ${z} * ${s}`), y, e.let(`${z} * ${c} + ${x} * ${s}`));
      return e.of(this, e.let(`${x} * ${c} + ${y} * ${s}`), e.let(`${y} * ${c} - ${x} * ${s}`), z);
    });
  }
  /** The +x side mirrored to −x. */
  mirror() {
    return new Solid((e, x, y, z) => e.of(this, e.let(`abs(${x})`), y, z));
  }
  /** Front mirrored to the back. */
  double() {
    return new Solid((e, x, y, z) => e.of(this, x, y, e.let(`abs(${z})`)));
  }
  /** `n` copies along an axis, `step` apart, centred. */
  repeat(axis, step, n) {
    const last = (n - 1) / 2;
    const [s, l] = [num(step), num(last)];
    const own = (e, v) => e.let(n % 2 ? `${v} - ${s} * max(-${l}, min(${l}, floor(${v} / ${s} + 0.5)))` : `${v} - ${s} * max(-${l}, min(${l}, floor(${v} / ${s}) + 0.5))`);
    return new Solid((e, x, y, z) => (axis === 'x' ? e.of(this, own(e, x), y, z) : axis === 'y' ? e.of(this, x, own(e, y), z) : e.of(this, x, y, own(e, z))));
  }
  /** Fatter by `r`, with round edges. */
  grow(r) {
    return new Solid((e, x, y, z) => e.let(`${e.of(this, x, y, z)} - ${num(r)}`));
  }
  /** A wall `t` thick just inside the surface. */
  shell(t) {
    return new Solid((e, x, y, z) => {
      const d = e.of(this, x, y, z);
      return e.let(`max(${d}, -${d} - ${num(t)})`);
    });
  }
  not() {
    return new Solid((e, x, y, z) => e.let(`-${e.of(this, x, y, z)}`));
  }
  /** Both. */
  add(...others) {
    return join([this, ...others], 0);
  }
  /** Both, with the seam filled to radius `r`. */
  fuse(r, ...others) {
    return join([this, ...others], r);
  }
  /** What both have in common, edges rounded to radius `r`. */
  and(other, r = 0) {
    return new Solid((e, x, y, z) => {
      const [a, b] = [e.of(this, x, y, z), e.of(other, x, y, z)];
      if (!r) return e.let(`max(${a}, ${b})`);
      const [u, v] = [e.let(`max(${a} + ${num(r)}, 0.0)`), e.let(`max(${b} + ${num(r)}, 0.0)`)];
      return e.let(`min(-${num(r)}, max(${a}, ${b})) + sqrt(${u} * ${u} + ${v} * ${v})`);
    });
  }
  cut(other, r = 0) {
    return this.and(other.not(), r);
  }
  /** Gaps between panels: slots of half-width `half`, `deep`, where the surface crosses the given sheets. */
  score(sheets, half = 0.0045, deep = 0.012, r = 0.002) {
    return this.cut(join(sheets.map((s) => sheet(s, half))).and(this.grow(-deep).not()), r);
  }
}

/** Both sides of a surface, `half` thick. */
export const sheet = (s, half) => new Solid((e, x, y, z) => e.let(`abs(${e.of(s, x, y, z)}) - ${num(half)}`));

export function join(parts, r = 0) {
  if (parts.length === 1) return parts[0];
  return new Solid((e, x, y, z) => {
    let d = e.of(parts[0], x, y, z);
    for (const p of parts.slice(1)) {
      const b = e.of(p, x, y, z);
      if (!r) d = e.let(`min(${d}, ${b})`);
      else {
        const [u, v] = [e.let(`max(${num(r)} - ${d}, 0.0)`), e.let(`max(${num(r)} - ${b}, 0.0)`)];
        d = e.let(`max(${num(r)}, min(${d}, ${b})) - sqrt(${u} * ${u} + ${v} * ${v})`);
      }
    }
    return d;
  });
}
export const all = (parts, r = 0) => parts.reduce((a, b) => a.and(b, r));

export const plane = (nx, ny, nz, o) => {
  const l = hypot(nx, ny, nz);
  return new Solid((e, x, y, z) => e.let(`${num(nx / l)} * ${x} + ${num(ny / l)} * ${y} + ${num(nz / l)} * ${z} - ${num(o)}`));
};
/** Everything below / above / behind / ahead of / beside the middle within a coordinate. */
export const below = (v) => new Solid((e, _x, y) => e.let(`${y} - ${num(v)}`));
export const above = (v) => new Solid((e, _x, y) => e.let(`${num(v)} - ${y}`));
export const behind = (v) => new Solid((e, _x, _y, z) => e.let(`${z} - ${num(v)}`));
export const ahead = (v) => new Solid((e, _x, _y, z) => e.let(`${num(v)} - ${z}`));
export const within = (v) => new Solid((e, x) => e.let(`abs(${x}) - ${num(v)}`));

/** Box from its size, centred, edges rounded to `r`. */
export const box = (w, h, d, r = 0) =>
  new Solid((e, x, y, z) => {
    const [a, b, c] = [[x, w], [y, h], [z, d]].map(([v, s]) => e.let(`abs(${v}) - ${num(s / 2 - r)}`));
    const [p, q, s] = [a, b, c].map((v) => e.let(`max(${v}, 0.0)`));
    return e.let(`sqrt(${p} * ${p} + ${q} * ${q} + ${s} * ${s}) + min(max(max(${a}, ${b}), ${c}), 0.0) - ${num(r)}`);
  });
const radial = (e, a, b) => e.let(`sqrt(${a} * ${a} + ${b} * ${b})`);
const polar = (e, axis, x, y, z) => (axis === 'x' ? [radial(e, y, z), x] : axis === 'y' ? [radial(e, x, z), y] : [radial(e, x, y), z]);
/** Cylinder along an axis, centred, `l` long, rims rounded to `r2`. */
export const rod = (axis, r, l, r2 = 0) =>
  new Solid((e, x, y, z) => {
    const [out, along] = polar(e, axis, x, y, z);
    const [u, v] = [e.let(`${out} - ${num(r - r2)}`), e.let(`abs(${along}) - ${num(l / 2 - r2)}`)];
    const [a, b] = [e.let(`max(${u}, 0.0)`), e.let(`max(${v}, 0.0)`)];
    return e.let(`sqrt(${a} * ${a} + ${b} * ${b}) + min(max(${u}, ${v}), 0.0) - ${num(r2)}`);
  });
export const ring = (axis, r, t) =>
  new Solid((e, x, y, z) => {
    const [out, along] = polar(e, axis, x, y, z);
    const u = e.let(`${out} - ${num(r)}`);
    return e.let(`sqrt(${u} * ${u} + ${along} * ${along}) - ${num(t)}`);
  });
export const ball = (r, sx = 1, sy = 1, sz = 1) =>
  new Solid((e, x, y, z) => {
    if (sx === 1 && sy === 1 && sz === 1) return e.let(`sqrt(${x} * ${x} + ${y} * ${y} + ${z} * ${z}) - ${num(r)}`);
    const [a, b, c] = [e.let(`${x} * ${num(1 / sx)}`), e.let(`${y} * ${num(1 / sy)}`), e.let(`${z} * ${num(1 / sz)}`)];
    const k = e.let(`sqrt(${a} * ${a} + ${b} * ${b} + ${c} * ${c})`);
    return e.let(`(${k} - ${num(r)}) * ${num(least(sx, sy, sz))}`);
  });
/** Capsule between two points, radius r → q. */
export const limb = (a, b, r, q = r) => {
  const d = [0, 1, 2].map((i) => b[i] - a[i]);
  const l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return new Solid((e, x, y, z) => {
    const p = [x, y, z].map((v, i) => e.let(`${v} - ${num(a[i])}`));
    const t = e.let(`max(0.0, min(1.0, ${p.map((v, i) => `${v} * ${num(d[i] / l)}`).join(' + ')}))`);
    const g = p.map((v, i) => e.let(`${v} - ${t} * ${num(d[i])}`));
    return e.let(`sqrt(${g.map((v) => `${v} * ${v}`).join(' + ')}) - ${num(r)} - ${num(q - r)} * ${t}`);
  });
};
/** Limbs through a list of points. */
export const path = (points, r) => join(points.slice(1).map((p, i) => limb(points[i], p, r)), 0);

/** Corners of a polygon replaced by arcs; a corner may carry its own radius as third number. */
export const soften = (pts, r = 0, steps = 4) => {
  const out = [];
  pts.forEach((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const [ux, uy] = [a[0] - p[0], a[1] - p[1]];
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]];
    const [lu, lv] = [hypot(ux, uy), hypot(vx, vy)];
    const half = acos(Math.max(-1, least(1, (ux * vx + uy * vy) / (lu * lv)))) / 2;
    const q = p[2] ?? r;
    if (q <= 0 || half > 1.55) return out.push([p[0], p[1]]);
    const t = least(q / tan(half), lu * 0.48, lv * 0.48);
    for (let k = 0; k <= steps; k++) {
      const s = k / steps;
      const w = [(1 - s) ** 2, 2 * s * (1 - s), s * s];
      out.push([0, 1].map((c) => (p[c] + ([ux, uy][c] / lu) * t) * w[0] + p[c] * w[1] + (p[c] + ([vx, vy][c] / lv) * t) * w[2]));
    }
  });
  return out;
};
/** Endless prism along an axis. Points are (z, y) for x, (x, z) for y, (x, y) for z. */
export const prism = (axis, corners, r = 0) => {
  const pts = r || corners.some((p) => p[2]) ? soften(corners, r) : corners;
  return new Solid((e, x, y, z) => {
    const [u, v] = axis === 'x' ? [z, y] : axis === 'y' ? [x, z] : [x, y];
    let near = '1e9';
    let sign = '1.0';
    pts.forEach((a, i) => {
      const b = pts[(i + pts.length - 1) % pts.length];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const l = ex * ex + ey * ey;
      const [p, q] = [e.let(`${u} - ${num(a[0])}`), e.let(`${v} - ${num(a[1])}`)];
      const t = e.let(`max(0.0, min(1.0, ${p} * ${num(ex / l)} + ${q} * ${num(ey / l)}))`);
      const [g, h] = [e.let(`${p} - ${num(ex)} * ${t}`), e.let(`${q} - ${num(ey)} * ${t}`)];
      near = e.let(`min(${near}, ${g} * ${g} + ${h} * ${h})`);
      if (Math.abs(ey) > 1e-6) {
        // Crossing test: the edge spans v, and the point lies left of it.
        const [lo, hi] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
        sign = e.let(`${v} < ${num(lo)} ? ${sign} : ${v} >= ${num(hi)} ? ${sign} : ${p} < ${q} * ${num(ex / ey)} ? -${sign} : ${sign}`);
      }
    });
    return e.let(`${sign} * sqrt(${near})`);
  });
};
/** Prism of limited length, centred on 0, its rims rounded to `r2`. */
export const slab = (axis, pts, l, r = 0, r2 = 0) => prism(axis, pts, r).and(axis === 'x' ? within(l / 2) : axis === 'y' ? below(l / 2).and(above(-l / 2)) : behind(l / 2).and(ahead(-l / 2)), r2);

/**
 * Function through points: straight runs, corners rounded over ±`soft`. Call it with a number, or with the name of a
 * coordinate inside a `field`.
 */
export const curve = (pts, soft = 0) => {
  const slopes = pts.slice(1).map((p, i) => (p[1] - pts[i][1]) / (p[0] - pts[i][0]));
  const s = Math.max(soft, 1e-4);
  const kinks = slopes.slice(1).map((m, i) => [pts[i + 1][0], m - slopes[i]]);
  return (x) => {
    if (typeof x === 'number') {
      const u = kinks.map(([a, m]) => {
        const c = Math.max(0, least(2 * s, x - a + s));
        return m * ((c * c) / (4 * s) + Math.max(x - a - s, 0));
      });
      return u.reduce((a, b) => a + b, pts[0][1] + slopes[0] * (x - pts[0][0]));
    }
    const terms = kinks.map(([a, m]) => {
      const c = `max(0.0, min(${num(2 * s)}, ${x} - ${num(a - s)}))`;
      return ` + ${num(m)} * (${c} * ${c} * ${num(1 / (4 * s))} + max(${x} - ${num(a + s)}, 0.0))`;
    });
    return `(${num(pts[0][1])} + ${num(slopes[0])} * (${x} - ${num(pts[0][0])})${terms.join('')})`;
  };
};
/** Any scalar field that is negative inside, as an expression of named coordinates; `k` scales it to at most unit slope. */
export const field = (f, k = 1) => new Solid((e, x, y, z) => e.let(`(${f(x, y, z)}) * ${num(k)}`));

/** Gradient, normalised, written to `out`. */
export function normal(s, x, y, z, e, out) {
  const [a, b, c, d] = [s.f(x + e, y - e, z - e), s.f(x - e, y - e, z + e), s.f(x - e, y + e, z - e), s.f(x + e, y + e, z + e)];
  const [nx, ny, nz] = [a - b - c + d, -a - b + c + d, -a + b - c + d];
  const l = hypot(nx, ny, nz) || 1;
  out[0] = nx / l;
  out[1] = ny / l;
  out[2] = nz / l;
}
