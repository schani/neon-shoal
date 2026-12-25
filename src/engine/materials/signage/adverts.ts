/** Photographs shown on LED walls, one texture layer each; drawn by tools/assets/windows/adverts.mjs. */
export const SHOTS = [
  'jelly', 'jellypair', 'jellyred', 'koi', 'caustics', 'silk', 'sari', 'peony', 'peonywhite', 'orchid', 'noodles', 'udon',
  'sushi', 'whisky', 'pour', 'margaritas', 'gin', 'latte', 'coffee', 'dumplings', 'grill', 'profile', 'gaze', 'smoke',
] as const;
export type Shot = (typeof SHOTS)[number];

/** still: slow zoom. ripple: seen through moving water. cloth: blown silk. pulse: swims. water: two layers of light. */
export const MOVES = ['still', 'ripple', 'cloth', 'pulse', 'water'] as const;

/** One advert: a first and a second shot, how they move, and its lettering (two to a layer, after the shots). */
export const ADVERTS = [
  { id: 'jellyfish', shots: ['jelly', 'jellyred'], move: 'pulse' },
  { id: 'koi', shots: ['koi', 'koi'], move: 'ripple' },
  { id: 'water', shots: ['caustics', 'caustics'], move: 'water' },
  { id: 'silk', shots: ['silk', 'sari'], move: 'cloth' },
  { id: 'peony', shots: ['peony', 'peonywhite'], move: 'still' },
  { id: 'orchid', shots: ['orchid', 'gaze'], move: 'still' },
  { id: 'noodles', shots: ['noodles', 'udon'], move: 'still' },
  { id: 'sushi', shots: ['sushi', 'dumplings'], move: 'still' },
  { id: 'whisky', shots: ['whisky', 'pour'], move: 'still' },
  { id: 'cocktail', shots: ['margaritas', 'gin'], move: 'still' },
  { id: 'coffee', shots: ['latte', 'coffee'], move: 'still' },
  { id: 'profile', shots: ['profile', 'jellypair'], move: 'still' },
  { id: 'gaze', shots: ['gaze', 'caustics'], move: 'still' },
  { id: 'smoke', shots: ['smoke', 'pour'], move: 'still' },
  { id: 'grill', shots: ['grill', 'udon'], move: 'still' },
  { id: 'ticker', shots: ['silk', 'silk'], move: 'still' },
] as const satisfies readonly { id: string; shots: readonly [Shot, Shot]; move: (typeof MOVES)[number] }[];

export type ScreenProgramme = (typeof ADVERTS)[number]['id'];
export const SCREEN_PROGRAMMES: readonly ScreenProgramme[] = ADVERTS.map((a) => a.id);

/** `seed` for Mat.screen that shows one programme; `rnd` (0..1) varies its timing. */
export const screenSeed = (programme: ScreenProgramme, rnd = 0.5): number => (SCREEN_PROGRAMMES.indexOf(programme) + 0.05 + rnd * 0.9) / SCREEN_PROGRAMMES.length;

export const ADVERT_SIZE = 1024;
export const LETTERING_LAYER = SHOTS.length;
/** Eight running lines, 1024 × 128 texels each. */
export const TICKER_LAYER = LETTERING_LAYER + Math.ceil(ADVERTS.length / 2);
export const ADVERT_LAYERS = TICKER_LAYER + 1;
