import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Avatar, CAST, type Clip, type Crowd, G, Hold, type Piece, type View } from '../src/engine';
import { Walkers } from '../src/engine/actors/people/walkers';
import { createGrid, DECK_Y, demoTown, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { akin } from '../src/scene/life/lookalikes';
import { Pavement } from '../src/scene/life/pavement';
import { Sight } from '../src/scene/life/sight';
import { Throng } from '../src/scene/life/throng';
import { Wardrobe } from '../src/scene/life/wardrobe';
import { World } from '../src/scene/life/world';

type Place = readonly [number, number, number];
/** Eye, heading: one street in each of the six districts. */
const VIEWS = {
  stacks: [-50.6, -6.7, -2.214], spire: [49, -17, 2.498], foundry: [29, 53, 0.928],
  canopy: [-12.2, 64.6, 5.64], vapor: [-33.4, 6.2, 2.498], yokocho: [7.4, -48.2, -2.214],
} as const satisfies Record<string, Place>;
/** Seconds until a street has settled, and between looks at it; `npm run test:long` takes its time. */
const [SETTLE, PAUSE] = process.env.LONG ? [12, 3] : [6, 1];
const LOOKS = 7;
/** How far one can tell people apart. */
const FAR = 40;
/** And their outlines. */
const OUTLINES = 30;
const PEOPLE = 3300;

export const { avatars } = JSON.parse(readFileSync('public/assets/people/cast/bodies.json', 'utf8')) as { avatars: Avatar[] };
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
  // Time goes by with every look, however busy the machine is.
  let ticks = 0;
  const clock = (): number => (ticks += 0.004);
  // A lamp hangs over every fourth metre.
  const lamp = (x: number, z: number) => ({ x: Math.round(x / 4) * 4, y: DECK_Y + 3, z: Math.round(z / 4) * 4, lux: 60 });
  const wardrobe = new Wardrobe(crowd as unknown as Crowd, clock);
  const throng = (wardrobe.throng = new Throng(walkers, sight, wardrobe, 1, lamp, clock));
  throng.day = !rain;
  throng.rebuild(world, street, PEOPLE, true);
  let time = 0;
  const run = (seconds: number, [x, z, yaw]: Place, falls = rain): void => {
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
  const seen = ([x, z, yaw]: Place): number[] =>
    [...walkers.seen.keys()].filter((i) => {
      const [ox, oz] = [walkers.x[i]! - x, walkers.z[i]! - z];
      const along = -ox * Math.sin(yaw) - oz * Math.cos(yaw);
      return walkers.seen[i] === 2 && Math.hypot(ox, oz) < FAR && along > 0.6 * Math.hypot(ox, oz);
    });
  return { walkers, throng, on, colours, run, seen };
}

type City = ReturnType<typeof city>;

/** What there is to judge before the camera. */
function look({ walkers: w, throng, seen }: City, at: Place, beside: number) {
  const { face, shape, body, tone, mark, bag } = throng.alike;
  const { stances } = throng.alike as unknown as { stances: { of: Int32Array } };
  const { lead } = throng as unknown as { lead: Int32Array };
  const apart = (i: number, j: number): number => Math.hypot(w.x[i]! - w.x[j]!, w.z[i]! - w.z[j]!);
  const away = (i: number): number => Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]);
  const who = seen(at);
  const near = who.filter((i) => away(i) < OUTLINES);
  const close = who.filter((i) => away(i) < 18);
  const alike = near.map((i) => near.filter((j) => shape[j] === shape[i]).length);
  const stands = who.filter((i) => w.speed[i]! < 0.22);
  const stays = stands.filter((i) => stances.of[i]);
  const arms = (i: number): string => `${w.gaits[i]!.resting.right} ${w.gaits[i]!.resting.left}`;
  const hand = (i: number, kind: number): [number, number] => {
    const s = w.gaits[i]!.moving.left === kind ? 1 : -1;
    const [x, z] = kind === Hold.lead ? [0.3 * s, -0.09] : [0.28 * s, 0.09];
    return [w.x[i]! + x * Math.cos(w.yaw[i]!) + z * Math.sin(w.yaw[i]!), w.z[i]! - x * Math.sin(w.yaw[i]!) + z * Math.cos(w.yaw[i]!)];
  };
  const has = (kind: number): number[] => [...Array(w.high).keys()].filter((i) => throng.present(i) && w.seen[i] && away(i) < FAR && w.clasp[i]! > 0.5 && w.speed[i]! > 0.22 && [w.gaits[i]!.moving.left, w.gaits[i]!.moving.right].includes(kind));
  const leaders = has(Hold.lead).map((i) => hand(i, Hold.lead));
  const count = (of: number[], ...roles: string[]): number => of.filter((i) => roles.includes(avatars[w.gaits[i]!.avatar]!.role)).length;
  const all = [...w.seen.keys()].filter((i) => throng.present(i));
  const around = all.filter((i) => away(i) < 50);
  return {
    people: who.length,
    /** Whoever has their double within 25 m, anywhere. */
    meet: all.filter((i) => all.some((j) => j !== i && face[j] === face[i] && apart(i, j) < 25)).length / all.length,
    doubles: who.filter((i) => who.some((j) => j > i && face[i] === face[j])).length,
    most: Math.max(...alike),
    thirds: alike.filter((n) => n > 2).length / near.length,
    twins: who.filter((i) => who.some((j) => j !== i && body[i] === body[j] && akin(tone[i]!, tone[j]!) && apart(i, j) < 3)).length / who.length,
    marks: who.filter((i) => mark[i] && who.some((j) => j > i && mark[j] === mark[i])).length,
    bags: who.filter((i) => bag[i] && who.some((j) => j > i && bag[j] === bag[i] && apart(i, j) < 40)).length,
    same: near.toSorted((i, j) => away(i) - away(j)).slice(0, 12).map((i) => w.gaits[i]!.avatar).filter((a, k, all) => all.indexOf(a) < k).length,
    trades: count(who, 'chef', 'builder', 'guard'),
    office: count(around, 'suit', 'guard') / around.length,
    still: who.filter((i) => w.speed[i]! < 0.22).length / who.length,
    idle: stands.filter((i) => arms(i) === `${Hold.free} ${Hold.free}`).length / who.length,
    echoes: stands.filter((i) => stands.some((j) => j !== i && arms(i) === arms(j) && apart(i, j) < 6)).length / Math.max(10, stands.length),
    /** Whoever stays somewhere like somebody else near them. */
    copies: stays.filter((i) => stays.some((j) => j !== i && stances.of[i] === stances.of[j] && apart(i, j) < beside)).length / Math.max(10, stays.length),
    /** Metres between two who do not walk together. */
    gaps: close.flatMap((i, k) => close.slice(0, k).filter((j) => lead[i] !== j && lead[j] !== i).map((j) => apart(i, j))),
    near: who.map(away).sort((a, b) => a - b),
    /** Metres from each hand to the one it holds. */
    hands: has(Hold.led).map((i) => Math.min(...leaders.map(([x, z]) => Math.hypot(hand(i, Hold.led)[0] - x, hand(i, Hold.led)[1] - z)))),
  };
}

/** Everybody walks through the districts once, and is looked at on the way. */
export function streets(rain: 0 | 1): void {
  const c = city(rain);
  const { walkers: w, throng, on } = c;
  const looks = {} as Record<keyof typeof VIEWS, ReturnType<typeof look>[]>;
  let who: number[] = [];
  beforeAll(() => {
    for (const name of Object.keys(VIEWS) as (keyof typeof VIEWS)[]) {
      const at = VIEWS[name];
      c.run(SETTLE, at);
      looks[name] = Array.from({ length: LOOKS }, () => (c.run(PAUSE, at), look(c, at, rain ? 5 : 8)));
    }
    who = [...w.seen.keys()].filter((i) => throng.present(i));
  }, 600_000);

  describe.each(Object.keys(VIEWS) as (keyof typeof VIEWS)[])('%s', (name) => {
    // Who passes is chance: judged by the middle one of all looks.
    const middle = (of: (l: ReturnType<typeof look>) => number): number => looks[name].map(of).sort((a, b) => a - b)[LOOKS >> 1]!;

    it('has nobody meet their double, and few dressed alike', () => {
      for (const { people, doubles } of looks[name]) {
        expect(people).toBeGreaterThan(25);
        expect(doubles).toBe(0);
      }
      // A third may slip in, seldom; dark coats are common.
      expect(middle((l) => l.most)).toBeLessThanOrEqual(rain ? 5 : 4);
      expect(middle((l) => l.thirds)).toBeLessThan(rain ? 0.25 : 0.15);
      // One body in much the same colours does not stand next to itself.
      expect(middle((l) => l.twins)).toBeLessThan(0.12);
      // What catches the eye is there once, now and then twice.
      expect(middle((l) => l.marks)).toBeLessThanOrEqual(4);
      // Bags of one kind and colour meet only when their owners walk that way.
      expect(middle((l) => l.bags)).toBeLessThanOrEqual(3);
      // Of the twelve nearest few wear one and the same.
      expect(middle((l) => l.same)).toBeLessThanOrEqual(3);
      // Trades are rare.
      expect(middle((l) => l.trades)).toBeLessThanOrEqual(3);
    });

    it('has most walk, and whoever stands do something, and not what others near do', () => {
      expect(middle((l) => l.still)).toBeLessThan(0.45);
      expect(middle((l) => l.idle)).toBeLessThan(0.06);
      // An umbrella leaves one hand to stand differently with.
      expect(middle((l) => l.echoes)).toBeLessThanOrEqual(rain ? 0.6 : 0.45);
      expect(middle((l) => l.copies)).toBeLessThanOrEqual(rain ? 0.3 : 0.15);
    });

    it('has nobody walk through somebody else', () => {
      // Two may brush past each other, now and then.
      expect(looks[name].filter(({ gaps }) => Math.min(...gaps) < 0.45).length).toBeLessThanOrEqual(2);
      expect(middle(({ gaps }) => gaps.filter((d) => d < 0.6).length)).toBeLessThanOrEqual(3);
    });

    it('leaves the camera room', () => {
      for (const { near } of looks[name]) {
        expect(near[0]).toBeGreaterThan(1.3);
        expect(near.filter((d) => d < 2).length).toBeLessThanOrEqual(1);
      }
      expect(middle(({ near }) => near.filter((d) => d < 3.5).length)).toBeLessThanOrEqual(5);
    });
  });

  it('sends most suits and guards to the towers', () => expect(looks.spire.at(-1)!.office).toBeGreaterThan(looks.foundry.at(-1)!.office));

  it('looks up, down and about', () => {
    const shown = who.filter((i) => w.seen[i] === 2);
    const share = (is: (i: number) => boolean): number => shown.filter(is).length / shown.length;
    expect(share((i) => w.nod[i]! > 0.08)).toBeGreaterThan(0.06);
    expect(share((i) => w.nod[i]! < -0.12)).toBeGreaterThan(0.16);
    expect(share((i) => Math.abs(w.glance[i]!) > 0.35)).toBeGreaterThan(0.15);
  });

  it.runIf(rain)('holds an umbrella in one hand and little in the other, and few hide under a newspaper', () => {
    for (const i of who.filter((i) => w.open[i])) for (const { right, left } of [w.gaits[i]!.moving, w.gaits[i]!.resting]) {
      expect(left).toBe(Hold.umbrella);
      expect([Hold.crossed, Hold.page, Hold.camera, Hold.rail, Hold.load, Hold.broom, Hold.sticks, Hold.behind]).not.toContain(right);
    }
    expect(who.filter((i) => on.get(CAST + i)?.includes('cover')).length / who.length).toBeLessThan(1 / 40);
    expect(new Set(who.filter((i) => w.open[i]).map((i) => w.gaits[i]!.resting.right)).size).toBeGreaterThan(3);
  });

  it.runIf(rain)('wears something over the shirt', () => {
    const thin = who.filter((i) => ['summer', 'teen'].includes(avatars[w.gaits[i]!.avatar]!.role) && !on.get(CAST + i)?.includes('raincoat'));
    expect(thin.length / who.length).toBeLessThan(0.2);
    expect(who.filter((i) => on.get(CAST + i)?.includes('clearCoat')).length / who.length).toBeLessThan(1 / 12);
  });

  it.runIf(!rain)('has no umbrellas up in dry weather, some coats, and few hoods', () => {
    expect(who.filter((i) => w.open[i]).length).toBe(0);
    const coated = who.filter((i) => on.get(CAST + i)?.includes('raincoat'));
    expect(coated.length / who.length).toBeGreaterThan(0.12);
    expect(coated.length / who.length).toBeLessThan(0.45);
    expect(who.filter((i) => { const { role, hood } = avatars[w.gaits[i]!.avatar]!; return role === 'hooded' || (hood && coated.includes(i)); }).length / who.length).toBeLessThan(0.2);
  });

  it.runIf(!rain)('has couples hand in hand', () => {
    const gaps = Object.values(looks).flat().flatMap((l) => l.hands).sort((a, b) => a - b);
    expect(gaps.length).toBeGreaterThan(5);
    expect(gaps[Math.floor(gaps.length / 2)]).toBeLessThan(0.15);
  });

  it('has few doubles within 25 m anywhere', () => {
    const shares = Object.values(looks).flat().map((l) => l.meet);
    expect(shares.reduce((a, b) => a + b) / shares.length).toBeLessThan(rain ? 0.015 : 0.01);
  });

  it('has many kinds of bags', () => {
    const kinds = who.filter((i) => throng.alike.bag[i]).map((i) => Math.floor((throng.alike.bag[i]! - 1) / 16));
    const share = kinds.map((k) => kinds.filter((o) => o === k).length / kinds.length);
    expect(new Set(kinds).size).toBeGreaterThanOrEqual(12);
    expect(Math.max(...share)).toBeLessThan(0.25);
  });

  it('is mostly bareheaded', () => {
    expect(who.filter((i) => on.get(CAST + i)?.some((p) => p === 'cap' || p === 'beanie')).length / who.length).toBeLessThan(0.18);
  });

  it('differs in height, build and gait', () => {
    const spread = (of: (i: number) => number): number => {
      const v = who.map(of).sort((a, b) => a - b);
      return v[Math.floor(v.length * 0.95)]! - v[Math.floor(v.length * 0.05)]!;
    };
    expect(spread((i) => avatars[w.gaits[i]!.avatar]!.height * w.gaits[i]!.size)).toBeGreaterThan(0.2);
    expect(spread((i) => w.gaits[i]!.breadth)).toBeGreaterThan(0.06);
    expect(spread((i) => throng.pace[i]!)).toBeGreaterThan(0.4);
    expect(new Set(who.map((i) => w.gaits[i]!.walk)).size).toBeGreaterThan(12);
    if (rain) expect(who.filter((i) => on.get(CAST + i)?.includes('umbrella')).length / who.length).toBeLessThan(0.75);
  });

  it.runIf(rain)('closes umbrellas once the rain stops, and nobody takes a coat off before the camera', () => {
    const at = VIEWS.yokocho;
    const out = (): number[] => c.seen(at).filter((i) => w.open[i]);
    const coats = (): number[] => c.seen(at).filter((i) => on.get(CAST + i)?.includes('raincoat') && Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]) < 15);
    const before = coats();
    const faces = before.map((i) => throng.alike.body[i]);
    expect(out().length).toBeGreaterThan(5);
    expect(before.length).toBeGreaterThan(2);
    for (let falls = 1; falls > 0; falls -= 0.05) c.run(1 / 30, at, falls);
    expect(before.filter((i, k) => throng.alike.body[i] === faces[k] && !on.get(CAST + i)?.includes('raincoat'))).toEqual([]);
    for (let k = 0; k < 12 && out().length; k++) c.run(1, at, 0);
    expect(out()).toEqual([]);
  });
}
