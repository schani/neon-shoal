import { Triangle, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Hold, type Piece } from '../src/engine';
import { castFor, carriesBrolly, outfit } from '../src/scene/life/cast';
import { AMBLING, type Burden, fitting, hands, MANNERS, PUSHING, STROLLING } from '../src/scene/life/manners';
// @ts-expect-error plain JavaScript
import { Bvh } from '../tools/assets/people/bvh.mjs';
import { position } from './bodies';
import { boneOf, clips, corner, info, piece, posed, skinned, triangles } from './posed';

const { avatars, bones } = info;
type V3 = readonly number[];

/** What each hold closes round. */
const THING: Partial<Record<number, Piece>> = {
  [Hold.umbrella]: 'umbrella', [Hold.phone]: 'phone', [Hold.ear]: 'phone', [Hold.smoke]: 'smoke', [Hold.cup]: 'cup', [Hold.bowl]: 'bowl', [Hold.sticks]: 'bowl',
  [Hold.bar]: 'cart', [Hold.broom]: 'broom', [Hold.page]: 'news', [Hold.camera]: 'camera',
};
const HANGING: readonly Piece[] = ['bag', 'box', 'tote', 'sack', 'purse', 'holdall', 'net'];
/** Every way to stand and walk, with and without a bag, straps, an umbrella and a raincoat. */
const some = [false, true];
const every = [...Object.values(MANNERS).flat(), ...STROLLING.map(([, m]) => m), AMBLING, PUSHING].flatMap((m) =>
  some.flatMap((hanging) => some.flatMap((brolly) => some.flatMap((coat) => (coat ? [0] : [0, Hold.strap, Hold.sling]).flatMap((straps) => {
    const burden: Burden = { hanging, straps, coat, hooded: coat };
    return fitting([m], burden, brolly).length ? [{ m, brolly, coat, arms: hands(m, burden, brolly, 0) }] : [];
  })))),
);

const ways = [...new Map(every.map((w) => [JSON.stringify(w), w])).values()];

/** Every way is tried on a body or two, and on every twelfth with `npm run test:long`. */
const { LONG } = process.env;
const TURNS = LONG ? 12 : 12 * Math.floor(avatars.length / 12);

const place = new Float32Array((position.length / 4) * 3);
const corners = new WeakMap<Uint32Array, Uint32Array>();
/** Carries vertices to where the bones are; returns the triangles. */
const put = (rows: number[][], tris: Uint32Array): Uint32Array => {
  if (!corners.has(tris)) corners.set(tris, Uint32Array.from(new Set(tris)));
  for (const v of corners.get(tris)!) place.set(skinned(rows, v), v * 3);
  return tris;
};
const at = (v: number): V3 => [place[v * 3]!, place[v * 3 + 1]!, place[v * 3 + 2]!];
const only = (tris: Uint32Array, is: (bone: string) => boolean): Uint32Array => tris.filter((_, i) => is(boneOf(tris[i - (i % 3)]!)));
const [t, p, q] = [new Triangle(), new Vector3(), new Vector3()];
/** Metres between points and a surface; near `enough` it looks no further. */
const gap = (points: readonly V3[], tris: Uint32Array, enough: number): number => {
  let least = 1;
  for (let i = 0; i < tris.length && least >= enough; i += 3) {
    [t.a, t.b, t.c].forEach((c, k) => c.fromArray(place, tris[i + k]! * 3));
    for (const v of points) least = Math.min(least, t.closestPointToPoint(p.fromArray(v as number[]), q).distanceTo(p));
  }
  return least;
};
const arm = /Clav|arm|Arm|Hand|Finger/;

describe.each(avatars.map((a, i) => [a.name, a, i] as const))('%s', (_, avatar, a) => {
  const solid = avatar.lods[0]!.solid;
  const fine = triangles(solid);
  const trunk = only(triangles(avatar.lods[2]!.solid), (b) => !arm.test(b));
  const cover = only(piece(avatar, 'raincoat', 3), (b) => !arm.test(b));
  const hand = { right: only(fine, (b) => /^R_(Hand|Finger)/.test(b)), left: only(fine, (b) => /^L_(Hand|Finger)/.test(b)) };
  const head = [...new Set([...only(fine, (b) => b === 'Head'), ...triangles(avatar.lods[0]!.hair)])].filter((v) => corner(v)[1] > avatar.bind[bones.indexOf('Head')]![1]!);
  // Fingers of steel are thin.
  const close = avatar.role === 'android' ? 0.015 : 0.01;
  const clip = (act: string): string => [act + (avatar.sex === 'm' ? 'M' : 'F'), act, 'idleM'].find((n) => clips.some((c) => c.name === n))!;

  it('has hands, and they hold on', () => {
    ways.forEach(({ m, brolly, coat, arms }, k) => {
      if ((k + a) % TURNS || (coat && !cover.length) || (['hooded', 'veiled'].includes(avatar.role) && arms.right === Hold.ear)) return;
      const seed = ((k * 7 + a * 3) % 29) / 29;
      const rows = posed({ avatar: a, seed, right: arms.right, left: arms.left, act: clip(m.act), at: seed, time: seed * 50, open: brolly, coat: coat ? 1 : 0, speed: m.act === 'walk' ? 1.2 : 0 });
      const cloth = new Bvh(place, coat ? [...put(rows, trunk), ...put(rows, cover)] : put(rows, trunk));
      for (const side of ['right', 'left'] as const) {
        const does = arms[side];
        if (!does || does === Hold.clip) continue;
        const name = `${Object.keys(Hold).find((h) => Hold[h as keyof typeof Hold] === does)} ${side}, ${m.act}, ${coat ? 'raincoat' : 'dry'}, seed ${seed.toFixed(3)}`;
        const skin = [...new Set(put(rows, hand[side]))].filter((_, i) => i % 3 === 0).map(at);
        // Fingers may lie against the body; only a pocket or the other arm swallows a hand.
        const hidden = skin.filter((v) => { const l = Math.hypot(v[0]!, v[2]!); return [[v[0]! / l, 0, v[2]! / l], [Math.sign(v[0]!), 0, 0], [0, 0.6, 0.8]].every((d) => cloth.cast(v, d, 0.4, true).length); }).length / skin.length;
        expect(hidden, `${name}: hidden`).toBeLessThan(does === Hold.pocket ? (coat ? 0.98 : 0.87) : 0.45);
        const thing = does === Hold.handle ? HANGING[(k + a) % HANGING.length] : does === Hold.load ? m.holds : THING[does];
        if (thing) expect(gap(skin, put(rows, piece(avatar, thing)), close), `${name}: away from the ${thing}`).toBeLessThan(close);
        if (does === Hold.ear) expect(gap(head.map((v) => skinned(rows, v)), put(rows, piece(avatar, 'phone')), 0.03), `${name}: phone from the ear`).toBeLessThan(0.03);
        if (does !== Hold.umbrella) continue;
        const [o, u] = [3, 1].map((c) => [0, 1, 2].map((r) => rows[bones.length * 3 + r]![c]!)) as [number[], number[]];
        const clear = head.map((v) => skinned(rows, v).map((c, k) => c - o[k]!)).map((v) => [v, v.reduce((s, c, k) => s + c * u[k]!, 0)] as const).filter(([, h]) => h > 0).map(([v, h]) => Math.hypot(...v.map((c, k) => c - u[k]! * h)));
        expect(Math.min(...clear), `${name}: shaft from the head`).toBeGreaterThan(0.1);
      }
    });
  });

  it.skipIf(!avatar.wear.straps[0]![1])('has the straps of a pack on the shoulders, and the pack on the straps', () => {
    const torso = only(fine, (b) => !/Forearm|Hand|Finger|Head|Thigh|Calf|Foot|Toe/.test(b));
    // One of three stances for each body.
    for (const [right, act] of ([[Hold.phone, 'idle'], [Hold.free, 'walk'], [Hold.ear, 'idle']] as const).filter((_, k) => LONG || k === a % 3)) {
      const rows = posed({ avatar: a, seed: 0.4, right, left: Hold.free, act: clip(act), at: 0.3 });
      const straps = [...new Set(put(rows, piece(avatar, 'straps')))].map(at);
      const mid = (Math.max(...straps.map((v) => v[1]!)) + Math.min(...straps.map((v) => v[1]!))) / 2;
      const ends = [1, -1].flatMap((s) => [1, -1].map((u) => straps.filter((v) => v[0]! * s > 0 && (v[1]! - mid) * u > 0).sort((a, b) => a[2]! - b[2]!)[0]!));
      put(rows, torso);
      // From the shoulder down the chest they lie on the cloth.
      const z = Math.max(...straps.map((v) => v[2]!)) - 0.12;
      const before = straps.filter((v, i) => i % 4 === 0 && v[2]! > z);
      expect(before.length).toBeGreaterThan(10);
      for (const v of before) expect(gap([v], torso, 0.036)).toBeLessThan(0.036);
      for (const pack of ['pack', 'rucksack', 'daypack', 'gymsack', 'slab'] as const) {
        const body = put(rows, piece(avatar, pack));
        const shell = new Bvh(place, body);
        // Its front lies before their ends.
        for (const end of ends) expect(shell.cast([end[0]!, end[1]!, end[2]!], [0, 0, 1], 0.3).length, `${pack}: hangs from its straps`).toBeGreaterThan(0);
      }
    }
  });
});

it('keeps the elbows by the sides', () => {
  /** How far an elbow lies outside its shoulder. */
  const out = (rows: number[][], a: number, side: 'L' | 'R'): number => {
    const x = (name: string): number => {
      const b = bones.indexOf(`${side}_${name}`);
      const at = avatars[a]!.bind[b]!;
      return rows[b * 3]!.reduce((sum, m, k) => sum + m * (k < 3 ? at[k]! : 1), 0);
    };
    return (x('Forearm') - x('UpperArm')) * (side === 'L' ? 1 : -1);
  };
  const walks = new Map(ways.filter(({ m }) => m.act === 'walk').map((w) => [`${w.arms.right} ${w.arms.left} ${w.brolly} ${w.coat}`, w]));
  const few = Math.ceil(avatars.length / 5);
  for (const { brolly, coat, arms } of walks.values()) {
    const wide = avatars.flatMap((avatar, a) => (a % few ? [] : [0, 0.3, 0.6, 0.9].flatMap((at) => {
      const rows = posed({ avatar: a, seed: (at + a * 0.137) % 1, right: arms.right, left: arms.left, act: avatar.sex === 'm' ? 'walkM' : 'walkF', at, time: at * 40, open: brolly, coat: coat ? 1 : 0, speed: 1.2 });
      return [out(rows, a, 'L'), out(rows, a, 'R')];
    })));
    expect(wide.reduce((s, v) => s + v, 0) / wide.length, `${arms.right} and ${arms.left}`).toBeLessThan(0.085);
  }
});

it('swings the front of a raincoat without lifting it', () => {
  const front = bones.indexOf('HemF') * 3;
  avatars.forEach(({ sex }, a) => {
    for (const breadth of [0.92, 1.08]) for (const at of [0, 0.125, 0.25, 0.5, 0.625, 0.75]) {
      const rows = posed({ avatar: a, seed: 0.4, right: 0, left: 0, act: sex === 'm' ? 'fastM' : 'fastF', at, coat: 1, speed: 1.6, breadth });
      // Its hem when it is short.
      const [y, z] = [1, 2].map((r) => rows[front + r]!.reduce((sum, m, k) => sum + m * [0, 0.8, 0.15, 1][k]!, 0)) as [number, number];
      expect(y, avatars[a]!.name).toBeLessThan(0.845);
      expect(z, avatars[a]!.name).toBeGreaterThan(0.13);
    }
  });
});

it('wears no straps over a raincoat or a veil', () => {
  for (let i = 0; i < 6000; i++) {
    const look = castFor(avatars, 'walker', i / 6000, i % 2 === 0, (i * 0.618) % 1);
    for (const rainy of [false, true]) {
      const on = outfit(look, rainy);
      if (on.includes('raincoat') || avatars[look.avatar]!.role === 'veiled') expect(on.filter((p) => p === 'straps' || p === 'sling'), `${avatars[look.avatar]!.name} in ${on.join()}`).toEqual([]);
      if (rainy && carriesBrolly(look)) expect(on).toContain('umbrella');
    }
  }
});

