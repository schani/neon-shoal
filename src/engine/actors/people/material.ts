import { CustomBlending, type MeshStandardNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type StorageInstancedBufferAttribute } from 'three/webgpu';
import {
  attribute, bool, cameraPosition, cos, cross, float, Fn, If, instanceIndex, interleavedGradientNoise, mix, normalGeometry, normalLocal, normalWorldGeometry, output, positionGeometry,
  positionPrevious, positionWorld, property, screenCoordinate, sin, smoothstep, step, storage, texture, uint, uniform, unpackUnorm4x8, uv, vec2, vec3, vec4, wgslFn,
} from 'three/tsl';
import type { Fog } from '../../fog/fog';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import type { TextureArray } from '../../textures/textureArray';
import { BodyMaterial, bodyVars, surfaceVars } from './lighting';
import { aged, clouds, drops, frame, luma, rand, spots } from './noise';
import { CHANNELS, EYE, HEAD, type Poser, Socket } from './poser';
import { Finish, finished, implanted, LIMB_BONES, litBy, machined, Mark, shine, type Skin, trimmed } from './techwear';

/** What a vertex is made of; tools/assets/people/bodies.mjs writes these. */
export const Region = { skin: 0, upper: 1, lower: 2, shoe: 3, scalp: 4, eye: 5, mouth: 6, hard: 7, hair: 8, coat: 9, canopy: 10, gear: 11, screen: 12, glow: 13, steel: 14, drop: 15, bag: 16, paper: 17, ember: 18, card: 19, wood: 20, cap: 21, rib: 22, news: 23, shell: 24, alloy: 25, rubber: 26, lens: 27 } as const;
/** Cloth by the look of it: roughness when dry, down on it, how strongly its threads show, metres until it repeats. */
export const FABRICS = {
  wool: [0.96, 0.5, 1.3, 0.4],
  denim: [0.92, 0.1, 1.2, 0.36],
  jersey: [0.93, 0.15, 0.8, 0.36],
  sweat: [0.95, 0.2, 1.2, 0.36],
  knit: [0.96, 0.35, 1.5, 0.4],
  twill: [0.86, 0.08, 0.8, 0.36],
  poplin: [0.88, 0.08, 0.6, 0.36],
  leather: [0.48, 0, 1, 0.4],
} as const;
export type Fabric = keyof typeof FABRICS;
/** Pictures shared by everybody, after the avatars' among the near reliefs. */
export const SHARED = ['cloth', 'folds', 'pores', 'prints', ...(Object.keys(FABRICS) as Fabric[])] as const;

/** vec4 per person: dye for jacket, trousers (ratio to the photographed colour, share), hair (colour of what is as light as 1, how light it was photographed, 0 undyed); colour of the raincoat, how much it hides; accent, power, about 1; skin gain, length of the raincoat; bag, mask or umbrella, print;
 * what jacket, trousers and raincoat are made of now (Finish), print on the back; implants (Mark), make-up, 0; hair below its roots, metres below the crown where it
 * begins, below 0 split down the middle; shells of machines, how worn. The last is written by `Crowd.wear`: limbs replaced, what is lit, female. */
export const PAINTS = 12;
export const Paint = { upper: 0, lower: 1, hair: 2, coat: 3, accent: 4, skin: 5, gear: 6, finish: 7, marks: 8, tips: 9, chrome: 10, worn: 11 } as const;

/** Where raincoats begin to be cut, and where the longest ends: metres above the ground. */
const WAIST = 1.02;
const HEM = 0.45;
/** Length, of 1, at which a raincoat covers what ends at a height. */
export const coatOver = (hem: number): number => Math.min(0.98, (WAIST - hem) / (WAIST - HEM) + 0.08);
/** Set in the flags of a coat's sleeves, and of the linings of other clothes. */
const SLEEVE = 1 << 25;
/** Where on the chart of a sleeve it is sewn in, in the metres of `height`. */
const ARMHOLE = 0.259;
const [ELBOW, CUFF] = [0.62, 0.89];
/** Strands in a lock of hair. */
const STRANDS = 5;
/** On the chart of the trunk: where the hood is sewn on, and the belt. */
const [NECK, BELT] = [1.475, 1.075];

export interface PeopleBuffers {
  poser: Poser;
  /** What each instance draws: the person's number, 12 bits, and above it the slot they are posed in. */
  cast: StorageInstancedBufferAttribute;
  paint: StorageInstancedBufferAttribute;
  /** First of the pictures everybody shares. */
  shared: number;
  /** Per avatar and region from the jacket down: picture of the cloth, times it repeats over a body's picture; roughness, down, strength of the threads. */
  cloth: N;
  /** Per avatar: where the largest pictures of it are, or -1. */
  close: N;
  /** For men's arms and legs, then women's: elbow or knee of the left side, how wide what is left of the limb is; where it points, and how far down it ends. */
  limbs: N;
  /** Metres that a stored position of 1 stands for. */
  scale: number;
  /** Frame number the bones were posed for. */
  stamp: N;
}

const read = (a: StorageInstancedBufferAttribute, type = 'vec4'): N => (storage(a, type as 'vec4') as N).toReadOnly();

/** Vertex side: who is drawn, and their skin in the world. */
class Wearer {
  readonly cast: N;
  readonly who: N;
  /** Slot they are posed in. */
  readonly slot: N;
  private readonly bones: N;
  private readonly people: N;
  private readonly paints: N;
  private readonly rig: N = attribute('rig', 'uvec3');

  constructor(private readonly b: PeopleBuffers) {
    this.cast = read(b.cast, 'uint').element(instanceIndex);
    this.who = this.cast.bitAnd(4095);
    this.slot = this.cast.shiftRight(12);
    this.bones = read(b.poser.bones);
    this.people = read(b.poser.people);
    this.paints = read(b.paint);
  }

  channel(c: number, slot: N = this.slot): N {
    return this.people.element(slot.mul(CHANNELS).add(c));
  }

  /** Where something in the hand or on the back is, in the world. */
  socket(s: number, slot: N): N {
    const { rows, boneCount, now } = this.b.poser;
    const at: N = slot.mul(rows).add((boneCount + s) * 3).add(now);
    return vec3(this.bones.element(at).w, this.bones.element(at.add(1)).w, this.bones.element(at.add(2)).w);
  }

  /** Where the left (0), the top (1) or the front (2) of a bone points in the world. */
  side(bone: number, k: number, slot: N): N {
    const { rows, now } = this.b.poser;
    const at: N = slot.mul(rows).add(bone * 3).add(now);
    return vec3(...[0, 1, 2].map((r) => this.bones.element(at.add(r)).element(k))).normalize();
  }

  /** Where a point of the head lies from between the eyes, in metres: to their left, up, ahead. */
  face(slot: N): N {
    const { rows, now } = this.b.poser;
    const at: N = slot.mul(rows).add(HEAD * 3).add(now);
    const off: N = positionWorld.sub(this.socket(Socket.head, slot)).toVar();
    return [0, 1, 2].map((r) => this.bones.element(at.add(r)).xyz.mul(off.element(r))).reduce((s, v) => s.add(v)).sub(vec3(0, 0.095, 0.096));
  }

  paint(p: number, who: N = this.who): N {
    return this.paints.element(who.mul(PAINTS).add(p));
  }

  /** Texture layer, region, openness, cover: a byte each. */
  get flags(): N {
    return this.rig.z;
  }

  /** How open the side of a finger is that faces the next one. */
  get cleft(): N {
    const digit: N = this.rig.x.bitAnd(255).toInt().sub(22).toVar();
    const nth: N = digit.mod(10).div(2);
    // Hands are modelled with the palm down and the thumb ahead.
    const beside: N = (normalGeometry as N).z.mul(nth.equal(1).select(float(-1), nth.equal(4).select(float(1), (normalGeometry as N).z.sign())));
    return digit.greaterThanEqual(0).and(digit.lessThan(20)).and(nth.greaterThan(0)).select(beside.smoothstep(0.3, 0.9).mul(-0.7).add(1), float(1));
  }

  flag(byte: number): N {
    return this.rig.z.shiftRight(byte * 8).bitAnd(255);
  }

  /** Skinned position; sets the normal and last frame's position. */
  position(): N {
    return Fn(() => {
      const bone: N = this.rig.x;
      const w: N = (unpackUnorm4x8(this.rig.y) as N).toVar();
      const { poser } = this.b;
      const first: N = this.slot.mul(poser.rows).toVar();
      const at = [0, 1, 2, 3].map((k) => first.add(bone.shiftRight(k * 8).bitAnd(255).mul(3)).toVar());
      const blend = (from: N, r: number): N => at.map((a, k) => this.bones.element(a.add(from).add(r)).mul(w.element(k))).reduce((s, v) => s.add(v));
      const n: N = (normalGeometry as N).toVar();
      const region: N = this.flag(1);
      const cloth: N = region.equal(Region.upper).or(region.equal(Region.lower)).select(float(1), float(0));
      const long: N = this.paint(Paint.skin).w.toVar();
      const p: N = (positionGeometry as N).mul(this.b.scale).add(vec3(0, 1, 0)).toVar();
      // What lies under a raincoat is drawn in, down to its hem.
      const ends: N = float(WAIST).sub(long.mul(WAIST - HEM)).max(0.58);
      const under: N = this.flag(3).equal(uint(1)).select(this.channel(5).z, float(0)).mul(smoothstep(0, 0.1, p.y.sub(ends)));
      const lining: N = region.notEqual(uint(Region.coat)).and(this.rig.z.bitAnd(uint(SLEEVE)).notEqual(uint(0))).toVar();
      // Lapels have a back: on the trunk all of it goes towards the spine.
      const spine: N = vec3(p.x, n.y.max(0).mul(0.15), p.z.add(0.02)).add(vec3(0, 0, 1e-5)).normalize();
      // Elbows most: bent, they would come through the sleeve.
      const elbow: N = smoothstep(0.27, 0.35, p.x.abs()).mul(smoothstep(0.54, 0.46, p.x.abs()));
      const inward: N = mix(n, spine, smoothstep(0.2, 0.14, p.x.abs())).mul(cloth.mul(0.013).add(elbow.mul(0.012)).add(0.012));
      const kinds: N = this.paint(Paint.finish);
      const quilted: N = region.equal(uint(Region.upper)).select(kinds.x, region.equal(uint(Region.lower)).select(kinds.y, region.equal(uint(Region.coat)).select(kinds.z, float(0)))).equal(Finish.quilted);
      p.addAssign(n.mul(this.channel(1).y.mul(cloth).add(quilted.select(float(0.012), float(0)))).mul(lining.select(float(-1), under.oneMinus())).sub(inward.mul(under)).toVar());
      // Bows and pockets stand off the hips.
      const hip: N = under.mul(smoothstep(0.95, 1.1, p.y).oneMinus()).mul(0.1).oneMinus();
      p.mulAssign(vec3(hip, 1, hip));
      If(region.equal(uint(Region.coat)), () => {
        const below: N = float(WAIST).sub(p.y).max(0).toVar();
        const wide: N = this.channel(1).z.mul(83.1).fract().mul(0.16).sub(0.1).mul(long).mul(below).add(1);
        p.assign(p.mul(vec3(wide, 1, wide)).add(vec3(0, below.mul(long.oneMinus()), 0)));
        // One for the rain vanishes into the clothes as that stops.
        p.subAssign(n.mul(kinds.z.greaterThan(0).select(float(0), (G.rain as N).smoothstep(0.1, 0.14).oneMinus().mul(0.06))));
      });
      const furled: N = bone.bitAnd(255).equal(uint(poser.boneCount + Socket.umbrella)).select(mix(float(0.09), float(1), this.channel(6).w), float(1));
      p.assign(p.mul(vec3(furled, 1, furled)));
      const stump: N = float(0).toVar();
      const limb: N = uint(0).toVar();
      const worn: N = this.paint(Paint.worn).toVar();
      If(worn.x.greaterThan(0).and(region.lessThanEqual(uint(Region.shoe))), () => {
        const leg: N = p.x.abs().greaterThan(0.3).and(p.y.greaterThan(0.75)).select(uint(0), uint(1)).toVar();
        const side: N = p.x.lessThan(0).select(float(-1), float(1)).toVar();
        const nth: N = leg.mul(2).add(side.lessThan(0).select(uint(1), uint(0))).toVar();
        const [joint, way] = [0, 1].map((k) => this.b.limbs.element(uint(worn.z).mul(4).add(leg.mul(2)).add(k)).toVar()) as [N, N];
        const from: N = p.mul(vec3(side, 1, 1)).sub(joint.xyz).toVar();
        const down: N = from.dot(way.xyz).toVar();
        const off: N = from.sub(way.xyz.mul(down)).toVar();
        // Not what hangs beside the arm.
        If(uint(worn.x).shiftRight(nth).bitAnd(1).equal(1).and(leg.equal(1).or(off.length().lessThan(0.17))), () => {
          stump.assign(smoothstep(way.w.sub(0.055), way.w.sub(0.02), down));
          const thin: N = down.greaterThan(way.w).select(float(0), mix(float(1), joint.w.div(off.length().max(1e-3)).min(1), stump));
          p.assign(joint.xyz.add(way.xyz.mul(down.min(way.w))).add(off.mul(thin)).mul(vec3(side, 1, 1)));
          limb.assign(first.add(LIMB_BONES.slice(1).reduce((rest: N, b, k) => nth.equal(k + 1).select(uint(b * 3), rest), uint(LIMB_BONES[0] * 3))));
        });
      });
      const rows = (from: N): N[] =>
        [0, 1, 2].map((r) => {
          const row: N = blend(from, r).toVar();
          If(stump.greaterThan(0), () => {
            row.assign(mix(row, this.bones.element(limb.add(from).add(r)), stump));
          });
          return row;
        });
      const apply = ([x, y, z]: N[]): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
      const now = rows(poser.now);
      (normalLocal as N).assign(vec3(now[0].xyz.dot(n), now[1].xyz.dot(n), now[2].xyz.dot(n)).add(vec3(0, 1e-6, 0)).normalize());
      // Linings and tools on a belt are not drawn under it: every corner in one point.
      const gone: N = lining.or(region.equal(uint(Region.hard)).and(this.flag(3).equal(uint(1)))).and(this.channel(5).z.greaterThan(0));
      const here: N = gone.select(vec3(0), apply(now)).toVar();
      (positionPrevious as N).assign((this.b.stamp as N).equal(G.frame).select(apply(rows(poser.before)), here));
      return here;
    })();
  }
}

export interface PeopleTextures {
  color: TextureArray;
  relief: TextureArray;
  extra: TextureArray;
  /** Finer ones of whoever stands near. */
  near: { color: TextureArray; relief: TextureArray; heads: TextureArray };
}

/** Reads the finest picture there is of part 0 body, 1 head, 2 cut-out hair. `place`: where the near ones hold this avatar, or -1. */
const personColor = wgslFn(/* wgsl */ `
fn personColor(all: texture_2d_array<f32>, smp: sampler, near: texture_2d_array<f32>, heads: texture_2d_array<f32>, q: vec2f, layer: u32, part: u32, place: vec2f, dx: vec2f, dy: vec2f) -> vec4f {
  if (part == 1u && place.y >= 0.0) { return textureSampleGrad(heads, smp, q, u32(place.y), dx, dy); }
  if (place.x >= 0.0) { return textureSampleGrad(near, smp, q, u32(place.x) * 3u + part, dx, dy); }
  return textureSampleGrad(all, smp, q, layer, dx, dy);
}`);
const personRelief = wgslFn(/* wgsl */ `
fn personRelief(all: texture_2d_array<f32>, smp: sampler, near: texture_2d_array<f32>, q: vec2f, layer: u32, place: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  if (place.x >= 0.0) { return textureSampleGrad(near, smp, q, u32(place.x) * 2u + (layer & 1u), dx, dy).xyz; }
  return textureSampleGrad(all, smp, q, layer, dx, dy).xyz;
}`);

/** `cards`: cut-out hair. `vinyl`: clear raincoats and umbrellas, drawn over everything opaque. */
export type Layer = 'solid' | 'cards' | 'vinyl';

/** Skin, cloth, hair and belongings of everybody. */
export function personMaterial(gi: RadianceVolume, fog: Fog, b: PeopleBuffers, tex: PeopleTextures, draws: Layer): MeshStandardNodeMaterial {
  const wearer = new Wearer(b);
  const s = surfaceVars();
  const body = bodyVars();
  const glow: N = property('vec3', 'pGlow');
  const cover: N = property('float', 'pCover');
  /** Whether it is there: raincoats for the rain fade as that stops. */
  const there: N = property('float', 'pThere');
  const m = new BodyMaterial(s, body, gi);
  m.positionNode = wearer.position();

  // Pixels look their person up themselves: varyings are scarce.
  const flags: N = wearer.flags.toVarying('vFlags');
  const layer: N = flags.bitAnd(255);
  const region: N = flags.shiftRight(8).bitAnd(255);
  /** Locks are ribbons: which edge a corner is on, and how far along it lies. See tools/assets/people/locks.mjs. */
  const isLock: N = flags.shiftRight(31).equal(uint(1));
  const lock: N = draws === 'cards' ? vec2(wearer.flags.shiftRight(28).bitAnd(1).toFloat(), wearer.flags.shiftRight(29).bitAnd(3).toFloat().div(3)).toVarying('vLock') : null;
  const open: N = wearer.flag(2).toFloat().div(255).mul(wearer.cleft).toVarying('vShade');
  // Locks have a number there.
  /** Where it is on the body at rest. */
  const rest: N = (positionGeometry as N).mul(b.scale).add(vec3(0, 1, 0)).toVarying('vRest');
  const shade: N = draws === 'cards' ? isLock.select(float(1), open) : open;
  const cast: N = wearer.cast.toVarying('vWho');
  const who: N = cast.bitAnd(4095);
  const slot: N = cast.shiftRight(12);
  const paint = Object.fromEntries(Object.entries(Paint).map(([k, i]) => [k, wearer.paint(i, who)])) as Record<keyof typeof Paint, N>;
  const seed: N = wearer.channel(1, slot).z;
  const weather: N = wearer.channel(6, slot);
  const is = (...r: number[]): N => r.map((v) => region.equal(uint(v))).reduce((x, y) => x.or(y));
  // Trousers shade the toes, so shoes look for the sun from close by.
  m.userData.lift = (m.userData.lift as N).min(is(Region.shoe).select(float(0.04), float(1)));
  const yaw: N = wearer.channel(0, slot).w;
  /** Hair falls down and back, along the surface. */
  const combed = (n: N): N => {
    const fall: N = vec3(sin(yaw).mul(-0.45), -1, cos(yaw).mul(-0.45));
    return fall.sub(n.mul(n.dot(fall))).add(vec3(0, -1e-3, 0)).normalize();
  };
  const steps = (coarse: N = float(1)): N[] => [(uv() as N).dFdx().mul(coarse).mul(G.fine), (uv() as N).dFdy().mul(coarse).mul(G.fine)];
  /** Cut-out hair and hats are numbered by avatar, bodies and heads by twos. */
  const cutOut = (): N => (personColor as N)(texture(tex.extra.map), texture(tex.extra.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, uint(2), b.close.element(layer), ...steps());
  const place: N = b.close.element(layer.shiftRight(1));
  const numbered = (n: number | N, q: N): N => texture(tex.near.relief.map, q).depth(uint(b.shared).add(uint(n))).bias(G.fine.log2()).xyz;
  const shared = (name: (typeof SHARED)[number], q: N): N => numbered(SHARED.indexOf(name), q);
  const above: N = flags.shiftRight(26).bitAnd(3);
  /** How light the lock around a strand is. */
  const around = (map: N): N => luma(texture(map, uv()).depth(layer).bias(float(3)).rgb).max(0.004);
  /** The colour of hair around the root of a lock, which is of one colour. */
  const tress = (): N => texture(tex.color.map, uv()).depth(layer).level(float(3)).rgb;
  /** Of everybody, by rain on them. */
  const soaked: N = (G.wet as N).mul(weather.y);
  /** The strands a lock parts into: how much of a place they cover, and how light they are. */
  const parted = (): N => {
    const which: N = flags.shiftRight(16).bitAnd(255).toFloat();
    const x: N = lock.x.mul(STRANDS).add(sin(lock.y.mul(3).add(which)).mul(lock.y).mul(0.7)).toVar();
    x.addAssign(sin(x.mul(2.1).add(which.mul(1.7))).mul(0.28));
    const dice: N = sin(x.floor().mul(12.9898).add(which.mul(78.233))).mul(43758.5).fract().toVar();
    const other: N = dice.mul(91.7).fract().toVar();
    // Each ends somewhere else, so the lock frays.
    const wide: N = lock.y.div(dice.mul(0.6).add(0.45)).oneMinus().max(0).sqrt().mul(other.mul(0.36).add(0.12)).toVar();
    const size: N = lock.x.fwidth().mul(STRANDS).toVar();
    const cover: N = mix(wide.sub(x.fract().sub(0.5).abs()).div(size.max(0.01)).add(0.5).clamp(), wide.mul(2), smoothstep(0.6, 1.4, size));
    return vec2(cover.mul(smoothstep(0, 0.12, lock.y)), other.mul(0.65).add(0.7).mul(which.mul(0.37).fract().mul(0.5).add(0.75)).mul(lock.y.mul(0.6).add(0.55)));
  };
  /** Stray strands above solid hair: more holes the higher they lie, and the wetter they are. The last shell are locks and single hairs. */
  const strays = (): N => {
    const c: N = (personColor as N)(texture(tex.color.map), texture(tex.color.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, uint(1), place, ...steps());
    const own: N = luma(c.rgb).div(around(tex.color.map));
    const wisp: N = shared('cloth', (uv() as N).mul(vec2(34, 9)).add(above.toFloat().mul(0.31))).z;
    const deep: N = above.toFloat().mul(0.28).add(0.42).add(soaked.mul(0.4));
    const split: N = parted().toVar();
    return isLock.select(vec4(tress().mul(split.y), split.x), vec4(above.equal(uint(3)).select(tress(), c.rgb), above.equal(uint(3)).select(soaked.mul(-0.3).add(0.45), c.a.sub(8 / 255).mul(255 / 247).clamp().mul(smoothstep(deep, deep.add(0.35), own.mul(0.55).add(wisp.mul(0.6)))))));
  };
  const picture: N = draws === 'cards' ? (Fn(() => {
    const c: N = vec4(0).toVar();
    If(above.greaterThan(uint(0)), () => {
      c.assign(strays());
    }).Else(() => {
      c.assign(cutOut());
    });
    return c;
  }) as N)() : null;

  if (draws === 'cards') {
    const dither: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
    m.maskNode = bool(picture.a.greaterThan(dither.mul(0.7).add(0.15)));
    m.maskShadowNode = bool(picture.a.greaterThan(0.5));
    m.side = 2;
  }

  // Skin between the first hairs is not dyed as if it were blond.
  const tinted = (c: N): N => {
    const { rgb, w: was } = paint.hair;
    return was.greaterThan(0).select(rgb.mul(was).mul(luma(c).div(was.max(0.001)).min(2.5)), c);
  };
  /** Between the eyes at rest. */
  const eyes: N = paint.worn.z.greaterThan(0.5).select(vec3(0, 1.612, 0.029), vec3(0, 1.686, 0.094));
  /** Hair as it grew, and dyed further down, but for brows and beard. `strand`: how light it is beside its neighbours. */
  const locks = (c: N, strand: N): N => {
    const { rgb, w: from } = paint.tips;
    const at: N = rest.sub(eyes).toVar();
    const bearded: N = at.z.greaterThan(-0.03).and(at.y.lessThan(is(Region.skin).select(float(0.045), float(-0.02)))).and(at.x.abs().lessThan(0.066));
    const down: N = float(0.115).sub(at.y).add(strand.sub(1).mul(0.018)).sub(from.abs());
    const share: N = smoothstep(-0.012, 0.03, down).mul(from.lessThan(0).select(smoothstep(-0.004, 0.004, at.x), float(1)));
    return mix(tinted(c), rgb.mul(strand.mul(0.75).add(0.25)), luma(rgb).greaterThan(0).and(bearded.not()).select(share, float(0)));
  };
  /** Turns the surface into hair by `share`. `strand`: how light a strand is beside its neighbours; the dark ones lie deep. Rain glues them into locks that shine. */
  const hair = (n: N, strand: N, share: N, wet: N, runs = combed): void => {
    // Locks are flat cards; together they are as round as the head.
    const round: N = positionWorld.sub(wearer.socket(Socket.head, slot)).sub(vec3(0, 0.08, 0)).normalize();
    n.assign(n.add(round.mul(share.mul(1.6))).normalize());
    const along: N = runs(n).toVar();
    n.assign(n.add((cross as N)(n, along).mul(strand.sub(1).mul(share).mul(0.4))).normalize());
    // Light finds its way between hairs, so no lock is black inside.
    s.ao.assign(mix(s.ao, s.ao.mul(0.65).add(0.35).mul(smoothstep(0.25, 1.15, strand).mul(0.4).add(0.6)), share));
    s.rough.assign(mix(s.rough, float(0.8), share));
    s.f0.assign(mix(s.f0, vec3(0.012).mul(strand.pow(1.5)).mul(wet.mul(1.6).add(1)).mul(smoothstep(0.4, 1, share)).min(0.05), share));
    body.strand.assign(share);
    body.along.assign(along.add(n.mul(strand.sub(1).mul(0.5))).normalize());
  };

  /** Beads of water, on what is wet by 0..1: slopes, and how much is drop. */
  const beads = (flat: N, large: N, small: N): N => drops(flat.mul(95), large).add(drops(flat.mul(260).add(7.7), small).mul(0.6)).toVar();
  const upward = (n: N): N => smoothstep(0.15, 0.8, n.y.mul(0.5).add(0.5));

  /** Canopy, bag, hat: no photograph, so all of it comes from here. */
  const plain = (n: N, albedo: N, rough: N, wet: N): void => {
    const canopy: N = is(Region.canopy);
    const [cap, rib] = [is(Region.cap), is(Region.rib)];
    const gear: N = is(Region.gear, Region.cap, Region.rib);
    const q: N = (uv() as N).toVar();
    // Round the pole of an umbrella; elsewhere charts are in metres.
    const spin: N = q.x.mul(8.01 * (Math.PI / 4));
    const flat: N = canopy.select(vec2(cos(spin), sin(spin)).mul(q.y).mul(0.54), q.mul(vec2(1.25, 2.2))).toVar();
    const { across, down } = frame(flat);
    const fold: N = shared('cloth', flat.mul(canopy.select(float(2.5), float(1.65))).add(seed)).toVar();
    const crease: N = fold.xy.mul(2).sub(1).mul(canopy.select(float(0.12), is(Region.news).select(float(0.02), float(0.3))));
    const wool: N = rib.select(float(1), float(0)).toVar();
    const thread: N = numbered(rib.select(uint(SHARED.indexOf('wool')), uint(SHARED.indexOf('poplin'))), flat.mul(2.5)).toVar();
    const weave: N = thread.xy.mul(2).sub(1).mul(wool.mul(1.1).add(0.25));
    const damp: N = wet.mul(canopy.select(float(1), upward(n))).mul(is(Region.steel).select(float(0.3), float(1))).toVar();
    // Woven things soak it up.
    const d: N = beads(flat, damp.mul(0.7).mul(gear.select(float(0.09), float(1))), damp.mul(0.5));
    n.assign(n.add(across.mul(crease.x.add(weave.x).add(d.x.mul(0.7)))).sub(down.mul(crease.y.add(weave.y).sub(d.y.mul(0.7)))).normalize());
    // Hats: six panels sewn together, or knitted ribs. Their charts run round the head.
    const round: N = q.x.sub(0.5).div(0.09).toVar();
    const gap: N = round.mul(3 / Math.PI).fract().sub(0.5).toVar();
    const joined: N = cap.select(smoothstep(0.012, 0.045, gap.abs()).oneMinus(), float(0)).toVar();
    n.assign(n.add(across.mul(gap.sign().mul(joined).mul(0.7).add(rib.select(sin(round.mul(64)).mul(0.55), float(0))))).normalize());
    // Carrier bags are white, brown, black or red.
    const [bag, paper, drop, ember, card, wood] = [is(Region.bag), is(Region.paper), is(Region.drop), is(Region.ember), is(Region.card), is(Region.wood)];
    const kind: N = seed.mul(57.31).fract().toVar();
    const carrier: N = kind.lessThan(0.4).select(vec3(0.6, 0.61, 0.6), kind.lessThan(0.65).select(vec3(0.34, 0.23, 0.13), kind.lessThan(0.85).select(vec3(0.02), vec3(0.26, 0.06, 0.05))));
    const own: N = is(Region.steel).select(vec3(0.045), bag.select(carrier, paper.select(vec3(0.7, 0.67, 0.6), drop.or(ember).select(vec3(0.03), card.select(vec3(0.36, 0.23, 0.12), wood.select(vec3(0.2, 0.1, 0.045), paint.gear.rgb)))))).toVar();
    // Newspapers are dark sheets with print that shines: five columns a page, headlines, a picture.
    const sheet: N = is(Region.news);
    const page: N = q.mul(vec2(2, 1)).toVar();
    const leaf: N = page.x.floor().add(seed.mul(31).floor()).toVar();
    const [px, py]: [N, N] = [page.x.fract().toVar(), q.y.oneMinus().toVar()];
    const col: N = px.sub(0.05).mul(5.55).toVar();
    const head: N = py.lessThan(0.2);
    const row: N = py.mul(head.select(float(12), float(64))).toVar();
    const word: N = px.mul(head.select(float(15), float(52))).add(rand(vec2(row.floor(), leaf)).mul(9)).floor();
    const ink: N = smoothstep(0.12, 0.3, row.fract()).mul(smoothstep(0.75, 0.9, row.fract()).oneMinus())
      .mul(rand(vec2(word, row.floor().add(leaf.mul(77)))).greaterThan(head.select(float(0.25), float(0.16))).select(float(1), float(0)))
      .mul(head.select(float(0.95), smoothstep(0.04, 0.07, col.fract()).mul(smoothstep(0.93, 0.96, col.fract()).oneMinus()).mul(0.55)));
    const photo: N = col.greaterThan(2.05).and(col.lessThan(4.95)).and(py.greaterThan(0.24)).and(py.lessThan(0.52));
    const inside: N = px.greaterThan(0.05).and(px.lessThan(0.95)).and(py.greaterThan(0.045)).and(py.lessThan(0.955));
    const tone: N = mix(vec3(0.1, 0.35, 0.8), vec3(1, 0.45, 0.25), py.sub(0.24).mul(3.6).add(fold.z.sub(0.5)).clamp());
    own.assign(sheet.select(vec3(0.02, 0.022, 0.025), own));
    glow.addAssign(sheet.and(inside).select(photo.select(tone.mul(clouds(page.mul(vec2(17, 23)).add(leaf)).mul(0.8).add(0.2)), vec3(0.62, 0.85, 1).mul(ink)).mul(0.12), vec3(0.005, 0.007, 0.009)));
    // Pale on folds and at the corners of bags.
    own.assign(mix(own, aged(own, smoothstep(0.5, 0.95, fold.z).mul(0.35), fold.z), gear.select(float(1), float(0))));
    // Umbrellas: plain, with a band along the rim, in two colours by turns, or dotted.
    const pattern: N = paint.gear.w;
    const panel: N = q.x.mul(8.01).floor().mod(2);
    const dots: N = flat.mul(14).fract().sub(0.5).length().lessThan(0.17).select(float(1), float(0));
    const second: N = pattern.lessThan(0.5).select(float(0), pattern.lessThan(1.5).select(smoothstep(0.84, 0.85, q.y).mul(smoothstep(0.93, 0.94, q.y).oneMinus()), pattern.lessThan(2.5).select(panel, dots))).mul(canopy.select(float(1), float(0)));
    own.assign(mix(own, luma(own).lessThan(0.12).select(vec3(0.42, 0.41, 0.38), vec3(0.02, 0.022, 0.026)), second));
    own.assign(is(Region.gear).and(flags.shiftRight(24).bitAnd(8).notEqual(uint(0))).select(vec3(0.02, 0.021, 0.024), own));
    albedo.assign(own.mul(fold.z.mul(0.4).add(0.8)).mul(mix(float(1), thread.z.mul(2), wool)).mul(joined.mul(0.45).oneMinus()).mul(rib.select(cos(round.mul(64)).mul(0.18).add(0.82), float(1))).mul(mix(float(1), float(0.62), damp.mul(0.8))));
    const dry: N = canopy.or(bag).select(float(0.62), gear.or(paper).or(card).or(wood).select(float(0.86), drop.select(float(0.07), sheet.select(float(0.2), float(0.34)))));
    rough.assign(mix(dry, dry.min(0.36), damp.mul(0.8)).sub(d.z.mul(0.24)));
    s.soft.assign(rib.select(float(0.5), canopy.or(bag).select(float(0.75), float(0))));
    s.metal.assign(is(Region.steel).select(float(0.6), float(0)));
    s.f0.assign(mix(mix(vec3(0.04), vec3(0.02), wool.max(gear.select(float(1), float(0)))), vec3(0.4), s.metal));
    // A lit phone, and what little glows of itself.
    glow.addAssign(ember.select(vec3(0.5, 0.1, 0.015), vec3(0)));
    glow.addAssign(is(Region.glow).select(shine(paint.accent), vec3(0)));
    const lines: N = smoothstep(0.35, 0.65, rand(vec2(q.x.mul(5).floor().mul(3.1).add(seed.mul(9)), q.y.mul(24).floor())));
    glow.addAssign(is(Region.screen).select(vec3(0.5, 0.72, 1).mul(lines.mul(0.7).add(0.3)).mul(weather.z).mul(0.2), vec3(0)));
  };

  /**
   * Raincoats: folds as tools/assets/people/folds.mjs lays them out, the trunk on the left, a sleeve on the right, and all that is sewn on, by the cuts of wardrobe.mjs.
   * Returns how milky it is, about 1, how much of a seam or a press stud there is, how wet it is, and how much an edge above shades it.
   */
  const plastic = (n: N, rough: N, wet: N): N => {
    const q: N = (uv() as N).toVar();
    const flat: N = q.mul(vec2(1.25, 2.2)).toVar();
    const { across, down } = frame(flat);
    const height: N = q.y.mul(2.2).toVar();
    const smooth: N = n.toVar();
    const sleeve: N = flags.bitAnd(uint(SLEEVE)).notEqual(uint(0)).toVar();
    const cut: N = flags.shiftRight(28).toVar();
    /** A number for each: parka, trench coat, anorak, slicker, cagoule, belted; a poncho has nothing sewn on. */
    const by = (...v: number[]): N => v.reduceRight((rest: N, x, k) => cut.equal(uint(k)).select(float(x), rest), float(0));
    const poncho: N = cut.greaterThan(uint(5)).toVar();
    const lies: N = sleeve.select(vec2(q.x.div(0.48).add(16 / 15), height.sub(0.16).div(0.88)), vec2(q.x.div(0.96), height.sub(0.3).div(1.55))).mul(vec2(15 / 32, 1)).add(vec2(1 / 64, 0));
    const folds: N = shared('folds', lies).toVar();
    // Where a sleeve is sewn in and on top of the shoulders the charts do not meet.
    const even: N = sleeve.select(smoothstep(ARMHOLE, ARMHOLE + 0.08, height), smoothstep(0.95, 0.6, n.y));
    const crumpled: N = shared('cloth', flat.mul(1.9).add(seed)).toVar();
    // It gathers at a belt, and in rings at elbows and cuffs.
    const bell = (off: N, wide: number): N => off.div(wide).pow2().negate().exp();
    const belted: N = by(0, 1, 0, 0, 0, 1).toVar();
    const pulled: N = shared('cloth', sleeve.select(vec2(flat.x.mul(0.9), height.mul(6)), vec2(flat.x.mul(5), height.mul(0.8))).add(seed)).xy.mul(2).sub(1).mul(sleeve.select(vec2(0, bell(height.sub(ELBOW), 0.08).add(bell(height.sub(CUFF), 0.06).mul(0.7))), vec2(bell(height.sub(BELT), 0.1).mul(belted), 0)));
    const slope: N = folds.xy.mul(2).sub(1).mul(1.2).mul(poncho.select(float(0), even)).add(crumpled.xy.mul(2).sub(1).mul(0.2)).add(pulled).toVar();
    // Rain lies on hood and shoulders and runs down in streaks; the rest stays dry.
    const over: N = sleeve.select(smoothstep(0.62, 0.3, height), smoothstep(1.12, 1.42, height));
    const streak: N = clouds(vec2(flat.x.mul(34), height.mul(2.2).add(seed.mul(9)))).smoothstep(0.62, 0.8).mul(sleeve.select(float(0), smoothstep(0.8, 1.35, height))).mul(0.42);
    const soaking: N = wet.mul(smoothstep(0.3, 0.6, upward(n).mul(over.mul(0.8).add(0.2)).add(crumpled.z.sub(0.5).mul(0.5))).max(streak)).toVar();
    const d: N = beads(flat, soaking.mul(0.6), soaking.mul(0.45).add(wet.mul(0.04)));
    n.assign(n.add(across.mul(slope.x.add(d.x.mul(0.7)))).add(down.mul(slope.y.add(d.y.mul(0.7)))).normalize());
    rough.assign(mix(float(0.36), float(0.2), soaking).sub(d.z.mul(0.09)));
    // Finer than a pixel they would only flicker.
    const pixel: N = (flat.dFdx() as N).abs().add((flat.dFdy() as N).abs()).length().mul(G.fine).toVar();
    const fine: N = smoothstep(0.007, 0.0026, pixel).toVar();
    const trunk: N = sleeve.or(poncho).select(float(0), float(1)).toVar();
    const shaded: N = float(0).toVar();
    const seam = (off: N, dir: N, on: N = trunk): N => {
      const at: N = off.div(0.0026);
      const deep: N = at.mul(at).negate().exp().mul(on).mul(fine).toVar();
      n.assign(n.add(dir.mul(at.mul(deep).mul(0.9))).normalize());
      return deep;
    };
    /** Something flat sewn on, `half` as large: its edge catches light and throws a shadow, most of it below. Returns where it is. */
    const panel = (off: N, half: N, on: N): N => {
      const past: N = off.abs().sub(half).toVar();
      const level: N = past.y.greaterThan(past.x).toVar();
      const beyond: N = past.x.max(past.y).toVar();
      const wide: N = pixel.max(0.003).toVar();
      const lip: N = beyond.div(wide).pow2().negate().exp().mul(0.0034).div(wide).mul(on);
      n.assign(n.add(level.select(down.mul(off.y.sign()), across.mul(off.x.sign())).mul(lip)).normalize());
      const below: N = level.select(off.y.lessThan(0).select(float(0.26), float(0.1)), float(0.2));
      shaded.assign(shaded.max(smoothstep(pixel.add(0.007), 0, beyond).mul(step(0, beyond)).mul(below).mul(on).mul(smoothstep(0.03, 0.01, pixel))));
      return step(beyond, 0).mul(on).toVar();
    };
    const side: N = q.x.sub(0.48).mul(1.25).toVar();
    const mid: N = side.abs().toVar();
    const pocket: N = height.sub(by(0.9, 0.92, 1.2, 0.88, 0.84, 0.92)).toVar();
    // Seen from the side the folds would tear pockets into zigzags.
    const flush: N = trunk.mul(smoothstep(0.011, 0.004, pixel)).toVar();
    panel(vec2(mid.sub(0.165), pocket.add(0.085)), vec2(0.074, 0.085), flush.mul(by(0.5, 0, 0, 0.5, 0, 0)));
    panel(vec2(mid.sub(by(0.165, 0.17, 0, 0.165, 0, 0.16)), pocket), vec2(by(0.08, 0.014, 0.11, 0.08, 0.14, 0.014), by(0.028, 0.08, 0.026, 0.024, 0.09, 0.075)), flush);
    panel(vec2(0, height.sub(1.5)), vec2(9, cos(mid.mul(9)).mul(0.02).add(0.2)), trunk.mul(by(0.8, 1, 0, 0, 0.8, 0)));
    const front: N = panel(vec2(side.sub(by(0.02, 0.05, 0, 0.02, 0, 0.018)), height.sub(by(0.8, 0.8, 1.32, 0.8, 1.32, 0.8))), vec2(by(0.034, 0.075, 0.02, 0.04, 0.018, 0.03), by(0.64, 0.64, 0.2, 0.64, 0.2, 0.64)), trunk);
    // A belt is pulled tight.
    n.assign(mix(n, smooth, smoothstep(0.026, 0.02, height.sub(BELT).abs()).mul(trunk).mul(belted).mul(0.8)).normalize());
    const belt: N = panel(vec2(0, height.sub(BELT)), vec2(9, 0.021), trunk.mul(belted));
    const buckle: N = panel(vec2(side.sub(0.03), height.sub(BELT)), vec2(0.024, 0.027), trunk.mul(belted));
    panel(vec2(0, height.sub(CUFF)), vec2(9, 0.013), sleeve.select(float(1), float(0)).mul(by(1, 1, 0, 0, 0, 1)));
    // Slickers are held by clasps, the others by press studs or a zip.
    const step15: N = height.div(0.15).fract().sub(0.5).mul(0.15).toVar();
    const clasp: N = panel(vec2(side.sub(0.035), step15), vec2(0.03, 0.009), trunk.mul(by(0, 0, 0, 1, 0, 0)).mul(step(height, 1.36)));
    const zip: N = smoothstep(0.004, 0.002, mid).mul(front).mul(by(0, 0, 1, 0, 1, 0)).mul(fine);
    const welt: N = seam(mid.sub(0.3), across).max(seam(mid.sub(0.592), across)).max(seam(height.sub(NECK), down, trunk.mul(by(1, 0, 1, 0, 1, 1)))).max(seam(height.sub(0.545), down)).max(seam(height.sub(ARMHOLE), down, trunk.oneMinus()));
    const stud: N = smoothstep(0.0075, 0.006, vec2(mid.sub(by(0.02, 0.06, 0, 0, 0, 0.018)), height.div(0.13).fract().sub(0.5).mul(0.13)).length()).mul(trunk).mul(fine).mul(smoothstep(1.36, 1.35, height)).mul(by(1, 1, 0, 0, 0, 1)).mul(belt.oneMinus());
    shaded.assign(shaded.max(belt.mul(0.16)).max(buckle.max(clasp).mul(0.6)).max(zip.mul(0.6)));
    return vec4(folds.z.mul(2).clamp(0.5, 1.5), welt.mul(0.25).max(stud.mul(0.8)), soaking, shaded);
  };

  // Runs first; every other slot reads the variables it fills.
  m.colorNode = Fn(() => {
    const n: N = (normalWorldGeometry as N).toVar();
    const view: N = (cameraPosition as N).sub(positionWorld).normalize().toVar();
    const wet: N = (G.wet as N).mul(weather.y).toVar();
    s.ao.assign(shade);
    s.metal.assign(0);
    s.f0.assign(vec3(0.04));
    s.soft.assign(0.35);
    body.flesh.assign(vec3(0));
    body.strand.assign(0);
    body.along.assign(vec3(0, 1, 0));
    glow.assign(vec3(0));
    cover.assign(1);
    there.assign(1);
    const albedo: N = vec3(0.1).toVar();
    const rough: N = float(0.6).toVar();
    /** For techwear.ts; `flat`: a chart in metres. */
    const skin = (flat: N): Skin => ({ s, n, albedo, rough, glow, view, at: rest, flat, ...frame(flat), seed, shared });
    const lit = (): void => {
      litBy(uint(paint.worn.y), rest.sub(eyes), (v) => vec3(...([0, 1, 2].map((k) => v.dot(wearer.side(HEAD, k, slot))) as [N, N, N])), () => {
        const pole: N = wearer.side(b.poser.boneCount + Socket.umbrella, 1, slot).toVar();
        const from: N = positionWorld.sub(wearer.socket(Socket.umbrella, slot)).toVar();
        return pole.mul(from.dot(pole).clamp(0.05, 0.58)).sub(from);
      }, n, albedo, glow, paint.accent);
    };

    if (draws === 'cards') {
      const c: N = picture.rgb;
      // Strands stand out against the lock they lie in.
      const beside: N = above.equal(uint(3)).select(luma(tress()).max(0.004), above.greaterThan(uint(0)).select(around(tex.color.map), around(tex.extra.map)));
      const strand: N = luma(c).div(beside).clamp(0.25, 1.9).toVar();
      s.albedo.assign(locks(c, strand).mul(mix(float(1), float(0.6), wet)).min(0.7));
      hair(n, strand, float(1), wet, (up) => {
        // A lock runs where its edge does not change.
        const [px, py] = [(positionWorld as N).dFdx(), (positionWorld as N).dFdy()];
        const [ex, ey] = [lock.x.dFdx(), lock.x.dFdy()];
        const ahead: N = lock.y.dFdx().mul(ey).sub(lock.y.dFdy().mul(ex)).sign();
        return isLock.select(px.mul(ey).sub(py.mul(ex)).mul(ahead).normalize(), combed(up));
      });
      s.normal.assign(n);
      return vec4(s.albedo, 1);
    }

    if (draws === 'vinyl') {
      const tint: N = vec4(0.42, 0.45, 0.47, 0.12).toVar();
      const edge: N = float(0).toVar();
      const creased: N = float(1).toVar();
      If(is(Region.coat), () => {
        const made: N = plastic(n, rough, wet).toVar();
        tint.assign(paint.coat.mul(vec4(1, 1, 1, made.x.mul(made.x))));
        edge.assign(made.y.max(made.w.mul(0.12)));
        creased.assign(made.x.smoothstep(0.85, 1.4));
        there.assign(paint.finish.z.greaterThan(0).select(float(1), (G.rain as N).smoothstep(0.1, 0.14)));
      }).Else(() => {
        plain(n, albedo, rough, wet);
      });
      // Folds are milky where they pile up, so no rim runs round evenly.
      const graze: N = n.dot(view).abs().clamp().oneMinus().mul(creased).toVar();
      // A little milky, more so where one looks along it.
      albedo.assign(mix(tint.rgb.mul(tint.w.mul(1.5)).mul(graze.mul(0.8).add(1)), vec3(0.5), edge));
      rough.assign(rough.min(0.2).max(0.09));
      s.f0.assign(vec3(0.05));
      s.soft.assign(0.8);
      s.metal.assign(0);
      glow.assign(vec3(0));
      lit();
      cover.assign(graze.pow(2).mul(0.25).add(tint.w).add(edge).min(0.95));
      s.albedo.assign(albedo);
      s.rough.assign(rough);
      s.normal.assign(n);
      return vec4(albedo, 1);
    }

    If(region.greaterThanEqual(uint(Region.shell)), () => {
      machined(Object.fromEntries((['shell', 'alloy', 'rubber', 'lens'] as const).map((k) => [k, is(Region[k]).select(float(1), float(0))])) as Record<'shell' | 'alloy' | 'rubber' | 'lens', N>, paint.chrome, wet, skin((uv() as N).mul(vec2(1.25, 2.2))));
    }).ElseIf(region.greaterThan(uint(Region.coat)), () => {
      plain(n, albedo, rough, wet);
    }).ElseIf(is(Region.coat), () => {
      const made: N = plastic(n, rough, wet).toVar();
      s.ao.mulAssign(made.x.min(1).mul(made.w.oneMinus()));
      albedo.assign(paint.coat.rgb.mul(made.x.mul(0.3).add(0.7)).mul(made.y.mul(0.5).add(1)).mul(made.w.mul(-0.6).add(1)).mul(made.z.mul(-0.22).add(1)));
      // Nylon: duller than plastic, but for slickers.
      rough.mulAssign(flags.shiftRight(28).equal(uint(3)).select(float(1.4), float(1.8)));
      If(paint.finish.z.greaterThan(0), () => {
        finished(paint.finish.z, paint.coat.rgb.mul(made.y.mul(0.5).add(1)).mul(made.w.mul(-0.6).add(1)), made.z, skin((uv() as N).mul(vec2(1.25, 2.2))));
      });
      If(paint.finish.w.greaterThan(0), () => {
        trimmed(paint.finish.w, bool(false), paint.worn.z.greaterThan(0.5), paint.accent, skin((uv() as N).mul(vec2(1.25, 2.2))));
      });
    }).Else(() => {
      const { across, down } = frame(uv());
      const hat: N = is(Region.hard);
      /** `Finish`; the weave of what they were photographed in goes. */
      const kind: N = is(Region.upper).select(paint.finish.x, is(Region.lower).select(paint.finish.y, float(0))).toVar();
      const woof: N = kind.greaterThan(0).select(float(0), float(1)).toVar();
      // Hats lie where others keep their hair.
      const c: N = hat.select(cutOut(), (personColor as N)(texture(tex.color.map), texture(tex.color.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, layer.bitAnd(1), place, ...steps())).toVar();
      const r: N = hat.select(vec3(0.5, 0.5, 0.45), (personRelief as N)(texture(tex.relief.map), texture(tex.near.relief.map), texture(tex.near.relief.map), uv(), layer, place, ...steps(kind.greaterThan(0).select(float(5), float(1))))).toVar();
      const cloth: N = is(Region.upper, Region.lower, Region.shoe);
      const flesh: N = is(Region.skin, Region.scalp);
      const head: N = layer.bitAnd(1).equal(uint(1));
      const hairy: N = flesh.and(head).select(c.a.sub(8 / 255).mul(255 / 247).clamp(), float(0)).toVar();

      // Threads and pores are finer than the photographs.
      const piece: N = layer.shiftRight(1).mul(3).add(region.clamp(uint(1), uint(3)).sub(1)).mul(2);
      const sewn: N = b.cloth.element(piece).toVar();
      const feel: N = b.cloth.element(piece.add(1)).toVar();
      const thread: N = numbered(sewn.x, (uv() as N).mul(sewn.y)).toVar();
      const skinned: N = (uv() as N).mul(head.select(float(1), float(3))).toVar();
      const [tight, loose]: [N, N] = [shared('pores', skinned.mul(34)).toVar(), shared('pores', skinned.mul(9).add(0.37)).toVar()];
      const pores: N = tight.mul(0.5).add(loose.mul(0.5)).toVar();
      const bare: N = hairy.oneMinus().mul(flesh.select(float(1), float(0))).toVar();
      const fine: N = thread.xy.mul(2).sub(1).mul(feel.z).mul(cloth.select(woof.mul(0.7), float(0))).add(pores.xy.mul(2).sub(1).mul(bare).mul(0.9));
      const woven: N = feel.x.greaterThan(0.6);
      // Soft cloth has soft folds. Locks are painted; their relief would break the shine into shards.
      const folds: N = woven.select(is(Region.lower).select(float(0.85), float(1)), float(1.35));
      const slope: N = r.xy.mul(2).sub(1).mul(cloth.select(folds, hairy.mul(-0.65).add(1))).add(fine).toVar();
      n.assign(n.add(across.mul(slope.x)).sub(down.mul(slope.y)).normalize());
      const gloss: N = r.z.mul(r.z).toVar();

      const around: N = luma(texture(tex.color.map, uv()).depth(layer).bias(cloth.select(float(5), float(3))).rgb).max(0.004).toVar();
      const detail: N = luma(c.rgb).div(around).clamp(0.3, 1.8).toVar();
      // Dyed cloth keeps the folds and weave of the photograph.
      const dye: N = is(Region.upper).select(paint.upper, is(Region.shoe).select(vec4(vec3(0.22, 0.2, 0.18), 1), paint.lower)).toVar();
      const dyed: N = mix(c.rgb, vec3(luma(c.rgb)), dye.w.sub(1).max(0)).mul(dye.rgb).toVar();
      // Nor is what is black under a vent or a lapel seen through the dye.
      const deep: N = luma(dye.rgb).smoothstep(1.6, 5).mul(dye.w.min(1)).mul(around).mul(0.4).div(luma(c.rgb).max(1e-4)).max(1);
      dyed.mulAssign(deep);
      const cap: N = luma(dyed).max(1e-4);
      c.rgb.assign(mix(c.rgb, dyed.mul(cap.min(0.55).div(cap)), dye.w.min(1).mul(c.a).mul(cloth.select(float(1), float(0)))));
      const grime: N = shared('cloth', (uv() as N).mul(1.7).add(seed)).z.toVar();
      c.rgb.assign(mix(c.rgb, aged(c.rgb, detail.sub(1.05).mul(1.2).clamp(), grime), cloth.select(c.a, float(0))));

      // Water lies on what faces up, runs over the face, and splashes from the street.
      const streak: N = shared('cloth', (uv() as N).mul(vec2(7, 0.9)).add(seed)).z.mul(0.6).add(grime.mul(0.4)).sub(0.5).toVar();
      const upward: N = (normalWorldGeometry as N).y.add(streak.mul(0.3)).toVar();
      const run: N = wearer.socket(Socket.head, slot).y.sub(positionWorld.y).add(streak.mul(0.5)).smoothstep(0.16, 0.6).oneMinus().mul(head.select(float(0.8), float(0)));
      const splash: N = positionWorld.y.sub(wearer.channel(0, slot).y).add(streak.mul(0.12)).smoothstep(0.1, 0.25).oneMinus().mul(0.8);
      const damp: N = wet.mul(smoothstep(0.3, 0.85, upward).max(run).max(splash)).toVar();
      // Beads that catch light on shoulders and wet skin.
      const bead: N = drops((uv() as N).mul(cloth.select(float(420), float(150))), damp.mul(cloth.select(woof.mul(0.4), hairy.oneMinus().mul(0.09)))).toVar();
      n.assign(n.add(across.mul(bead.x).add(down.mul(bead.y)).mul(cloth.select(float(0.45), float(0.6)))).normalize());
      const worn: N = thread.z.mul(2).sub(1).mul(feel.z).mul(0.8).add(1).clamp(0.3, 1.8);
      albedo.assign(c.rgb.mul(cloth.select(worn.mul(mix(float(1), float(0.5), damp)), float(1))));
      const dry: N = cloth.select(woven.select(feel.x.add(grime.sub(0.5).mul(0.1)).clamp(0.8, 0.95), feel.x.sub(gloss.mul(0.25)).add(grime.sub(0.5).mul(0.2)).add(float(1).sub(detail).mul(0.12)).max(feel.x)), mix(float(0.86), float(0.42), gloss.mul(2.2).clamp()));
      const lying: N = wet.mul(smoothstep(0.55, 0.95, upward));
      rough.assign(cloth.select(mix(mix(dry, dry.min(feel.y.mul(0.6).add(0.38)), damp.mul(0.75)), float(0.35), lying.mul(0.9)).sub(bead.z.mul(0.15)), dry));
      s.f0.assign(cloth.select(vec3(woven.select(float(0.011), float(0.04))), vec3(0.04)));
      s.soft.assign(cloth.select(feel.y.mul(damp.oneMinus()), float(0)));

      // Skin: oil on forehead, nose and cheekbones, and rain on top of it. Blood shows in nose and ears, and light goes through them.
      const blood: N = float(0).toVar();
      const oil: N = float(0.1).toVar();
      // What colours it: blood in blotches, freckles and moles.
      const stain: N = vec3(0).toVar();
      If(flesh, () => {
        const q: N = skinned.add(seed.mul(7)).toVar();
        const near: N = smoothstep(0.012, 0.004, (skinned.dFdx() as N).abs().add((skinned.dFdy() as N).abs()).length().mul(G.fine)).toVar();
        const flush: N = clouds(q.mul(19)).add(clouds(q.mul(47)).mul(0.7)).add(clouds(q.mul(113)).sub(0.5).mul(0.4).mul(near)).sub(0.85);
        const freckled: N = seed.mul(37.7).fract().smoothstep(0.7, 1).mul(0.6).add(head.select(float(0.04), float(0.2)));
        const brown: N = spots(q.mul(83), freckled, 0.5).mul(0.5).add(spots(q.mul(37).add(0.5), freckled.mul(0.7), 0.3).mul(0.6)).add(spots(q.mul(8), float(0.3), 0.045).mul(1.6)).mul(near);
        stain.assign(vec3(0.16, 0.38, 0.34).mul(flush.mul(head.select(float(0.75), float(1.1)))).add(vec3(0.3, 0.55, 0.75).mul(brown)));
      });
      If(flesh.and(head), () => {
        const at: N = wearer.face(slot).toVar();
        const spot = (x: number, y: number, z: number, wide: number): N => {
          const d: N = vec3(at.x.abs(), at.y, at.z).sub(vec3(x, y, z)).div(wide);
          return d.dot(d).negate().exp();
        };
        const nose: N = spot(0, -0.036, 0.036, 0.018).toVar();
        const ear: N = at.x.abs().smoothstep(0.074, 0.084).mul(at.y.smoothstep(-0.09, -0.06)).mul(at.z.smoothstep(-0.06, -0.04).oneMinus());
        blood.assign(nose.mul(0.7).max(ear).max(spot(0.042, -0.04, 0, 0.022).mul(0.35)).mul(bare));
        oil.assign(nose.max(spot(0, 0.05, 0.02, 0.035)).max(spot(0.045, -0.018, 0, 0.018).mul(0.8)).max(spot(0, -0.068, 0.025, 0.02)).max(0.2));
        // Thin skin round the eyes.
        stain.addAssign(vec3(0.12, 0.17, 0.12).mul(spot(0.03, -0.013, -0.004, 0.011).add(spot(0.018, -0.002, 0, 0.008))));
      });
      // It shines in patches: where it is oily and between its pores.
      const sheen: N = loose.z.smoothstep(0.45, 0.95).mul(1.3).add(0.25).mul(tight.z.mul(0.6).add(0.5)).toVar();
      const skinRough: N = mix(float(0.6), float(0.42), oil).add(sheen.oneMinus().mul(0.12)).clamp(0.36, 0.7).sub(damp.mul(0.14)).sub(bead.z.mul(0.2));
      rough.assign(flesh.select(skinRough, rough));
      albedo.assign(flesh.select(mix(locks(albedo, detail), albedo.mul(paint.skin.rgb).mul(pores.z.mul(0.3).add(0.78)).mul(stain.negate().exp()), hairy.oneMinus()), albedo));
      s.f0.assign(flesh.select(vec3(0.028).mul(sheen.add(damp.mul(0.3))), s.f0));
      albedo.mulAssign(mix(vec3(1), vec3(1.06, 0.8, 0.76), blood));
      body.flesh.assign(vec3(blood.mul(0.5).add(1), 0.36, 0.2).mul(bare));
      // Lids and lips are no deep pits.
      s.ao.assign(flesh.and(head).select(s.ao.max(0.45), s.ao));
      s.rough.assign(rough);
      albedo.mulAssign(hairy.mul(wet).mul(-0.4).add(1));
      hair(n, detail.sub(1).mul(hairy).add(1), hairy, wet);
      rough.assign(s.rough);
      If(flesh.and(paint.marks.x.greaterThan(0).or(paint.marks.y.greaterThan(0))), () => {
        implanted(uint(paint.marks.x), paint.marks.y, rest.sub(eyes), hairy.oneMinus(), paint.accent, paint.chrome, skin(uv()));
      });

      // Eyes: wet, shaded by the upper lid, and red in the corners.
      If(is(Region.eye), () => {
        const ball: N = normalWorldGeometry;
        const lid: N = smoothstep(0.05, 0.75, shade).mul(0.35).add(0.65).mul(ball.dot(wearer.side(HEAD, 1, slot)).smoothstep(0, 0.42).mul(-0.6).add(1)).toVar();
        const white: N = luma(albedo).smoothstep(0.1, 0.22).toVar();
        const corner: N = ball.dot(wearer.side(HEAD, 0, slot)).abs().smoothstep(0.4, 0.8).mul(white);
        albedo.mulAssign(mix(float(0.7), float(1), white).mul(lid).mul(mix(vec3(1), vec3(0.85, 0.58, 0.52), corner)));
        rough.assign(0.09);
        // Too little to be flesh: the lamps put a light into it, see `shineLamps`.
        body.flesh.assign(vec3(0.02, 0, 0));
        s.ao.assign(lid);
        body.along.assign(wearer.side(EYE, 2, slot));
        // One that was replaced has a ring of light round the pupil.
        const off: N = ball.dot(wearer.side(EYE, 2, slot)).clamp(-1, 1).acos().toVar();
        glow.addAssign(shine(paint.accent).mul(smoothstep(0.17, 0.2, off).mul(smoothstep(0.34, 0.28, off))).mul(uint(paint.marks.x).bitAnd(Mark.eye).notEqual(0).and(rest.x.lessThan(0)).select(float(1.2), float(0))));
      });
      If(kind.greaterThan(0).and(c.a.greaterThan(0.5)), () => {
        finished(kind, dye.rgb.mul(detail.mul(0.3).add(0.7)), damp, skin((uv() as N).mul(sewn.y).mul(0.37)));
      });
      const piped: N = uint(paint.marks.x).bitAnd(Mark.piping).notEqual(0).toVar();
      If(is(Region.upper, Region.lower).and(piped.or(paint.finish.w.greaterThan(0))), () => {
        trimmed(is(Region.upper).select(paint.finish.w, float(0)), piped, paint.worn.z.greaterThan(0.5), paint.accent, skin((uv() as N).mul(sewn.y).mul(0.37)));
      });
      // Between the lips it is dark red.
      const mouth: N = is(Region.mouth);
      albedo.assign(mouth.select(albedo.mul(0.6).max(vec3(0.15, 0.05, 0.042)), albedo));
      s.ao.assign(mouth.select(s.ao.max(0.6), s.ao));
    });

    // The phone lights whoever reads it.
    If(weather.z.greaterThan(0.01), () => {
      const to: N = wearer.socket(Socket.phone, slot).sub(positionWorld).toVar();
      const d2: N = to.dot(to).max(0.004);
      glow.addAssign(albedo.mul(vec3(0.5, 0.72, 1)).mul(n.dot(to.div(d2.sqrt())).add(0.25).div(1.25).clamp()).div(d2.add(0.03)).mul(weather.z).mul(0.005));
    });

    lit();

    s.albedo.assign(albedo.max(0.002).min(0.85));
    s.rough.assign(rough.clamp(0.06, 1));
    s.normal.assign(n);
    return vec4(s.albedo, 1);
  })();
  m.emissiveNode = glow;

  if (draws === 'vinyl') {
    // What it reflects is added in full; what it hides follows its cover.
    m.transparent = true;
    m.depthWrite = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    const air: N = fog.transparent(vec3(1), positionWorld).sub(fog.transparent(vec3(0), positionWorld)).x.clamp(0, 1);
    m.outputNode = vec4((output as N).rgb.mul(air), cover).mul(there);
  }
  return m;
}

export const stampNode = (): N => uniform(0, 'uint');
