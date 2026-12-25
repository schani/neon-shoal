import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx } from '../../context';
import { mixColor, shade } from '../common';

/**
 * How a building arranges its windows. ribbon: long steel windows under one eyebrow, wrapping the corner. pairs: twin
 * casements, each with its own eyebrow. fins: tall slots between ribs. calm: a few small windows in a stained wall.
 */
export type Scheme = 'ribbon' | 'pairs' | 'fins' | 'calm';

/** One building's design. Rooms of a colour within a block share it. */
export interface Look {
  scheme: Scheme;
  body: MatId;
  wall: number;
  trim: number;
  /** Facing of the foot of the wall. */
  stone: MatId;
  stoneColor: number;
  /** Paint on window frames and railings. */
  steel: number;
  wear: number;
  /** The one line of light this owner pays for. */
  light: 'none' | 'cove' | 'tube';
  lamp: number;
  name: string;
  /** Stable 0..1 per building. */
  rnd(salt: number): number;
}

const BLOCK = 21;
const DUST = 0xd8cebd;
const SCHEMES: readonly Scheme[] = ['ribbon', 'pairs', 'ribbon', 'fins', 'pairs', 'calm'];
const BODIES: readonly MatId[] = [Mat.plaster, Mat.plaster, Mat.stucco, Mat.peelingPlaster, Mat.plaster];
const STONES: readonly (readonly [MatId, number])[] = [
  [Mat.terrazzo, 0x8d8378],
  [Mat.polishedStone, 0x36453f],
  [Mat.polishedStone, 0x4a2f2c],
  [Mat.mosaic, 0x5d7a76],
  [Mat.polishedStone, 0x2a2b2d],
];
const STEELS = [0x3e4a45, 0x9c958a, 0x4f4138, 0x35424a, 0x7f7a70] as const;
const WARM = 0xffc488;
const PINK = 0xff8f8a;
const NAMES = ['LIDO', 'MIRAMAR', 'ROYAL', 'CORAL', 'PALACE', 'OCEANA', 'CELESTE', 'TROPIC', 'LUXOR', 'AVALON', 'REX', 'CARLTON'] as const;

export function lookFor(c: RoomCtx): Look {
  const { centers } = c.town.grid;
  const rnd = (salt: number) => hash(Math.round(centers[c.cell * 2]! / BLOCK), Math.round(centers[c.cell * 2 + 1]! / BLOCK), c.hue, 700 + salt);
  const pick = <T>(a: readonly T[], salt: number): T => a[Math.floor(rnd(salt) * a.length)]!;
  const body = pick(BODIES, 1);
  const [stone, stoneColor] = pick(STONES, 2);
  const lamp = rnd(4);
  const scheme = pick(SCHEMES, 0);
  return {
    // Towers go up in ribs; bands of windows are for low blocks.
    scheme: scheme === 'ribbon' && c.above + c.under > 4 ? 'fins' : scheme,
    body,
    wall: shade(mixColor(c.swatch.wall, DUST, 0.38 + 0.24 * rnd(5)), 0.06 - 0.12 * rnd(6)),
    trim: mixColor(0xcfc5b3, c.swatch.wall, 0.1),
    stone,
    stoneColor,
    steel: pick(STEELS, 3),
    wear: 0.55 + 0.35 * rnd(7),
    light: lamp < 0.32 ? 'cove' : lamp < 0.55 ? 'tube' : 'none',
    lamp: rnd(8) < 0.62 ? WARM : PINK,
    name: pick(NAMES, 9),
    rnd,
  };
}

export const body = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.body, k.wall, { wear: k.wear });
export const trim = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.plaster, k.trim, { wear: Math.min(1, k.wear + 0.15) });
export const stone = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.stone, k.stoneColor, { wear: 0.5 });
export const steel = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.chippedPaint, k.steel, { wear: 0.8 });
export const chrome = (w: MeshWriter): MeshWriter => w.surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 });
/** Something that shines: 0.55 is a bare tube, 0.2 a panel one can look at. */
export const lit = (w: MeshWriter, color: number, glow: number): MeshWriter => w.surface(Mat.neon, color, { glow });

export const isVapor = (c: RoomCtx, cell: number, level = c.level): boolean => {
  const r = c.town.get(cell, level);
  return r > 0 && Math.floor((r - 1) / 8) === 5;
};
