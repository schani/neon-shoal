import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { Avatar, Piece } from '../src/engine';
import { Rng } from '../src/model';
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
  // Enough of it is pale to be seen at night, though most coats are dark.
  expect(cloth.filter((c) => c.value > 0.55).length / cloth.length).toBeGreaterThan(rain ? 0.15 : 0.25);
});

/** Who walks the streets, as the wardrobe draws them. */
const strangers = (rain: boolean) =>
  [...Array(4000)].map((_, k) => {
    const r = new Rng(k * 2654435 + 17);
    const seed = r.next();
    const look = castFor(avatars, 'walker', r.next(), rain, (k * 0.56984) % 1);
    const body = avatars[look.avatar]!;
    const { lower: { rgb, w } } = coloursOf(body, look, seed, null);
    const light = (c: readonly number[]): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
    return { look, body, on: outfit(look, rain), lower: light(rgb.map((v, i) => v * (w > 1 ? light(body.tones[1]!) : body.tones[1]![i]!))) };
  });
const BARE = /^(Construction_Male_04|Female_Adult_(01|03|08|13|17)|Male_Adult_(01|06|08|09|20)|Sports_Female_02)$/;

it.each([['dry', false], ['rain', true]] as const)('the street is of all ages, half women, few bent or in loud patterns, and in dark trousers, %s', (_, rain) => {
  const all = strangers(rain);
  const share = (of: (s: (typeof all)[number]) => boolean): number => all.filter(of).length / all.length;
  expect(Math.abs(share((s) => s.body.sex === 'f') - 0.5)).toBeLessThan(0.06);
  expect(share((s) => s.body.role === 'elder')).toBeGreaterThan(0.03);
  expect(share((s) => s.body.role === 'elder')).toBeLessThan(0.15);
  expect(share((s) => s.look.stoop > 0)).toBeLessThan(0.06);
  expect(share((s) => s.body.name === 'Male_Adult_13')).toBeLessThan(1 / 60);
  expect(share((s) => s.lower < 0.14)).toBeGreaterThan(0.75);
  expect(share((s) => s.lower > 0.25)).toBeLessThan(0.1);
});

it('in rain nearly all have something overhead, few are in a shirt, and nobody has bare arms or an umbrella over a hood', () => {
  const all = strangers(true);
  const coated = all.filter((s) => s.on.includes('raincoat'));
  const own = (s: (typeof all)[number]): boolean => ['hooded', 'veiled'].includes(s.body.role);
  expect(all.filter((s) => own(s) || s.on.includes('raincoat') || s.on.includes('umbrella')).length / all.length).toBeGreaterThan(0.85);
  expect(all.filter((s) => s.on.includes('raincoat') && s.body.hood && s.on.includes('umbrella')).length).toBe(0);
  // A street of hoods has no faces.
  expect(all.filter((s) => (s.on.includes('raincoat') && s.body.hood) || s.body.role === 'hooded').length / all.length).toBeLessThan(0.35);
  expect(all.filter((s) => ['summer', 'teen'].includes(s.body.role) && !coated.includes(s)).length / all.length).toBeLessThan(0.2);
  expect(all.filter((s) => BARE.test(s.body.name) && !coated.includes(s)).length).toBe(0);
  expect(coated.filter((s) => BARE.test(s.body.name) && s.on.includes('clearCoat')).length).toBe(0);
});

it('nobody has straps over a veil, or over a hood that lies on the shoulders', () => {
  const wrapped = [...strangers(true), ...strangers(false)].filter((s) => s.body.role === 'veiled' || s.body.name === 'Male_Adult_04');
  expect(new Set(wrapped.map((s) => s.body.name)).size).toBeGreaterThan(1);
  expect(wrapped.filter((s) => ['straps', 'sling'].some((p) => (s.on as readonly string[]).includes(p))).length).toBe(0);
});
