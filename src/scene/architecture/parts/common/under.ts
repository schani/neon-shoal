import { type MatId, Mat, type MeshWriter } from '../../../../engine';
import type { UnderCtx } from '../../context';
import { centreFrame, edgeIn, pushed } from './frames';
import { downlight } from './lamps';

export interface UnderLook {
  mat: MatId;
  color: number;
  beam: number;
  light: number;
  /** Struts; beams' own material by default. */
  strut?: readonly [mat: MatId, color: number];
}

/** Underside of a hanging room: soffit, joists, struts to whatever stands beside it, stilts into shallow water. */
export function underside(w: MeshWriter, c: UnderCtx, look: UnderLook): void {
  w.stream('core').surface(look.mat, look.color).slab(c.foot, c.y, false);
  const { hx, hz } = centreFrame(w, c.foot, c.y, c.crnd(61) < 0.5 ? 0 : 1);
  w.surface(look.mat, look.beam);
  for (const x of [-0.72, 0, 0.72]) w.box(x * hx - 0.13, -0.32, -hz, x * hx + 0.13, 0, hz, 't');

  let held = 0;
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'abuts') continue;
    held++;
    const l = edgeIn(w, c.foot, k, c.y);
    w.stream('core').surface(...(look.strut ?? ([look.mat, look.beam] as const)));
    const reach = Math.min(1.9, c.gap * 0.55);
    for (const x of [l * 0.22, l * 0.78]) w.tube([[x, -0.1, reach], [x, -reach * 0.95, -0.4]], 0.11, 4);
  }

  if (c.below === 'sea' && held < 2 && c.gap < 9) stilts(w, c, look);
}

/** One post per grid corner, shared by the hanging rooms around it, braced along free edges. */
function stilts(w: MeshWriter, c: UnderCtx, look: UnderLook): void {
  const { grid } = c.town;
  const p = pushed(c, -0.3);
  const hangs = (n: number) => c.town.has(n, c.level) && !c.town.has(n, c.level - 1);
  w.push().frame(0, 0, 0).stream('core').surface(look.mat, look.beam, { wear: 0.9 });
  for (let k = 0; k < 4; k++) {
    const ring = grid.vertCells[grid.quads[c.cell * 4 + k]!]!;
    if (ring.every((n) => hangs(n) ? n >= c.cell : !c.town.has(n, c.level))) w.cylinder(p[k * 2]!, -5, p[k * 2 + 1]!, c.y, 0.24, 0.18, 7, 'none');
  }
  w.stream('detail');
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    const j = (k + 1) % 4;
    const [ax, az, bx, bz] = [p[k * 2]!, p[k * 2 + 1]!, p[j * 2]!, p[j * 2 + 1]!];
    const y = c.y - 0.5;
    if (c.gap < 4.5) w.tube([[ax, 0.6, az], [bx, y, bz]], 0.07, 4).tube([[bx, 0.6, bz], [ax, y, az]], 0.07, 4);
    else w.tube([[ax, y - 1.5, az], [(ax + bx) / 2, y + 0.3, (az + bz) / 2], [bx, y - 1.5, bz]], 0.08, 4).tube([[ax, 0.9, az], [bx, 0.9, bz]], 0.08, 4);
  }
  w.pop();
}

/** Flat lamp under a ceiling, at the frame's origin. */
export function ceilingLamp(w: MeshWriter, x: number, y: number, z: number, length: number, color: number, power = 5): void {
  w.stream('detail').surface(Mat.darkMetal, 0x2a2e31).box(x - length / 2 - 0.05, y - 0.1, z - 0.13, x + length / 2 + 0.05, y, z + 0.13, 't');
  w.stream('core').surface(Mat.neon, color, { glow: 0.5 }).box(x - length / 2, y - 0.15, z - 0.08, x + length / 2, y - 0.09, z + 0.08, 't');
  downlight(w, x, y - 0.16, z, color, power * 90, 1.25, { w: length * 0.5, shadow: 0.9 });
  w.anchor('lamp', x, y - 0.15, z, 1, color);
}
