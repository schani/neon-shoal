/** 1 in a hamlet, where everybody leaves a light on, falling to 0 in a city, where most windows are dark. */
export const homely = (rooms: number): number => {
  const t = Math.max(0, Math.min(1, (rooms - 10) / 190));
  return 1 - t * t * (3 - 2 * t);
};
