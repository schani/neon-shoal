import { type MatId, Mat, type MeshWriter } from '../../../../engine';
import type { UnderCtx } from '../../context';
import { centreFrame, edgeIn, edgeOut, pushed } from './frames';
import { batten } from './interior';
import { downlight } from './lamps';
import { block } from './shapes';

export interface UnderLook {
  mat: MatId;
  color: number;
  beam: number;
  /** Colour of a tube between the beams; leave it out where the district hangs its own lamp. */
  light?: number;
}

const WOODEN = new Set<MatId>([Mat.wood, Mat.timber, Mat.planks, Mat.plywood]);

/** Underside of a hanging room: soffit, beams and ribs, pipes and cables slung below, brackets to whatever stands beside it, stilts into shallow water. */
export function underside(w: MeshWriter, c: UnderCtx, look: UnderLook): void {
  w.stream('core').surface(look.mat, look.color, { wear: 0.8 }).slab(c.foot, c.y, false);
  const wooden = WOODEN.has(look.mat);
  const beam: MatId = wooden ? Mat.timber : look.mat;
  const turns = c.crnd(61) < 0.5 ? 0 : 1;
  const { hx, hz } = centreFrame(w, c.foot, c.y, turns);
  w.surface(beam, look.beam, { wear: 0.8 });
  for (const x of [-0.62, 0.62]) w.box(x * hx - 0.14, -0.44, -hz, x * hx + 0.14, 0, hz, 't');
  const ribs = Math.max(3, Math.round((hz * 2) / (wooden ? 0.62 : 1)));
  for (let i = 0; i < ribs; i++) {
    const z = -hz + ((i + 0.5) * 2 * hz) / ribs;
    w.box(-hx, -0.26, z - 0.055, hx, 0, z + 0.055, 'tlr');
  }
  services(w, c, hx, hz);
  if (look.light !== undefined && c.gap > 2.2 && (c.below === 'deck' || c.crnd(62) < 0.4)) {
    batten(w, 0, -0.3, 0.02, 1.2, { color: look.light, glow: 0.52, mode: c.crnd(63) < 0.1 ? 2 : 1 });
    w.anchor('lamp', 0, -0.36, 0, 1, look.light);
  }

  let held = 0;
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'open') {
      // Edge beam with a groove that sheds the rain.
      const l = edgeOut(w, c.foot, k, c.y);
      w.stream('core').surface(beam, look.beam, { wear: 0.9 }).box(0.05, wooden ? -0.34 : -0.46, -0.36, l - 0.05, 0, -0.08, 't');
      continue;
    }
    if (c.edges[k] !== 'abuts') continue;
    held++;
    const l = edgeIn(w, c.foot, k, c.y);
    w.stream('core').surface(beam, look.beam, { wear: 0.8 });
    const reach = Math.min(1.5, c.gap * 0.42);
    // Near the corners, clear of windows.
    for (const x of [0.3, l - 0.3]) bracket(w, x, reach, wooden);
  }

  if (c.below === 'deck' && c.gap < 8) posts(w, c, look, beam, wooden);
  if (c.below === 'sea') {
    if (held < 2 && c.gap < 9) stilts(w, c, look, beam);
    nets(w, c);
  }
}

/** A stall along a house and the way past it. */
const PASSAGE = 5.3;
/** Posts down to the street under corners that no wall carries, one for all the hanging rooms around each. */
function posts(w: MeshWriter, c: UnderCtx, look: UnderLook, mat: MatId, wooden: boolean): void {
  const { grid } = c.town;
  const hangs = (n: number) => c.town.has(n, c.level) && !c.town.has(n, c.level - 1);
  const p = pushed(c, -0.05);
  const foot = c.y - c.gap;
  w.push();
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'abuts' || c.edges[(k + 3) % 4] === 'abuts') continue;
    const ring = grid.vertCells[grid.quads[c.cell * 4 + k]!]!;
    if (ring.some((n) => (hangs(n) ? n < c.cell : c.town.has(n, c.level - 1)))) continue;
    const [x, z] = [p[k * 2]!, p[k * 2 + 1]!];
    const tight = [0, 1, 2, 3].some((e) => {
      const [i, j] = [e * 2, ((e + 1) % 4) * 2];
      const [dx, dz] = [c.foot[j]! - c.foot[i]!, c.foot[j + 1]! - c.foot[i + 1]!];
      return c.town.has(c.town.neighbor(c.cell, e), 1) && Math.abs((x - c.foot[i]!) * dz - (z - c.foot[i + 1]!) * dx) / Math.hypot(dx, dz) < PASSAGE;
    });
    if (tight) continue;
    const l = Math.hypot(c.cx - x, c.cz - z) || 1;
    w.frame(x, foot, z, (c.cz - z) / l, (x - c.cx) / l);
    const t = wooden ? 0.1 : 0.15;
    w.stream('core').surface(mat, look.beam, { wear: 1 }).box(-t, 0, -t, t, c.gap - 0.2, t, 'tb');
    w.surface(Mat.stonePaving, 0x7b776d, { wear: 1 }).box(-t - 0.07, 0, -t - 0.07, t + 0.07, 0.34, t + 0.07, 'b');
    // Struts from two of its sides to the beams.
    w.surface(mat, look.beam, { wear: 1 });
    for (const s of [-1, 1]) w.push().translate(0, c.gap - 1.25, 0).rotate('y', (s * Math.PI) / 4).rotate('x', 0.72).box(-t * 0.6, 0, -t * 0.6, t * 0.6, 1.35, t * 0.6, 'tb').pop();
    if (c.crnd(70 + k) < 0.6) w.decal('flyers', -t + 0.01, 0.9, t - 0.01, 1.5, t + 0.002, { seed: c.crnd(74 + k) });
    w.anchor('block', 0, 0, 0, 0.12);
  }
  w.pop();
}

/** Cast haunch, or a timber strut on a corbel; the wall is at z = −0.35. */
function bracket(w: MeshWriter, x: number, reach: number, wooden: boolean): void {
  if (wooden) {
    w.push().translate(x, -reach * 0.95, -0.35).rotate('x', Math.atan2(reach + 0.35, reach * 0.95));
    w.box(-0.08, 0, -0.08, 0.08, Math.hypot(reach + 0.35, reach * 0.95), 0.08, 'tb');
    w.pop();
    block(w, x - 0.11, -reach * 0.95 - 0.22, -0.36, x + 0.11, -reach * 0.95 + 0.05, -0.12, 0.02);
    return;
  }
  const [a, b] = [x - 0.12, x + 0.12];
  const [low, z] = [-reach * 1.05, reach];
  w.quad([a, low, -0.36], [b, low, -0.36], [b, low, -0.2], [a, low, -0.2]);
  w.quad([a, low, -0.2], [b, low, -0.2], [b, -0.26, z], [a, -0.26, z]);
  w.quad([a, -0.26, z], [b, -0.26, z], [b, 0, z], [a, 0, z]);
  for (const [e, flip] of [[b, false], [a, true]] as const) {
    const p = [[e, 0, z], [e, -0.26, z], [e, low, -0.2], [e, 0, -0.36]] as const;
    if (flip) w.quad(p[3], p[2], p[1], p[0]);
    else w.quad(p[0], p[1], p[2], p[3]);
  }
}

/** Waste pipe, water main and cables hung from the ribs. */
function services(w: MeshWriter, c: UnderCtx, hx: number, hz: number): void {
  const s = c.crnd(64);
  w.stream('detail');
  if (s < 0.6) {
    const z = hz * (0.35 + s * 0.5);
    w.run(s < 0.35 ? 'pipe_pvc' : 'pipe_flange', [[-hx, -0.4, z], [hx, -0.44, z]], { seed: s, wear: 0.8, tint: 0xa5a39b });
    w.surface(Mat.galvanised, 0x7f8482, { wear: 0.9 });
    for (const x of [-hx * 0.5, hx * 0.4]) w.tube([[x, -0.1, z - 0.07], [x, -0.5, z - 0.07], [x, -0.5, z + 0.07], [x, -0.1, z + 0.07]], 0.01, 4);
  }
  if (s > 0.3) {
    w.surface(Mat.rubber, 0x15171a, { wear: 0.6 });
    const z = -hz * 0.55;
    for (let i = 0; i < 3; i++) w.cable([-hx, -0.3, z + i * 0.05], [hx * 0.15, -0.3, z + i * 0.07], 0.08 + i * 0.05, 0.012, 4).cable([hx * 0.15, -0.3, z + i * 0.07], [hx, -0.32, z - i * 0.06], 0.1 + i * 0.07, 0.012, 4);
  }
}

/** Nets and a line of floats hung up to dry under some of the free edges. */
function nets(w: MeshWriter, c: UnderCtx): void {
  const k = [0, 1, 2, 3].find((e) => c.edges[e] === 'open' && c.frnd(e, 65) < 0.12);
  if (k === undefined || c.gap < 3) return;
  const l = edgeOut(w, c.foot, k, c.y);
  const drop = Math.min(1.9, c.gap - 1.4);
  const [a, b] = [l * 0.18, l * 0.7];
  w.stream('detail').surface(Mat.fabric, 0x4d5a50, { wear: 0.8 });
  const n = Math.round((b - a) / 0.22);
  const low = (t: number) => -drop * (0.72 + 0.28 * Math.sin(t * 7 + c.crnd(66) * 6));
  const at = (t: number, u: number): readonly [number, number, number] => [a + (b - a) * t + Math.sin(u * 5 + t * 9) * 0.04, -0.3 + (low(t) + 0.3) * u, -0.2 + 0.18 * Math.sin(u * 2.6 + t * 5)];
  for (let i = 0; i <= n; i++) w.tube([at(i / n, 0), at(i / n, 0.5), at(i / n, 1)], 0.006, 3);
  for (let j = 1; j <= 6; j++) w.tube([0, 0.25, 0.5, 0.75, 1].map((t) => at(t, j / 6)), 0.006, 3);
  w.surface(Mat.plastic, 0xa8673c, { wear: 0.8 });
  for (let i = 0; i < 5; i++) {
    const [x, y, z] = at((i + 0.5) / 5, 1);
    w.cylinder(x, y - 0.05, z, y + 0.05, 0.045, 0.045, 7, 'both');
  }
}

/** One post per grid corner, shared by the hanging rooms around it, braced along free edges. */
function stilts(w: MeshWriter, c: UnderCtx, look: UnderLook, mat: MatId): void {
  const { grid } = c.town;
  const p = pushed(c, -0.3);
  const hangs = (n: number) => c.town.has(n, c.level) && !c.town.has(n, c.level - 1);
  w.push().frame(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    const ring = grid.vertCells[grid.quads[c.cell * 4 + k]!]!;
    if (!ring.every((n) => (hangs(n) ? n >= c.cell : !c.town.has(n, c.level)))) continue;
    const [x, z] = [p[k * 2]!, p[k * 2 + 1]!];
    w.stream('core').surface(mat, look.beam, { wear: 0.9 }).cylinder(x, -4, z, c.y, 0.23, 0.19, 10, 'none');
    w.surface(Mat.moss, 0x2a3122, { wear: 1 }).cylinder(x, -1.5, z, 0.42, 0.25, 0.232, 10, 'none');
    w.surface(Mat.gravel, 0x77746a, { wear: 1 }).cylinder(x, -0.15, z, 0.2, 0.262, 0.255, 10, 'none');
  }
  w.stream('detail').surface(mat, look.beam, { wear: 0.9 });
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    const j = (k + 1) % 4;
    const [ax, az, bx, bz] = [p[k * 2]!, p[k * 2 + 1]!, p[j * 2]!, p[j * 2 + 1]!];
    const y = c.y - 0.5;
    if (c.gap < 4.5) w.tube([[ax, 0.6, az], [bx, y, bz]], 0.06, 6).tube([[bx, 0.6, bz], [ax, y, az]], 0.06, 6);
    else w.tube([[ax, y - 1.5, az], [(ax + bx) / 2, y + 0.3, (az + bz) / 2], [bx, y - 1.5, bz]], 0.07, 6).tube([[ax, 0.9, az], [bx, 0.9, bz]], 0.07, 6);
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
