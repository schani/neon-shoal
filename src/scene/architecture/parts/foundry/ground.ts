import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { DeckCtx, UnderCtx, WallCtx } from '../../context';
import { bend, centreFrame, edgeOut, gate, type Paving, standardQuay, streetDeck } from '../common';
import { dark, grating, lit, type Look, lookAt, pipe, SODIUM, steel } from './look';
import { brace } from './steelwork';
import { isTank } from './works';

/** Works road: rails let into the concrete, steel plates over open trenches. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  const p = streetDeck(w, c);
  if (c.reserved) return;
  tracks(w, c, p);
  if (c.crnd(106) < 0.16 && !p.plan.paved(c.cx, c.cz)) {
    const turn = c.crnd(107) * 6.3;
    const [x, z] = [Math.cos(turn), Math.sin(turn)];
    for (const s of [-0.76, 0.76]) p.patch(c.cx + x * s, c.cz + z * s, 1.5, 2.4, turn + (c.crnd(108) - 0.5) * 0.08, [Mat.diamondPlate, 0x3f3b37, 1], 0.022);
  }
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

export function quay(w: MeshWriter, c: WallCtx): void {
  standardQuay(w, c, { builds: ['steel', 'cast', 'steel', 'brick'], wall: 0x6a645c, coping: 0x7a746a });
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
  if (c.gap > 5.5 && hx > 1.2 && hz > 1 && !isTank(c.town, c.cell, c.level) && c.crnd(105) < 0.8) crane(w, c, k, hx, hz);
}

/** Travelling crane slung under the floor: two runways, a bridge that rolls along them, a hoist, its hook well above whoever walks below. */
function crane(w: MeshWriter, c: UnderCtx, k: Look, hx: number, hz: number): void {
  const [gauge, end] = [hz * 0.78, hx - 0.3];
  steel(w, k);
  for (const s of [-1, 1]) {
    const z = gauge * s;
    w.box(-end, -0.72, z - 0.08, end, -0.695, z + 0.08, '').box(-end, -0.98, z - 0.08, end, -0.955, z + 0.08, '').box(-end, -0.955, z - 0.012, end, -0.72, z + 0.012, 'tb');
    for (const x of [-end * 0.85, 0, end * 0.85]) w.box(x - 0.05, -0.7, z - 0.05, x + 0.05, 0, z + 0.05, 'tb');
  }
  const x = (c.crnd(107) - 0.5) * end * 1.3;
  const z = (c.crnd(108) - 0.5) * gauge * 1.2;
  w.surface(Mat.chippedPaint, 0x8f7430, { wear: 0.9 });
  w.box(x - 0.17, -1.36, -gauge - 0.3, x + 0.17, -1.02, gauge + 0.3, '');
  for (const s of [-1, 1]) w.box(x - 0.55, -1.2, gauge * s - 0.1, x + 0.55, -1, gauge * s + 0.1, '');
  dark(w).box(x - 0.36, -1.5, z - 0.3, x + 0.36, -1.37, z + 0.3, '');
  steel(w, k).box(x - 0.3, -1.86, z - 0.22, x + 0.3, -1.5, z + 0.22, 't');
  const hook = -Math.min(c.gap - 3.4, 2.7 + 2.2 * c.crnd(109));
  w.stream('detail');
  dark(w);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) w.box(x + sx * 0.09 - 0.008, hook, z + sz * 0.06 - 0.008, x + sx * 0.09 + 0.008, -1.84, z + sz * 0.06 + 0.008, 'tb');
  w.tube([[x, hook - 0.36, z], [x, hook - 0.5, z], [x + 0.11, hook - 0.63, z], [x + 0.2, hook - 0.5, z]], 0.03, 6);
  // Pendant with its push-buttons.
  w.box(x + 0.32, -c.gap + 1.3, z + 0.3, x + 0.332, -1.45, z + 0.312, 'tb').box(x + 0.28, -c.gap + 1.05, z + 0.27, x + 0.37, -c.gap + 1.3, z + 0.34, '');
  w.surface(Mat.chippedPaint, 0x8f7430, { wear: 0.95 }).box(x - 0.15, hook - 0.36, z - 0.09, x + 0.15, hook, z + 0.09, '');
  w.stream('core');
}
