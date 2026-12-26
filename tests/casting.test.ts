import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Avatar, Mark } from '../src/engine';
import { Rng, STYLES } from '../src/model';
import { castFor, coloursOf, outfit } from '../src/scene/life/cast';

const { avatars } = JSON.parse(readFileSync('public/assets/people/cast/bodies.json', 'utf8')) as { avatars: Avatar[] };
type RGB = readonly number[];
const light = (c: RGB): number => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
const srgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** What cloth of a colour looks like, and how colourful it is. */
const seen = (c: RGB): { value: number; colour: number } => {
  const rgb = c.map(srgb);
  return { value: Math.max(...rgb), colour: 1 - Math.min(...rgb) / Math.max(...rgb) };
};

/** Who walks the streets of a district, as the wardrobe draws them. */
const strangers = (rain: boolean, from: (typeof STYLES)[number]['id'], bodies = avatars) =>
  [...Array(1500)].map((_, k) => {
    const r = new Rng(k * 2654435 + 17);
    const seed = r.next();
    const look = castFor(bodies, 'walker', r.next(), rain, (k * 0.56984) % 1, from);
    const body = bodies[look.avatar]!;
    const colours = coloursOf(body, look, seed, null);
    const on: readonly string[] = outfit(look, rain);
    const dyed = ({ rgb, w }: { rgb: RGB; w: number }, k: 0 | 1): RGB => rgb.map((v, i) => v * (colours.finish.rgb[k] ? 1 : w > 1 ? light(body.tones[k]!) : body.tones[k]![i]!));
    const over = on.includes('raincoat') ? colours.coat.w : 0;
    return { look, body, on, colours, lower: dyed(colours.lower, 1), upper: dyed(colours.upper, 0).map((v, i) => v * (1 - over) + colours.coat.rgb[i]! * over) };
  });
type Stranger = ReturnType<typeof strangers>[number];
const share = (all: Stranger[], of: (s: Stranger) => boolean): number => all.filter(of).length / all.length;
const weathers = [['dry', false], ['rain', true]] as const;
const BARE = /^(Construction_Male_04|Female_Adult_(01|03|08|13|17)|Male_Adult_(01|06|08|09|20)|Sports_Female_02)$/;
/** Argyle, tweed, plaid, twinsets, denim. */
const DATED = /^(Business_Female_02|Construction_Male_01|Delivery_Male_01|Female_Adult_(02|09|11|14)|Male_Adult_(02|03|12|13|14))$/;

describe.each(weathers)('in the streets, %s', (_, rain) => {
  const by = STYLES.map(({ id }) => strangers(rain, id));
  const all = by.flat();

  it('most cloth is black, charcoal, navy, olive or oxblood, some in one strong colour, little of it pale', () => {
    const cloth = all.map((s) => seen(s.upper));
    const strong = cloth.filter((c) => c.colour > 0.5 && c.value > 0.45).length / cloth.length;
    expect(strong).toBeGreaterThan(0.08);
    expect(strong).toBeLessThan(0.25);
    expect(cloth.filter((c) => c.value < 0.36).length / cloth.length).toBeGreaterThan(0.6);
    expect(share(all, (s) => light(s.lower) < 0.14)).toBeGreaterThan(0.85);
  });

  it('nobody shows the clothes of another century, nor blue jeans', () => {
    expect(all.filter((s) => DATED.test(s.body.name) && !(s.on.includes('raincoat') && !s.on.includes('clearCoat')) && !s.colours.finish.rgb[0]).map((s) => s.body.name)).toEqual([]);
    expect(all.filter((s) => { const [r, , b] = s.lower; return b! > 1.5 * r! && b! > 0.1 && s.body.role !== 'builder' && s.colours.lower.w === 1 && !s.colours.finish.rgb[1]; }).length / all.length).toBeLessThan(0.02);
  });

  it('is of all ages, half women, few bent', () => {
    expect(Math.abs(share(all, (s) => s.body.sex === 'f') - 0.5)).toBeLessThan(0.06);
    expect(share(all, (s) => s.body.role === 'elder')).toBeGreaterThan(0.02);
    expect(share(all, (s) => s.body.role === 'elder')).toBeLessThan(0.15);
    expect(share(all, (s) => s.look.stoop > 0)).toBeLessThan(0.06);
  });

  it('each district has people of its own', () => {
    const [stacks, yokocho, spire, foundry, canopy, vapor] = by as [Stranger[], Stranger[], Stranger[], Stranger[], Stranger[], Stranger[]];
    const most = (of: (s: Stranger) => boolean, where: Stranger[]): void => {
      for (const other of by) if (other !== where) expect(share(where, of)).toBeGreaterThan(1.3 * share(other, of));
    };
    most((s) => s.body.role === 'suit' || s.body.role === 'guard', spire);
    most((s) => s.body.role === 'builder', foundry);
    most((s) => s.body.role === 'elder', yokocho);
    most((s) => s.on.includes('clearCoat'), vapor);
    expect(share(stacks, (s) => s.on.includes('mask'))).toBeGreaterThan(2 * share(spire, (s) => s.on.includes('mask')));
    expect(share(canopy, (s) => s.on.includes('mask'))).toBeGreaterThan(2 * share(spire, (s) => s.on.includes('mask')));
  });
});

it('in dry weather many wear a coat, few a hood', () => {
  const all = STYLES.flatMap(({ id }) => strangers(false, id));
  expect(share(all, (s) => s.on.includes('raincoat'))).toBeGreaterThan(0.15);
  expect(share(all, (s) => s.on.includes('raincoat'))).toBeLessThan(0.45);
  expect(share(all, (s) => (s.on.includes('raincoat') && s.body.hood) || s.body.role === 'hooded')).toBeLessThan(0.2);
  expect(all.filter((s) => s.on.includes('umbrella')).length).toBe(0);
});

it('in rain nearly all have something overhead, few are in a shirt, and nobody has bare arms or an umbrella over a hood', () => {
  const all = STYLES.flatMap(({ id }) => strangers(true, id));
  const coated = all.filter((s) => s.on.includes('raincoat'));
  const own = (s: Stranger): boolean => ['hooded', 'veiled', 'builder', 'guard'].includes(s.body.role);
  expect(share(all, (s) => own(s) || s.on.includes('raincoat') || s.on.includes('umbrella'))).toBeGreaterThan(0.85);
  expect(all.filter((s) => s.on.includes('raincoat') && s.body.hood && s.on.includes('umbrella')).length).toBe(0);
  // A street of hoods has no faces.
  expect(share(all, (s) => (s.on.includes('raincoat') && s.body.hood) || s.body.role === 'hooded')).toBeLessThan(0.35);
  expect(share(all, (s) => ['summer', 'teen'].includes(s.body.role) && !coated.includes(s))).toBeLessThan(0.2);
  expect(all.filter((s) => BARE.test(s.body.name) && !coated.includes(s)).length).toBe(0);
  expect(coated.filter((s) => BARE.test(s.body.name) && s.on.includes('clearCoat')).length).toBe(0);
});

it('nobody has straps over a veil, over a coat, or over a hood that lies on the shoulders', () => {
  const all = weathers.flatMap(([, rain]) => strangers(rain, 0));
  const wrapped = all.filter((s) => s.body.role === 'veiled' || s.body.name === 'Male_Adult_04' || s.on.includes('raincoat'));
  expect(new Set(wrapped.map((s) => s.body.name)).size).toBeGreaterThan(1);
  expect(wrapped.filter((s) => ['straps', 'sling'].some((p) => s.on.includes(p))).length).toBe(0);
});

/** Seen from afar, or lit; and smaller things. */
const BOLD = ['visor', 'monocle', 'nightvision', 'respirator', 'rebreather', 'headset', 'phones', 'collar', 'band', 'armL', 'armR', 'legL', 'legR', 'goggles', 'spine', 'frame', 'lightbar', 'beam', 'clearCoat', 'raincoat'];
const SMALL = ['mask', 'wrist', 'slab'];
const LIMBS = ['armL', 'armR', 'legL', 'legR'];

it.each(weathers)('everybody has two things of their time on them, one of them seen from afar or lit, and few are rebuilt, %s', (_, rain) => {
  const fits = Object.fromEntries([...BOLD, 'mask', 'wrist', 'glasses'].filter((p) => !['raincoat', 'phones'].includes(p)).map((p) => [p, [[0, 1, 0]]]));
  const bodies = avatars.map((a) => ({ ...a, wear: { ...fits, ...a.wear } }));
  const all = STYLES.flatMap(({ id }) => strangers(rain, id, bodies));
  const flair = (s: Stranger): number => +!!s.colours.marks.rgb[0] + +!!s.colours.marks.rgb[1] + +!!s.colours.tips.w;
  const things = all.map((s) => ({ bold: BOLD.filter((p) => s.on.includes(p)).length, more: SMALL.filter((p) => s.on.includes(p)).length + flair(s) }));
  expect(things.filter((t) => !t.bold).length / all.length).toBeLessThan(0.02);
  expect(things.filter((t) => t.bold + t.more < 2).length / all.length).toBeLessThan(0.03);
  const rebuilt = share(all, (s) => LIMBS.filter((p) => s.on.includes(p)).length > 1 || s.on.includes('frame'));
  expect(rebuilt).toBeGreaterThan(0.04);
  expect(rebuilt).toBeLessThan(1 / 8);
  expect(share(all, (s) => s.colours.marks.rgb[0] === Mark.shell)).toBeLessThan(0.02);
});
