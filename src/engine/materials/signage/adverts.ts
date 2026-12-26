import { Color, MathUtils } from 'three/webgpu';

/** still: slow zoom. ripple: seen through moving water. cloth: blown silk. pulse: swims. water: two layers of light. */
export const MOVES = ['still', 'ripple', 'cloth', 'pulse', 'water'] as const;

/** One advert: its photographs, which nobody else shows, how they move, the colour of its light, and where its subject is if not in the middle: shares of the picture to the right and up. */
export const ADVERTS = [
  { id: 'jellyfish', shots: ['jelly'], move: 'pulse', light: 0x86aed0, aim: [0.12, 0] },
  { id: 'koi', shots: ['koi'], move: 'ripple', light: 0xf0904a },
  { id: 'water', shots: ['caustics'], move: 'water', light: 0x2f66ff },
  { id: 'silk', shots: ['silk'], move: 'cloth', light: 0xff3a5c },
  { id: 'peony', shots: ['peony'], move: 'still', light: 0xffa6b8 },
  { id: 'orchid', shots: ['orchid'], move: 'still', light: 0xd888f0 },
  { id: 'noodles', shots: ['noodles', 'udon'], move: 'still', light: 0xffb878, aim: [-0.08, -0.05] },
  { id: 'sushi', shots: ['sushi'], move: 'still', light: 0xffc6a0, aim: [0, -0.15] },
  { id: 'whisky', shots: ['whisky'], move: 'still', light: 0xffa04a, aim: [-0.05, -0.05] },
  { id: 'cocktail', shots: ['margaritas'], move: 'still', light: 0xffd27a },
  { id: 'coffee', shots: ['foam'], move: 'still', light: 0xe0a878, aim: [0.05, -0.05] },
  { id: 'profile', shots: ['profile'], move: 'still', light: 0xff7048, aim: [0.12, 0] },
  { id: 'gaze', shots: ['cateye'], move: 'still', light: 0xa0d0b8, aim: [0.3, -0.08] },
  { id: 'southsea', shots: ['strand'], move: 'still', light: 0xa8a8b8 },
  { id: 'grill', shots: ['grill'], move: 'still', light: 0xff7a38, aim: [0.1, 0] },
  { id: 'ticker', shots: ['silk'], move: 'still', light: 0xff4468 },
  { id: 'rouge', shots: ['jellyred'], move: 'pulse', light: 0xff6a5c, aim: [0.08, 0.1] },
  { id: 'silkroad', shots: ['sari'], move: 'cloth', light: 0x4878e0 },
  { id: 'gin', shots: ['gin'], move: 'still', light: 0x9adce8, aim: [-0.05, 0.15] },
  { id: 'cask', shots: ['pour'], move: 'still', light: 0xff9440, aim: [0, -0.1] },
  { id: 'tiger', shots: ['dumplings'], move: 'still', light: 0xffc08a },
  { id: 'spa', shots: ['peonywhite'], move: 'still', light: 0xffd8d0 },
  { id: 'milk', shots: ['clouds'], move: 'still', light: 0xa0b8f0 },
  { id: 'mirror', shots: ['jellypair'], move: 'pulse', light: 0xd0dcf0 },
  { id: 'stout', shots: ['stout'], move: 'still', light: 0xc88858, aim: [-0.17, 0] },
  { id: 'cheers', shots: ['cheers'], move: 'still', light: 0xffa850 },
  { id: 'maglev', shots: ['speed'], move: 'still', light: 0xe0d048 },
  { id: 'toll', shots: ['trails'], move: 'still', light: 0xf0a090, aim: [-0.1, -0.05] },
  { id: 'insurance', shots: ['cat'], move: 'still', light: 0xf09040 },
  { id: 'catcafe', shots: ['blackcat'], move: 'still', light: 0x6890a0, aim: [-0.1, -0.03] },
  { id: 'eterna', shots: ['rose'], move: 'still', light: 0xff9478 },
  { id: 'jewels', shots: ['diamond'], move: 'still', light: 0xf08890 },
  { id: 'silence', shots: ['headphones'], move: 'still', light: 0xb8c0c8 },
  { id: 'softice', shots: ['cone'], move: 'still', light: 0xffd880, aim: [-0.14, 0.05] },
  { id: 'berries', shots: ['popsicle'], move: 'still', light: 0xc878c0 },
  { id: 'solaris', shots: ['dance'], move: 'still', light: 0xff5818 },
  { id: 'mikan', shots: ['oranges'], move: 'still', light: 0xffb020 },
  { id: 'spring', shots: ['tulips'], move: 'still', light: 0xe09040, aim: [-0.08, 0] },
  { id: 'nuit', shots: ['flacon'], move: 'still', light: 0x9040f0, aim: [-0.13, -0.05] },
  { id: 'nocturne', shots: ['piano'], move: 'still', light: 0x90a890 },
  { id: 'roofrun', shots: ['jump'], move: 'still', light: 0xb0a0a0, aim: [0, -0.08] },
  { id: 'mint', shots: ['tea'], move: 'still', light: 0xd0b880, aim: [0.1, 0.08] },
  { id: 'teahouse', shots: ['teapot'], move: 'still', light: 0x5878c0 },
  { id: 'hours', shots: ['pocketwatch'], move: 'still', light: 0x58b0a8, aim: [-0.05, -0.1] },
  { id: 'stars', shots: ['stars'], move: 'still', light: 0x9098b8 },
  { id: 'islands', shots: ['cove'], move: 'still', light: 0xa0c8f0 },
  { id: 'air', shots: ['alps'], move: 'still', light: 0xc0d8f8 },
  { id: 'ferry', shots: ['sunset'], move: 'still', light: 0xffc080 },
] as const satisfies readonly { id: string; shots: readonly [string, string?]; move: (typeof MOVES)[number]; light: number; aim?: readonly [number, number] }[];

/** Photographs, one texture layer each, in the order of tools/assets/windows/adverts.mjs. */
export const SHOTS: readonly string[] = [...new Set(ADVERTS.flatMap((a): readonly string[] => a.shots))];

export type ScreenProgramme = (typeof ADVERTS)[number]['id'];
export const SCREEN_PROGRAMMES: readonly ScreenProgramme[] = ADVERTS.map((a) => a.id);

/** `seed` for Mat.screen that shows one programme; `rnd` (0..1) varies its timing. It survives rounding to a byte. */
export const screenSeed = (programme: ScreenProgramme, rnd = 0.5): number => (SCREEN_PROGRAMMES.indexOf(programme) + 0.12 + rnd * 0.76) / SCREEN_PROGRAMMES.length;

/** What a screen keeps of its brightness after dark: small and large ones, by their shorter side in metres. */
export const SCREEN_NIGHT = [0.85, 0.16] as const;
export const SCREEN_SIZES = [1.2, 2.6] as const;
/** What a large one keeps when it is seen from afar, where it is small again, and between how many metres it changes. */
export const SCREEN_FAR = 0.48;
export const SCREEN_REACH = [60, 140] as const;

/** Colour of the light that a programme sheds after dark on a screen of `least` metres on its shorter side, sRGB. */
export const screenLight = (programme: ScreenProgramme, least: number): number =>
  tone.setHex(ADVERTS[SCREEN_PROGRAMMES.indexOf(programme)]!.light).multiplyScalar(MathUtils.lerp(...SCREEN_NIGHT, MathUtils.smoothstep(least, ...SCREEN_SIZES))).getHex();

const tone = new Color();

export const ADVERT_SIZE = 512;
/** Lettering, two adverts to a layer. */
export const LETTERING_LAYER = SHOTS.length;
/** Eight running lines, 512 × 64 texels each. */
export const TICKER_LAYER = LETTERING_LAYER + Math.ceil(ADVERTS.length / 2);
export const ADVERT_LAYERS = TICKER_LAYER + 1;
