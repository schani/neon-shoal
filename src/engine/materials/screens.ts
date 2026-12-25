/** LED adverts, in the order the shader draws them. */
export const SCREEN_PROGRAMMES = ['text', 'eye', 'koi', 'equaliser', 'ramen', 'polygons', 'weather', 'testcard', 'cat', 'sunset'] as const;
export type ScreenProgramme = (typeof SCREEN_PROGRAMMES)[number];

/** `seed` for Mat.screen that shows one programme; `rnd` (0..1) varies its colours and timing. */
export const screenSeed = (programme: ScreenProgramme, rnd = 0.5): number => (SCREEN_PROGRAMMES.indexOf(programme) + 0.05 + rnd * 0.9) / SCREEN_PROGRAMMES.length;
