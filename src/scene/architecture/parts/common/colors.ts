/** Blend two sRGB hex colours. */
export function mixColor(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

/** Lighter (t > 0) or darker (t < 0) version of a colour. */
export const shade = (c: number, t: number): number => mixColor(c, t > 0 ? 0xffffff : 0, Math.abs(t));
