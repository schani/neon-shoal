import { CustomBlending, type MeshStandardNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type StorageInstancedBufferAttribute } from 'three/webgpu';
import {
  attribute, bool, cameraPosition, cameraWorldMatrix, cos, cross, float, Fn, If, instanceIndex, interleavedGradientNoise, mix, normalGeometry, normalLocal, normalWorldGeometry, output, positionGeometry,
  positionPrevious, positionView, positionWorld, property, screenCoordinate, sin, smoothstep, storage, texture, uint, uniform, unpackUnorm4x8, uv, vec2, vec3, vec4, wgslFn,
} from 'three/tsl';
import type { Fog } from '../../fog/fog';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import type { TextureArray } from '../../textures/textureArray';
import { BodyMaterial, bodyVars, surfaceVars } from './lighting';
import { CHANNELS, type Poser, Socket } from './poser';

/** What a vertex is made of; tools/assets/people/bodies.mjs writes these. */
export const Region = { skin: 0, upper: 1, lower: 2, shoe: 3, scalp: 4, eye: 5, mouth: 6, hard: 7, hair: 8, coat: 9, canopy: 10, gear: 11, screen: 12, glow: 13, steel: 14, drop: 15, bag: 16, paper: 17, ember: 18, card: 19, wood: 20, cap: 21, rib: 22, news: 23 } as const;
/** Cloth by the look of it: roughness when dry, down on it, how strongly its threads show, metres until it repeats. */
export const FABRICS = {
  wool: [0.96, 0.5, 1.3, 0.4],
  denim: [0.92, 0.1, 1.2, 0.36],
  jersey: [0.93, 0.15, 0.8, 0.36],
  sweat: [0.95, 0.2, 1.2, 0.36],
  knit: [0.96, 0.35, 1.5, 0.4],
  twill: [0.8, 0.08, 0.8, 0.36],
  poplin: [0.84, 0.08, 0.6, 0.36],
  leather: [0.48, 0, 1, 0.4],
} as const;
export type Fabric = keyof typeof FABRICS;
/** Pictures shared by everybody, after the avatars' among the near reliefs. */
export const SHARED = ['cloth', 'folds', 'pores', ...(Object.keys(FABRICS) as Fabric[])] as const;

/** vec4 per person: dye for jacket, trousers, hair (ratio to the photographed colour, share); coat colour, gloss; accent, power; skin gain, cut of the coat (see coatCut); bag, mask or umbrella, print. */
export const PAINTS = 7;
export const Paint = { upper: 0, lower: 1, hair: 2, coat: 3, accent: 4, skin: 5, gear: 6 } as const;

/** How long a coat is, 0.3 to 0.98 of the longest, and what is special about it, packed into one number. */
export const coatCut = (length: number, { belt = false, tape = false, piping = false }): number => length + (belt ? 1 : 0) + (tape ? 4 : 0) + (piping ? 8 : 0);
/** Where coats begin to be cut, and where the longest ends: metres above the ground. */
const WAIST = 1.02;
const HEM = 0.45;
/** Length at which a coat covers what ends at a height. */
export const coatOver = (hem: number): number => Math.min(0.98, (WAIST - hem) / (WAIST - HEM) + 0.08);
const SLEEVE = 1 << 25;
/** Where on the chart of a sleeve it is sewn in, in the metres of `height`. */
const ARMHOLE = 0.22;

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
  /** Metres that a stored position of 1 stands for. */
  scale: number;
  /** Frame number the bones were posed for. */
  stamp: N;
}

const read = (a: StorageInstancedBufferAttribute, type = 'vec4'): N => (storage(a, type as 'vec4') as N).toReadOnly();

/** Vertex side: who is drawn, and their skin in the world. */
export class Wearer {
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

  paint(p: number, who: N = this.who): N {
    return this.paints.element(who.mul(PAINTS).add(p));
  }

  /** Texture layer, region, openness, cover: a byte each. */
  get flags(): N {
    return this.rig.z;
  }

  /** Set in the flags of a coat's sleeves. */
  get sleeve(): N {
    const bone: N = this.rig.x.bitAnd(255);
    return this.flag(1).equal(uint(Region.coat)).and(bone.greaterThanEqual(7)).and(bone.lessThan(14)).select(uint(SLEEVE), uint(0));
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
      const cut: N = this.paint(Paint.skin).w.toVar();
      const long: N = cut.fract().toVar();
      const p: N = (positionGeometry as N).mul(this.b.scale).add(vec3(0, 1, 0)).toVar();
      const hidden: N = p.y.greaterThan(float(WAIST).sub(long.mul(WAIST - HEM))).select(float(1), float(0));
      const under: N = smoothstep(0.7, 0.8, this.channel(5).z).mul(this.flag(3).bitAnd(1).toFloat()).mul(hidden);
      const trunk: N = smoothstep(0.26, 0.18, p.x.abs()).toVar();
      p.addAssign(n.mul(this.channel(1).y.mul(cloth).sub(under.mul(trunk.mul(0.03).add(0.015)))));
      // Lapels and pockets would still show: the trunk shrinks towards its middle as well.
      const slim: N = under.mul(trunk).mul(-0.22).add(1);
      p.assign(p.add(vec3(0, 0, 0.02)).mul(vec3(slim, 1, slim)).sub(vec3(0, 0, 0.02)));
      If(region.equal(uint(Region.coat)), () => {
        const below: N = float(WAIST).sub(p.y).max(0).toVar();
        const belted: N = uint(cut).bitAnd(1).toFloat();
        const wide: N = this.channel(1).z.mul(83.1).fract().mul(0.24).sub(0.2).mul(long);
        p.assign(p.mul(vec3(below.mul(wide).add(1), 1, below.mul(wide).add(1))).add(vec3(0, below.mul(long.oneMinus()), 0)));
        p.subAssign(n.mul(belted.mul(0.022).mul(p.y.sub(WAIST + 0.04).div(0.05).pow(2).negate().exp())));
      });
      const furled: N = bone.bitAnd(255).equal(uint(poser.boneCount + Socket.umbrella)).select(mix(float(0.09), float(1), this.channel(6).w), float(1));
      p.assign(p.mul(vec3(furled, 1, furled)));
      const rows = (from: N): N[] => [0, 1, 2].map((r) => blend(from, r).toVar());
      const apply = ([x, y, z]: N[]): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
      const now = rows(poser.now);
      (normalLocal as N).assign(vec3(now[0].xyz.dot(n), now[1].xyz.dot(n), now[2].xyz.dot(n)).add(vec3(0, 1e-6, 0)).normalize());
      const here: N = apply(now).toVar();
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

export const luma = (c: N): N => c.dot(vec3(0.2126, 0.7152, 0.0722));
/** Cloth that has been worn and washed: paler where it stands out, by 0..1, blotched by dirt, 0..1. Black stays black. */
const aged = (c: N, raised: N, grime: N): N => {
  const pale: N = raised.mul(luma(c).smoothstep(0.03, 0.1));
  const dull: N = mix(vec3(luma(c)), c, grime.mul(0.25).add(0.8).sub(pale.mul(0.3)));
  return dull.mul(pale.mul(0.22).add(1)).mul(grime.mul(0.5).add(0.72));
};
const rand = (p: N): N => sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453).fract();

/** Directions along which a flat coordinate grows over the surface, from its change across the screen. */
export function frame(q: N): { across: N; down: N } {
  const turn = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;
  const px: N = turn((positionView as N).dFdx()).toVar();
  const py: N = turn((positionView as N).dFdy()).toVar();
  const dx: N = q.dFdx().toVar();
  const dy: N = q.dFdy().toVar();
  const flip: N = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).sign();
  const across: N = px.mul(dy.y).sub(py.mul(dx.y)).mul(flip).toVar();
  const down: N = py.mul(dx.x).sub(px.mul(dy.x)).mul(flip).toVar();
  const unit: N = across.length().max(down.length()).max(1e-12);
  return { across: across.div(unit).toVar(), down: down.div(unit).toVar() };
}

/** Raindrops standing on a surface, one or none per cell: slopes, and how much is drop. */
const drops = (q: N, share: N): N => {
  const cell: N = q.floor();
  const [a, b, c] = [rand(cell), rand(cell.add(17.3)), rand(cell.add(41.7))];
  const size: N = float(0.16).add(c.mul(0.26));
  const from: N = q.fract().sub(0.5).sub(vec2(a, b).sub(0.5).mul(float(1).sub(size.mul(2)))).div(size);
  const inside: N = from.dot(from).oneMinus().max(0).mul(rand(cell.add(73.1)).lessThan(share).select(float(1), float(0)));
  return vec3(from.mul(inside.sqrt()), inside.smoothstep(0, 0.35));
};

/** `cards`: cut-out hair. `vinyl`: clear raincoats and umbrellas, drawn over everything opaque. */
export type Layer = 'solid' | 'cards' | 'vinyl';

/** Skin, cloth, hair and belongings of everybody. */
export function personMaterial(gi: RadianceVolume, fog: Fog, b: PeopleBuffers, tex: PeopleTextures, draws: Layer): MeshStandardNodeMaterial {
  const wearer = new Wearer(b);
  const s = surfaceVars();
  const body = bodyVars();
  const glow: N = property('vec3', 'pGlow');
  const cover: N = property('float', 'pCover');
  const m = new BodyMaterial(s, body, gi);
  m.positionNode = wearer.position();

  // Pixels look their person up themselves: varyings are scarce.
  const flags: N = wearer.flags.bitOr(wearer.sleeve).toVarying('vFlags');
  const layer: N = flags.bitAnd(255);
  const region: N = flags.shiftRight(8).bitAnd(255);
  const shade: N = wearer.flag(2).toFloat().div(255).toVarying('vShade');
  const cast: N = wearer.cast.toVarying('vWho');
  const who: N = cast.bitAnd(4095);
  const slot: N = cast.shiftRight(12);
  const paint = Object.fromEntries(Object.entries(Paint).map(([k, i]) => [k, wearer.paint(i, who)])) as Record<keyof typeof Paint, N>;
  const seed: N = wearer.channel(1, slot).z;
  const weather: N = wearer.channel(6, slot);
  const is = (...r: number[]): N => r.map((v) => region.equal(uint(v))).reduce((x, y) => x.or(y));
  const yaw: N = wearer.channel(0, slot).w;
  /** Hair falls down and back, along the surface. */
  const combed = (n: N): N => {
    const fall: N = vec3(sin(yaw).mul(-0.45), -1, cos(yaw).mul(-0.45));
    return fall.sub(n.mul(n.dot(fall))).add(vec3(0, -1e-3, 0)).normalize();
  };
  const steps = (): N[] => [(uv() as N).dFdx(), (uv() as N).dFdy()];
  /** Cut-out hair and hats are numbered by avatar, bodies and heads by twos. */
  const cutOut = (): N => (personColor as N)(texture(tex.extra.map), texture(tex.extra.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, uint(2), b.close.element(layer), ...steps());
  const place: N = b.close.element(layer.shiftRight(1));
  const numbered = (n: number | N, q: N): N => texture(tex.near.relief.map, q).depth(uint(b.shared).add(uint(n))).xyz;
  const shared = (name: (typeof SHARED)[number], q: N): N => numbered(SHARED.indexOf(name), q);
  const above: N = flags.shiftRight(26).bitAnd(3);
  /** How light the lock around a strand is. */
  const around = (map: N): N => luma(texture(map, uv()).depth(layer).bias(float(3)).rgb).max(0.004);
  /** Stray strands above solid hair: more holes the higher they lie. */
  const strays = (): N => {
    const c: N = (personColor as N)(texture(tex.color.map), texture(tex.color.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, uint(1), place, ...steps());
    const own: N = luma(c.rgb).div(around(tex.color.map));
    const wisp: N = shared('cloth', (uv() as N).mul(vec2(9, 2.5)).add(above.toFloat().mul(0.31))).z;
    const deep: N = above.toFloat().mul(0.28).add(0.42);
    return vec4(c.rgb, c.a.sub(8 / 255).mul(255 / 247).clamp().mul(smoothstep(deep, deep.add(0.35), own.mul(0.55).add(wisp.mul(0.6)))));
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

  /** Turns the surface into hair by `share`. `strand`: how light a strand is beside its neighbours; the dark ones lie deep. */
  const hair = (n: N, strand: N, share: N): void => {
    // Locks are flat cards; together they are as round as the head.
    const round: N = positionWorld.sub(wearer.socket(Socket.head, slot)).sub(vec3(0, 0.08, 0)).normalize();
    n.assign(n.add(round.mul(share.mul(1.6))).normalize());
    const along: N = combed(n).toVar();
    n.assign(n.add((cross as N)(n, along).mul(strand.sub(1).mul(share).mul(0.4))).normalize());
    s.ao.mulAssign(mix(float(1), smoothstep(0.25, 1.15, strand).mul(0.65).add(0.35), share));
    s.rough.assign(mix(s.rough, float(0.8), share));
    s.f0.assign(mix(s.f0, vec3(0.012).mul(strand.pow(3)).mul(smoothstep(0.4, 1, share)).min(0.04), share));
    body.strand.assign(share);
    body.along.assign(along.add(n.mul(strand.sub(1).mul(0.5))).normalize());
  };

  /** Coat, canopy, bag: no photograph, so all of it comes from here. */
  const plain = (n: N, albedo: N, rough: N, wet: N): void => {
    const coat: N = is(Region.coat);
    const canopy: N = is(Region.canopy);
    const [cap, rib] = [is(Region.cap), is(Region.rib)];
    const gear: N = is(Region.gear, Region.cap, Region.rib);
    const q: N = (uv() as N).toVar();
    // Round the pole of an umbrella; elsewhere charts are in metres.
    const spin: N = q.x.mul(8.01 * (Math.PI / 4));
    const flat: N = canopy.select(vec2(cos(spin), sin(spin)).mul(q.y).mul(0.54), q.mul(vec2(1.25, 2.2))).toVar();
    const { across, down } = frame(flat);
    const fold: N = shared('cloth', canopy.select(flat.mul(2.5), flat.mul(coat.select(float(0.8), float(1.65)))).add(seed)).toVar();
    const crease: N = fold.xy.mul(2).sub(1).mul(coat.select(draws === 'vinyl' ? float(0.25) : mix(float(0.12), float(0.05), paint.coat.w), canopy.select(float(0.12), is(Region.news).select(float(0.05), float(0.3)))));
    // Rubber is one even colour, stiff and dull; its folds show in the light alone.
    const rubber: N = coat.select(smoothstep(0.4, 0.6, paint.coat.w), float(0)).toVar();
    const cut: N = uint(paint.skin.w).toVar();
    const has = (bit: number): N => coat.and(cut.bitAnd(uint(bit)).greaterThan(uint(0))).select(float(1), float(0));
    const wool: N = coat.or(rib).select(rubber.oneMinus(), float(0)).toVar();
    const thread: N = numbered(wool.greaterThan(0.5).select(uint(SHARED.indexOf('wool')), uint(SHARED.indexOf('poplin'))), flat.mul(2.5)).toVar();
    const weave: N = thread.xy.mul(2).sub(1).mul(wool.mul(1.1).add(0.25));
    const up: N = n.y.mul(0.5).add(0.5);
    const damp: N = wet.mul(canopy.select(float(1), smoothstep(0.15, 0.8, up))).mul(is(Region.steel).select(float(0.3), float(1))).toVar();
    // Rubber sheds water in beads; woven things soak it up.
    const shed: N = coat.select(paint.coat.w, gear.select(float(0.3), float(1)));
    const d: N = drops(flat.mul(95), damp.mul(0.7).mul(shed.mul(shed))).add(drops(flat.mul(260).add(7.7), damp.mul(0.5)).mul(0.6)).toVar();
    n.assign(n.add(across.mul(crease.x.add(weave.x).add(d.x.mul(0.7)))).sub(down.mul(crease.y.add(weave.y).sub(d.y.mul(0.7)))).normalize());
    // Belts hold a coat together, and work coats have a strip that throws light back.
    const height: N = q.y.mul(2.2).toVar();
    const strap: N = has(1).mul(smoothstep(0.021, 0.024, height.sub(WAIST + 0.04).abs()).oneMinus());
    const strip: N = has(4).mul(smoothstep(0.024, 0.026, height.sub(1.2).abs()).oneMinus());
    // Hats: six panels sewn together, or knitted ribs. Their charts run round the head.
    const round: N = q.x.sub(0.5).div(0.09).toVar();
    const gap: N = round.mul(3 / Math.PI).fract().sub(0.5).toVar();
    const joined: N = cap.select(smoothstep(0.012, 0.045, gap.abs()).oneMinus(), float(0)).toVar();
    n.assign(n.add(across.mul(gap.sign().mul(joined).mul(0.7).add(rib.select(sin(round.mul(64)).mul(0.55), float(0))))).normalize());
    const mid: N = q.x.sub(0.48).abs().mul(1.25).toVar();
    const tailored: N = coat.and(flags.bitAnd(uint(SLEEVE)).equal(uint(0))).select(float(1), float(0)).toVar();
    // Folds as tools/assets/people/folds.mjs lays them out: the trunk on the left, a sleeve on the right. A collar has none.
    const lies: N = tailored.greaterThan(0.5).select(vec2(q.x.div(0.96), height.sub(0.3).div(1.55)), vec2(q.x.div(0.48).add(16 / 15), height.sub(0.16).div(0.88))).mul(vec2(15 / 32, 1)).add(vec2(1 / 64, 0)).toVar();
    const folds: N = shared('folds', lies).toVar();
    const loose: N = coat.and(flags.shiftRight(24).bitAnd(4).equal(uint(0))).select(mix(float(1), float(0.8), rubber), float(0)).toVar();
    const slope: N = folds.xy.mul(2).sub(1).mul(1.2).mul(loose).toVar();
    n.assign(n.add(across.mul(slope.x)).add(down.mul(slope.y)).normalize());
    const lit: N = mix(float(1), folds.z.mul(2), loose).toVar();
    s.ao.mulAssign(lit.min(1));
    // Sewn: a yoke, seams at the sides and down the back, the flap in front, a hem, pockets, sleeves set into the shoulder; buttons where there is no belt.
    const fine: N = smoothstep(0.004, 0.0015, (q.dFdx() as N).abs().add((q.dFdy() as N).abs()).length()).mul(coat.select(float(1), float(0))).toVar();
    const sharp: N = fine.mul(tailored).toVar();
    const seam = (d: N, dir: N, on: N = sharp): N => {
      const at: N = d.div(0.0035);
      const deep: N = at.mul(at).negate().exp().mul(on).toVar();
      n.assign(n.add(dir.mul(at.mul(deep).mul(0.9))).normalize());
      return deep;
    };
    const sewn: N = seam(height.sub(1.31), down).max(seam(mid.sub(0.3), across)).max(seam(mid.sub(0.592), across)).max(seam(mid.sub(0.033), across)).max(seam(height.sub(0.39), down)).max(seam(height.sub(ARMHOLE), down, fine.sub(sharp))).toVar();
    const pocket: N = vec2(mid.sub(0.17), height.sub(0.93).add(mid.sub(0.17).mul(0.25))).toVar();
    const edge: N = pocket.abs().sub(vec2(0.075, 0.013)).toVar();
    const rim: N = edge.max(0).length().add(edge.x.max(edge.y).min(0)).toVar();
    sewn.assign(sewn.max(rim.div(0.003).pow(2).negate().exp().mul(sharp)));
    const lift: N = height.div(0.12).fract().sub(0.5).mul(0.12);
    const knob: N = vec2(q.x.sub(0.48).mul(1.25).sub(0.014), lift).div(0.0105).toVar();
    const button: N = smoothstep(1, 0.8, knob.length()).mul(sharp).mul(height.greaterThan(0.6).and(height.lessThan(1.3)).select(float(1), float(0))).mul(has(1).add(has(8)).clamp().oneMinus()).toVar();
    n.assign(n.add(across.mul(knob.x).add(down.mul(knob.y)).mul(button).mul(0.35)).normalize());
    // Carrier bags are white, brown, black or red.
    const [bag, paper, drop, ember, card, wood] = [is(Region.bag), is(Region.paper, Region.news), is(Region.drop), is(Region.ember), is(Region.card), is(Region.wood)];
    const kind: N = seed.mul(57.31).fract().toVar();
    const carrier: N = kind.lessThan(0.4).select(vec3(0.6, 0.61, 0.6), kind.lessThan(0.65).select(vec3(0.34, 0.23, 0.13), kind.lessThan(0.85).select(vec3(0.02), vec3(0.26, 0.06, 0.05))));
    const own: N = coat.select(paint.coat.rgb, is(Region.steel).select(vec3(0.045), bag.select(carrier, paper.select(vec3(0.7, 0.67, 0.6), drop.or(ember).select(vec3(0.03), card.select(vec3(0.36, 0.23, 0.12), wood.select(vec3(0.2, 0.1, 0.045), paint.gear.rgb))))))).toVar();
    // Newspapers: five columns a page, headlines, a picture.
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
    const print: N = is(Region.news).and(inside).select(photo.select(fold.z.mul(0.5).add(0.35), ink), float(0));
    own.assign(mix(own, vec3(0.035), print));
    // Pale on folds, shoulders and hem, and at the corners of bags.
    const raised: N = smoothstep(0.5, 0.95, fold.z).mul(0.7).add(smoothstep(1.28, 1.5, height).add(smoothstep(0.05, 0, height.sub(0.37).abs())).mul(tailored).mul(0.45)).clamp().mul(paint.coat.w.mul(-0.6).add(1));
    own.assign(mix(own, aged(own, raised, fold.z), coat.or(gear).select(float(1), float(0))));
    // Umbrellas: plain, with a band along the rim, in two colours by turns, or dotted.
    const pattern: N = paint.gear.w;
    const panel: N = q.x.mul(8.01).floor().mod(2);
    const dots: N = flat.mul(14).fract().sub(0.5).length().lessThan(0.17).select(float(1), float(0));
    const second: N = pattern.lessThan(0.5).select(float(0), pattern.lessThan(1.5).select(smoothstep(0.84, 0.85, q.y).mul(smoothstep(0.93, 0.94, q.y).oneMinus()), pattern.lessThan(2.5).select(panel, dots))).mul(canopy.select(float(1), float(0)));
    own.assign(mix(own, luma(own).lessThan(0.12).select(vec3(0.42, 0.41, 0.38), vec3(0.02, 0.022, 0.026)), second));
    own.assign(mix(own.mul(strap.mul(0.5).oneMinus()), vec3(0.55, 0.57, 0.58), strip));
    albedo.assign(own.mul(mix(float(1), lit, float(0.5))).mul(fold.z.mul(0.4).sub(0.2).mul(coat.select(float(0.25), float(1))).mul(rubber.oneMinus()).add(1)).mul(mix(float(1), thread.z.mul(2), wool)).mul(sewn.mul(-0.45).add(1)).mul(button.mul(-0.6).add(1)).mul(joined.mul(0.45).oneMinus()).mul(rib.select(cos(round.mul(64)).mul(0.18).add(0.82), float(1))).mul(mix(float(1), float(0.62), damp.mul(coat.select(paint.coat.w.oneMinus(), float(0.8))))));
    const dry: N = coat.select(mix(float(0.96), float(0.44), paint.coat.w), canopy.or(bag).select(float(0.62), gear.or(paper).or(card).or(wood).select(float(0.86), drop.select(float(0.07), float(0.34)))));
    rough.assign(mix(mix(dry, float(0.35), button), dry.min(0.36), damp.mul(0.8)).sub(d.z.mul(0.24)));
    s.soft.assign(coat.or(rib).select(wool.mul(0.45).add(0.05), canopy.or(bag).select(float(0.75), float(0))));
    s.metal.assign(is(Region.steel).select(float(0.6), strip.mul(0.5)));
    s.f0.assign(mix(mix(vec3(0.04), vec3(0.02), wool.max(gear.select(float(1), float(0)))), vec3(0.4), s.metal));
    // A lit phone, and what little glows of itself.
    glow.addAssign(paint.accent.rgb.mul(paint.accent.w).mul(has(8)).mul(smoothstep(0.034, 0.036, mid).mul(smoothstep(0.039, 0.041, mid).oneMinus())).mul(smoothstep(0.6, 0.62, height)));
    glow.addAssign(ember.select(vec3(0.5, 0.1, 0.015), vec3(0)));
    glow.addAssign(is(Region.glow).select(paint.accent.rgb.mul(paint.accent.w), vec3(0)));
    const lines: N = smoothstep(0.35, 0.65, rand(vec2(q.x.mul(5).floor().mul(3.1).add(seed.mul(9)), q.y.mul(24).floor())));
    glow.addAssign(is(Region.screen).select(vec3(0.5, 0.72, 1).mul(lines.mul(0.7).add(0.3)).mul(weather.z).mul(0.022), vec3(0)));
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
    const albedo: N = vec3(0.1).toVar();
    const rough: N = float(0.6).toVar();

    if (draws === 'cards') {
      const c: N = picture.rgb;
      // Strands stand out against the lock they lie in.
      const lock: N = above.greaterThan(uint(0)).select(around(tex.color.map), around(tex.extra.map));
      const strand: N = luma(c).div(lock).clamp(0.25, 1.9).toVar();
      const dyed: N = mix(c, c.mul(paint.hair.rgb), paint.hair.w);
      s.albedo.assign(dyed.mul(mix(float(1), float(0.6), wet)).mul(strand.mul(0.45).add(0.55)).min(0.7));
      hair(n, strand, float(1));
      s.normal.assign(n);
      return vec4(s.albedo, 1);
    }

    if (draws === 'vinyl') {
      plain(n, albedo, rough, wet);
      const graze: N = n.dot(view).abs().clamp().oneMinus().toVar();
      // Clear, a little milky, whiter where one looks along it.
      albedo.assign(vec3(0.075, 0.08, 0.085).mul(graze.mul(0.8).add(1)));
      rough.assign(rough.min(0.2).max(0.09));
      s.f0.assign(vec3(0.05));
      s.soft.assign(0.8);
      s.metal.assign(0);
      glow.assign(vec3(0));
      cover.assign(graze.pow(2).mul(0.25).add(0.12));
      s.albedo.assign(albedo);
      s.rough.assign(rough);
      s.normal.assign(n);
      return vec4(albedo, 1);
    }

    If(region.greaterThanEqual(uint(Region.coat)), () => {
      plain(n, albedo, rough, wet);
    }).Else(() => {
      const { across, down } = frame(uv());
      const hat: N = is(Region.hard);
      // Hats lie where others keep their hair.
      const c: N = hat.select(cutOut(), (personColor as N)(texture(tex.color.map), texture(tex.color.map), texture(tex.near.color.map), texture(tex.near.heads.map), uv(), layer, layer.bitAnd(1), place, ...steps())).toVar();
      const r: N = hat.select(vec3(0.5, 0.5, 0.45), (personRelief as N)(texture(tex.relief.map), texture(tex.near.relief.map), texture(tex.near.relief.map), uv(), layer, place, ...steps())).toVar();
      const cloth: N = is(Region.upper, Region.lower, Region.shoe);
      const flesh: N = is(Region.skin, Region.scalp);
      const head: N = layer.bitAnd(1).equal(uint(1));
      const hairy: N = flesh.and(head).select(c.a.sub(8 / 255).mul(255 / 247).clamp(), float(0)).toVar();
      // Scalp shows through thin pale hair, but no redder than the hair.
      c.r.assign(mix(c.r, c.r.min(c.g.mul(1.25)), hairy.mul(luma(c.rgb).smoothstep(0.12, 0.3))));

      // Threads and pores are finer than the photographs.
      const piece: N = layer.shiftRight(1).mul(3).add(region.clamp(uint(1), uint(3)).sub(1)).mul(2);
      const sewn: N = b.cloth.element(piece).toVar();
      const feel: N = b.cloth.element(piece.add(1)).toVar();
      const thread: N = numbered(sewn.x, (uv() as N).mul(sewn.y)).toVar();
      const skinned: N = (uv() as N).mul(head.select(float(1), float(3))).toVar();
      const pores: N = shared('pores', skinned.mul(34)).mul(0.6).add(shared('pores', skinned.mul(9).add(0.37)).mul(0.4)).toVar();
      const bare: N = hairy.oneMinus().mul(flesh.select(float(1), float(0))).toVar();
      const fine: N = thread.xy.mul(2).sub(1).mul(feel.z).mul(cloth.select(float(1), float(0))).add(pores.xy.mul(2).sub(1).mul(bare).mul(0.7));
      // Locks are painted; their relief would break the shine into shards.
      const slope: N = r.xy.mul(2).sub(1).mul(cloth.select(float(1.35), hairy.mul(-0.65).add(1))).add(fine).toVar();
      n.assign(n.add(across.mul(slope.x)).sub(down.mul(slope.y)).normalize());
      const gloss: N = r.z.mul(r.z).toVar();

      const around: N = luma(texture(tex.color.map, uv()).depth(layer).bias(cloth.select(float(5), float(3))).rgb).max(0.004).toVar();
      const detail: N = luma(c.rgb).div(around).clamp(0.3, 1.8).toVar();
      // Dyed cloth keeps the folds and weave of the photograph.
      const dye: N = is(Region.upper).select(paint.upper, is(Region.shoe).select(vec4(vec3(0.22, 0.2, 0.18), 1), paint.lower)).toVar();
      const dyed: N = mix(c.rgb, vec3(luma(c.rgb)), dye.w.sub(1).max(0)).mul(dye.rgb);
      const cap: N = luma(dyed).max(1e-4);
      c.rgb.assign(mix(c.rgb, dyed.mul(cap.min(0.55).div(cap)), dye.w.min(1).mul(c.a).mul(cloth.select(float(1), float(0)))));
      // Dark cloth dyed pale would show its shadows as stains.
      const crisp: N = mix(float(0.3), float(-0.45), luma(dye.rgb).smoothstep(1.6, 5).mul(dye.w.min(1)));
      const grime: N = shared('cloth', (uv() as N).mul(1.7).add(seed)).z.toVar();
      c.rgb.assign(mix(c.rgb, aged(c.rgb.mul(detail.pow(crisp)), detail.sub(1.05).mul(1.2).clamp(), grime), cloth.select(c.a, float(0))));

      const damp: N = wet.mul(smoothstep(0.1, 0.75, n.y.mul(0.5).add(0.5))).toVar();
      // Beads that catch light on shoulders and wet skin.
      const bead: N = drops((uv() as N).mul(cloth.select(float(420), float(150))), damp.mul(cloth.select(float(0.4), hairy.oneMinus().mul(0.25)))).toVar();
      n.assign(n.add(across.mul(bead.x).add(down.mul(bead.y)).mul(cloth.select(float(0.45), float(0.8)))).normalize());
      const worn: N = thread.z.mul(2).sub(1).mul(feel.z).mul(0.8).add(1).clamp(0.3, 1.8);
      albedo.assign(c.rgb.mul(cloth.select(worn.mul(mix(float(1), float(0.5), damp)), float(1))));
      const dry: N = cloth.select(feel.x.sub(gloss.mul(0.25)).add(grime.sub(0.5).mul(0.2)).add(float(1).sub(detail).mul(0.12)).max(feel.x.sub(0.08)), mix(float(0.86), float(0.42), gloss.mul(2.2).clamp()));
      rough.assign(cloth.select(mix(dry, dry.min(feel.y.mul(0.6).add(0.38)), damp.mul(0.75)).sub(bead.z.mul(0.2)), dry));
      s.f0.assign(cloth.select(vec3(feel.x.greaterThan(0.6).select(float(0.022), float(0.04))), vec3(0.04)));
      s.soft.assign(cloth.select(feel.y.mul(damp.oneMinus()), float(0)));

      // Skin: oil on the raised parts, and rain on top of it.
      const skinRough: N = mix(float(0.62), float(0.4), gloss.mul(4).clamp()).add(pores.z.oneMinus().mul(0.3)).sub(damp.mul(0.14)).sub(bead.z.mul(0.2));
      rough.assign(flesh.select(skinRough, rough));
      albedo.assign(flesh.select(albedo.mul(mix(mix(vec3(1), paint.hair.rgb, paint.hair.w), paint.skin.rgb.mul(pores.z.mul(0.3).add(0.76)), hairy.oneMinus())), albedo));
      s.f0.assign(flesh.select(vec3(0.028), s.f0));
      body.flesh.assign(vec3(1, 0.36, 0.2).mul(bare));
      s.rough.assign(rough);
      hair(n, detail.sub(1).mul(hairy).add(1), hairy);
      rough.assign(s.rough);

      // Eyes: wet, shaded by their lids, the white never white.
      const eye: N = is(Region.eye);
      const lid: N = smoothstep(0.05, 0.75, shade);
      const spark: N = smoothstep(0.955, 0.985, n.dot(view.add(vec3(0.22, 0.6, 0)).normalize()));
      rough.assign(eye.select(float(0.09), rough));
      albedo.assign(eye.select(albedo.mul(lid.mul(0.45).add(0.3)), albedo));
      glow.addAssign(eye.select(gi.irradiance(positionWorld, view).mul(spark).mul(0.45), vec3(0)));
      s.ao.assign(eye.select(lid.mul(0.6).add(0.2), s.ao));
      albedo.assign(is(Region.mouth).select(albedo.mul(0.45), albedo));
    });

    // The phone lights whoever reads it.
    If(weather.z.greaterThan(0.01), () => {
      const to: N = wearer.socket(Socket.phone, slot).sub(positionWorld).toVar();
      const d2: N = to.dot(to).max(0.004);
      glow.addAssign(albedo.mul(vec3(0.5, 0.72, 1)).mul(n.dot(to.div(d2.sqrt())).add(0.25).div(1.25).clamp()).div(d2.add(0.03)).mul(weather.z).mul(0.0016));
    });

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
    m.outputNode = vec4((output as N).rgb.mul(air), cover);
  }
  return m;
}

export const stampNode = (): N => uniform(0, 'uint');
