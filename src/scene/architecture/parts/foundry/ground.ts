import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, hash } from '../../../../model';
import type { DeckCtx, QuayCtx, UnderCtx } from '../../context';
import { bend, centreFrame, downlight, gate, type Paving, standardQuay, streetDeck, underside } from '../common';
import { arc } from '../spire/outline';
import { clearOver, crane, facing } from './crane';
import { SODIUM, steel } from './look';
import { isTank, tankRadius } from './tank';

/** Works road: rails let into the concrete, steel plates over open trenches, now and then a crane at the water. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  const p = streetDeck(w, c);
  if (c.reserved) return;
  tracks(w, c, p);
  if (c.crnd(106) < 0.16 && !p.plan.paved(c.cx, c.cz)) {
    const turn = c.crnd(107) * 6.3;
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    for (const s of [-0.76, 0.76]) p.patch(c.cx + x * s, c.cz + z * s, 1.5, 2.4, turn + (c.crnd(108) - 0.5) * 0.08, [Mat.diamondPlate, 0x6b6964, 0.9], 0.022);
  }
  const berth = [0, 1, 2, 3].find((k) => c.edges[k] === 'open' && c.frnd(k, 101) < 0.07 && clearOver(c, k));
  if (berth === undefined || c.headroom < 9) return;
  const l = facing(w, c, berth, DECK_Y);
  w.translate(l - 1.1, 0, 0);
  crane(w, c, 4.6, 5.4, 1.6 + c.crnd(105) * 1.4);
}

/** Narrow-gauge rails that run on from cell to cell. */
function tracks(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const { quads } = c.town.grid;
  const ends = [0, 1, 2, 3].flatMap((k) => {
    if (p.plan.sides[k] !== 'joined' || p.plan.differs(k)) return [];
    const [a, b] = [quads[c.cell * 4 + k]!, quads[c.cell * 4 + ((k + 1) & 3)]!];
    return hash(Math.min(a, b), Math.max(a, b), 830) < 0.45 ? [gate(p, k)] : [];
  });
  if (ends.length !== 2) return;
  const path = bend(ends[0]!, [c.cx, c.cz], ends[1]!, 10);
  const beside = (d: number) =>
    path.map(([x, z], i) => {
      const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [x + ((b[1] - a[1]) / l) * d, z - ((b[0] - a[0]) / l) * d] as const;
    });
  w.stream('core');
  p.ribbon(path, 1.7, [Mat.concreteFloor, 0x595650, 1], 0.01);
  for (const s of [-0.5, 0.5]) {
    p.ribbon(beside(s * 0.9), 0.07, [Mat.rubber, 0x0c0c0c, 1], 0.012);
    p.ribbon(beside(s), 0.065, [Mat.steel, 0x9a9086, 0.6], 0.016);
  }
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { builds: ['steel', 'steel', 'cast'], wall: 0x6a645c, coping: 0x7a746a });
}

/** Steel frame under a grating with a work lamp and chains; silos end in a hopper. */
export function under(w: MeshWriter, c: UnderCtx): void {
  const { y, foot, swatch: s } = c;
  if (isTank(c, c.level)) {
    w.surface(Mat.grate, 0x3c4042, { wear: 0.7 }).slab(foot, y, false);
    const r = tankRadius(c);
    const d = Math.min(2.2, c.gap * 0.55);
    w.surface(Mat.panel, s.wall, { wear: 0.8 });
    arc(w, Math.PI * 2, 0, [[-d, 0.42], [-0.05, r]], 18);
    steel(w, s).cylinder(0, -d - 0.35, 0, -d, 0.36, 0.42, 12, 'both');
    w.surface(Mat.rust, 0x5f4a3d, { wear: 1 }).cylinder(0, -d - 0.12, 0, -d - 0.02, 0.45, 0.45, 12, 'none');
    return;
  }
  underside(w, c, { mat: Mat.rust, color: 0x5a4d43, beam: 0x4d443d });
  const { hx } = centreFrame(w, foot, y);
  const drop = Math.min(0.9, c.gap * 0.25);
  w.stream('detail').surface(Mat.metal, 0x2f3a36, { wear: 0.7 }).cylinder(0, -drop, 0, -0.3, 0.014, 0.014, 5, 'none');
  w.cylinder(0, -drop - 0.22, 0, -drop, 0.24, 0.06, 12, 'top');
  w.surface(Mat.neon, SODIUM, { glow: 0.9 }).cylinder(0, -drop - 0.24, 0, -drop - 0.12, 0.06, 0.05, 8, 'both');
  downlight(w, 0, -drop - 0.25, 0, SODIUM, 700, 1.15, { w: 0.3, shadow: 1 });
  w.anchor('lamp', 0, -drop - 0.25, 0, 1, SODIUM);
  const hang = Math.min(c.gap - 2.6, 1.2 + c.crnd(103) * 2.4);
  if (hang < 0.6 || c.crnd(109) > 0.4) return;
  const x = (c.crnd(104) - 0.5) * hx;
  w.surface(Mat.rust, 0x4a3f38, { wear: 1 });
  for (let i = 0; i < hang / 0.09; i++) w.box(x - (i % 2 ? 0.022 : 0.008), -0.3 - i * 0.09 - 0.06, -(i % 2 ? 0.008 : 0.022), x + (i % 2 ? 0.022 : 0.008), -0.3 - i * 0.09 + 0.03, i % 2 ? 0.008 : 0.022, 'tb');
  w.tube([[x, -0.3 - hang, 0], [x, -0.42 - hang, 0], [x + 0.07, -0.5 - hang, 0], [x + 0.14, -0.43 - hang, 0]], 0.022, 6);
}
