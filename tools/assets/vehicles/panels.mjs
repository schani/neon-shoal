/**
 * Large flat things as exact panels: walls with windows, decks, roofs, ledges. A solid would lose its flat shading when it is thinned.
 * An outline is a list of corners [x, z], turning from the front to +x; its walls face away from the middle.
 */
const { hypot, max, min, ceil } = Math;
const sub = (a, b) => a.map((v, i) => v - b[i]);

/** Four-cornered faces, each with a shading of its own. */
export class Panels {
  position = [];
  normal = [];
  uv = [];
  index = [];

  /** Corners against the clock, seen from outside. `soft`: normals of the corners, where they are not that of the face. */
  quad(corners, { uv, soft } = {}) {
    const [p, q] = [sub(corners[2], corners[0]), sub(corners[3], corners[1])];
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const l = hypot(...n);
    if (l < 1e-7) return this;
    const base = this.position.length / 3;
    corners.forEach((c, i) => {
      this.position.push(...c);
      this.normal.push(...(soft?.[i] ?? n.map((v) => v / l)));
      this.uv.push(...(uv?.[i] ?? [0, 0]));
    });
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    return this;
  }

  get mesh() {
    return { position: Float32Array.from(this.position), normal: Float32Array.from(this.normal), uv: Float32Array.from(this.uv), index: Uint32Array.from(this.index) };
  }
}

/** The same outline further out by `by`. */
export function outset(outline, by) {
  const n = outline.length;
  const lines = outline.map((a, i) => {
    const b = outline[(i + 1) % n];
    const l = hypot(b[0] - a[0], b[1] - a[1]);
    const out = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return { out, d: out[0] * a[0] + out[1] * a[1] + by };
  });
  return lines.map(({ out: [a, b], d: e }, i) => {
    const { out: [c, d], d: f } = lines[(i + n - 1) % n];
    const k = a * d - b * c;
    return [(e * d - b * f) / k, (a * f - e * c) / k];
  });
}

/** Sides of an outline as [from, to]. */
export const sidesOf = (outline) => outline.map((a, i) => [a, outline[(i + 1) % outline.length]]);

/** Dirt gathers this close to an edge: panels are cut there. */
const NEAR = 0.07;
const cuts = (from, to, edges, most, near = NEAR) => {
  const all = [from, to, from + near, to - near, ...edges.flatMap((e) => [e - near, e, e + near])].filter((v) => v >= from && v <= to).sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 0.004);
  return all.flatMap((v, i) => {
    const n = i ? ceil((v - all[i - 1]) / most) : 1;
    return i ? Array.from({ length: n }, (_, k) => all[i - 1] + ((v - all[i - 1]) * (k + 1)) / n) : [v];
  });
};

/** Point `s` metres along a side at height `y`, `deep` metres behind its face. */
const along = ([a, b]) => {
  const l = hypot(b[0] - a[0], b[1] - a[1]);
  const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return Object.assign((s, y, deep = 0) => [a[0] + dx * s + dz * deep, y, a[1] + dz * s - dx * deep], { l });
};
export const lengthOf = (side) => along(side).l;

/** A wall between two heights with `holes` [s0, y0, s1, y1]; `thick`: with its inside and the depth of the holes; `plain`: no closer cuts where dirt gathers. */
export function wall(side, y0, y1, holes = [], { thick = 0, most = 2.4, plain = false } = {}) {
  const at = along(side);
  const out = new Panels();
  const near = plain ? 0 : NEAR;
  const [ss, ys] = [cuts(0, at.l, holes.flatMap((h) => [h[0], h[2]]), most, near), cuts(y0, y1, holes.flatMap((h) => [h[1], h[3]]), most, near)];
  const face = (xs, zs, deep) => {
    for (let i = 1; i < xs.length; i++)
      for (let j = 1; j < zs.length; j++) {
        const [s, y] = [(xs[i] + xs[i - 1]) / 2, (zs[j] + zs[j - 1]) / 2];
        if (holes.some((h) => s > h[0] && s < h[2] && y > h[1] && y < h[3])) continue;
        const c = [at(xs[i - 1], zs[j - 1], deep), at(xs[i], zs[j - 1], deep), at(xs[i], zs[j], deep), at(xs[i - 1], zs[j], deep)];
        out.quad(deep ? c.reverse() : c);
      }
  };
  face(ss, ys, 0);
  if (!thick) return out.mesh;
  const bare = (lo, hi, edges) => [...new Set([lo, ...edges.filter((e) => e > lo && e < hi), hi])].sort((a, b) => a - b);
  face(bare(0, at.l, holes.flatMap((h) => [h[0], h[2]])), bare(y0, y1, holes.flatMap((h) => [h[1], h[3]])), thick);
  for (const [a, b, c, d] of holes) {
    const [f, g] = [(s, y) => at(s, y), (s, y) => at(s, y, thick)];
    out.quad([f(a, b), f(c, b), g(c, b), g(a, b)]).quad([f(c, d), f(a, d), g(a, d), g(c, d)]).quad([f(a, d), f(a, b), g(a, b), g(a, d)]).quad([f(c, b), f(c, d), g(c, d), g(c, b)]);
  }
  return out.mesh;
}

/** Frame round a hole in a side: `wide` boards that stand `out` of the wall and reach `deep` into it, with a bar across at `bar`, 0..1 of its height. */
export function frame(side, [a, b, c, d], { wide = 0.06, out = 0.025, deep = 0.09, bar } = {}) {
  const at = along(side);
  const m = new Panels();
  const [A, B, C, D] = [a - wide, b - wide, c + wide, d + wide];
  const [lip, inner] = [0.012, 0.02];
  const ring = (p, q, f, g) => {
    const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const [u, v] = [corners(p), corners(q)];
    for (let i = 0; i < 4; i++) m.quad([at(...u[i], f), at(...u[(i + 1) % 4], f), at(...v[(i + 1) % 4], g), at(...v[i], g)]);
  };
  const by = (k) => [a + k, b + k, c - k, d - k];
  ring([A, B, C, D], [A + lip, B + lip, C - lip, D - lip], 0, -out);
  ring([A + lip, B + lip, C - lip, D - lip], by(inner - lip), -out, -out);
  ring(by(inner - lip), by(inner), -out, -out + lip);
  ring(by(inner), by(inner), -out + lip, deep);
  if (bar) {
    const y = b + (d - b) * bar;
    const [lo, hi] = [y - 0.024, y + 0.024];
    m.quad([at(a, lo, 0.02), at(c, lo, 0.02), at(c, hi, 0.02), at(a, hi, 0.02)]).quad([at(a, hi, 0.02), at(c, hi, 0.02), at(c, hi, deep), at(a, hi, deep)]).quad([at(a, lo, deep), at(c, lo, deep), at(c, lo, 0.02), at(a, lo, 0.02)]);
  }
  return m.mesh;
}

/** Glass in a hole, `deep` metres behind the face of the wall; `uv(s, y)`. */
export function pane(side, [a, b, c, d], deep, uv = () => [0, 0]) {
  const at = along(side);
  const m = new Panels();
  const lines = (lo, hi) => [lo, lo + NEAR * 1.6, hi - NEAR * 1.6, hi];
  const [xs, ys] = [lines(a, c), lines(b, d)];
  for (let i = 1; i < 4; i++)
    for (let j = 1; j < 4; j++) {
      const q = [[xs[i - 1], ys[j - 1]], [xs[i], ys[j - 1]], [xs[i], ys[j]], [xs[i - 1], ys[j]]];
      m.quad(q.map(([s, y]) => at(s, y, deep)), { uv: q.map(([s, y]) => uv(s, y)) });
    }
  return m.mesh;
}

/** Flat ring between two outlines with as many corners, `but` for some sides; faces up, or down. */
export function ledge(outer, inner, y, up = true, but = []) {
  const m = new Panels();
  outer.forEach((a, i) => {
    if (but.includes(i)) return;
    const j = (i + 1) % outer.length;
    const q = [[a[0], y, a[1]], [outer[j][0], y, outer[j][1]], [inner[j][0], y, inner[j][1]], [inner[i][0], y, inner[i][1]]];
    m.quad(up ? q : q.reverse());
  });
  return m.mesh;
}

/** Batten all round an outline: `high` metres from `y` up, standing `out` metres of it. */
export function batten(outline, y, high, out) {
  const far = outset(outline, out);
  const sides = sidesOf(far).map((s) => wall(s, y, y + high));
  return [...sides, ledge(far, outline, y + high), ledge(far, outline, y, false)];
}

/** What an outline that is the same to both sides encloses, `height(x, z)` high; faces up, or down. */
export function lid(outline, height, up = true, most = 1.6) {
  const m = new Panels();
  const zs = cuts(min(...outline.map((p) => p[1])), max(...outline.map((p) => p[1])), outline.map((p) => p[1]), most);
  const half = (z) =>
    max(0, ...sidesOf(outline).flatMap(([a, b]) => {
      const [lo, hi] = [min(a[1], b[1]), max(a[1], b[1])];
      if (z < lo - 1e-6 || z > hi + 1e-6) return [];
      return hi - lo < 1e-6 ? [a[0], b[0]] : [a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])];
    }));
  const share = [-1, -0.97, -0.6, -0.2, 0.2, 0.6, 0.97, 1];
  const e = 0.01;
  const at = (k, z) => {
    const x = half(z) * k;
    return { p: [x, height(x, z), z], n: [height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)] };
  };
  for (let i = 1; i < zs.length; i++)
    for (let j = 1; j < share.length; j++) {
      const c = [at(share[j - 1], zs[i]), at(share[j], zs[i]), at(share[j], zs[i - 1]), at(share[j - 1], zs[i - 1])];
      const soft = c.map(({ n }) => n.map((v) => ((up ? 1 : -1) * v) / hypot(...n)));
      m.quad(up ? c.map((v) => v.p) : c.map((v) => v.p).reverse(), { soft: up ? soft : soft.reverse() });
    }
  return m.mesh;
}
