import { LEVELS } from './dims';
import type { Grid } from './grid';
import { hash } from './rng';
import { packRoom, STYLE_COUNT } from './styles';

/** Heading of the camera behind the title. */
export const TITLE_YAW = 0.62;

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

/** Floors of the corporate centre of the metropolis by blocks of 14 m: a few towers, each of its own height. */
const TOWERS: Record<string, number> = { '0,1': 19, '0,-1': 12, '1,-1': 12, '-1,0': 11, '0,2': 11, '1,0': 9, '-1,1': 5 };

/** Metres from a point to the line between a and b. */
const fromLine = (x: number, z: number, ax: number, az: number, bx: number, bz: number): number => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};

/** Avenues of the metropolis: from x, z to x, z, half their width in metres, and whether a bridge takes them over the canal. */
const AVENUES = [
  [-31, 46, 62, -78, 5.4, true],
  [48.5, 82, 12.5, -28, 4.9, true],
  [12, 84, -100, 0, 5, false],
  [5, -7, 22, 5, 5, false],
] as const;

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

  /** Behind the title: a street from the quay to a projection between two towers. */
  title: (g: Grid, put: Put) => {
    const [cos, sin] = [Math.cos(TITLE_YAW), Math.sin(TITLE_YAW)];
    each(g, (c, x, z) => {
      // u runs right and v towards the title camera.
      const u = x * cos - z * sin;
      const v = x * sin + z * cos;
      const near = (a: number, b: number) => Math.hypot(u - a, v - b);
      const hue = Math.floor(hash(Math.round(u / 9), Math.round(v / 9), 3) * 8);
      const block = hash(Math.round(u / 11), Math.round(v / 11), 13);
      const jitter = hash(c, 21);
      const build = (style: number, h: number, floors: number) => column(put, c, packRoom(style, h), floors);

      const quay = 40 + 3 * Math.sin(u * 0.11) + 5 * Math.sin(u * 0.043 + 1);
      const side = u - 5 * Math.sin(v * 0.055 + 0.6);
      const shore = Math.hypot(u * 0.86, (v + 26) * 1.16) + 5 * Math.sin(Math.atan2(v + 26, u) * 5);
      if (shore > 84 || v > quay) {
        // Jetties either side of the street, and a light at the end of the longer one.
        const left = Math.abs(u + 34) < 3 && v > 20 && v < quay + 26;
        if (left || (Math.abs(u - 25) < 3 && v > 20 && v < quay + 13)) build(1, 0, left && v > quay + 19 ? 1 : 0);
        return;
      }
      // A canal beside the shops on the right.
      if (Math.abs(u - 41 - 4 * Math.sin(v * 0.06)) < 3.6 && v > -22) return;

      const crown = near(1, -47);
      const tall = [near(-32, -50), near(31, -56)];
      const style = crown < 14 || tall.some((d) => d < 13) ? 2 : u < -30 ? (v > -10 ? 1 : 3) : side < 0 ? (v > 14 ? 1 : 0) : u > 44 ? (v > -6 ? 5 : 4) : v > 22 ? 1 : 0;
      put(c, 0, packRoom(style, hue));
      if (crown < 7) return build(2, 1, 10);
      if (tall[0]! < 7.5) return build(2, 0, 18);
      if (tall[1]! < 7) return build(2, 6, 21);
      if (crown < 17) return;
      const street = Math.abs(side) < 5.4;
      const lane = Math.abs(v - 9 - 0.12 * u) < 3.4 || Math.abs(v + 24 + 0.1 * u) < 3.4 || Math.abs(Math.abs(u) - 30 + 0.1 * v) < 2.8;
      if (street && Math.abs(v - 1) < 3.2) for (const l of [3, 4]) put(c, l, packRoom(0, hue));
      if (street || lane || v > quay - 7.5 || shore > 77) return;
      const back = Math.max(0, Math.min(1, (24 - v) / 60));
      const floors = 2 + back * 7 + block * (1.4 + 4 * back) + jitter * 0.9;
      build(style, hue, Math.max(2, Math.round(Math.min(floors * (style === 1 ? 0.6 : 1), style === 1 ? 4 : crown < 24 ? 5 : 99))));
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
      // Metres from the edge of the nearest avenue, or of the nearest with a bridge.
      const aside = (all: boolean) => Math.min(...AVENUES.map(([ax, az, bx, bz, half, bridge]) => (all || bridge ? fromLine(x, z, ax, az, bx, bz) - half : 99)));
      const canal = Math.abs(x * 0.45 - z * 0.9 + 14 * Math.sin(x * 0.045));
      if (canal < 7 && aside(false) > 0) return;
      const central = r < 26;
      const style = central ? 2 : Math.floor(((a + Math.PI) / (2 * Math.PI)) * 5.999 + (r < 30 ? 2 : 0)) % STYLE_COUNT;
      const block = hash(Math.round(x / 14), Math.round(z / 14), 9);
      const [along, across] = [z * 0.8 - x * 0.6 + 400, x * 0.8 + z * 0.6 + 400];
      // On the southern quay the houses are low and wide.
      const quay = (z > 62 || along > 463) && x > -34;
      const plot = quay && z > 66 ? 16 : 9;
      const hue = Math.floor(hash(Math.round(x / plot), Math.round(z / plot), 3) * 8);
      put(c, 0, packRoom(style, hue));
      if (aside(true) < 0 || canal < 12 || r > edge - (quay ? 6 : 7)) return;
      const street = Math.abs((across % 26) - 13) < 3.4 || Math.abs((along % 34) - 17) < 3.2;
      const core = Math.max(0, 1 - r / 85);
      const tower = TOWERS[`${Math.round(x / 14)},${Math.round(z / 14)}`] ?? 4;
      let floors = central ? tower - Math.floor(hash(c, 2) * 3.5) : Math.max(1, Math.round((0.25 + (block > 0.86 ? 0.1 : block * block)) * (3 + 19 * core * core) + hash(c, 2) * 1.6));
      if (street) {
        if (hash(c, 8) < 0.1) for (let l = 3; l < 5; l++) put(c, l, packRoom(style, hue));
        return;
      }
      if (block > (x > 34 ? 0.96 : 0.86) && r > 22) return;
      // Three houses stand between two streets, back to back. The one in the middle is low, or higher than those in front of it; not beside an avenue, whose view it would close.
      const back = Math.abs(((across + 13) % 26) - 13) < 3.4 && Math.abs((along % 34) - 17) > 8;
      if (back && !central) floors = hash(c, 77) < 0.5 ? Math.max(1, floors - 3) : floors + (style === 1 || aside(true) < 7 ? 0 : 2);
      if (quay) floors = Math.min(floors, 2);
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
