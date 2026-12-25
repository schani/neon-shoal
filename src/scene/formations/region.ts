import type { Grid } from '../../model';

interface Segment {
  ax: number;
  az: number;
  dx: number;
  dz: number;
  square: number;
}

/** Raw corners of a cell, world xz × 4. */
export const corners = (grid: Grid, cell: number): Float32Array =>
  Float32Array.from({ length: 8 }, (_, i) => grid.verts[grid.quads[cell * 4 + (i >> 1)]! * 2 + (i & 1)]!);

/** A patch of joined cells: its rim, how far a point is from it, and outlines moved inwards. */
export class Region {
  readonly set: ReadonlySet<number>;
  /** Cell and edge of every side that leads out. */
  readonly rim: readonly (readonly [cell: number, edge: number])[];
  readonly area: number;
  private readonly inward = new Map<number, [number, number]>();
  private readonly near = new Map<number, Segment[]>();

  constructor(
    readonly grid: Grid,
    readonly cells: readonly number[],
  ) {
    const { quads, verts, neighbors } = grid;
    this.set = new Set(cells);
    const rim: [number, number][] = [];
    const normals = new Map<number, [number, number][]>();
    const touching = new Map<number, Segment[]>();
    let area = 0;
    for (const c of cells)
      for (let k = 0; k < 4; k++) {
        const a = quads[c * 4 + k]!;
        const b = quads[c * 4 + ((k + 1) & 3)]!;
        const [ax, az, bx, bz] = [verts[a * 2]!, verts[a * 2 + 1]!, verts[b * 2]!, verts[b * 2 + 1]!];
        area += (ax * bz - bx * az) / 2;
        if (this.set.has(neighbors[c * 4 + k]!)) continue;
        rim.push([c, k]);
        const l = Math.hypot(bx - ax, bz - az) || 1;
        const n: [number, number] = [-(bz - az) / l, (bx - ax) / l];
        const side: Segment = { ax, az, dx: bx - ax, dz: bz - az, square: l * l };
        for (const v of [a, b]) {
          normals.set(v, [...(normals.get(v) ?? []), n]);
          touching.set(v, [...(touching.get(v) ?? []), side]);
        }
      }
    this.rim = rim;
    this.area = Math.abs(area);
    for (const [v, ns] of normals) {
      const [p, q] = [ns[0]!, ns[ns.length - 1]!];
      const s = 1 / Math.max(0.35, 1 + p[0] * q[0] + p[1] * q[1]);
      this.inward.set(v, [(p[0] + q[0]) * s, (p[1] + q[1]) * s]);
    }
    for (const c of cells) this.near.set(c, [...new Set([0, 1, 2, 3].flatMap((k) => touching.get(quads[c * 4 + k]!) ?? []))]);
  }

  /** Corners of one cell with the region's rim pulled in by `d` metres; inner seams stay shared. */
  inset(cell: number, d: number): Float32Array {
    const out = corners(this.grid, cell);
    for (let k = 0; k < 4; k++) {
      const n = this.inward.get(this.grid.quads[cell * 4 + k]!);
      if (!n) continue;
      out[k * 2]! += n[0] * d;
      out[k * 2 + 1]! += n[1] * d;
    }
    return out;
  }

  /** Whether corner k of a cell lies inside, away from the rim. */
  interior(cell: number, k: number): boolean {
    return !this.inward.has(this.grid.quads[cell * 4 + k]!);
  }

  /** Metres from a point in `cell` to the rim. Capped at about one cell. */
  clearance(cell: number, x: number, z: number): number {
    let best = 36;
    for (const s of this.near.get(cell)!) {
      const px = x - s.ax;
      const pz = z - s.az;
      const t = Math.max(0, Math.min(1, (px * s.dx + pz * s.dz) / s.square));
      best = Math.min(best, (px - s.dx * t) ** 2 + (pz - s.dz * t) ** 2);
    }
    return Math.sqrt(best);
  }

  /** Point of a cell at bilinear (u, v). */
  at(cell: number, u: number, v: number): [number, number] {
    const { quads, verts } = this.grid;
    const p = (k: number, i: number) => verts[quads[cell * 4 + k]! * 2 + i]!;
    const mix = (i: number) => (p(0, i) * (1 - u) + p(1, i) * u) * (1 - v) + (p(3, i) * (1 - u) + p(2, i) * u) * v;
    return [mix(0), mix(1)];
  }

  /** Shortest way through the region between two cells, both included. */
  path(from: number, to: number): number[] {
    const prev = new Map([[from, -1]]);
    const queue = [from];
    for (const c of queue) {
      if (c === to) break;
      for (let k = 0; k < 4; k++) {
        const n = this.grid.neighbors[c * 4 + k]!;
        if (this.set.has(n) && !prev.has(n)) {
          prev.set(n, c);
          queue.push(n);
        }
      }
    }
    const out = [to];
    while (out[0] !== from && prev.has(out[0]!)) out.unshift(prev.get(out[0]!)!);
    return out;
  }
}

/** Candidate points with room around them, widest first. */
export function openPoints(region: Region): { cell: number; x: number; z: number; clear: number }[] {
  const out: { cell: number; x: number; z: number; clear: number }[] = [];
  for (const cell of region.cells)
    for (const [u, v] of [[0.5, 0.5], [0, 0], [1, 0], [0.5, 0], [0, 0.5], [0.25, 0.25], [0.75, 0.75], [0.75, 0.25], [0.25, 0.75]] as const) {
      const [x, z] = region.at(cell, u, v);
      out.push({ cell, x, z, clear: region.clearance(cell, x, z) });
    }
  return out.sort((a, b) => b.clear - a.clear || a.x - b.x);
}
