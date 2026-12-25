import { Mat, type MatId, type SurfaceOptions } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { FRAMES, mixColor, shade } from '../common';

/** What tenants made of a bay over sixty years. */
export type Kit = 'window' | 'cage' | 'balcony' | 'poles' | 'bath' | 'stair' | 'blank';

interface Finish {
  mat: MatId;
  color: number;
  wear: number;
}

/** One building: neighbours of the same colour share all of this. */
export interface Family {
  wall: Finish;
  /** Later repairs and tenants' own masonry. */
  patch: Finish;
  /** Concrete slab edges show between the storeys. */
  slabs: boolean;
  /** Concrete eyebrows over the windows. */
  eyebrows: boolean;
  /** The usual kit and the runner-up. */
  kits: readonly [Kit, Kit];
  /** Paint on doors, cages and shutters. */
  paint: number;
}

type Row = readonly [wall: MatId, patch: MatId, slabs: boolean, eyebrows: boolean, kits: readonly [Kit, Kit], paint: number];
const FAMILIES: readonly Row[] = [
  [Mat.stainedConcrete, Mat.plaster, true, true, ['poles', 'cage'], 0x4f6a66],
  [Mat.mosaic, Mat.peelingPlaster, false, true, ['balcony', 'window'], 0x5a4636],
  [Mat.tile, Mat.plaster, true, false, ['cage', 'balcony'], 0x3f5f55],
  [Mat.peelingPlaster, Mat.brick, true, false, ['cage', 'window'], 0x6b4234],
  [Mat.plaster, Mat.mosaic, false, true, ['balcony', 'cage'], 0x5d4448],
  [Mat.castConcrete, Mat.tile, true, false, ['window', 'cage'], 0x46525e],
  [Mat.stucco, Mat.stainedConcrete, false, true, ['cage', 'balcony'], 0x6a5a34],
  [Mat.stainedConcrete, Mat.peelingPlaster, true, false, ['cage', 'balcony'], 0x3c3a38],
];
const DUST = 0x8a867c;

export function family(c: RoomCtx): Family {
  const [wall, patch, slabs, eyebrows, kits, paint] = FAMILIES[c.hue]!;
  const base = shade(mixColor(c.swatch.wall, DUST, 0.42), (c.crnd(1) - 0.5) * 0.12);
  return {
    wall: { mat: wall, color: base, wear: 0.62 },
    patch: { mat: patch, color: mixColor(shade(base, 0.12), 0x9a958a, 0.5), wear: 0.8 },
    slabs,
    eyebrows,
    kits,
    paint,
  };
}

export const slabColor = (c: RoomCtx): number => mixColor(c.swatch.trim, DUST, 0.45);
export const worn = (f: Finish): SurfaceOptions => ({ wear: f.wear });
export const frameColor = (r: number): number => FRAMES[Math.floor(r * FRAMES.length)]!;

/** Signs come in every colour here, whatever the building's own. */
const TRADES = [0xff3b5c, 0x36e0d0, 0xffb030, 0x4aa8ff, 0xff3a28, 0x3dffb0, 0xff6a2a, 0xf4f0ff] as const;
export const signColor = (c: RoomCtx, r: number): number => (r < 0.35 ? c.swatch.neon : r < 0.5 ? c.swatch.neon2 : TRADES[Math.floor(((r - 0.5) / 0.5) * TRADES.length) % TRADES.length]!);

export interface Bay {
  x0: number;
  x1: number;
  kit: Kit;
}

const SHARE: Record<Kit, number> = { window: 1, cage: 1.05, balcony: 1.3, poles: 1.1, bath: 0.55, stair: 0.62, blank: 0.8 };

/** Bays of a facade, the same on every storey but for the odd tenant. */
export function bays(c: WallCtx, f: Family): Bay[] {
  const e = c.wall.edge;
  const [a, b] = [0.24, c.w - 0.24];
  // Party walls stay nearly bare.
  const bare = c.frnd(e, 2) < 0.2;
  const n = Math.max(1, Math.round((b - a) / (bare ? 1.9 : 1.75 + 0.75 * c.frnd(e, 1))));
  const special = n > 1 ? Math.floor(c.frnd(e, 3) * n) : -1;
  const kinds = Array.from({ length: n }, (_, i): Kit => {
    if (bare) return i === special ? 'bath' : c.frnd(e, 20 + i) < 0.3 ? 'window' : 'blank';
    if (i === special && c.frnd(e, 4) < 0.62) return c.frnd(e, 4) < 0.24 ? 'stair' : 'bath';
    const kit = f.kits[c.frnd(e, 10 + i) < 0.66 ? 0 : 1]!;
    // Tenants differ from floor to floor.
    const odd = hash(c.cell, c.level * 8 + e, i, 501);
    return odd < 0.1 ? 'window' : odd < 0.17 ? 'cage' : odd < 0.2 ? 'blank' : kit;
  });
  const total = kinds.reduce((s, k) => s + SHARE[k], 0);
  let x = a;
  return kinds.map((kit) => {
    const x0 = x;
    x += ((b - a) * SHARE[kit]) / total;
    return { x0, x1: x, kit };
  });
}
