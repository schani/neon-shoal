import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { type Building, mixColor, shade } from '../common';

/**
 * Structure of a building: long steel windows under eyebrows, tall slots between ribs, single casements, balconies the
 * length of the house, rounded bays, blind walls with a sign, screens of pierced block, and a balcony for every room.
 */
export const KINDS = ['ribbon', 'slots', 'pairs', 'decks', 'bows', 'blind', 'screens', 'cabins'] as const;
export type Kind = (typeof KINDS)[number];

/** One building's design and what the sea air has done to it. */
export interface Look {
  kind: Kind;
  body: MatId;
  wall: number;
  /** Second colour: panels, dados, storeys painted later. */
  panel: MatId;
  second: number;
  trim: number;
  /** Facing of the foot of the wall. */
  stone: MatId;
  stoneColor: number;
  /** Paint on window frames and railings. */
  steel: number;
  /** Tint of canvas, blinds and tenants' own paint. */
  cloth: number;
  wear: number;
  /** Tangent length of its rounded corners; 0 leaves them sharp. */
  round: number;
  /** The one line of light this owner pays for: under an eyebrow, along the wall, up beside the windows, below the coping. */
  light: 'none' | 'cove' | 'tube' | 'upright' | 'crown';
  lamp: number;
  name: string;
  /** Stable 0..1 per building. */
  rnd(salt: number): number;
}

const DUST = 0xd8cebd;
const BODIES: readonly MatId[] = [Mat.plaster, Mat.stucco, Mat.peelingPlaster, Mat.plaster, Mat.stucco];
const PANELS: readonly MatId[] = [Mat.plaster, Mat.mosaic, Mat.peelingPlaster, Mat.stucco, Mat.terrazzo, Mat.whiteTile];
const STONES: readonly (readonly [MatId, number])[] = [
  [Mat.terrazzo, 0x8d8378],
  [Mat.polishedStone, 0x36453f],
  [Mat.polishedStone, 0x4a2f2c],
  [Mat.mosaic, 0x5d7a76],
  [Mat.polishedStone, 0x2a2b2d],
  [Mat.stonePaving, 0x8f8578],
];
const STEELS = [0x3e4a45, 0x9c958a, 0x4f4138, 0x35424a, 0x7f7a70] as const;
const WARM = 0xffd8ac;
const PINK = 0xff8f8a;
const NAMES = ['LIDO', 'MIRAMAR', 'ROYAL', 'CORAL', 'PALACE', 'OCEANA', 'CELESTE', 'TROPIC', 'LUXOR', 'AVALON', 'REX', 'CARLTON'] as const;

export const roundOf = (b: Building): number => {
  const t = b.rnd(710);
  return t < 0.24 ? 0 : t < 0.42 ? 0.8 : 1.3 + 1.1 * t;
};

export function lookFor(c: RoomCtx): Look {
  const { building: b } = c;
  const rnd = (salt: number) => b.rnd(700 + salt);
  const pick = <T>(a: readonly T[], salt: number): T => a[Math.floor(rnd(salt) * a.length)]!;
  const [stone, stoneColor] = pick(STONES, 2);
  const lamp = rnd(4);
  const wall = shade(mixColor(c.swatch.wall, DUST, 0.22 + 0.36 * rnd(5)), 0.3 - 0.24 * rnd(6));
  return {
    kind: KINDS[b.family(KINDS.length)]!,
    body: pick(BODIES, 1),
    wall,
    panel: pick(PANELS, 11),
    second: rnd(12) < 0.5 ? shade(mixColor(c.swatch.wall, 0x7d776c, 0.4), -0.1 - 0.2 * rnd(13)) : mixColor(wall, 0xd9d2c2, 0.65),
    trim: mixColor(rnd(14) < 0.7 ? 0xcfc5b3 : 0x8d877c, c.swatch.wall, 0.12),
    stone,
    stoneColor,
    steel: pick(STEELS, 3),
    cloth: mixColor(c.swatch.wall, rnd(15) < 0.5 ? 0x6e5a4c : 0x5a6a66, 0.55),
    wear: 0.45 + 0.5 * rnd(7),
    round: roundOf(b),
    light: lamp < 0.22 ? 'cove' : lamp < 0.34 ? 'tube' : lamp < 0.52 ? 'upright' : lamp < 0.62 ? 'crown' : 'none',
    lamp: rnd(8) < 0.5 ? WARM : PINK,
    name: pick(NAMES, 9),
    rnd,
  };
}

export const body = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.body, k.wall, { wear: k.wear });
export const panel = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.panel, k.second, { wear: Math.min(1, k.wear + 0.1) });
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
