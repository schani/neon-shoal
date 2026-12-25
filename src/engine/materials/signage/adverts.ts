/** Photographs shown on LED walls, one texture layer each; drawn by tools/assets/windows/adverts.mjs. */
export const SHOTS = [
  'jelly', 'jellypair', 'jellyred', 'koi', 'caustics', 'silk', 'sari', 'peony', 'peonywhite', 'orchid', 'noodles', 'udon',
  'sushi', 'whisky', 'pour', 'margaritas', 'gin', 'latte', 'coffee', 'dumplings', 'grill', 'profile', 'gaze', 'smoke',
] as const;
export type Shot = (typeof SHOTS)[number];

/** still: slow zoom. ripple: seen through moving water. cloth: blown silk. pulse: swims. water: two layers of light. */
export const MOVES = ['still', 'ripple', 'cloth', 'pulse', 'water'] as const;

/** One advert: a first and a second shot, how they move, the colour of its light, and its lettering (two to a layer, after the shots). */
export const ADVERTS = [
  { id: 'jellyfish', shots: ['jelly', 'jellyred'], move: 'pulse', light: 0x86aed0 },
  { id: 'koi', shots: ['koi', 'koi'], move: 'ripple', light: 0xf0904a },
  { id: 'water', shots: ['caustics', 'caustics'], move: 'water', light: 0x2f66ff },
  { id: 'silk', shots: ['silk', 'sari'], move: 'cloth', light: 0xff3a5c },
  { id: 'peony', shots: ['peony', 'peonywhite'], move: 'still', light: 0xffa6b8 },
  { id: 'orchid', shots: ['orchid', 'gaze'], move: 'still', light: 0xd888f0 },
  { id: 'noodles', shots: ['noodles', 'udon'], move: 'still', light: 0xffb878 },
  { id: 'sushi', shots: ['sushi', 'dumplings'], move: 'still', light: 0xffc6a0 },
  { id: 'whisky', shots: ['whisky', 'pour'], move: 'still', light: 0xffa04a },
  { id: 'cocktail', shots: ['margaritas', 'gin'], move: 'still', light: 0xffd27a },
  { id: 'coffee', shots: ['latte', 'coffee'], move: 'still', light: 0xe0a878 },
  { id: 'profile', shots: ['profile', 'jellypair'], move: 'still', light: 0xff7048 },
  { id: 'gaze', shots: ['gaze', 'caustics'], move: 'still', light: 0x68bcff },
  { id: 'smoke', shots: ['smoke', 'pour'], move: 'still', light: 0xffa868 },
  { id: 'grill', shots: ['grill', 'udon'], move: 'still', light: 0xff7a38 },
  { id: 'ticker', shots: ['silk', 'silk'], move: 'still', light: 0xff4468 },
  { id: 'rouge', shots: ['jellyred', 'jellypair'], move: 'pulse', light: 0xff6a5c },
  { id: 'silkroad', shots: ['sari', 'silk'], move: 'cloth', light: 0xff8a4a },
  { id: 'gin', shots: ['gin', 'margaritas'], move: 'still', light: 0x9adce8 },
  { id: 'cask', shots: ['pour', 'whisky'], move: 'still', light: 0xff9440 },
  { id: 'tiger', shots: ['dumplings', 'grill'], move: 'still', light: 0xffc08a },
  { id: 'spa', shots: ['peonywhite', 'orchid'], move: 'still', light: 0xffd8d0 },
  { id: 'milk', shots: ['latte', 'smoke'], move: 'still', light: 0xf0c8a0 },
  { id: 'mirror', shots: ['profile', 'gaze'], move: 'still', light: 0xff8a68 },
] as const satisfies readonly { id: string; shots: readonly [Shot, Shot]; move: (typeof MOVES)[number]; light: number }[];

export type ScreenProgramme = (typeof ADVERTS)[number]['id'];
export const SCREEN_PROGRAMMES: readonly ScreenProgramme[] = ADVERTS.map((a) => a.id);

/** `seed` for Mat.screen that shows one programme; `rnd` (0..1) varies its timing. */
export const screenSeed = (programme: ScreenProgramme, rnd = 0.5): number => (SCREEN_PROGRAMMES.indexOf(programme) + 0.05 + rnd * 0.9) / SCREEN_PROGRAMMES.length;

/** Colour of the light a programme sheds, sRGB. */
export const screenLight = (programme: ScreenProgramme): number => ADVERTS[SCREEN_PROGRAMMES.indexOf(programme)]!.light;

/** What films are shown for, without the running lines. */
const FILMS = SCREEN_PROGRAMMES.filter((p) => p !== 'ticker');
/** Film for a wall at (x, z), metres. Walls close to each other show different ones. */
export const filmAt = (x: number, z: number): ScreenProgramme => {
  const t = Math.floor(x / 14) * 0.7548776662466927 + Math.floor(z / 14) * 0.5698402909980532;
  return FILMS[Math.floor((t - Math.floor(t)) * FILMS.length)]!;
};

export const ADVERT_SIZE = 1024;
export const LETTERING_LAYER = SHOTS.length;
/** Eight running lines, 1024 × 128 texels each. */
export const TICKER_LAYER = LETTERING_LAYER + Math.ceil(ADVERTS.length / 2);
export const ADVERT_LAYERS = TICKER_LAYER + 1;
