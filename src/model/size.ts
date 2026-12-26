/** 1 in a hamlet, where everybody leaves a light on, falling to 0 in a city, where most windows are dark. */
export const homely = (rooms: number): number => {
  const t = Math.max(0, Math.min(1, (rooms - 10) / 190));
  return 1 - t * t * (3 - 2 * t);
};

/** 1 where a few houses stand, 0 for a bare platform and for a city. */
export const hamlet = (rooms: number): number => homely(rooms) * Math.max(0, Math.min(1, (rooms - 4) / 6));
