import type { MeshWriter } from '../../../engine';
import { arrises } from '../parts/common/shapes';
import type { Act, Feature, Mark, Opening, Rect } from './rules';
import type { Slice } from './slice';

type On = Opening['on'];
const CLOSED: On = { l: false, r: false, u: false, d: false };

/** Rectangle at depth z with any number of holes, in as few pieces as an upright cut allows. */
export function pierced(w: MeshWriter, { x0, y0, x1, y1 }: Rect, holes: readonly Rect[], z = 0): void {
  const inside = holes.filter((h) => h.x1 > x0 + 1e-3 && h.x0 < x1 - 1e-3 && h.y1 > y0 + 1e-3 && h.y0 < y1 - 1e-3);
  const xs = [x0, x1, ...inside.flatMap((h) => [h.x0, h.x1])].filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1]! > 1e-3);
  /** Pieces still growing to the right, by their heights. */
  let open = new Map<string, Rect>();
  for (let i = 0; i + 1 < xs.length; i++) {
    const [a, b] = [xs[i]!, xs[i + 1]!];
    const here = inside.filter((h) => h.x0 < (a + b) / 2 && h.x1 > (a + b) / 2).sort((p, q) => p.y0 - q.y0);
    const next = new Map<string, Rect>();
    let y = y0;
    const piece = (top: number) => {
      if (top - y < 1e-3) return;
      const key = `${y.toFixed(3)} ${top.toFixed(3)}`;
      const old = open.get(key);
      next.set(key, old ? { ...old, x1: b } : { x0: a, x1: b, y0: y, y1: top });
      open.delete(key);
    };
    for (const h of here) {
      piece(Math.min(h.y0, y1));
      y = Math.max(y, h.y1);
    }
    piece(y1);
    for (const r of open.values()) w.rect(r.x0, r.y0, r.x1, r.y1, z);
    open = next;
  }
  for (const r of open.values()) w.rect(r.x0, r.y0, r.x1, r.y1, z);
}

/** Faces between two depths around a rectangle, seen from its middle: jambs, sill and head, or the inside of a recess. */
export function jambs(w: MeshWriter, { x0, y0, x1, y1 }: Rect, front: number, back: number, on: On = CLOSED): void {
  if (!on.d) w.quad([x0, y0, front], [x1, y0, front], [x1, y0, back], [x0, y0, back]);
  if (!on.u) w.quad([x0, y1, back], [x1, y1, back], [x1, y1, front], [x0, y1, front]);
  if (!on.l) w.quad([x0, y0, front], [x0, y0, back], [x0, y1, back], [x0, y1, front]);
  if (!on.r) w.quad([x1, y0, back], [x1, y0, front], [x1, y1, front], [x1, y1, back]);
}

/** Flanks, underside and top of something standing out from z0 to z1. */
export function cheeks(w: MeshWriter, { x0, y0, x1, y1 }: Rect, z0: number, z1: number, on: On = CLOSED): void {
  if (!on.l) w.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  if (!on.r) w.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
}
export function lids(w: MeshWriter, { x0, y0, x1, y1 }: Rect, z0: number, z1: number, on: On = CLOSED): void {
  if (!on.d) w.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  if (!on.u) w.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
}

/** How a family is drawn. The writer's frame is the wall's throughout. */
export interface Dress<K extends string> {
  /**
   * Set the surface for a part of the structure, on the core stream. wall: the main face. push: the face and flanks of a part that
   * stands out or lies back. slab: undersides and tops of those.
   */
  skin(part: 'wall' | 'push' | 'slab', f?: Feature<K>): void;
  /** What fills each kind of opening. Its hole and reveal are there already. */
  fill: Readonly<Record<K, (o: Opening<K>) => void>>;
  /** What events put up, by name. Those left out only changed the opening. */
  acts?: Readonly<Record<string, (a: Act, o: Opening<K>) => void>>;
  features?: Readonly<Record<string, (f: Feature<K>) => void>>;
}

/** Draw a slice: walls with their holes, parts that stand out or lie back, whatever fills the openings, and the stains. */
export function build<K extends string>(w: MeshWriter, s: Slice<K>, dress: Dress<K>): void {
  const { c, openings, features } = s;
  const core = () => w.stream('core');
  const moved = features.filter((f) => f.z);
  const within = (o: Opening<K>, f: Feature<K>) => o.z === f.z && o.x0 > f.x0 - 0.02 && o.x1 < f.x1 + 0.02;
  const flush = openings.filter((o) => !moved.some((f) => within(o, f)));
  core();
  dress.skin('wall');
  const [x0, x1] = arrises(w, c, 0, c.h);
  pierced(w, { x0, y0: 0, x1, y1: c.h }, [...flush, ...moved]);
  for (const o of flush) jambs(w, o, 0, -o.reveal, o.on);
  for (const f of moved) {
    const own = openings.filter((o) => within(o, f));
    core();
    dress.skin('push', f);
    pierced(w, f, own, f.z);
    for (const o of own) jambs(w, o, f.z, f.z - o.reveal, o.on);
    if (f.z > 0) cheeks(w, f, 0, f.z, f.on);
    else jambs(w, f, 0, f.z, { ...f.on, u: true, d: true });
    core();
    dress.skin('slab', f);
    if (f.z > 0) lids(w, f, 0, f.z, f.on);
    else jambs(w, f, 0, f.z, { ...f.on, l: true, r: true });
  }
  for (const o of openings) {
    dress.fill[o.kind](o);
    for (const a of o.acts) dress.acts?.[a.what]?.(a, o);
  }
  for (const f of features) dress.features?.[f.what]?.(f);
  for (const m of s.marks) stain(w, m);
}

/** A mark cut to this wall, its picture running on where it is cut. */
export function stain(w: MeshWriter, { kind, at, whole, z, seed }: Mark): void {
  const f = z + 0.004;
  const u = (x: number) => (x - whole.x0) / (whole.x1 - whole.x0);
  const v = (y: number) => (y - whole.y0) / (whole.y1 - whole.y0);
  w.marked(kind, { seed }, () => w.quad([at.x0, at.y0, f], [at.x1, at.y0, f], [at.x1, at.y1, f], [at.x0, at.y1, f], [u(at.x0), v(at.y0), u(at.x1), v(at.y1)]));
}
