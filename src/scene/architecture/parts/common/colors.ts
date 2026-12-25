/** Blend two sRGB hex colours. */
export function mixColor(a: number, b: number, t: number): number {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
}

/** Lighter (t > 0) or darker (t < 0) version of a colour. */
export const shade = (c: number, t: number): number => mixColor(c, t > 0 ? 0xffffff : 0, Math.abs(t));

/** The same colour stronger (k > 1) or paler (k < 1), its brightness kept. */
export function vivid(c: number, k: number): number {
  const grey = 0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255);
  const ch = (s: number) => Math.round(Math.min(255, Math.max(0, grey + (((c >> s) & 255) - grey) * k))) << s;
  return ch(16) | ch(8) | ch(0);
}

/** What scooters and bicycles are lacquered in: cream, red, green, blue. */
export const LACQUERS = [0xd6cbb0, 0x8c2c24, 0x2f5a48, 0x2f4866] as const;
