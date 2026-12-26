/** Written by tools/assets/steam/pack.py: what the volume of a plume of size 1 looks like, in metres and seconds. */
export const TALL = 3.0;
/** Radius at the foot, and how much wider it gets per metre. */
export const FOOT = 0.7751;
export const FLARE = 0.1220;
/** Air gets to a height in a · height ^ b. */
export const AGE = [1.2990, 0.7348] as const;
/** Pictures in the loop and how many a second, cells across and up; cells lie closer at the foot by this power. */
export const FRAMES = 40;
export const RATE = 8;
export const SIDE = 40;
export const HIGH = 96;
export const GAMMA = 0.75;
