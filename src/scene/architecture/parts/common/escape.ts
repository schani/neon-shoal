import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { Feature, Rect, Slice } from '../../plan';
import { overlaps } from '../../plan/facade';
import { mixColor } from './colors';
import { leadOf, outward } from './variety';

/** The walk along the wall is this wide; the flights run in front of it, a landing at either end. */
const WALK = 0.44;
const DEEP = 0.94;
const LANDING = 0.62;
const RAIL = 1.02;

/** What climbs a wall, and the least room it needs. */
const CLIMBS: Readonly<Record<string, number>> = { escape: 2.3, spiral: 1.85 };

/** A house has one stair outside at most, on the wall of its first cell that faces nearest to where its owner wanted it. */
export function climbed({ town, cell, wall, building }: WallCtx, on: Feature['rule']['on'], lead: number): boolean {
  const turn = building.rnd(95) * 2 * Math.PI;
  const toward = (k: number) => {
    const [x, z] = outward(town.grid, cell, k);
    return on && !on.includes(building.aspects[k as 0 | 1 | 2 | 3]) ? -2 : x * Math.cos(turn) + z * Math.sin(turn);
  };
  return lead === cell && [0, 1, 2, 3].every((k) => toward(k) <= toward(wall.edge));
}

/** Whether an outside stair passes this wall. `lead` is the first cell of the house. */
const escapes = (c: WallCtx, g: Feature, lead: number): boolean => !g.on.l && !g.on.r && g.x1 - g.x0 > CLIMBS[g.what]! && c.opposite > 4 && c.rise === 0 && !c.wall.walkOut && climbed(c, g.rule.on, lead);

/** Strike the outside stairs that found no place on this wall. */
export function oneEscape<K extends string>(c: WallCtx, s: Slice<K>, lead = leadOf(c.town.grid, c.cell)): void {
  s.features = s.features.filter((g) => !(g.what in CLIMBS) || escapes(c, g, lead));
}

/** Take down what hangs on the wall where something this deep stands before it. */
export function clearBehind<K extends string>({ openings }: Slice<K>, g: Rect): void {
  for (const o of openings) o.acts = o.acts.filter((a) => (!a.at && !a.reach) || !overlaps(a.at ?? o, g, 0.2));
}

/** Steel gallery outside the windows and the flight to the next one: they zigzag up the wall. */
export function escape(w: MeshWriter, c: WallCtx, { x0, x1, r, on }: Feature, color: number): void {
  const rust = r(100) < 0.5;
  const paint = mixColor(color, 0x4a4844, 0.3 + 0.5 * r(101));
  const steel = (stream: 'core' | 'detail') => w.stream(stream).surface(rust ? Mat.rust : Mat.chippedPaint, rust ? 0xc8b8a8 : paint, { wear: 0.85 });
  // Every other flight runs the other way.
  const right = c.level % 2 === 1;
  const [near, far] = right ? [x0, x1] : [x1, x0];
  const s = right ? 1 : -1;
  const edge = near + s * LANDING;
  const slab = (a: number, b: number, z0: number, z1: number) => w.box(Math.min(a, b), -0.03, z0, Math.max(a, b), 0.01, z1, 'k');
  w.stream('core').surface(Mat.grate, 0x8a847a, { wear: 0.8 });
  slab(near, far, 0, WALK);
  slab(near, edge, WALK, DEEP);

  steel('detail');
  const bar = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, thick = 0.016) => w.tube([[ax, ay, az], [bx, by, bz]], thick, 4);
  for (const y of [RAIL, RAIL * 0.5]) {
    bar(near, y, 0, near, y, DEEP);
    bar(near, y, DEEP, edge, y, DEEP);
    bar(edge, y, WALK, far, y, WALK);
    bar(far, y, WALK, far, y, 0);
  }
  for (const [x, z] of [[near, DEEP], [edge, DEEP], [edge, WALK], [(edge + far) / 2, WALK], [far, WALK]] as const) bar(x, -0.02, z, x, RAIL, z, 0.02);
  // Brackets, and a beam to carry the edge.
  for (const x of [near + s * 0.08, (near + far) / 2, far - s * 0.08]) bar(x, -0.62, 0.02, x, -0.05, x === near + s * 0.08 ? DEEP - 0.1 : WALK - 0.04, 0.022);
  w.box(Math.min(near, far), -0.11, WALK - 0.05, Math.max(near, far), -0.03, WALK, 't');
  if (!on.u || !c.flush.up) return;

  const top = far - s * LANDING;
  const at = (t: number) => edge + (top - edge) * t;
  steel('core');
  for (const z of [WALK, DEEP - 0.04]) {
    const [p, q] = [z, z + 0.04];
    const [lo, hi] = [0.1, 0.24];
    const face = (ya: number, za: number, yb: number, zb: number) => w.quad([edge, ya - lo, za], [top, c.h + ya - lo, za], [top, c.h + yb - lo, zb], [edge, yb - lo, zb]);
    if (right) face(0, q, hi, q), face(hi, p, 0, p), face(hi, q, hi, p), face(0, p, 0, q);
    else face(hi, q, 0, q), face(0, p, hi, p), face(hi, p, hi, q), face(0, q, 0, p);
  }
  steel('detail');
  const steps = 13;
  for (let i = 1; i < steps; i++) {
    const [x, y] = [at((i - 0.5) / steps), (c.h * i) / steps];
    w.box(x - 0.11, y - 0.025, WALK + 0.04, x + 0.11, y, DEEP - 0.04, 'kf');
  }
  bar(edge, RAIL * 0.9, DEEP, top, c.h + RAIL * 0.9, DEEP);
  for (const t of [0.33, 0.67]) bar(at(t), c.h * t, DEEP - 0.02, at(t), c.h * t + RAIL * 0.9, DEEP - 0.02, 0.014);
}
