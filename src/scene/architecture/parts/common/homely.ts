import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, RoofCtx, WallCtx } from '../../context';
import { edgeIn } from './frames';
import { downlight, TUNGSTEN } from './lamps';
import { TIMBER_LAMP } from './lampPosts';

/*
 * What a handful of people do to make a small place bright: nobody else will. It gives way to streets and signs as the town grows.
 */

/** Lamp beside the door that the wall has just been given. */
export function porch(w: MeshWriter, c: WallCtx): void {
  if (c.frnd(c.wall.edge, 860) >= c.homely) return;
  const { lx, lz, rx, rz, nx, nz } = c.wall;
  const door = w.anchors.find((a) => a.kind === 'door' && a.dx * nx + a.dz * nz > 0.9);
  if (!door) return;
  const m = (door.x - lx) * rx + (door.z - lz) * rz;
  // On whichever side leaves more wall.
  const x = Math.max(0.2, Math.min(c.w - 0.2, m + (m > c.w / 2 ? -0.72 : 0.72)));
  w.wallFrame(c.wall).stream('detail').prop('wall_lamp_shade', x, 2.12, 0.04, { glow: 1.2, seed: c.frnd(c.wall.edge, 861) });
  downlight(w, x, 2.1, 0.3, TUNGSTEN, 210, 1.3, { shadow: 0.9, range: 9 });
}

/** Lamp on a timber pole at a corner of the quay, to find home by. */
export function quayLamp(w: MeshWriter, c: DeckCtx): void {
  if (c.reserved || c.covered || c.crnd(862) >= c.homely) return;
  const k = [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && c.edges[(i + 3) & 3] === 'open');
  if (k === undefined) return;
  edgeIn(w, c.foot, k, DECK_Y);
  w.translate(0.55, 0, 0.55).rotate('y', Math.PI / 4);
  w.anchor('block', 0, 0, 0, 0.12);
  TIMBER_LAMP.draw(w, { seed: c.crnd(863), state: 'lit', color: TUNGSTEN, candela: 1800, glass: true });
}

/** Stove on a low roof: somebody is cooking. Foundries have stacks of their own. */
export function stovepipe(w: MeshWriter, c: RoofCtx): void {
  if (c.style === 3 || c.reserved || c.headroom < 5 || !c.grounded || c.crnd(864) >= c.homely * 0.8) return;
  const k = Math.floor(c.crnd(865) * 4);
  const [x, z] = [c.cx + (c.foot[k * 2]! - c.cx) * 0.62, c.cz + (c.foot[k * 2 + 1]! - c.cz) * 0.62];
  w.frame(x, c.y, z).stream('detail').surface(Mat.rust, 0x5c4c42, { wear: 0.9 });
  w.cylinder(0, 0, 0, 1.75, 0.09, 0.09, 9, 'none').cylinder(0, 0.35, 0, 0.42, 0.13, 0.13, 9, 'both');
  w.cylinder(0, 1.86, 0, 1.98, 0.17, 0.03, 9, 'both').cylinder(0, 1.75, 0, 1.86, 0.02, 0.02, 5, 'none');
  w.anchor('mist', 0, 1.95, 0, 0.8, 0xd8dcdc);
}
