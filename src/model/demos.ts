import { LEVELS } from './dims';
import type { Grid } from './grid';
import { hash } from './rng';
import { packRoom, STYLE_COUNT } from './styles';

export type DemoName = keyof typeof builders;

type Put = (cell: number, level: number, room: number) => void;

const column = (put: Put, cell: number, room: number, floors: number) => {
  for (let l = 0; l <= floors; l++) put(cell, l, room);
};

const each = (g: Grid, fn: (c: number, x: number, z: number, r: number, a: number) => void) => {
  for (let c = 0; c < g.cellCount; c++) {
    const x = g.centers[c * 2]!;
    const z = g.centers[c * 2 + 1]!;
    fn(c, x, z, Math.hypot(x, z), Math.atan2(z, x));
  }
};

/** Cells in a straight row, leaving `cell` through `edge` and every next one through the opposite side. */
const row = (g: Grid, cell: number, edge: number, n: number): number[] => {
  const out = [cell];
  while (out.length < n && cell >= 0) {
    const next = g.neighbors[cell * 4 + edge]!;
    edge = (g.neighborEdges[cell * 4 + edge]! + 2) % 4;
    out.push((cell = next));
  }
  return out;
};

const builders = {
  /** Nothing but sea. */
  empty: () => {},

  /** One platform, one house: the first minute of play. */
  first: (g: Grid, put: Put) => {
    const c = g.cellAt(1, 1);
    column(put, c, packRoom(0, 0), 3);
    const n = g.neighbors[c * 4]!;
    column(put, n, packRoom(0, 1), 1);
    put(g.neighbors[c * 4 + 1]!, 0, packRoom(0, 0));
  },

  /** Behind the title: twin towers over a lantern market, a drowned park, a whale's lagoon and a lonely light. */
  title: (g: Grid, put: Put) => {
    const [cos, sin] = [Math.cos(0.62), Math.sin(0.62)];
    each(g, (c, x, z) => {
      // u runs right and v towards the title camera.
      const u = x * cos - z * sin;
      const v = x * sin + z * cos;
      const near = (a: number, b: number) => Math.hypot(u - a, v - b);
      const hue = (salt: number) => Math.floor(hash(Math.round(x / 8), Math.round(z / 8), salt) * 8);
      const jitter = hash(c, 21);
      const build = (style: number, h: number, floors: number) => column(put, c, packRoom(style, h), floors);

      // The light at the edge of town.
      if (near(-84, -8) < 5) return build(1, 5, near(-84, -8) < 3 ? 7 : 0);

      // Lagoon with an island in it.
      const lagoon = near(44, 16);
      if (lagoon < 4.5) return build(4, 2, 0);
      if (lagoon < 14) return;
      if (lagoon < 27 && v > -2) {
        const wall = lagoon > 18 && lagoon < 24;
        return build(5, [0, 6, 1, 0, 2][Math.floor(jitter * 5)]!, wall ? 2 + Math.round(1.6 * Math.sin(u * 0.16) + jitter) : 0);
      }

      // Park in a ring of glasshouses.
      const park = near(-34, 24);
      if (park < 10) return build(4, 0, 0);
      if (park < 17) return build(4, [0, 6, 2, 1][Math.floor(jitter * 4)]!, 2 + Math.round(jitter));

      // Twin towers and the bridge between them.
      if (near(16, -24) < 7) return build(2, 0, near(16, -24) < 4.5 ? 20 : 15);
      if (near(-12, -28) < 6.5) return build(2, 6, 13);
      if (Math.abs(v + 26) < 3.6 && u > -7 && u < 11) {
        put(c, 0, packRoom(2, 1));
        for (const l of [8, 9]) put(c, l, packRoom(2, 1));
        return;
      }

      const shore = 58 + 7 * Math.sin(Math.atan2(v, u) * 3 + 0.6) + 4 * Math.sin(Math.atan2(v, u) * 8);
      const r = Math.hypot(u * 0.92, (v + 8) * 1.25);
      // Two jetties.
      if (r >= shore) {
        if ((Math.abs(u + 6) < 2.8 && v > 0 && r < shore + 17) || (Math.abs(u - 22) < 2.8 && v > 0 && r < shore + 11)) put(c, 0, packRoom(1, 0));
        return;
      }
      const market = Math.abs(v - 4 - 5 * Math.sin(u * 0.07));
      const lane = Math.abs(((u * 0.9 + v * 0.35 + 400) % 23) - 11.5);
      const style = v > 6 ? 1 : u < -18 ? 0 : u > 30 ? 3 : v > -12 ? (u < 4 ? 0 : 1) : 2;
      put(c, 0, packRoom(style, hue(3)));
      if (market < 3.6 || r > shore - 6) return;
      if (lane < 2.8) {
        if (jitter < 0.3 && v < 2) for (const l of [3, 4]) put(c, l, packRoom(style, hue(3)));
        return;
      }
      const rise = Math.max(0, 1 - near(2, -24) / 52);
      const block = hash(Math.round(u / 10), Math.round(v / 10), 13);
      const tall = v > 6 ? 1 + block * 2.4 : 2 + rise * 7 + block * 4 * (0.4 + rise);
      build(style, hue(style === 1 ? 5 : 3), Math.max(1, Math.round(tall + jitter * 0.8)));
    });
  },

  /** Six districts side by side, one per style, each with low, mid and tall buildings around a street. */
  styles: (g: Grid, put: Put) => {
    for (let s = 0; s < STYLE_COUNT; s++) {
      const bx = ((s % 3) - 1) * 62;
      const bz = (s < 3 ? -1 : 1) * 32;
      each(g, (c, x, z) => {
        const dx = x - bx;
        const dz = z - bz;
        if (Math.hypot(dx, dz) > 25) return;
        const hue = Math.floor(hash(c, 5) * 8);
        put(c, 0, packRoom(s, 0));
        if (Math.abs(dz) < 4 || Math.hypot(dx, dz) > 20) return;
        const h = hash(Math.round(dx / 9), Math.round(dz / 9), s);
        column(put, c, packRoom(s, hue), 1 + Math.floor(h * h * 11));
      });
    }
  },

  /** A dense, layered city with canals, canyons, bridges and courtyards. The beauty shot. */
  metropolis: (g: Grid, put: Put) => {
    each(g, (c, x, z, r, a) => {
      const edge = 88 + 14 * Math.sin(a * 3 + 1) + 9 * Math.sin(a * 7);
      if (r > edge) return;
      const canal = Math.abs(x * 0.45 - z * 0.9 + 14 * Math.sin(x * 0.045));
      if (canal < 7) return;
      const style = Math.floor(((a + Math.PI) / (2 * Math.PI)) * 5.999 + (r < 30 ? 2 : 0)) % STYLE_COUNT;
      const block = hash(Math.round(x / 14), Math.round(z / 14), 9);
      const hue = Math.floor(hash(Math.round(x / 9), Math.round(z / 9), 3) * 8);
      put(c, 0, packRoom(style, hue));
      const street = Math.abs(((x * 0.8 + z * 0.6 + 400) % 26) - 13) < 3.4 || Math.abs(((z * 0.8 - x * 0.6 + 400) % 34) - 17) < 3.2;
      if (canal < 12 || r > edge - 7) return;
      const core = Math.max(0, 1 - r / 85);
      const floors = Math.max(1, Math.round((0.25 + block * block) * (3 + 19 * core * core) + hash(c, 2) * 1.6));
      if (street) {
        if (hash(c, 8) < 0.1) for (let l = 3; l < 5; l++) put(c, l, packRoom(style, hue));
        return;
      }
      if (block > 0.86 && r > 22) return;
      column(put, c, packRoom(style, hue), Math.min(floors, LEVELS - 2));
    });
  },

  /** Small hand-shaped spots, one per spatial pattern, spread over the map. */
  formations: (g: Grid, put: Put) => {
    const ring = (cx: number, cz: number, r0: number, r1: number, room: number, floors: number, fill: number) =>
      each(g, (c, x, z) => {
        const d = Math.hypot(x - cx, z - cz);
        if (d < r0 && fill) put(c, 0, fill);
        if (d >= r0 && d < r1) column(put, c, room, floors);
      });
    ring(-90, -60, 6, 15, packRoom(0, 1), 3, packRoom(0, 0));
    ring(-40, -70, 11, 20, packRoom(4, 0), 2, packRoom(4, 0));
    ring(20, -80, 9, 18, packRoom(5, 0), 2, 0);
    ring(85, -50, 0, 6, packRoom(2, 0), 14, 0);
    ring(85, 20, 0, 5, packRoom(1, 0), 6, 0);
    each(g, (c, x, z) => {
      if (Math.abs(z - 45) < 4 && Math.abs(x) < 40) {
        if (Math.abs(x) > 20) column(put, c, packRoom(1, 2), 5);
        else for (let l = 3; l < 5; l++) put(c, l, packRoom(1, 1));
      }
      if (Math.abs(x + 70) < 14 && Math.abs(z - 60) < 14) {
        put(c, 0, packRoom(1, 0));
        if (Math.abs(x + 70) > 4) column(put, c, packRoom(x < -70 ? 1 : 0, 3), 6);
        else if (Math.abs(z - 60) < 3) put(c, 3, packRoom(1, 3));
      }
    });
    ring(25, 92, 14, 21, packRoom(5, 3), 2, 0);
    ring(25, 92, 0, 5, packRoom(4, 6), 3, 0);
    ring(-100, 5, 4, 12, packRoom(0, 4), 5, 0);
    ring(-100, 5, 0, 4, packRoom(5, 1), 4, 0);
    each(g, (c, x, z) => {
      const r = Math.hypot(x + 30, z - 90);
      const a = Math.atan2(z - 90, x + 30);
      if (r < 14) put(c, 0, packRoom(1, 5));
      if (r > 8 && r < 14 && a < 2) column(put, c, packRoom([1, 0, 5][Math.floor((a + Math.PI) / 1.72)]!, 2), 3);
    });
    row(g, g.cellAt(-50, 5), 0, 7).forEach((c, i) => column(put, c, packRoom(4, i), i + 1));
    const house = g.cellAt(68, 66);
    column(put, house, packRoom(1, 3), 2);
    for (const c of row(g, house, 0, 4)) put(c, 0, packRoom(1, 3));
    put(g.neighbors[house * 4 + 1]!, 2, packRoom(1, 6));
  },
} satisfies Record<string, (g: Grid, put: Put) => void>;

export const DEMOS = Object.keys(builders) as DemoName[];

export function demoTown(grid: Grid, name: DemoName): Uint8Array {
  const rooms = new Uint8Array(grid.cellCount * LEVELS);
  builders[name](grid, (cell, level, room) => {
    if (cell >= 0) rooms[cell * LEVELS + level] = room;
  });
  return rooms;
}
