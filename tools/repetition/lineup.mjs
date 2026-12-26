/** The buildings the meter looks at. Pure, for the browser and for Node. */
import { STOREY } from './measure.mjs';

const LEVELS = 26;
/** Street level, and how far walls stand behind the edge of their cell, metres. */
export const DECK = 1.6;
export const INSET = 0.35;
/** Left out at either end of a front: corners, and sky where walls step back. */
export const EDGE = 0.9;

const hash = (a, b = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 7, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

function geometry(grid) {
  const { quads, verts, neighbors } = grid;
  const ends = (c, e) => [(e + 1) % 4, e].map((k) => { const v = quads[c * 4 + k] * 2; return [verts[v], verts[v + 1]]; });
  const normal = (c, e) => {
    const [[ax, az], [bx, bz]] = ends(c, e);
    const l = Math.hypot(bx - ax, bz - az);
    return [-(bz - az) / l, (bx - ax) / l];
  };
  /** The wall that runs on beyond the right end, at most a bend of `straight` (cosine). */
  const next = (c, e, straight = 0.96) => {
    const n = neighbors[c * 4 + ((e + 3) % 4)];
    if (n < 0) return null;
    const at = [0, 1, 2, 3].find((k) => quads[n * 4 + k] === quads[c * 4 + e]);
    const f = (at + 3) % 4;
    const [a, b] = [normal(c, e), normal(n, f)];
    return a[0] * b[0] + a[1] * b[1] > straight ? [n, f] : null;
  };
  return { ends, normal, next };
}

/**
 * Twelve towers and a street of houses around an empty harbour, all facing it: the town's `rooms`, and `facades` with their walls
 * from left to right and the storeys that count.
 */
export function lineup(grid, style) {
  const g = geometry(grid);
  const rooms = new Uint8Array(grid.cellCount * LEVELS);
  const room = (hue) => style * 8 + hue + 1;
  const used = new Set();
  const facades = [];
  const facing = [];
  for (let c = 0; c < grid.cellCount; c++) {
    const [x, z] = [grid.centers[c * 2], grid.centers[c * 2 + 1]];
    const r = Math.hypot(x, z);
    if (r < 60 || r > 84) continue;
    for (let e = 0; e < 4; e++) {
      const n = g.normal(c, e);
      const d = -(n[0] * x + n[1] * z) / r;
      if (d > 0.88) facing.push({ c, e, r, a: Math.atan2(z, x), d });
    }
  }
  const put = (walls, hue, floors) => {
    for (const [c] of walls) {
      used.add(c);
      for (let l = 0; l <= floors; l++) rooms[c * LEVELS + l] = room(hue);
    }
  };
  const add = (name, kind, walls, floors) => facades.push({ name, kind, walls: walls.map(([c, e]) => ({ ends: g.ends(c, e), normal: g.normal(c, e) })), from: kind === 'tower' ? 2 : 1, to: floors });
  const near = (a, b) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
  // Towers keep a gap between them as seen from the harbour, so that none hides another.
  const taken = [];
  const corners = (walls) => walls.flatMap(([c, e]) => g.ends(c, e)).map(([x, z]) => Math.atan2(z, x));
  const hidden = (walls) => {
    const at = corners(walls);
    const [a, b] = [Math.min(...at), Math.max(...at)];
    return taken.some(([c, d]) => a < d + 0.06 && b > c - 0.06);
  };
  for (let i = 0; i < 12; i++) {
    const angle = -Math.PI + 0.12 + i * 0.32;
    const wish = [1, 2, 3, 2][i % 4];
    let top = null;
    for (const f of facing) {
      if (near(f.a, angle) > 0.4) continue;
      const walls = [[f.c, f.e]];
      while (walls.length < wish) {
        const n = g.next(...walls.at(-1));
        if (!n) break;
        walls.push(n);
      }
      if (hidden(walls) || walls.some(([c]) => used.has(c) || [0, 1, 2, 3].some((k) => used.has(grid.neighbors[c * 4 + k])))) continue;
      const score = walls.length + f.d * 4 - near(f.a, angle) * 3 - (near(f.a, angle) > 0.15 ? 5 : 0);
      if (!top || score > top.score) top = { score, walls };
    }
    if (!top) continue;
    const span = corners(top.walls);
    taken.push([Math.min(...span), Math.max(...span)]);
    const floors = 9 + Math.floor(hash(i, 1) * 5);
    put(top.walls, (i * 3 + 1) % 8, floors);
    add(`tower ${i + 1}`, 'tower', top.walls, floors);
  }
  // The street: one house after another without a gap, as far as the row goes.
  let row = [];
  for (const f of facing) {
    if (f.a < 0.75 || f.a > 1.7 || Math.abs(f.r - 70) > 6) continue;
    const walls = [[f.c, f.e]];
    while (walls.length < 16) {
      const n = g.next(...walls.at(-1), 0.8);
      if (!n || used.has(n[0]) || walls.some(([o]) => o === n[0])) break;
      walls.push(n);
    }
    if (walls.length > row.length) row = walls;
  }
  for (let i = 0, k = 0; i < row.length; k++) {
    const walls = row.slice(i, (i += 1 + Math.floor(hash(k, 2) * 2)));
    const floors = 4 + Math.floor(hash(k, 3) * 4);
    put(walls, (k * 5 + 2) % 8, floors);
    add(`house ${k + 1}`, 'street', walls, floors);
  }
  for (const c of [...used]) for (let k = 0; k < 4; k++) if (grid.neighbors[c * 4 + k] >= 0) rooms[grid.neighbors[c * 4 + k] * LEVELS] ||= room(0);
  return { rooms, facades };
}

/** Clear the streets: a lamp post before a front would count as part of it. */
export function bare(architecture) {
  const { build } = architecture;
  architecture.build = function (cell, level) {
    const drawing = build.call(this, cell, level);
    return level ? drawing : { ...drawing, chunks: {}, props: [], lights: [] };
  };
}

/** Fronts taken in one picture each, by index: up to three of a kind. */
export function pictures(facades) {
  const out = [];
  facades.forEach((f, i) => {
    const last = out.at(-1);
    if (last && facades[last[0]].kind === f.kind && last.length < 3) last.push(i);
    else out.push([i]);
  });
  return out;
}

/** Where to look from to have `fronts` in a picture `aspect` as high as wide: the point aimed at, the direction from there and how far. */
export function stand(fronts, aspect) {
  const all = fronts.flatMap((f) => f.walls.flatMap((v) => v.ends));
  const [x, z] = [0, 1].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
  const n = fronts.flatMap((f) => f.walls).map((v) => v.normal).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]);
  const wide = Math.max(...all.map((p) => Math.hypot(p[0] - x, p[1] - z))) * 2 + 4;
  const tall = Math.max(...fronts.map((f) => f.to)) * STOREY + 7;
  const half = Math.tan((17 * Math.PI) / 180);
  return { x, y: DECK + tall / 2 - 3, z, yaw: Math.atan2(n[0], n[1]), distance: Math.max(tall / 2 / half, (wide / 2 / half) * aspect) };
}
