import { type Anchor, CATALOG, type Drawing, Mat, MeshWriter } from '../../engine';
import { DECK_Y, type Town, WALL_INSET } from '../../model';
import type { DeckCtx } from './context';
import { isStreet } from './streetPlan';

/** x, z of points under something, one after the other. */
export type Footing = readonly number[];

/** Heights above the ground between which things are in each other's way. */
const [LOW, HIGH] = [0.12, 1.8];
/** Metres behind the line of a street that its walls keep for themselves. */
const BEHIND = 0.2;
/** Metres between two points of a footing. */
const STEP = 0.1;
/** Metres between two things, at least. */
const NEAR = 0.04;
/** Of plants, only this share of their width is hard. */
const HARD: Partial<Record<string, number>> = { plant: 0.5, tree: 0.15 };

const spot = (x: number, z: number): number => Math.round(x / STEP) * 8192 + Math.round(z / STEP);

/** What a storey at street level has standing or hanging over the pavement. */
export function overStreet(town: Town, cell: number, drawing: Pick<Drawing, 'chunks' | 'props'>): Footing {
  const { quads, verts } = town.grid;
  const lines = [0, 1, 2, 3].filter((k) => isStreet(town, town.neighbor(cell, k))).map((k) => {
    const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) & 3)]! * 2];
    const [x, z, dx, dz] = [verts[a]!, verts[a + 1]!, verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
    const l = Math.hypot(dx, dz);
    return { x, z, nx: dz / l, nz: -dx / l };
  });
  const out = (x: number, z: number): boolean => lines.some((s) => (x - s.x) * s.nx + (z - s.z) * s.nz > -BEHIND);
  return lines.length ? footing(drawing, DECK_Y, out) : [];
}

/** What it needs free there for its doors. */
export function doorsteps(anchors: readonly Anchor[]): Footing {
  return anchors.filter((a) => a.kind === 'door' && a.y < DECK_Y + 1).flatMap((a) => moved(DOORSTEP, a.x, a.z, a.dz, -a.dx));
}

const scratch = new MeshWriter();

/** Footing of what `draw` adds at the origin, with the signs that `w` has next. */
export function footingOf(w: MeshWriter, draw: (w: MeshWriter) => void): Footing {
  scratch.signs.next = w.signs.next;
  scratch.signs.names.clear();
  for (const n of w.signs.names) scratch.signs.names.add(n);
  draw(scratch.frame(0, 0, 0));
  return footing(scratch.finish(), 0);
}

/** Points where `out` holds under everything drawn between ankles and head. Leaves give way. */
export function footing({ chunks, props }: Pick<Drawing, 'chunks' | 'props'>, ground: number, out: (x: number, z: number) => boolean = () => true): Footing {
  const seen = new Set<number>();
  const found: number[] = [];
  const add = (x: number, z: number): void => {
    const s = spot(x, z);
    if (seen.has(s) || !out(x, z)) return;
    seen.add(s);
    found.push(x, z);
  };
  const [low, high] = [ground + LOW, ground + HIGH];
  for (const mesh of Object.values(chunks)) {
    if (!mesh) continue;
    const { position: p, data, index } = mesh;
    const near = new Uint8Array(p.length / 3);
    for (let i = 0; i < near.length; i++) if (p[i * 3 + 1]! < ground + 6 && (data[i]! & 255) !== Mat.leaf && out(p[i * 3]!, p[i * 3 + 2]!)) near[i] = 1;
    for (let i = 0; i < index.length; i++) {
      const i0 = index[i]!;
      const i1 = index[i % 3 === 2 ? i - 2 : i + 1]!;
      if (!near[i0] && !near[i1]) continue;
      const [a, b] = p[i0 * 3 + 1]! < p[i1 * 3 + 1]! ? [i0 * 3, i1 * 3] : [i1 * 3, i0 * 3];
      const [y0, y1] = [p[a + 1]!, p[b + 1]!];
      if (y1 < low || y0 > high) continue;
      const [x, z] = [p[a]!, p[a + 2]!];
      const [dx, dz] = [p[b]! - x, p[b + 2]! - z];
      const from = y0 < low ? (low - y0) / (y1 - y0) : 0;
      const part = (y1 > high ? (high - y0) / (y1 - y0) : 1) - from;
      const n = Math.ceil((Math.hypot(dx, dz) * part) / STEP);
      for (let j = 0; j <= n; j++) {
        const u = from + (n ? (part * j) / n : 0);
        add(x + dx * u, z + dz * u);
      }
    }
  }
  for (const { name, x, y, z, q, scale } of props) {
    const { size, mount, category } = CATALOG[name];
    const [w, h, d] = size.map((s) => s * scale) as [number, number, number];
    const foot = y - ground - (mount === 'wall' ? h / 2 : 0);
    if (foot > HIGH || foot + h < LOW || mount === 'ceiling' || mount === 'run') continue;
    const part = HARD[category] ?? 1;
    const [cos, sin] = [1 - 2 * (q[1] ** 2 + q[2] ** 2), 2 * (q[0] * q[2] + q[1] * q[3])];
    const [nu, nv] = [Math.ceil(w / STEP), Math.ceil(d / STEP)];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const [u, v] = [(i / nu - 0.5) * w * part, (j / nv - (mount === 'wall' ? 0 : 0.5)) * d * part];
        add(x + u * cos + v * sin, z - u * sin + v * cos);
      }
  }
  return found;
}

/** A rectangle. */
export function area(x0: number, z0: number, x1: number, z1: number): Footing {
  const [nu, nv] = [Math.ceil((x1 - x0) / STEP), Math.ceil((z1 - z0) / STEP)];
  return Array.from({ length: (nu + 1) * (nv + 1) }, (_, i) => [x0 + ((x1 - x0) * (i % (nu + 1))) / nu, z0 + ((z1 - z0) * Math.floor(i / (nu + 1))) / nv]).flat();
}

/** What stays free around the place where somebody comes out. */
const DOORSTEP = area(-0.8, -0.6, 0.8, 0.4);

/** A footing in a frame at (x, z) whose x runs along (dx, dz). */
export function moved(f: Footing, x: number, z: number, dx: number, dz: number): Footing {
  return f.map((_, i) => (i & 1 ? z + dz * f[i - 1]! + dx * f[i]! : x + dx * f[i]! - dz * f[i + 1]!));
}

/** Who stands where on a street: one thing in one place. */
export class Floor {
  private readonly taken = new Set<number>();
  private readonly doors = new Set<number>();

  /** Nothing may stand where `within` does not hold. */
  constructor(private readonly within: (x: number, z: number) => boolean = () => true) {}

  /** Stand something there, if everything it covers is free. Only what may stand `beforeDoors` closes one. */
  put(f: Footing, beforeDoors = false): boolean {
    for (let i = 0; i < f.length; i += 2) {
      const [x, z] = [f[i]!, f[i + 1]!];
      for (let u = -NEAR; u <= NEAR; u += 2 * NEAR) for (let v = -NEAR; v <= NEAR; v += 2 * NEAR) if (this.taken.has(spot(x + u, z + v))) return false;
      if (!this.within(x, z) || (!beforeDoors && this.doors.has(spot(x, z)))) return false;
    }
    this.add(f);
    return true;
  }

  /** That is there already. */
  add(f: Footing, to = this.taken): void {
    for (let i = 0; i < f.length; i += 2) to.add(spot(f[i]!, f[i + 1]!));
  }

  /** People come out there. */
  keep(f: Footing): void {
    this.add(f, this.doors);
  }
}

/** The floor of one street: as far as its cell goes and what its walls have there leaves it. */
export function floorOf({ foot, edges, standing, doorsteps }: DeckCtx): Floor {
  const lines = edges.map((e, k) => {
    const [x, z, bx, bz] = [k, (k + 1) & 3].flatMap((i) => [foot[i * 2]!, foot[i * 2 + 1]!]) as [number, number, number, number];
    const l = Math.hypot(bx - x, bz - z) || 1;
    return { x, z, dx: (bx - x) / l, dz: (bz - z) / l, least: e === 'abuts' ? 0.05 - WALL_INSET : 0 };
  });
  const floor = new Floor((x, z) => lines.every((s) => s.dx * (z - s.z) - s.dz * (x - s.x) >= s.least));
  floor.add(standing);
  floor.keep(doorsteps);
  return floor;
}
