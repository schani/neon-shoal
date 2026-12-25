import type { GlowMode, GlowPoint, MeshWriter, Pool } from '../../engine';
import { linear } from '../../engine';
import { type Formation, type FormationKind, hash, type Town } from '../../model';
import type { Anchor, AnchorKind } from './anchors';
import type { V3 } from './kit/shapes';

/** Metres from a crown to the roofs that light its giant. */
export const THROW = 24;

/** Something that moves every frame. Created when its formation is built, `age` counts seconds since discovery. */
export type LiveSpec =
  | { kind: 'whale'; x: number; z: number; orbit: number; length: number; height: number; hue: number }
  | { kind: 'koi'; cells: readonly number[]; round?: { x: number; z: number; r: number }; count: number; size: readonly [number, number]; y: readonly [number, number] }
  | { kind: 'figure'; x: number; y: number; z: number; yaw: number; height: number; hue: number; lenses: readonly V3[] }
  | { kind: 'beam'; x: number; y: number; z: number; color: number; length: number };

/** Grass of a lawn: x, y, z, height and yaw, dryness, seed of every tuft. */
export interface Sown {
  tufts: Float32Array;
  looks: Float32Array;
}

/** One stretch of the grow-in: everything drawn after it pops up about its pivot, `delay` seconds in. */
interface Beat {
  x: number;
  y: number;
  z: number;
  delay: number;
}

/** What a builder draws on: the mesh writer plus lists for the things that are not plain geometry. */
export class Stage {
  readonly beats: Beat[] = [];
  readonly glows: GlowPoint[] = [];
  readonly pools: Pool[] = [];
  readonly spots: Anchor[] = [];
  readonly lives: LiveSpec[] = [];
  /** Lays out the lawn over the following frames, since grass is the slowest thing to make. */
  sow: Generator<void, Sown> | null = null;

  constructor(
    readonly town: Town,
    readonly w: MeshWriter,
    readonly formation: Formation,
    private readonly sharing: ReadonlyMap<number, readonly Formation[]>,
  ) {}

  /** Start a group that grows from (x, y, z). */
  beat(delay: number, x: number, y: number, z: number): void {
    this.w.part = this.beats.length;
    this.beats.push({ x, y, z, delay });
  }

  /** Stable 0..1 values, tied to a cell so that neighbours joining or leaving do not reshuffle them. */
  rnd(cell: number, salt: number): number {
    return hash(cell, salt, 501);
  }

  /** The lowest formation of a kind in the whole town among those that `fit`. */
  lowest(kind: FormationKind, fit: (f: Formation) => boolean): Formation | undefined {
    const all = new Set([...this.sharing.values()].flat().filter((f) => f.kind === kind && fit(f)));
    return [...all].sort((a, b) => a.level - b.level || a.cells[0]! - b.cells[0]!)[0];
  }

  /** Another formation of this kind using the same cell. */
  shared(kind: FormationKind): Formation | undefined {
    for (const c of this.formation.cells) for (const f of this.sharing.get(c) ?? []) if (f.kind === kind && f !== this.formation) return f;
    return undefined;
  }

  shares(cell: number, kind: FormationKind): boolean {
    return (this.sharing.get(cell) ?? []).some((f) => f.kind === kind);
  }

  /** Halo at a point in the writer's frame. */
  glow(x: number, y: number, z: number, color: number, size: number, power = 1, mode: GlowMode = 'lamp', phase = 0): void {
    const [px, py, pz] = this.w.point(x, y, z);
    const [r, g, b] = linear(color);
    this.glows.push({ x: px, y: py, z: pz, size, color: [r * power, g * power, b * power], mode, phase });
  }

  /** Spot in the writer's frame, facing local z turned by `turn`. */
  spot(kind: AnchorKind, x: number, y: number, z: number, radius = 0.5, turn = 0): void {
    const [px, py, pz] = this.w.point(x, y, z);
    const [qx, , qz] = this.w.point(x + Math.sin(turn), y, z + Math.cos(turn));
    this.spots.push({ kind, id: `${this.formation.id}/${this.spots.length}`, x: px, y: py, z: pz, yaw: Math.atan2(px - qx, pz - qz), radius });
  }
}

/** Draws a set-piece at once, or in steps of about a millisecond that may be spread over frames. */
export type Builder = (s: Stage) => void | Generator<void>;
