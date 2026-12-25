import { Mat, type MatId, type PropName } from '../../../engine';
import { DECK_Y } from '../../../model';
import type { Region } from '../region';
import type { Stage } from '../stage';
import { flagstone, type V3 } from './shapes';

/** Metres between terrain vertices, about. */
const GRAIN = 0.55;

export interface Spot {
  x: number;
  z: number;
  r: number;
}

export interface Pond extends Spot {
  seed: number;
}

/** Path through the points with a half width. */
export interface Track {
  points: readonly (readonly [number, number])[];
  half: number;
}

const off = (s: Stretch, x: number, z: number): number => {
  const [px, pz] = [x - s.ax, z - s.az];
  const t = Math.max(0, Math.min(1, (px * s.dx + pz * s.dz) / s.square));
  return Math.sqrt((px - s.dx * t) ** 2 + (pz - s.dz * t) ** 2) - s.half;
};
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Gentle swell, −1..1. */
const swell = (x: number, z: number): number => Math.sin(x * 0.9 + 1.3 * Math.sin(z * 0.5)) * 0.5 + Math.sin(z * 1.1 + 1.7 * Math.sin(x * 0.4 + 2)) * 0.5;

const unit = ([x, y, z]: V3): V3 => {
  const l = (Math.hypot(x, y, z) || 1) * Math.sign(y || 1);
  return [x / l, y / l, z / l];
};
/** Upward normal of a surface from two chords across it. */
const facing = (a: V3, b: V3, c: V3, d: V3): V3 => {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
  return unit([vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux]);
};

/** Water stands this far above the deck in a garden pond. */
export const POND_LEVEL = 0.27;

/** How far out the bank of a pond is in a direction. */
export const bank = (p: Pond, a: number): number => p.r * (1 + 0.16 * Math.sin(a * 2 + p.seed * 9) + 0.09 * Math.sin(a * 3 + p.seed * 23));

/** Metres beyond a cell in which a path still shapes its ground. */
const REACH = 1.5;
interface Stretch {
  ax: number;
  az: number;
  dx: number;
  dz: number;
  square: number;
  half: number;
}

/** Planted ground: mounds against the walls, a level middle, a sunken path and the hollow of a pond. Heights are above the deck. */
export class Ground {
  private readonly stretches: readonly Stretch[];
  private readonly close = new Map<number, readonly Stretch[]>();

  constructor(
    readonly region: Region,
    readonly walk: number,
    readonly mound: number,
    readonly tracks: readonly Track[],
    readonly pond: Pond | null,
  ) {
    // Every third point is close enough to tell how far the path is.
    this.stretches = tracks.flatMap(({ points, half }) => {
      const some = points.filter((_, i) => i % 3 === 0 || i === points.length - 1);
      return some.slice(1).map(([bx, bz], i): Stretch => {
        const [ax, az] = some[i]!;
        return { ax, az, dx: bx - ax, dz: bz - az, square: (bx - ax) ** 2 + (bz - az) ** 2 || 1, half };
      });
    });
    const { quads, verts, centers } = region.grid;
    for (const c of region.cells) {
      const [x, z] = [centers[c * 2]!, centers[c * 2 + 1]!];
      const r = Math.max(...[0, 1, 2, 3].map((k) => Math.hypot(verts[quads[c * 4 + k]! * 2]! - x, verts[quads[c * 4 + k]! * 2 + 1]! - z)));
      this.close.set(c, this.stretches.filter((t) => off(t, x, z) < r + REACH));
    }
  }

  /** Metres from the middle of the nearest path, minus half its width. With the `cell` of the point it is quick and stops at REACH. */
  offPath(x: number, z: number, cell = -1): number {
    let best = cell < 0 ? 9 : REACH;
    for (const t of this.close.get(cell) ?? this.stretches) best = Math.min(best, off(t, x, z));
    return best;
  }

  /** Metres from the water's edge, negative in the pond. */
  offPond(x: number, z: number): number {
    const p = this.pond;
    if (!p) return 9;
    const d = Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2);
    const beyond = d - p.r * 1.25;
    return beyond > 1.6 ? beyond : d - bank(p, Math.atan2(z - p.z, x - p.x));
  }

  height(cell: number, x: number, z: number, edge = this.region.clearance(cell, x, z) - this.walk): number {
    const back = smooth(0, 0.55, edge) * smooth(3.1, 0.7, edge);
    let h = 0.05 + 0.07 * smooth(0, 0.5, edge) + (back ? (0.55 + 0.45 * swell(x, z)) * this.mound * back : 0) + 0.025 * swell(x * 2.3, z * 2.1);
    const off = this.offPond(x, z);
    if (off < 1.6) h = off > 0 ? h + (POND_LEVEL + 0.06 - Math.min(h, POND_LEVEL)) * smooth(1.6, 0.12, off) : POND_LEVEL + 0.05 - 0.31 * smooth(0.08, -0.32, off);
    return 0.035 + (h - 0.035) * smooth(-0.12, 0.55, this.offPath(x, z, cell));
  }

  *draw(s: Stage, mat: MatId, tint: number, bed: { mat: MatId; tint: number } = { mat, tint }): Generator<void> {
    const { w } = s;
    const { region } = this;
    w.frame(0, 0, 0);
    for (const c of region.cells) {
      const f = region.inset(c, this.walk);
      const p = (k: number, i: number) => f[k * 2 + i]!;
      const span = Math.max(Math.hypot(p(1, 0) - p(0, 0), p(1, 1) - p(0, 1)), Math.hypot(p(3, 0) - p(0, 0), p(3, 1) - p(0, 1)));
      const n = Math.max(4, Math.min(22, Math.round(span / GRAIN)));
      const at = (u: number, v: number, i: number) => (p(0, i) * (1 - u) + p(1, i) * u) * (1 - v) + (p(3, i) * (1 - u) + p(2, i) * u) * v;
      const e = 0.12;
      const row = n + 1;
      const points = Array.from({ length: row * row }, (_, q): V3 => {
        const [u, v] = [(q % row) / n, Math.floor(q / row) / n];
        const [x, z] = [at(u, v, 0), at(u, v, 1)];
        return [x, this.height(c, x, z), z];
      });
      w.stream('core').surface(mat, tint, { wear: 0.5 });
      const ground = points.map(([x, y, z], q) => {
        const [i, j] = [q % row, Math.floor(q / row)];
        // Seams between cells need the same normal from both sides.
        const seam = !i || !j || i === n || j === n;
        const normal = seam ? unit([(y - this.height(c, x + e, z)) / e, 1, (y - this.height(c, x, z + e)) / e]) : facing(points[q - 1]!, points[q + 1]!, points[q - row]!, points[q + row]!);
        // The bank is drawn on its own and finer.
        return w.vertex(x, DECK_Y + y - 0.2 * smooth(0.72, 0.4, this.offPond(x, z)), z, ...normal, x, z);
      });
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const a = j * (n + 1) + i;
          const b = a + n + 1;
          w.tri(ground[a]!, ground[b + 1]!, ground[a + 1]!);
          w.tri(ground[a]!, ground[b]!, ground[b + 1]!);
        }
      yield;
    }
    if (this.pond) this.drawBank(s, this.pond, mat, tint, bed);
  }

  /** Bank and bed of the pond in rings round its middle, turf down to the water and mud below. */
  private drawBank({ w }: Stage, p: Pond, mat: MatId, tint: number, bed: { mat: MatId; tint: number }): void {
    const { grid } = this.region;
    const seg = Math.round(18 + p.r * 9);
    const rows = [0.78, 0.55, 0.34, 0.18, 0.08, 0, -0.05, -0.05, -0.16, -0.34, -0.6, -0.95, -p.r * 1.2];
    const at = (d: number, a: number): V3 => {
      const r = Math.max(0.05, bank(p, a) + d);
      const [x, z] = [p.x + Math.cos(a) * r, p.z + Math.sin(a) * r];
      const cell = grid.cellAt(x, z);
      const h = this.region.set.has(cell) ? this.height(cell, x, z) : 0;
      return [x, DECK_Y + h - (d > 0.7 ? 0.06 : 0) + 0.018 * swell(x * 5, z * 5) * smooth(0.6, 0.2, d) * smooth(-0.4, 0, d), z];
    };
    const rings = rows.map((d) => Array.from({ length: seg }, (_, i) => at(d, (i / seg) * Math.PI * 2)));
    let prev = -1;
    rows.forEach((_, j) => {
      w.stream('core').surface(j > 6 ? bed.mat : mat, j > 6 ? bed.tint : tint, { wear: 0.6 });
      const first = w.count;
      for (let i = 0; i <= seg; i++) {
        const v = rings[j]![i % seg]!;
        const [out, inn] = [rings[Math.max(0, j - 1)]![i % seg]!, rings[Math.min(rows.length - 1, j + 1)]![i % seg]!];
        w.vertex(...v, ...facing(inn, out, rings[j]![(i + 1) % seg]!, rings[j]![(i + seg - 1) % seg]!), v[0], v[2]);
      }
      if (prev >= 0 && j !== 7)
        for (let i = 0; i < seg; i++) {
          w.tri(prev + i, first + i, first + i + 1);
          w.tri(prev + i, first + i + 1, prev + i + 1);
        }
      prev = first;
    });
  }

  /** Low row of set stones that holds the earth back from the paving. */
  *kerb(s: Stage, tint = 0x6f6e68): Generator<void> {
    const { w } = s;
    const { region } = this;
    w.stream('detail').surface(Mat.rock, tint, { wear: 0.8 });
    for (const [c, k] of region.rim) {
      const f = region.inset(c, this.walk);
      const j = (k + 1) & 3;
      const [ax, az, bx, bz] = [f[k * 2]!, f[k * 2 + 1]!, f[j * 2]!, f[j * 2 + 1]!];
      const l = Math.hypot(bx - ax, bz - az);
      const n = Math.max(1, Math.round(l / 0.6));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
        if (this.offPath(x, z) < 0.05) continue;
        const q = s.rnd(c, k * 40 + i + 300);
        w.frame(x, DECK_Y, z, (bx - ax) / l, (bz - az) / l);
        w.push().rotate('y', (q - 0.5) * 0.16).rotate('z', (q - 0.5) * 0.08);
        const [half, high] = [((l / n) * (0.9 + 0.12 * q)) / 2, 0.12 + 0.06 * q];
        w.bevelBox(-half, -0.05, -0.085 - 0.03 * q, half, high, 0.085, 0.035);
        w.pop();
      }
      yield;
    }
    w.frame(0, 0, 0);
  }

  /** Loose surface laid along a path, its edges lost in the ground. */
  pave(s: Stage, { points, half }: Track, mat: MatId, tint: number): void {
    const { w } = s;
    const { grid } = this.region;
    const cross = [[-1.35, -0.07], [-0.95, 0.012], [0, 0.03], [0.95, 0.012], [1.35, -0.07]] as const;
    w.frame(0, 0, 0).stream('core').surface(mat, tint, { wear: 0.4 });
    let prev = -1;
    points.forEach(([x, z], i) => {
      const [ax, az] = points[Math.max(0, i - 1)]!;
      const [bx, bz] = points[Math.min(points.length - 1, i + 1)]!;
      const l = Math.hypot(bx - ax, bz - az) || 1;
      const [px, pz] = [-(bz - az) / l, (bx - ax) / l];
      const first = w.count;
      for (const [k, h] of cross) {
        const d = k * half * (1 + 0.12 * Math.sin(i * 1.7 + k * 3));
        const [vx, vz] = [x + px * d, z + pz * d];
        const cell = grid.cellAt(vx, vz);
        const y = this.region.set.has(cell) && this.region.clearance(cell, vx, vz) > this.walk ? this.height(cell, vx, vz) : 0;
        w.vertex(vx, DECK_Y + y + h, vz, px * k * 0.1, 0.99, pz * k * 0.1, vx, vz);
      }
      if (prev >= 0)
        for (let k = 0; k + 1 < cross.length; k++) {
          w.tri(prev + k, prev + k + 1, first + k + 1);
          w.tri(prev + k, first + k + 1, first + k);
        }
      prev = first;
    });
  }
}

/** Points along a Catmull-Rom curve through the given ones, `step` metres apart. */
export function curve(pts: readonly (readonly [number, number])[], step: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)]!, pts[i]!, pts[i + 1]!, pts[Math.min(pts.length - 1, i + 2)]!];
    const n = Math.max(1, Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const f = j / n;
      const h = (k: 0 | 1) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f * f + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * f ** 3);
      out.push([h(0), h(1)]);
    }
  }
  return out;
}

/** Everything already standing in a garden, so that planting keeps its distance. */
export class Beds {
  readonly taken: Spot[] = [];

  constructor(
    private readonly s: Stage,
    readonly ground: Ground,
  ) {}

  /** `snug` below 1 lets leaves reach into what already stands there. */
  free(x: number, z: number, r: number, path = 0.1, snug = 1): boolean {
    const { region, walk } = this.ground;
    const cell = region.grid.cellAt(x, z);
    return region.set.has(cell) && region.clearance(cell, x, z) > walk + Math.min(0.3, r * 0.5) && this.ground.offPath(x, z, cell) > path && this.ground.offPond(x, z) > -0.05 && this.taken.every((t) => Math.hypot(t.x - x, t.z - z) > (t.r + r) * snug);
  }

  /** World height of the ground. */
  y(x: number, z: number): number {
    return DECK_Y + this.ground.height(this.ground.region.grid.cellAt(x, z), x, z);
  }

  take(x: number, z: number, r: number): void {
    this.taken.push({ x, z, r });
  }

  put(name: PropName, x: number, z: number, { scale = 1, sink = 0.03, seed = 0.5, yaw, r = 0.3 }: { scale?: number; sink?: number; seed?: number; yaw?: number; r?: number } = {}): void {
    this.s.w.frame(0, 0, 0).prop(name, x, this.y(x, z) - sink * scale, z, { yaw: yaw ?? seed * 6.28, scale, seed, wear: 0.3 });
    this.take(x, z, r * scale);
  }

  /** Plants in drifts: tall ones against the walls, ferns before them, tufts and weeds out to the path. */
  *plant(density: number, back: readonly PropName[], front: readonly PropName[], cover: readonly PropName[]): Generator<void> {
    const { s, ground } = this;
    const { region, walk } = ground;
    const drift = (list: readonly PropName[], x: number, z: number, q: number): PropName => list[Math.floor(((Math.sin(x * 0.8 + z * 0.5) + Math.sin(z * 0.9 - x * 0.3 + 2)) * 0.25 + 0.5 + (q - 0.5) * 0.35) * list.length * 0.999 + list.length) % list.length]!;
    for (const [c, k] of region.rim) {
      const f = [0.5, 1.15, 1.8].map((d) => region.inset(c, walk + d));
      const j = (k + 1) & 3;
      f.forEach((foot, row) => {
        const l = Math.hypot(foot[j * 2]! - foot[k * 2]!, foot[j * 2 + 1]! - foot[k * 2 + 1]!);
        const n = Math.round((l / [0.95, 0.62, 0.55][row]!) * density);
        for (let i = 0; i < n; i++) {
          const q = s.rnd(c, k * 97 + row * 31 + i * 5 + 400);
          const v = s.rnd(c, k * 97 + row * 31 + i * 5 + 401);
          const t = (i + 0.2 + 0.6 * q) / n;
          const x = foot[k * 2]! * (1 - t) + foot[j * 2]! * t + (v - 0.5) * 0.4;
          const z = foot[k * 2 + 1]! * (1 - t) + foot[j * 2 + 1]! * t + (q - 0.5) * 0.4;
          const list = [back, front, cover][row]!;
          if (row === 2 && v > 0.62) continue;
          const r = [0.36, 0.24, 0.16][row]!;
          if (!this.free(x, z, r, [0.55, 0.25, 0.08][row]!, 0.62)) continue;
          this.put(drift(list, x, z, q), x, z, { scale: 0.75 + 0.5 * v, seed: q, r });
        }
      });
      yield;
    }
  }

  /** Stones of three sizes leaning together, the largest first. */
  rocks(x: number, z: number, seed: number, scale = 1): void {
    const a = seed * 6.28;
    for (const [name, d, turn, k] of [['rock_mossy_a', 0, 0, 0.62], ['rock_mossy_b', 0.95, 0.7, 0.6], ['rock_mossy_c', 0.85, 2.6, 0.62]] as const) {
      const [px, pz] = [x + Math.cos(a + turn) * d * scale, z + Math.sin(a + turn) * d * scale];
      if (this.free(px, pz, 0.25, 0.25)) this.put(name, px, pz, { scale: k * scale, sink: 0.16, seed: (seed + turn) % 1, r: 0.8 });
    }
  }

  /** Stones and reeds hide the line where a pond meets its bank. */
  shore(pond: Pond, reeds: readonly PropName[]): void {
    const { s } = this;
    const { w } = s;
    const n = Math.round(pond.r * 11);
    for (let i = 0; i < n; i++) {
      const q = s.rnd(i * 7, Math.round(pond.seed * 999) + 3);
      const v = s.rnd(i * 7 + 1, Math.round(pond.seed * 999) + 3);
      const a = ((i + q * 0.7) / n) * Math.PI * 2;
      const r = bank(pond, a) + (q < 0.62 ? 0.02 : -0.12) + 0.2 * v;
      const [x, z] = [pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r];
      if (this.ground.offPath(x, z) < 0.15 || this.taken.some((t) => Math.hypot(t.x - x, t.z - z) < (t.r + 0.1) * 0.8)) continue;
      if (q < 0.3) this.put(q < 0.1 ? 'rock_mossy_b' : 'rock_mossy_c', x, z, { scale: 0.4 + 0.35 * v, sink: 0.2, seed: v, r: 0.42 });
      else if (q < 0.62) {
        w.frame(0, 0, 0).stream('core').surface(Mat.rock, 0x8a8a84, { wear: 0.8 });
        flagstone(w, x, this.y(x, z) - 0.1, z, 0.2 + 0.18 * v, 0.14, q);
        this.take(x, z, 0.16);
      } else this.put(reeds[Math.floor(v * reeds.length)]!, x, z, { scale: 0.85 + 0.6 * v, seed: q, r: 0.12 });
    }
  }
}
