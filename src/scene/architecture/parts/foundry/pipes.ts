import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { End, Panel } from '../spire/outline';
import { isFoundry, pipe, pipeLevel, valve } from './look';

type P3 = readonly [number, number, number];

/** Does the wall round this corner carry the same rack? */
const goesOn = (c: WallCtx, e: End): boolean => isFoundry(c.town, e.cell, c.level) && Math.abs(e.half) < 1;

/** End of a run at depth z: a mitred turn into the next wall, or an elbow into this one. Listed outwards from the middle. */
function finish(c: WallCtx, p: Panel, right: boolean, y: number, z: number, r: number): P3[] {
  const e = right ? p.right : p.left;
  const at = (x: number, zz: number): P3 => [right ? p.w + x : -x, y, zz];
  if (!goesOn(c, e)) return [at(-0.5 - r, z), at(-0.42, z - r), at(-0.42, 0)];
  const x = z * Math.tan(e.half);
  const a = e.half * 2;
  return [at(x, z), at(x + Math.cos(a) * 0.02, z - Math.sin(a) * 0.02)];
}

/** Pipe along the whole wall at one height. */
export function wallPipe(w: MeshWriter, c: WallCtx, p: Panel, y: number, z: number, r: number, seed: number): void {
  pipe(w, seed).tube([...finish(c, p, false, y, z, r).reverse(), ...finish(c, p, true, y, z, r)], r, r > 0.12 ? 6 : 5);
  const x = p.w * (0.3 + seed * 0.4);
  flange(w, x, y, z, r);
}

/** Bolted collar on a horizontal pipe. */
function flange(w: MeshWriter, x: number, y: number, z: number, r: number): void {
  w.stream('detail').push().translate(x - 0.07, y, z).rotate('z', -Math.PI / 2);
  w.cylinder(0, 0, 0, 0.14, r * 1.45, r * 1.45, 7, 'both');
  w.pop().stream('core');
}

/** Rack of two or three pipes on brackets, running from building to building at the district's pipe levels. */
export function pipeRack(w: MeshWriter, c: WallCtx, p: Panel, y: number): void {
  if (!pipeLevel(c.level) || c.opposite < 4) return;
  const e = c.wall.edge;
  w.stream('core');
  const seed = (i: number) => ((c.level * 0.37 + i * 0.29) % 1);
  wallPipe(w, c, p, y, 0.34, 0.15, seed(0));
  wallPipe(w.stream('detail'), c, p, y + 0.33, 0.28, 0.09, seed(1));
  w.stream('detail').surface(Mat.darkMetal, 0x2a2d2f);
  const n = Math.max(2, Math.round(p.w / 2.2));
  for (let i = 0; i < n; i++) {
    const x = (p.w * (i + 0.5)) / n;
    w.box(x - 0.05, y - 0.24, 0, x + 0.05, y - 0.15, 0.54).box(x - 0.05, y - 0.15, 0.48, x + 0.05, y + 0.12, 0.54);
  }
  if (c.frnd(e, 31) < 0.5) valve(w, p.w * (0.2 + 0.6 * c.frnd(e, 32)), y, 0.42, 0.22);
}

/** Vertical main over the full height of a facade, with a goose-neck at the top. */
export function riserMain(w: MeshWriter, c: WallCtx, x: number, r: number, seed: number): void {
  const z = r + 0.12;
  pipe(w.stream('core'), seed);
  if (c.above === 0) w.tube([[x, 0, z], [x, c.h + 0.5, z], [x, c.h + 0.85, z - 0.2], [x, c.h + 0.85, z - 0.75]], r, 7);
  else w.cylinder(x, 0, z, c.h, r, r, 8, 'none');
  w.surface(Mat.darkMetal, 0x2a2d2f).box(x - r - 0.05, c.h * 0.5 - 0.07, 0, x + r + 0.05, c.h * 0.5 + 0.07, z + r + 0.05);
  if (c.under === 0) w.cylinder(x, 0, z, 0.3, r * 1.5, r * 1.5, 8, 'top');
}
