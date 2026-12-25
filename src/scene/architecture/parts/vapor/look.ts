import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { type Building, type Choices, choose, mixColor, shade } from '../common';

/**
 * Structure of a building: long steel windows under eyebrows, tall slots between ribs, single casements, balconies the
 * length of the house, rounded bays, blind walls with a sign, screens of pierced block, and a balcony for every room.
 */
export const KINDS = ['ribbon', 'slots', 'pairs', 'decks', 'bows', 'blind', 'screens', 'cabins'] as const;
export type Kind = (typeof KINDS)[number];

/** Where the owner had neon put up: along the parapet, under eyebrows, in lines above the windows, on fins, beside the stairs, up a corner, round portholes, along balconies or bays. */
export type Tubes = 'none' | 'cornice' | 'cove' | 'bands' | 'fins' | 'stairs' | 'upright' | 'rings' | 'decks' | 'bows';
const TUBES: Readonly<Record<Kind, Choices<Tubes>>> = {
  ribbon: [['cove', 3], ['bands', 3], ['cornice', 2], ['none', 1.4]],
  slots: [['fins', 5], ['upright', 1], ['cornice', 1.6], ['none', 1.2]],
  pairs: [['cornice', 3], ['cove', 2], ['stairs', 1.6], ['bands', 1.6], ['none', 2]],
  decks: [['decks', 5], ['cornice', 1.6], ['none', 1.4]],
  bows: [['bows', 4], ['cornice', 1.6], ['bands', 1], ['none', 1.4]],
  blind: [['rings', 3], ['upright', 3], ['bands', 2.4], ['none', 0.8]],
  screens: [['stairs', 4], ['cornice', 2], ['upright', 1.6], ['none', 1.2]],
  cabins: [['decks', 3], ['cornice', 2], ['stairs', 1.4], ['none', 1.8]],
};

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
  tubes: Tubes;
  /** A line along the parapet too. */
  crown: boolean;
  lamp: number;
  /** Colour of the letters. */
  letters: number;
  /** Share of the tubes that still burn. */
  burn: number;
  name: string;
  /** Whether there is glass block in it: in one house of eight. */
  blocks: boolean;
  /** Stable 0..1 per building. */
  rnd(salt: number): number;
}

const DUST = 0xaea492;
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
/** Neon behind clear and coated glass. */
const LAMPS: Choices<number> = [[0xff5c9e, 3], [0xff6a4c, 2.2], [0x52dcff, 2.6], [0x9a72ff, 1.8], [0xffc284, 1.4]];
const NAMES = ['LIDO', 'MIRAMAR', 'ROYAL', 'CORAL', 'PALACE', 'OCEANA', 'CELESTE', 'TROPIC', 'LUXOR', 'AVALON', 'REX', 'CARLTON'] as const;

export const roundOf = (b: Building): number => {
  const t = b.rnd(710);
  return t < 0.3 ? 0 : t < 0.42 ? 0.8 : 1.3 + 1.6 * t;
};

export function lookFor(c: RoomCtx): Look {
  const { building: b } = c;
  const rnd = (salt: number) => b.rnd(700 + salt);
  const pick = <T>(a: readonly T[], salt: number): T => a[Math.floor(rnd(salt) * a.length)]!;
  const [stone, stoneColor] = pick(STONES, 2);
  const kind = KINDS[b.family(KINDS.length)]!;
  const tubes = choose(TUBES[kind], rnd(4));
  const lamp = choose(LAMPS, rnd(8));
  const wall = shade(mixColor(c.swatch.wall, DUST, 0.12 + 0.34 * rnd(5)), 0.08 - 0.3 * rnd(6));
  return {
    kind,
    body: pick(BODIES, 1),
    wall,
    panel: pick(PANELS, 11),
    second: rnd(12) < 0.5 ? shade(mixColor(c.swatch.wall, 0x7d776c, 0.4), -0.1 - 0.2 * rnd(13)) : mixColor(wall, 0xb8b0a0, 0.6),
    trim: mixColor(rnd(14) < 0.7 ? 0xb9b0a0 : 0x857f74, c.swatch.wall, 0.12),
    stone,
    stoneColor,
    steel: pick(STEELS, 3),
    cloth: mixColor(c.swatch.wall, rnd(15) < 0.5 ? 0x6e5a4c : 0x5a6a66, 0.55),
    wear: 0.45 + 0.5 * rnd(7),
    round: roundOf(b),
    tubes,
    crown: tubes === 'cornice' || (tubes !== 'none' && rnd(16) < 0.3),
    lamp,
    letters: rnd(17) < 0.5 ? lamp : choose(LAMPS, rnd(18), lamp),
    burn: 0.62 + 0.34 * rnd(19),
    name: pick(NAMES, 9),
    blocks: rnd(20) < 0.12,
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
