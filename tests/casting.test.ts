import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Avatar, CAST, type Clip, type Crowd, G, Hold, type Piece, type View } from '../src/engine';
import { Walkers } from '../src/engine/actors/people/walkers';
import { createGrid, DECK_Y, demoTown, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { castFor, coloursOf, homesOf, type Look, outfit } from '../src/scene/life/cast';
import { akin } from '../src/scene/life/lookalikes';
import { Pavement } from '../src/scene/life/pavement';
import { Sight } from '../src/scene/life/sight';
import { Throng } from '../src/scene/life/throng';
import { Wardrobe } from '../src/scene/life/wardrobe';
import { World } from '../src/scene/life/world';

/** Eye, heading: one street in each of the six districts. */
const VIEWS: Record<string, readonly [number, number, number]> = {
  stacks: [-50.6, -6.7, -2.214], yokocho: [7.4, -48.2, -2.214], spire: [49, -17, 2.498],
  foundry: [29, 53, 0.928], canopy: [-12.2, 64.6, 5.64], vapor: [-33.4, 6.2, 2.498],
};
/** How far one can tell people apart. */
const FAR = 40;
/** And their outlines. */
const OUTLINES = 30;
const PEOPLE = 3300;

const { avatars } = JSON.parse(readFileSync('public/assets/people/crowd.json', 'utf8')) as { avatars: Avatar[] };
const { clips } = JSON.parse(readFileSync('public/assets/people/acts.json', 'utf8')) as { clips: Clip[] };

/** The crowd as drawn, on paper. */
function city(rain: number) {
  G.rain.value = rain;
  const grid = createGrid();
  const town = new Town(grid);
  town.load(demoTown(grid, 'metropolis'));
  const world = new World(town, new Ground(town, () => false));
  world.rebuild([], undefined);
  const street = new Pavement(world, []);
  for (const _ of street.furnish(world));
  const sight = new Sight(town);
  sight.survey();
  sight.rebuild(street);
  const walkers = new Walkers();
  const on = new Map<number, readonly Piece[]>();
  const colours = new Map<number, string>();
  const crowd = { avatars, known: avatars.length, clips, walkers, wear: (i: number, _: number, pieces: readonly Piece[]) => on.set(i, pieces), paint: (i: number, part: number, rgb: readonly number[]) => part === 0 && colours.set(i, rgb.join()) };
  const wardrobe = new Wardrobe(crowd as unknown as Crowd);
  // Time goes by with every look, however busy the machine is.
  let ticks = 0;
  const throng = (wardrobe.throng = new Throng(walkers, sight, wardrobe, 1, () => (ticks += 0.004)));
  throng.rebuild(world, street, PEOPLE, true);
  let time = 0;
  const run = (seconds: number, [x, z, yaw]: readonly [number, number, number], falls = rain): void => {
    G.rain.value = falls;
    const eye = { x, y: DECK_Y + 1.7, z };
    const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const view = { sees: (px: number, _: number, pz: number, r: number) => (px - x) * dx + (pz - z) * dz > -r } as unknown as View;
    for (const end = time + seconds; time < end; time += 1 / 30) {
      sight.update(eye as never);
      throng.update(1 / 30, time, eye, { ...eye, y: DECK_Y, dx, dz }, view, PEOPLE, rain, { count: 0, x: new Float32Array(1), z: new Float32Array(1) });
      wardrobe.update(eye, 1 / 30);
    }
  };
  /** Who is before the camera. */
  const seen = ([x, z, yaw]: readonly [number, number, number]): number[] =>
    [...walkers.seen.keys()].filter((i) => {
      const [ox, oz] = [walkers.x[i]! - x, walkers.z[i]! - z];
      const along = -ox * Math.sin(yaw) - oz * Math.cos(yaw);
      return walkers.seen[i] === 2 && Math.hypot(ox, oz) < FAR && along > 0.6 * Math.hypot(ox, oz);
    });
  return { walkers, throng, on, colours, run, seen };
}

describe.each([['dry', 0], ['rain', 1]] as const)('people in the streets, %s', (_, rain) => {
  const c = city(rain);
  const { walkers: w, throng, on } = c;
  const views = Object.entries(VIEWS);

  it.each(views)('%s: nobody meets their double, and few are dressed alike', (_, at) => {
    c.run(12, at);
    const { face, shape, body, tone, mark, bag } = throng.alike;
    // Who passes is chance: judged by the middle one of five moments.
    const moments = Array.from({ length: 5 }, (_, k) => {
      if (k) c.run(2, at);
      const who = c.seen(at);
      expect(who.length).toBeGreaterThan(25);
      expect(who.filter((i) => who.some((j) => j > i && face[i] === face[j])).length).toBe(0);
      const away = (i: number): number => Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]);
      const near = who.filter((i) => away(i) < OUTLINES);
      const alike = near.map((i) => near.filter((j) => shape[j] === shape[i]).length);
      const twins = who.filter((i) => who.some((j) => j !== i && body[i] === body[j] && akin(tone[i]!, tone[j]!) && Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!) < 3));
      return {
        most: Math.max(...alike),
        thirds: alike.filter((n) => n > 2).length / near.length,
        twins: twins.length / who.length,
        marks: who.filter((i) => mark[i] && who.some((j) => j > i && mark[j] === mark[i])).length,
        bags: who.filter((i) => bag[i] && who.some((j) => j > i && bag[j] === bag[i] && Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!) < 40)).length,
        same: near.toSorted((i, j) => away(i) - away(j)).slice(0, 12).map((i) => w.gaits[i]!.avatar).filter((a, k, all) => all.indexOf(a) < k).length,
        trades: who.filter((i) => ['chef', 'builder', 'guard'].includes(avatars[w.gaits[i]!.avatar]!.role)).length,
      };
    });
    const middle = (k: keyof (typeof moments)[number]): number => moments.map((m) => m[k]).sort((a, b) => a - b)[2]!;
    // A third may slip in, seldom.
    expect(middle('most')).toBeLessThanOrEqual(4);
    expect(middle('thirds')).toBeLessThan(0.15);
    // One body in much the same colours does not stand next to itself.
    expect(middle('twins')).toBeLessThan(0.12);
    // What catches the eye is there once, now and then twice.
    expect(middle('marks')).toBeLessThanOrEqual(4);
    // Bags of one kind and colour meet only when their owners walk that way.
    expect(middle('bags')).toBeLessThanOrEqual(3);
    // Of the twelve nearest hardly two wear one and the same.
    expect(middle('same')).toBeLessThanOrEqual(2);
    // Trades are rare.
    expect(middle('trades')).toBeLessThanOrEqual(3);
  });

  it.each(views)('%s: most walk, and whoever stands has something to do', (_, at) => {
    c.run(5, at);
    const who = c.seen(at);
    expect(who.filter((i) => w.still[i]! > 0.5).length / who.length).toBeLessThan(0.45);
    const idle = who.filter((i) => w.still[i]! > 0.9 && w.gaits[i]!.resting.right === Hold.free && w.gaits[i]!.resting.left === Hold.free);
    expect(idle.length / who.length).toBeLessThan(0.06);
    // Whoever stands near another stands differently.
    const stands = who.filter((i) => w.still[i]! > 0.9);
    const arms = (i: number): string => `${w.gaits[i]!.resting.right} ${w.gaits[i]!.resting.left}`;
    const echoes = stands.filter((i) => stands.some((j) => j !== i && arms(i) === arms(j) && Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!) < 6));
    expect(echoes.length).toBeLessThanOrEqual(Math.max(4, stands.length * 0.4));
  });

  it('sends guards and most suits to the towers, and builders to the furnaces', () => {
    const [towers, furnaces] = [2, 3];
    const crowd = (name: string): number[] => {
      const [x, z] = VIEWS[name]!;
      c.run(10, VIEWS[name]!);
      return [...w.seen.keys()].filter((i) => throng.present(i) && Math.hypot(w.x[i]! - x, w.z[i]! - z) < 50);
    };
    const share = (who: number[], roles: string[]): number => who.filter((i) => roles.includes(avatars[w.gaits[i]!.avatar]!.role)).length / who.length;
    const homes = (role: string): number[] => Array.from({ length: 50 }, (_, k) => homesOf(avatars.find((a) => a.role === role)!, { wears: [] as readonly Piece[] } as Look, false, k / 50));
    expect(homes('guard').every((h) => h === 1 << towers)).toBe(true);
    expect(homes('builder').every((h) => h === 1 << furnaces)).toBe(true);
    expect(homes('suit').every((h) => (h >> towers) & 1)).toBe(true);
    expect(homes('casual').every((h) => h & 1)).toBe(true);
    expect(share(crowd('spire'), ['suit', 'guard'])).toBeGreaterThan(share(crowd('foundry'), ['suit', 'guard']));
  });

  it.each(views)('%s: leaves the camera room', (_, at) => {
    const close = [...Array(9)].map(() => {
      c.run(3, at);
      const near = c.seen(at).map((i) => Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]));
      expect(Math.min(...near)).toBeGreaterThan(1.3);
      expect(near.filter((d) => d < 2).length).toBeLessThanOrEqual(1);
      return near.filter((d) => d < 3.5).length;
    });
    expect(close.sort((a, b) => a - b)[4]).toBeLessThanOrEqual(3);
  });

  it('looks up, down and about', () => {
    const who = [...w.seen.keys()].filter((i) => w.seen[i] === 2);
    const share = (is: (i: number) => boolean): number => who.filter(is).length / who.length;
    expect(share((i) => w.nod[i]! > 0.08)).toBeGreaterThan(0.06);
    expect(share((i) => w.nod[i]! < -0.12)).toBeGreaterThan(0.16);
    expect(share((i) => Math.abs(w.glance[i]!) > 0.35)).toBeGreaterThan(0.15);
  });

  it.runIf(rain)('holds an umbrella in one hand and little in the other, and few hide under a newspaper', () => {
    const who = [...w.seen.keys()].filter((i) => throng.present(i));
    for (const i of who.filter((i) => w.open[i])) for (const { right, left } of [w.gaits[i]!.moving, w.gaits[i]!.resting]) {
      expect(left).toBe(Hold.umbrella);
      expect([Hold.crossed, Hold.page, Hold.camera, Hold.rail, Hold.load, Hold.broom, Hold.sticks, Hold.behind]).not.toContain(right);
    }
    expect(who.filter((i) => on.get(CAST + i)?.includes('cover')).length / who.length).toBeLessThan(1 / 40);
    expect(new Set(who.filter((i) => w.open[i]).map((i) => w.gaits[i]!.resting.right)).size).toBeGreaterThan(3);
  });

  it.runIf(rain)('wears something over the shirt', () => {
    const who = [...w.seen.keys()].filter((i) => throng.present(i));
    const thin = who.filter((i) => ['summer', 'teen'].includes(avatars[w.gaits[i]!.avatar]!.role) && !on.get(CAST + i)?.includes('raincoat'));
    expect(thin.length / who.length).toBeLessThan(0.2);
  });

  it.runIf(!rain)('has neither hoods nor umbrellas up in dry weather', () => {
    const who = [...w.seen.keys()].filter((i) => throng.present(i));
    expect(who.filter((i) => w.open[i] || avatars[w.gaits[i]!.avatar]!.role === 'hooded' || on.get(CAST + i)?.includes('raincoat')).length).toBe(0);
  });

  it.runIf(!rain)('has couples hand in hand', () => {
    const at = VIEWS.stacks!;
    const hand = (i: number, kind: number): [number, number] => {
      const s = w.gaits[i]!.moving.left === kind ? 1 : -1;
      const [x, z] = kind === Hold.lead ? [0.3 * s, -0.09] : [0.28 * s, 0.09];
      return [w.x[i]! + x * Math.cos(w.yaw[i]!) + z * Math.sin(w.yaw[i]!), w.z[i]! - x * Math.sin(w.yaw[i]!) + z * Math.cos(w.yaw[i]!)];
    };
    const has = (kind: number): number[] => [...Array(w.high).keys()].filter((i) => throng.present(i) && w.seen[i] && Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]) < 40 && w.clasp[i]! > 0.5 && w.still[i]! < 0.5 && [w.gaits[i]!.moving.left, w.gaits[i]!.moving.right].includes(kind));
    const gaps = [...Array(16)].flatMap(() => {
      c.run(2, at);
      const leaders = has(Hold.lead).map((i) => hand(i, Hold.lead));
      return has(Hold.led).map((i) => Math.min(...leaders.map(([x, z]) => Math.hypot(hand(i, Hold.led)[0] - x, hand(i, Hold.led)[1] - z))));
    }).sort((a, b) => a - b);
    expect(gaps.length).toBeGreaterThan(5);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(0.15);
  });

  it('has few doubles within 25 m anywhere', () => {
    const { face } = throng.alike;
    const all = [...w.seen.keys()].filter((i) => throng.present(i));
    const near = all.filter((i) => all.some((j) => j !== i && face[j] === face[i] && Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!) < 25));
    expect(near.length / all.length).toBeLessThan(0.01);
  });

  it('wears worn cloth: little of it colourful, and that not bright', () => {
    const srgb = (v: number): number => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
    const cloth = [...Array(3000)].flatMap((_, i) => {
      const look = castFor(avatars, 'walker', (i * 0.754877) % 1, !!rain, (i * 0.56984) % 1);
      const { tones } = avatars[look.avatar]!;
      const c = coloursOf(avatars[look.avatar]!, look, (i * 0.618034) % 1, null);
      const [from, grey] = [tones[0]!, tones[0]![0] * 0.2126 + tones[0]![1] * 0.7152 + tones[0]![2] * 0.0722];
      const over = outfit(look, !!rain).includes('raincoat') ? c.coat.w : 0;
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

  it('has many kinds of bags', () => {
    const kinds = [...w.seen.keys()].filter((i) => throng.present(i) && throng.alike.bag[i]).map((i) => Math.floor((throng.alike.bag[i]! - 1) / 16));
    const share = kinds.map((k) => kinds.filter((o) => o === k).length / kinds.length);
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(12);
    expect(Math.max(...share)).toBeLessThan(0.25);
  });

  it('is mostly bareheaded', () => {
    const who = [...w.seen.keys()].filter((i) => throng.present(i));
    expect(who.filter((i) => on.get(CAST + i)?.some((p) => p === 'cap' || p === 'beanie')).length / who.length).toBeLessThan(0.18);
  });

  it('differs in height, build and gait', () => {
    const who = [...w.seen.keys()].filter((i) => throng.present(i));
    const spread = (of: (i: number) => number): number => {
      const v = who.map(of).sort((a, b) => a - b);
      return v[Math.floor(v.length * 0.95)]! - v[Math.floor(v.length * 0.05)]!;
    };
    expect(spread((i) => avatars[w.gaits[i]!.avatar]!.height * w.gaits[i]!.size)).toBeGreaterThan(0.2);
    expect(spread((i) => w.gaits[i]!.breadth)).toBeGreaterThan(0.06);
    expect(spread((i) => throng.pace[i]!)).toBeGreaterThan(0.4);
    expect(new Set(who.map((i) => w.gaits[i]!.walk)).size).toBeGreaterThan(12);
    if (rain) expect(who.filter((i) => on.get(CAST + i)?.includes('umbrella')).length / who.length).toBeLessThan(0.6);
  });

  it.runIf(rain)('takes raincoats off and closes umbrellas once the rain stops, before the camera too', () => {
    const at = VIEWS.yokocho!;
    c.run(4, at);
    const out = (): number[] => c.seen(at).filter((i) => w.open[i] || on.get(CAST + i)?.includes('raincoat'));
    expect(out().length).toBeGreaterThan(10);
    for (let falls = 1; falls > 0; falls -= 0.05) c.run(1 / 30, at, falls);
    c.run(12, at, 0);
    expect(out()).toEqual([]);
  });
});
