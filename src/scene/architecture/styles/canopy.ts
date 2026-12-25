import { Mat } from '../../../engine';
import type { StyleBuilder, WallCtx } from '../context';
import type { Hole } from '../parts/common';
import { bridgeTo, ropeBridge } from '../parts/canopy/bridge';
import { climber, downpipe, figRoots, frame, fungus, gardenDoor, hangingHouse, lattice, living, planks, racks, skin, STEEL, timber, trough, veranda } from '../parts/canopy/facade';
import { vineCurtain } from '../parts/canopy/plants';
import { deck, quay, underside } from '../parts/canopy/ground';
import { rooftop } from '../parts/canopy/rooftop';
import { mix } from '../parts/vapor/outline';

/** Even row of windows, or a door in the middle with a window either side. */
function openings(c: WallCtx, half: number): Hole[] {
  const sill = Math.max(1, c.rise + 0.2);
  const m = c.w / 2;
  if (sill > 1.8) return [];
  if (c.door) {
    const side = (m - 0.55 - 0.3) / 2 + 0.1;
    const out: Hole[] = [{ x0: m - 0.52, x1: m + 0.52, y0: 0, y1: 2.15 }];
    if (side > 0.95) for (const x of [side, c.w - side]) out.push({ x0: x - 0.38, x1: x + 0.38, y0: sill, y1: 2.35 });
    return out;
  }
  const n = c.w > 4.4 ? 2 : 1;
  return Array.from({ length: n }, (_, i) => {
    const x = (c.w * (i + 0.5)) / n;
    return { x0: x - half, x1: x + half, y0: sill, y1: 2.45 };
  });
}

/** Growers' district: glass, timber and everything that climbs on them. */
export const canopy: StyleBuilder = {
  wall(w, ctx) {
    const e = ctx.wall.edge;
    const far = bridgeTo(ctx.town, ctx.cell, e, ctx.level);
    const c = far < 0 ? ctx : { ...ctx, door: true };
    const wood = timber(c);
    const kind = skin(c, e);
    const glazed = kind === 'racks' && !c.door && c.rise < 0.5 && c.w > 3;
    const roomy = c.opposite > 5 && !c.wall.walkOut && !c.door && c.w > 4.2;
    const bay = glazed && roomy && c.level > 1 && c.rnd(8 + e) < 0.42;
    const deckOut = !glazed && kind === 'planks' && roomy && c.level > 1 && c.rnd(12 + e) < 0.32;
    if (bay) hangingHouse(w, c, STEEL);
    else if (glazed) racks(w, c, 0.62, c.w - 0.62, 0.55, 2.85, mix(STEEL, c.swatch.trim, 0.25));
    else {
      const holes = deckOut ? [] : openings(c, kind === 'living' ? 0.42 : 0.48);
      if (kind === 'living') living(w, c, c.door ? holes.slice(0, 1) : holes.slice(0, 2), wood);
      else planks(w, c, holes, wood);
      if (c.door) gardenDoor(w, c, holes[0]!, wood);
    }
    frame(w, c, wood);
    if (deckOut) veranda(w, c, wood);
    if (c.wall.covered && c.rnd(16 + e) < 0.6) fungus(w, c);
    if (far >= 0) ropeBridge(w, c, far);
    if (figRoots(w, c) || bay || deckOut) return;
    if (roomy && c.level > 1 && c.frnd(e, 2) < 0.62) trough(w, c, wood);
    else if (!glazed && !c.door && kind === 'planks' && c.frnd(e, 3) < 0.4) {
      lattice(w, 0.2, c.w - 0.2, 0.1, c.h - 0.3, 0.15, mix(wood, 0xd8c8a8, 0.3));
      vineCurtain(w, 0.4, c.h - 0.4, 0.18, c.w * 0.45, 2.4, c.rnd(60 + e));
    }
    climber(w, c);
    downpipe(w, c);
  },
  ledge: (w, c) => (c.level === 0 ? w.surface(Mat.soil, 0x829a54, { wear: 0.8 }) : w.surface(Mat.wood, timber(c), { wear: 0.6 })),
  key: (town, cell, level) => [0, 1, 2, 3].reduce((a, k) => a * 2 + (bridgeTo(town, cell, k, level) < 0 ? 0 : 1), 0),
  roof: rooftop,
  under: underside,
  deck,
  quay,
};
