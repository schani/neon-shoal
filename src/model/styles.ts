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
      s('Dishwater', 0x8b918d, 0x565e5d, 0xff3b5c, 0x36e0d0),
      s('Tea stain', 0x9c876e, 0x5a4a3d, 0xffb030, 0xff4a3a),
      s('Mint tile', 0x84a096, 0x465a54, 0x3dffb0, 0xff5fa2),
      s('Rust drip', 0x8a5d4c, 0x4a332c, 0xff6a2a, 0x35c8ff),
      s('Faded rose', 0xa8847f, 0x5b464a, 0xff5fc0, 0xffd24a),
      s('Wet slate', 0x62707d, 0x363f48, 0x4aa8ff, 0xff4f7a),
      s('Old mustard', 0xa3905a, 0x564a31, 0xffe14a, 0xff3b5c),
      s('Soot', 0x524f4c, 0x2c2a29, 0xf4f0ff, 0xff3b5c),
    ],
  },
  {
    id: 1,
    key: 'yokocho',
    name: 'Yokocho',
    blurb: 'Lantern alleys, tiled eaves, steam from every doorway',
    hues: [
      s('Cedar', 0x6b4e3b, 0x2f2521, 0xff5a36, 0xffc46b),
      s('Persimmon', 0x8c4d35, 0x382621, 0xff7a2a, 0xffe0a0),
      s('Plum', 0x5a4351, 0x2a212b, 0xff4fa8, 0xffb36b),
      s('Indigo', 0x3c4a63, 0x1f2634, 0x5a8cff, 0xffa25a),
      s('Matcha', 0x606b4c, 0x2d3329, 0xa8ff5a, 0xffc46b),
      s('Paper', 0xb7a78c, 0x4a3d33, 0xffd9a0, 0xff5a36),
      s('Lacquer', 0x6f2d29, 0x2a1918, 0xff3030, 0xffd28a),
      s('Char', 0x383432, 0x1d1a1a, 0xffe2b8, 0x4ad8ff),
    ],
  },
  {
    id: 2,
    key: 'spire',
    name: 'Spire',
    blurb: 'Black glass, knife edges, light that costs money',
    hues: [
      s('Obsidian', 0x1c2127, 0x565f69, 0x46e8ff, 0xffffff),
      s('Ivory', 0xb8bbbb, 0x747b82, 0x7ab8ff, 0xffffff),
      s('Magenta', 0x2b2130, 0x645669, 0xff3cf0, 0x5ad8ff),
      s('Gilt', 0x2b2519, 0x96794c, 0xffc24a, 0xfff2d0),
      s('Crimson', 0x2b1b1e, 0x6b5155, 0xff2a4a, 0xffd0d8),
      s('Acid', 0x1d261f, 0x57695a, 0x9dff3c, 0xe8ffd0),
      s('Violet', 0x242036, 0x5c5776, 0x8a5cff, 0x5affea),
      s('Titanium', 0x878e95, 0x4a5057, 0xffffff, 0xff7a3c),
    ],
  },
  {
    id: 3,
    key: 'foundry',
    name: 'Foundry',
    blurb: 'Pipes, tanks and flare stacks that never sleep',
    hues: [
      s('Primer', 0x86503d, 0x3b302c, 0xff7a1e, 0xffc050),
      s('Sulphur', 0xa58b40, 0x3a352b, 0xffd21e, 0xff5a1e),
      s('Bilge', 0x48625e, 0x273130, 0x3affd8, 0xff8a3a),
      s('Zinc', 0x8a9091, 0x474c4e, 0xffb45a, 0x7ad0ff),
      s('Tar', 0x3a3634, 0x1f1d1c, 0xff4a1e, 0xffb45a),
      s('Cobalt', 0x3e5875, 0x252c37, 0x4ab0ff, 0xffa03a),
      s('Safety', 0xb0623a, 0x37302c, 0xff8a1e, 0xffffff),
      s('Verdigris', 0x678a76, 0x35413b, 0x6affb0, 0xff9a4a),
    ],
  },
  {
    id: 4,
    key: 'canopy',
    name: 'Canopy',
    blurb: 'Grow-lights and glasshouses, moss on everything',
    hues: [
      s('Moss', 0x6b765f, 0x3a4232, 0x7dff6a, 0xff5ac8),
      s('Lichen', 0x9ea48b, 0x53594a, 0xc8ff5a, 0x5affd8),
      s('Lagoon', 0x5c807e, 0x304545, 0x3affe0, 0xc46aff),
      s('Fungus', 0x9f8c7a, 0x50443b, 0xff9a5a, 0x5affc0),
      s('Orchid', 0x80708a, 0x433a49, 0xd86aff, 0x7dff9a),
      s('Clay', 0x97705b, 0x4b372d, 0xffb46a, 0x7dff6a),
      s('Fern', 0x4a6350, 0x27352b, 0x4aff8a, 0xffe05a),
      s('Bone', 0xb9b5a5, 0x64625a, 0xe8ffe0, 0x7dff6a),
    ],
  },
  {
    id: 5,
    key: 'vapor',
    name: 'Vapor',
    blurb: 'Pastel deco, tube light, an eternal August evening',
    hues: [
      s('Flamingo', 0xc28c90, 0xd6c8bd, 0xff4fa0, 0x3cf0ff),
      s('Pool', 0x84adae, 0xced3ca, 0x2ae8ff, 0xff6ac0),
      s('Peach', 0xc9a386, 0xd8cab8, 0xff8a4a, 0xff4fa0),
      s('Lilac', 0x9c92b5, 0xd0cad1, 0xa06aff, 0x3cf0ff),
      s('Lemon', 0xc6b985, 0xd6d0ba, 0xffe23c, 0xff4fa0),
      s('Seafoam', 0x90b59f, 0xcad3c6, 0x4affa8, 0xff8ad0),
      s('Coral', 0xbd7969, 0xd6c6ba, 0xff4a4a, 0x4af0ff),
      s('Chalk', 0xc8c2b9, 0x9ca7ad, 0xffffff, 0xff4fa0),
    ],
  },
];

/** A room is one byte: 0 = empty, else style * 8 + hue + 1. */
export const packRoom = (style: number, hue: number): number => style * HUE_COUNT + hue + 1;
export const roomStyle = (room: number): StyleId => Math.floor((room - 1) / HUE_COUNT) as StyleId;
export const roomHue = (room: number): number => (room - 1) % HUE_COUNT;
export const roomSwatch = (room: number): Swatch => STYLES[roomStyle(room)]!.hues[roomHue(room)]!;
