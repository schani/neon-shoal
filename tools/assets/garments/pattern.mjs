// Flat pieces of cloth, meshed and sewn. A piece is an outline of named edges; edges of the same name are sewn together.
import { random } from '../people/shell.mjs';

const lerp = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
/** A smooth line through points: Catmull-Rom, straight where only two are given. */
export function curve(points, steps = 24) {
  if (points.length === 2) return points;
  const out = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)));
    }
  }
  return [...out, points.at(-1)];
}
export const lengthOf = (pts) => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
/** `n` + 1 points evenly along a line. */
function even(pts, n) {
  const at = [0];
  for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  let k = 0;
  return Array.from({ length: n + 1 }, (_, i) => {
    const l = (at.at(-1) * i) / n;
    while (k < at.length - 2 && at[k + 1] < l) k++;
    return lerp(pts[k], pts[k + 1], Math.min(1, (l - at[k]) / (at[k + 1] - at[k] || 1)));
  });
}
export const inside = (poly, x, y) => {
  let is = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if (poly[i][1] > y !== poly[j][1] > y && x < ((poly[j][0] - poly[i][0]) * (y - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) is = !is;
  return is;
};
/** Distance to a line through points. */
export const along = (pts, x, y) => {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [ux, uy] = [pts[i][0] - ax, pts[i][1] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1)));
    best = Math.min(best, (x - ax - ux * t) ** 2 + (y - ay - uy * t) ** 2);
  }
  return Math.sqrt(best);
};

/** Delaunay triangles of points in the plane. */
export function delaunay(points) {
  const n = points.length;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [cx, cy, r] = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, 50 * (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys))];
  xs.push(cx - r, cx + r, cx);
  ys.push(cy - r, cy - r, cy + r);
  const tri = [[n, n + 1, n + 2]];
  const near = [[-1, -1, -1]];
  const dead = [false];
  const side = (a, b, x, y) => (xs[b] - xs[a]) * (y - ys[a]) - (ys[b] - ys[a]) * (x - xs[a]);
  const round = ([a, b, c], x, y) => {
    const [ax, ay, bx, by, ex, ey] = [xs[a] - x, ys[a] - y, xs[b] - x, ys[b] - y, xs[c] - x, ys[c] - y];
    return (ax * ax + ay * ay) * (bx * ey - ex * by) - (bx * bx + by * by) * (ax * ey - ex * ay) + (ex * ex + ey * ey) * (ax * by - bx * ay) > 0;
  };
  // In rows there and back, so that the next point is always close.
  const cell = r / 50 / 60;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.floor(ys[a] / cell) - Math.floor(ys[b] / cell) || (Math.floor(ys[a] / cell) & 1 ? xs[b] - xs[a] : xs[a] - xs[b]));
  let last = 0;
  for (const p of order) {
    const [x, y] = [xs[p], ys[p]];
    let t = last;
    for (let guard = 0; guard < 1e5; guard++) {
      const [a, b, c] = tri[t];
      const k = side(a, b, x, y) < 0 ? 0 : side(b, c, x, y) < 0 ? 1 : side(c, a, x, y) < 0 ? 2 : -1;
      if (k < 0 || near[t][k] < 0) break;
      t = near[t][k];
    }
    const bad = [t];
    const seen = new Set(bad);
    for (let i = 0; i < bad.length; i++) for (const o of near[bad[i]]) if (o >= 0 && !seen.has(o) && round(tri[o], x, y)) seen.add(o), bad.push(o);
    const rim = [];
    for (const b of bad) for (let k = 0; k < 3; k++) if (!seen.has(near[b][k])) rim.push([tri[b][k], tri[b][(k + 1) % 3], near[b][k]]);
    for (const b of bad) dead[b] = true;
    const from = new Map();
    const to = new Map();
    for (const [a, b, o] of rim) {
      const id = tri.length;
      tri.push([a, b, p]);
      near.push([o, -1, -1]);
      dead.push(false);
      if (o >= 0) near[o][[0, 1, 2].find((k) => tri[o][k] === b && tri[o][(k + 1) % 3] === a)] = id;
      from.set(a, id);
      to.set(b, id);
    }
    for (const [a, b] of rim) {
      const id = from.get(a);
      near[id][1] = from.get(b);
      near[id][2] = to.get(a);
    }
    last = tri.length - 1;
  }
  return tri.filter((t, i) => !dead[i] && t.every((v) => v < n));
}

/**
 * Meshes pieces of { name, flip, edges: [{ seam, pts }] } with corners `h` metres apart. `flip`: turned over, so that its front is the other way round.
 * Returns corners by piece: `flat` (2 numbers), `of` the number of the sewn point; `tris` of corners; and the number of points.
 */
export function mesh(pieces, h, seed = 1) {
  const r = random(seed);
  const counts = new Map();
  for (const p of pieces) for (const e of p.edges) counts.set(e.seam, Math.max(counts.get(e.seam) ?? 1, Math.round(lengthOf(e.pts) / h)));
  const flat = [];
  const piece = [];
  const tris = [];
  const sewn = new Map();
  const parent = [];
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const edgeOf = [];
  pieces.forEach((p, id) => {
    const base = flat.length;
    const border = [];
    p.edges.forEach((e) => {
      const pts = even(e.pts, counts.get(e.seam));
      const ids = pts.slice(0, -1).map((q) => (border.push(q), base + border.length - 1));
      edgeOf.push({ piece: id, seam: e.seam, ids, back: e.back });
    });
    const all = border.slice();
    const [lo, hi] = [Math.min, Math.max].map((f) => [0, 1].map((k) => f(...border.map((q) => q[k]))));
    const cell = h * 1.2;
    const rim = new Map();
    const key = (x, y) => Math.floor(x / cell) * 4096 + Math.floor(y / cell);
    for (const q of border) rim.set(key(...q), [...(rim.get(key(...q)) ?? []), q]);
    const crowded = (x, y) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => (rim.get(key(x + a * cell, y + b * cell)) ?? []).some((q) => Math.hypot(q[0] - x, q[1] - y) < h * 0.66)));
    const row = (h * Math.sqrt(3)) / 2;
    for (let j = 0; lo[1] + j * row < hi[1]; j++)
      for (let i = 0; lo[0] + i * h < hi[0]; i++) {
        const [x, y] = [lo[0] + (i + (j & 1) / 2 + (r() - 0.5) * 0.24) * h, lo[1] + (j + (r() - 0.5) * 0.24) * row];
        if (inside(border, x, y) && !crowded(x, y)) all.push([x, y]);
      }
    for (const q of all) flat.push(q), piece.push(id), parent.push(parent.length);
    for (const t of delaunay(all)) {
      const m = [0, 1].map((k) => (all[t[0]][k] + all[t[1]][k] + all[t[2]][k]) / 3);
      if (!inside(border, ...m)) continue;
      const [a, b, c] = t.map((v) => v + base);
      tris.push(...(p.flip ? [a, c, b] : [a, b, c]));
    }
  });
  // Ends of an edge belong to the next one.
  pieces.forEach((_, id) => {
    const own = edgeOf.filter((e) => e.piece === id);
    own.forEach((e, i) => e.ids.push(own[(i + 1) % own.length].ids[0]));
  });
  for (const e of edgeOf) {
    const ids = e.back ? e.ids.slice().reverse() : e.ids;
    if (!sewn.has(e.seam)) sewn.set(e.seam, ids);
    else sewn.get(e.seam).forEach((v, i) => (parent[find(v)] = find(ids[i])));
  }
  const number = new Map();
  const of = flat.map((_, i) => {
    const f = find(i);
    if (!number.has(f)) number.set(f, number.size);
    return number.get(f);
  });
  return { flat, piece, of, tris, count: number.size, seams: new Map([...sewn].map(([k, ids]) => [k, ids.map((i) => of[i])])) };
}
