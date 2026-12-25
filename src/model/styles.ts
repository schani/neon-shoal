export type StyleId = 0 | 1 | 2 | 3 | 4 | 5;
export const STYLE_COUNT = 6;
export const HUE_COUNT = 8;

export interface Swatch {
  name: string;
  /** Facade tint (sRGB hex). */
  wall: number;
  /** Secondary facade / trim tint. */
  trim: number;
  /** Neon accent. */
  neon: number;
  /** Second accent, used sparingly. */
  neon2: number;
}

export interface StyleInfo {
  id: StyleId;
  key: 'stacks' | 'yokocho' | 'spire' | 'foundry' | 'canopy' | 'vapor';
  name: string;
  blurb: string;
  hues: readonly Swatch[];
}

const s = (name: string, wall: number, trim: number, neon: number, neon2: number): Swatch => ({ name, wall, trim, neon, neon2 });

export const STYLES: readonly StyleInfo[] = [
  {
    id: 0,
    key: 'stacks',
    name: 'Stacks',
    blurb: 'Tenement concrete, caged balconies, a sign for every trade',
    hues: [
      s('Dishwater', 0x8d9490, 0x55605f, 0xff3b5c, 0x36e0d0),
      s('Tea stain', 0xa8896a, 0x5e4a3b, 0xffb030, 0xff4a3a),
      s('Mint tile', 0x7fa898, 0x3f5a54, 0x3dffb0, 0xff5fa2),
      s('Rust drip', 0x9a5a45, 0x4d3029, 0xff6a2a, 0x35c8ff),
      s('Faded rose', 0xb5817f, 0x5f4146, 0xff5fc0, 0xffd24a),
      s('Wet slate', 0x5f6b78, 0x333c46, 0x4aa8ff, 0xff4f7a),
      s('Old mustard', 0xb39a52, 0x5b4c2a, 0xffe14a, 0xff3b5c),
      s('Soot', 0x55524f, 0x2c2a29, 0xf4f0ff, 0xff3b5c),
    ],
  },
  {
    id: 1,
    key: 'yokocho',
    name: 'Yokocho',
    blurb: 'Lantern alleys, tiled eaves, steam from every doorway',
    hues: [
      s('Cedar', 0x6b4a35, 0x2f2320, 0xff5a36, 0xffc46b),
      s('Persimmon', 0x9c4a2c, 0x3a2420, 0xff7a2a, 0xffe0a0),
      s('Plum', 0x5b3a52, 0x281d2b, 0xff4fa8, 0xffb36b),
      s('Indigo', 0x34456b, 0x1c2338, 0x5a8cff, 0xffa25a),
      s('Matcha', 0x5f6f45, 0x2a3226, 0xa8ff5a, 0xffc46b),
      s('Paper', 0xc9b899, 0x4a3b30, 0xffd9a0, 0xff5a36),
      s('Lacquer', 0x7e2424, 0x2a1616, 0xff3030, 0xffd28a),
      s('Char', 0x3b3634, 0x1d1a1a, 0xffe2b8, 0x4ad8ff),
    ],
  },
  {
    id: 2,
    key: 'spire',
    name: 'Spire',
    blurb: 'Black glass, knife edges, light that costs money',
    hues: [
      s('Obsidian', 0x1a2028, 0x5a6672, 0x46e8ff, 0xffffff),
      s('Ivory', 0xd6dade, 0x7c858e, 0x7ab8ff, 0xffffff),
      s('Magenta', 0x2a1c30, 0x6d5a76, 0xff3cf0, 0x5ad8ff),
      s('Gilt', 0x2b2417, 0xa8854a, 0xffc24a, 0xfff2d0),
      s('Crimson', 0x2a171b, 0x74545a, 0xff2a4a, 0xffd0d8),
      s('Acid', 0x1a261c, 0x5c7360, 0x9dff3c, 0xe8ffd0),
      s('Violet', 0x221d38, 0x635c86, 0x8a5cff, 0x5affea),
      s('Titanium', 0x8b949e, 0x4c545c, 0xffffff, 0xff7a3c),
    ],
  },
  {
    id: 3,
    key: 'foundry',
    name: 'Foundry',
    blurb: 'Pipes, tanks and flare stacks that never sleep',
    hues: [
      s('Primer', 0x8a4a34, 0x3c2f2b, 0xff7a1e, 0xffc050),
      s('Sulphur', 0xb8962e, 0x3a352a, 0xffd21e, 0xff5a1e),
      s('Bilge', 0x3f5f5c, 0x24302f, 0x3affd8, 0xff8a3a),
      s('Zinc', 0x8c9294, 0x474c4f, 0xffb45a, 0x7ad0ff),
      s('Tar', 0x3a3634, 0x1f1d1c, 0xff4a1e, 0xffb45a),
      s('Cobalt', 0x33557f, 0x222b38, 0x4ab0ff, 0xffa03a),
      s('Safety', 0xc65a1e, 0x37302c, 0xff8a1e, 0xffffff),
      s('Verdigris', 0x5f8a74, 0x33403a, 0x6affb0, 0xff9a4a),
    ],
  },
  {
    id: 4,
    key: 'canopy',
    name: 'Canopy',
    blurb: 'Grow-lights and glasshouses, moss on everything',
    hues: [
      s('Moss', 0x6f8060, 0x39432f, 0x7dff6a, 0xff5ac8),
      s('Lichen', 0xa9b094, 0x555c48, 0xc8ff5a, 0x5affd8),
      s('Lagoon', 0x5a8a88, 0x2c4646, 0x3affe0, 0xc46aff),
      s('Fungus', 0xb09a86, 0x54463c, 0xff9a5a, 0x5affc0),
      s('Orchid', 0x8a7098, 0x43364c, 0xd86aff, 0x7dff9a),
      s('Clay', 0xa87358, 0x4f3529, 0xffb46a, 0x7dff6a),
      s('Fern', 0x456a4c, 0x233628, 0x4aff8a, 0xffe05a),
      s('Bone', 0xd0cdbd, 0x6a685c, 0xe8ffe0, 0x7dff6a),
    ],
  },
  {
    id: 5,
    key: 'vapor',
    name: 'Vapor',
    blurb: 'Pastel deco, tube light, an eternal August evening',
    hues: [
      s('Flamingo', 0xf0a0b0, 0xfff0ea, 0xff4fa0, 0x3cf0ff),
      s('Pool', 0x8ad6d8, 0xf4fffa, 0x2ae8ff, 0xff6ac0),
      s('Peach', 0xf6c09a, 0xfff4e6, 0xff8a4a, 0xff4fa0),
      s('Lilac', 0xb8a4e0, 0xf6f0ff, 0xa06aff, 0x3cf0ff),
      s('Lemon', 0xf2e09a, 0xfffbe6, 0xffe23c, 0xff4fa0),
      s('Seafoam', 0xa0dcb8, 0xf0fff4, 0x4affa8, 0xff8ad0),
      s('Coral', 0xf0826e, 0xffeee6, 0xff4a4a, 0x4af0ff),
      s('Chalk', 0xf2ece6, 0xb8c8d0, 0xffffff, 0xff4fa0),
    ],
  },
];

/** A room is one byte: 0 = empty, else style * 8 + hue + 1. */
export const packRoom = (style: number, hue: number): number => style * HUE_COUNT + hue + 1;
export const roomStyle = (room: number): StyleId => Math.floor((room - 1) / HUE_COUNT) as StyleId;
export const roomHue = (room: number): number => (room - 1) % HUE_COUNT;
export const roomSwatch = (room: number): Swatch => STYLES[roomStyle(room)]!.hues[roomHue(room)]!;
