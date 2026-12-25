import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, QuayCtx, UnderCtx } from '../../context';
import { barrel, cable, centreFrame, downlight, edgeIn, edgeOut, standardDeck, standardQuay } from '../common';
import { arc } from '../spire/outline';
import { clearOver, crane, facing } from './crane';
import { hazard, SODIUM, steel } from './look';
import { isTank, tankRadius } from './tank';

/** Oily yard: safety lines along the halls, containers and now and then a crane at the water. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  standardDeck(w, c, { ground: Mat.asphalt, color: 0x4f4c48, kerb: 0x7a746a, light: SODIUM, lamp: SODIUM, railing: 0xb08a2c, leaf: 0x7a7a3c });
  if (c.reserved) return;
  const berth = [0, 1, 2, 3].find((k) => c.edges[k] === 'open' && c.frnd(k, 101) < 0.07 && clearOver(c, k));
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'joined' || k === berth) continue;
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (c.edges[k] === 'abuts') {
      w.stream('detail').surface(Mat.plastic, 0xd8b02c, { wear: 0.85 }).quad([0, 0.015, 1.12], [l, 0.015, 1.12], [l, 0.015, 1], [0, 0.015, 1]);
      if (c.frnd(k, 100) < 0.25) for (let i = 0; i < 3; i++) barrel(w, l * 0.25 + i * 0.7, 0, 0.12, [0x3f6f78, 0x9a4a32, 0xb8962e][i]!);
    } else if (c.frnd(k, 101) < 0.2 && c.headroom > 4) container(w, l / 2, 1.05, c.frnd(k, 102));
  }
  if (berth === undefined || c.headroom < 9) return;
  const l = facing(w, c, berth, DECK_Y);
  w.translate(l - 1.1, 0, 0);
  crane(w, c, 4.6, 5.4, 1.6 + c.crnd(105) * 1.4);
}

/** Half-height container at the quay edge. */
function container(w: MeshWriter, x: number, z: number, seed: number): void {
  const color = [0x9a3f2c, 0x2f6488, 0xb8862a, 0x4d6f52][Math.floor(seed * 4)]!;
  w.stream('core').surface(Mat.corrugated, color, { wear: 0.7 }).box(x - 1.5, 0.08, z - 0.55, x + 1.5, 1.38, z + 0.55, 'b');
  w.surface(Mat.darkMetal, 0x2a2622, { wear: 0.6 });
  for (const s of [-1.5, 1.38]) for (const t of [-0.57, 0.45]) w.box(x + s, 0, z + t, x + s + 0.12, 1.42, z + t + 0.12, 'b');
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { wall: 0x55504a, coping: 0x7a746a, light: SODIUM, hazard: true });
}

/** Trussed underside with a work lamp and chains; silos end in a hopper. */
export function under(w: MeshWriter, c: UnderCtx): void {
  const { y, foot, swatch: s } = c;
  const depth = Math.min(0.75, c.gap * 0.2);
  w.surface(Mat.grate, 0x3c4042, { wear: 0.7 }).slab(foot, y, false);
  if (isTank(c, c.level)) {
    const r = tankRadius(c);
    const d = Math.min(2.2, c.gap * 0.55);
    w.surface(Mat.panel, s.wall, { wear: 0.6 });
    arc(w, Math.PI * 2, 0, [[-d, 0.42], [-0.05, r]], 14);
    steel(w, s).cylinder(0, -d - 0.35, 0, -d, 0.36, 0.42, 10, 'both');
    w.surface(Mat.neon, SODIUM, { glow: 0.45 }).cylinder(0, -d - 0.12, 0, -d - 0.02, 0.45, 0.45, 10, 'none');
    downlight(w, 0, -d - 0.4, 0, SODIUM, 600, 1.1, { w: 0.8, shadow: 0.9 });
    return;
  }
  // Bottom chord and struts on every edge, doubled between joined rooms.
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'abuts') continue;
    const l = edgeOut(w, foot, k, y);
    const joined = c.edges[k] === 'joined';
    steel(w.stream('core'), s);
    const z = joined ? 0 : -0.05;
    w.box(0, -depth, z - 0.14, l, -depth + 0.14, z, '');
    const n = Math.max(2, Math.round(l / 1.5));
    for (let i = 0; i < n; i++) {
      const [a, b] = [(l * i) / n, (l * (i + 1)) / n];
      const [y0, y1] = i % 2 ? [0, -depth + 0.1] : [-depth + 0.1, 0];
      w.quad([a - 0.05, y0, z - 0.03], [b - 0.05, y1, z - 0.03], [b + 0.05, y1, z - 0.03], [a + 0.05, y0, z - 0.03]);
      w.quad([b - 0.05, y1, z - 0.11], [a - 0.05, y0, z - 0.11], [a + 0.05, y0, z - 0.11], [b + 0.05, y1, z - 0.11]);
    }
    if (!joined) hazard(w).rect(0, -depth, l, -depth + 0.14, z + 0.005);
  }
  const { hx } = centreFrame(w, foot, y);
  steel(w.stream('core'), s).box(-hx, -0.3, -0.09, hx, 0, 0.09, 'lrt').box(-hx, -0.36, -0.2, hx, -0.3, 0.2, 'lr');
  w.surface(Mat.darkMetal, 0x24272a).cylinder(0, -0.75, 0, -0.36, 0.42, 0.12, 9, 'none');
  w.surface(Mat.neon, SODIUM, { glow: 0.5 }).cylinder(0, -0.76, 0, -0.7, 0.34, 0.34, 9, 'both');
  downlight(w, 0, -0.77, 0, SODIUM, 900, 1.05, { w: 0.6, shadow: 1 });
  w.stream('detail').surface(Mat.darkMetal, 0x2c2f31, { wear: 0.8 });
  const hang = Math.min(c.gap - 2.4, 1.2 + c.crnd(103) * 2.4);
  if (hang > 0.6) {
    const x = (c.crnd(104) - 0.5) * hx;
    w.box(x - 0.03, -0.3 - hang, -0.03, x + 0.03, -0.3, 0.03, 'tb');
    hazard(w).box(x - 0.13, -0.6 - hang, -0.1, x + 0.13, -0.28 - hang, 0.1, '');
    w.surface(Mat.darkMetal, 0x2c2f31).tube([[x, -0.6 - hang, 0], [x, -0.75 - hang, 0], [x + 0.12, -0.88 - hang, 0], [x + 0.22, -0.78 - hang, 0]], 0.045, 5);
  }
  if (c.gap > 3) cable(w, [-hx * 0.8, -0.36, 0.6], [hx * 0.7, -0.36, -0.7], 0.5, 0.045, 5);
}
