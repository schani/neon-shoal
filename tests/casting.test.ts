import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Avatar, Piece } from '../src/engine';
import { castFor, coloursOf, homesOf, type Look, outfit } from '../src/scene/life/cast';

const { avatars } = JSON.parse(readFileSync('public/assets/people/cast/bodies.json', 'utf8')) as { avatars: Avatar[] };

it('sends guards to the towers alone, builders to the furnaces, and suits everywhere but not without the towers', () => {
  const [towers, furnaces] = [2, 3];
  const homes = (role: string): number[] => Array.from({ length: 50 }, (_, k) => homesOf(avatars.find((a) => a.role === role)!, { wears: [] as readonly Piece[] } as Look, false, k / 50));
  expect(homes('guard').every((h) => h === 1 << towers)).toBe(true);
  expect(homes('builder').every((h) => h === 1 << furnaces)).toBe(true);
  expect(homes('suit').every((h) => (h >> towers) & 1)).toBe(true);
  expect(homes('casual').every((h) => h & 1)).toBe(true);
});

it.each([['dry', false], ['rain', true]] as const)('people wear worn cloth, %s: little of it colourful, and that not bright', (_, rain) => {
  const srgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
  const cloth = [...Array(3000)].flatMap((_, i) => {
    const look = castFor(avatars, 'walker', (i * 0.754877) % 1, rain, (i * 0.56984) % 1);
    const { tones } = avatars[look.avatar]!;
    const c = coloursOf(avatars[look.avatar]!, look, (i * 0.618034) % 1, null);
    const [from, grey] = [tones[0]!, tones[0]![0] * 0.2126 + tones[0]![1] * 0.7152 + tones[0]![2] * 0.0722];
    const over = outfit(look, rain).includes('raincoat') ? c.coat.w : 0;
    const rgb = c.upper.rgb.map((v, k) => v * (c.upper.w > 1 ? grey : from[k]!) * (1 - over) + c.coat.rgb[k]! * over).map(srgb);
    const value = Math.max(...rgb);
    return [{ value, colour: 1 - Math.min(...rgb) / value }];
  });
  const bright = cloth.filter((c) => c.colour > 0.5 && c.value > 0.35);
  expect(bright.length / cloth.length).toBeLessThan(1 / 12);
  for (const { value, colour } of bright) {
    expect(colour).toBeLessThan(0.62);
    expect(value).toBeLessThan(0.76);
  }
  // Enough of it is pale to be seen at night.
  expect(cloth.filter((c) => c.value > 0.55).length / cloth.length).toBeGreaterThan(0.25);
});
