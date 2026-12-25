import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, QuayCtx, UnderCtx } from '../../context';
import { centreFrame, edgeIn, edgeOut, standardDeck, standardQuay } from '../common';
import { dark, grating, lit, lookAt, pipe, SODIUM, steel } from './look';
import { isTank } from './plant';
import { mast } from './roofs';
import { brace } from './steelwork';

/** Oily asphalt under flood masts, with what a works leaves lying about. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  standardDeck(w, c, {
    ground: Mat.concrete,
    color: 0x5c5a55,
    streetColor: 0x47464a,
    kerb: 0x6e6a62,
    light: SODIUM,
    lamp: SODIUM,
    railing: 0x7a6430,
    lampPost: (m) => mast(m, YARD, 0, 0.1, 6.5),
  });
  if (c.reserved) return;
  w.stream('detail');
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'joined') continue;
    const r = c.frnd(k, 101);
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (l < 3 || r > 0.42) continue;
    const at = l * (0.25 + 0.5 * c.frnd(k, 102));
    const s = (i: number) => c.frnd(k, 103 + i);
    if (r < 0.12) {
      for (let i = 0; i < 4; i++) w.prop(s(i) < 0.4 ? 'barrel_rusty' : 'barrel_steel', at + (i % 3) * 0.66 + s(i + 4) * 0.05, 0, 0.5 + (i === 3 ? 0.62 : 0), { seed: s(i), yaw: s(i) * 6, wear: 0.8 });
    } else if (r < 0.22) {
      for (let i = 0; i < 3; i++) w.prop('pallet', at, i * 0.144, 0.62, { yaw: (s(i) - 0.5) * 0.3, seed: s(i) });
      w.prop('crate_wood_long', at - 0.1, 0.43, 0.6, { yaw: 0.1, seed: s(5), wear: 0.7 });
    } else if (r < 0.3) w.prop('welding_cart', at, 0, 0.6, { yaw: s(0) - 0.5, seed: s(1) }).prop('gas_bottle', at + 0.75, 0, 0.45, { seed: s(2) });
    else if (r < 0.36) w.prop('compressor', at, 0, 0.7, { yaw: Math.PI / 2 + s(0) * 0.4, seed: s(1), wear: 0.7 });
    else w.prop('rubble', at, 0, 0.7, { yaw: s(0) * 6, seed: s(1), scale: 0.6 });
  }
  w.stream('core');
}
const YARD = { works: 'box', skin: Mat.boxProfile, color: 0, patch: Mat.corrugated, patchColor: 0, steel: 0x5a5c5a, brick: 0 } as const;

export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { wall: 0x55504a, coping: 0x6e6a62, light: SODIUM });
}

/** Trussed underside: deep edge trusses, a grated floor, pipes, one lamp. */
export function under(w: MeshWriter, c: UnderCtx): void {
  const { y, foot } = c;
  const k = lookAt(c.town, c.cell, c.level);
  const depth = Math.min(0.9, c.gap * 0.2);
  if (isTank(c.town, c.cell, c.level)) dark(w).slab(foot, y - 0.05, false);
  else grating(w).slab(foot, y, false);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'abuts') continue;
    const l = edgeOut(w, foot, e, y);
    // Joined rooms each hang half of the truss they share.
    const z = c.edges[e] === 'joined' ? 0 : -0.05;
    steel(w, k);
    w.box(0, -depth, z - 0.12, l, -depth + 0.12, z, '').box(0, -0.12, z - 0.12, l, 0, z, 't');
    const n = Math.max(2, Math.round(l / 1.5));
    for (let i = 0; i < n; i++) {
      const [a, b] = [(l * i) / n, (l * (i + 1)) / n];
      brace(w, [a, i % 2 ? -0.06 : -depth + 0.06], [b, i % 2 ? -depth + 0.06 : -0.06], z - 0.03, 0.04);
    }
    w.box(-0.06, -depth, z - 0.12, 0.06, 0, z, 'tb');
  }
  const { hx, hz } = centreFrame(w, foot, y);
  steel(w, k);
  for (const s of [-0.6, 0, 0.6]) w.box(s * hx - 0.07, -0.26, -hz, s * hx + 0.07, 0, hz, 'tfk');
  pipe(w, c.crnd(103)).tube([[-hx, -0.4, hz * 0.4], [hx, -0.4, hz * 0.4]], 0.11, 8);
  pipe(w, c.crnd(104)).tube([[-hx, -0.36, hz * 0.4 + 0.24], [hx, -0.36, hz * 0.4 + 0.24]], 0.06, 7);
  dark(w).box(-0.02, -0.55, -0.02, 0.02, -0.26, 0.02, 'tb').cylinder(0, -0.72, 0, -0.55, 0.3, 0.1, 12, 'none');
  lit(w, SODIUM, 0.72).cylinder(0, -0.73, 0, -0.71, 0.24, 0.24, 12, 'both');
  w.light('spot', 0, -0.76, 0, { color: SODIUM, power: c.gap < 12 ? 900 : 300, angle: 1.1, w: 0.3, shadow: 1 });
  w.anchor('lamp', 0, -0.75, 0, 1, SODIUM);
}
