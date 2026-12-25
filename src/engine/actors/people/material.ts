import { MeshStandardNodeMaterial, type StorageInstancedBufferAttribute } from 'three/webgpu';
import {
  attribute, bool, cameraPosition, cameraViewMatrix, cameraWorldMatrix, faceDirection, float, Fn, instanceIndex, interleavedGradientNoise, metalness, mix, normalGeometry, normalLocal, normalWorldGeometry, positionGeometry,
  positionPrevious, positionView, positionWorld, property, roughness, screenCoordinate, sin, smoothstep, storage, texture, uint, uniform, unpackUnorm4x8, uv, vec2, vec3, vec4,
} from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { SurfaceVars } from '../../materials/cityLighting';
import type { N } from '../../nodes';
import type { TextureArray } from '../../textures/textureArray';
import { type BodyVars, PeopleLighting } from './lighting';
import type { Poser } from './poser';
import { CHANNELS } from './poser';

/** What a vertex is made of; tools/assets/people/bodies.mjs writes these. */
export const Region = { skin: 0, upper: 1, lower: 2, shoe: 3, scalp: 4, eye: 5, mouth: 6, hard: 7, hair: 8, coat: 9 } as const;

/** vec4 per person: dye for jacket, trousers, hair (ratio to the photographed colour, share); coat colour, gloss; accent, power; skin gain, spare. */
export const PAINTS = 6;
export const Paint = { upper: 0, lower: 1, hair: 2, coat: 3, accent: 4, skin: 5 } as const;

export interface PeopleBuffers {
  poser: Poser;
  /** Person drawn by each instance. */
  cast: StorageInstancedBufferAttribute;
  paint: StorageInstancedBufferAttribute;
  /** Metres that a stored position of 1 stands for. */
  scale: number;
  /** Frame number the bones were posed for. */
  stamp: N;
}

const read = (a: StorageInstancedBufferAttribute, type = 'vec4'): N => (storage(a, type as 'vec4') as N).toReadOnly();

/** Vertex side: who is drawn, and their skin in the world. */
export class Wearer {
  readonly who: N;
  private readonly bones: N;
  private readonly before: N;
  private readonly people: N;
  private readonly paints: N;
  private readonly rig: N = attribute('rig', 'uvec3');

  constructor(private readonly b: PeopleBuffers) {
    this.who = read(b.cast, 'uint').element(instanceIndex);
    this.bones = read(b.poser.bones);
    this.before = read(b.poser.before);
    this.people = read(b.poser.people);
    this.paints = read(b.paint);
  }

  channel(c: number, who: N = this.who): N {
    return this.people.element(who.mul(CHANNELS).add(c));
  }

  paint(p: number, who: N = this.who): N {
    return this.paints.element(who.mul(PAINTS).add(p));
  }

  /** Texture layer, region, openness, cover: a byte each. */
  get flags(): N {
    return this.rig.z;
  }

  flag(byte: number): N {
    return this.rig.z.shiftRight(byte * 8).bitAnd(255);
  }

  /** Skinned position; sets the normal and last frame's position. */
  position(): N {
    return Fn(() => {
      const bone: N = this.rig.x;
      const w: N = (unpackUnorm4x8(this.rig.y) as N).toVar();
      const first: N = this.who.mul(this.b.poser.rows).toVar();
      const at = [0, 1, 2, 3].map((k) => first.add(bone.shiftRight(k * 8).bitAnd(255).mul(3)).toVar());
      const blend = (from: N, r: number): N => at.map((a, k) => from.element(a.add(r)).mul(w.element(k))).reduce((s, v) => s.add(v));
      const n: N = (normalGeometry as N).toVar();
      const region: N = this.flag(1);
      const cloth: N = region.equal(Region.upper).or(region.equal(Region.lower)).select(float(1), float(0));
      const under: N = this.channel(5).z.mul(this.flag(3).bitAnd(1).toFloat());
      const p: N = (positionGeometry as N).mul(this.b.scale).add(vec3(0, 1, 0)).add(n.mul(this.channel(1).y.mul(cloth).sub(under.mul(0.035)))).toVar();
      const rows = (from: N): N[] => [0, 1, 2].map((r) => blend(from, r).toVar());
      const apply = ([x, y, z]: N[]): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
      const now = rows(this.bones);
      (normalLocal as N).assign(vec3(now[0].xyz.dot(n), now[1].xyz.dot(n), now[2].xyz.dot(n)).add(vec3(0, 1e-6, 0)).normalize());
      const here: N = apply(now).toVar();
      (positionPrevious as N).assign((this.b.stamp as N).equal(G.frame).select(apply(rows(this.before)), here));
      return here;
    })();
  }
}

export interface PeopleTextures {
  color: TextureArray;
  relief: TextureArray;
  extra: TextureArray;
}

class PersonMaterial extends MeshStandardNodeMaterial {
  constructor(
    private readonly s: SurfaceVars,
    private readonly body: BodyVars,
    private readonly gi: RadianceVolume,
  ) {
    super();
    this.userData.moves = true;
  }

  override setupLightingModel(): never {
    return new PeopleLighting(this.s, this.body, this.gi) as never;
  }

  override setupVariants(): void {
    (metalness as N).assign(this.s.metal);
    (roughness as N).assign(this.s.rough);
  }
}

const luma = (c: N): N => c.dot(vec3(0.2126, 0.7152, 0.0722));

/** Skin, cloth and hair of everybody. `hair` draws cut-out cards. */
export function personMaterial(gi: RadianceVolume, b: PeopleBuffers, tex: PeopleTextures, hair: boolean): MeshStandardNodeMaterial {
  const wearer = new Wearer(b);
  const s: SurfaceVars = {
    albedo: property('vec3', 'pAlbedo'), metal: property('float', 'pMetal'), normal: property('vec3', 'pNormal'), rough: property('float', 'pRough'), ao: property('float', 'pAo'), f0: property('vec3', 'pF0'), soft: property('float', 'pSoft'),
  };
  const body: BodyVars = { flesh: property('vec3', 'pFlesh'), strand: property('float', 'pStrand'), along: property('vec3', 'pAlong') };
  const glow: N = property('vec3', 'pGlow');
  const m = new PersonMaterial(s, body, gi);
  m.positionNode = wearer.position();

  // Pixels look their person up themselves: varyings are scarce.
  const flags: N = wearer.flags.toVarying('vFlags');
  const layer: N = flags.bitAnd(255);
  const region: N = flags.shiftRight(8).bitAnd(255);
  const shade: N = vec2(wearer.flag(2).toFloat().div(255), wearer.flag(1).equal(Region.scalp).select(float(1), float(0))).toVarying('vShade');
  const who: N = wearer.who.toVarying('vWho');
  const paint = Object.fromEntries(Object.entries(Paint).map(([k, i]) => [k, wearer.paint(i, who)])) as Record<keyof typeof Paint, N>;
  const seed: N = wearer.channel(1, who).z;
  const soaked: N = wearer.channel(6, who).y;
  const is = (r: number): N => region.equal(uint(r));
  const map = (t: TextureArray): N => texture(t.map, uv()).depth(layer);
  const picture: N = hair ? map(tex.extra) : null;

  if (hair) {
    const dither: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
    m.maskNode = bool(picture.a.greaterThan(dither.mul(0.7).add(0.15)));
    m.maskShadowNode = bool(picture.a.greaterThan(0.5));
    m.side = 2;
  }

  // Runs first; every other slot reads the variables it fills.
  m.colorNode = Fn(() => {
    const n: N = (hair ? (normalWorldGeometry as N).mul(faceDirection) : normalWorldGeometry).toVar();
    const view: N = (cameraPosition as N).sub(positionWorld).normalize().toVar();
    const wet: N = (G.wet as N).mul(soaked).toVar();
    s.ao.assign(shade.x);
    s.metal.assign(0);
    s.f0.assign(vec3(0.04));
    s.soft.assign(0.35);
    body.flesh.assign(vec3(0));
    body.strand.assign(0);
    glow.assign(vec3(0));

    // Surface gradient from the screen: no tangents to store.
    const turn = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;
    const px: N = turn((positionView as N).dFdx()).toVar();
    const py: N = turn((positionView as N).dFdy()).toVar();
    const dx: N = (uv() as N).dFdx().toVar();
    const dy: N = (uv() as N).dFdy().toVar();
    const flip: N = dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).sign();
    const across: N = px.mul(dy.y).sub(py.mul(dx.y)).mul(flip).toVar();
    const down: N = py.mul(dx.x).sub(px.mul(dy.x)).mul(flip).toVar();
    const unit: N = across.length().max(down.length()).max(1e-12);
    across.divAssign(unit);
    down.divAssign(unit);

    if (hair) {
      const c: N = picture.rgb;
      const dyed: N = mix(c, c.mul(paint.hair.rgb), paint.hair.w);
      s.albedo.assign(dyed.mul(mix(float(1), float(0.5), wet)).min(0.7));
      s.rough.assign(mix(float(0.48), float(0.3), wet));
      s.normal.assign(n);
      body.strand.assign(1);
      // Locks are painted along v.
      body.along.assign(down.add(n.mul(0.001)).normalize());
      return vec4(s.albedo, 1);
    }

    const hat: N = is(Region.hard);
    // Hats lie where others keep their hair.
    const c: N = hat.select(map(tex.extra), map(tex.color)).toVar();
    const r: N = hat.select(vec3(0.5, 0.5, 0.45), map(tex.relief).xyz).toVar();
    const slope: N = r.xy.mul(2).sub(1).toVar();
    n.assign(n.add(across.mul(slope.x)).sub(down.mul(slope.y)).normalize());
    const gloss: N = r.z.mul(r.z).toVar();

    const upper: N = is(Region.upper);
    const lower: N = is(Region.lower);
    const shoe: N = is(Region.shoe);
    const cloth: N = upper.or(lower).or(shoe);
    const flesh: N = is(Region.skin).or(is(Region.scalp));

    // Dyed cloth keeps the folds and weave of the photograph.
    const dye: N = upper.select(paint.upper, shoe.select(vec4(vec3(0.6), 1), paint.lower)).toVar();
    const dyed: N = c.rgb.mul(dye.rgb);
    const cap: N = luma(dyed).max(1e-4);
    c.rgb.assign(mix(c.rgb, dyed.mul(cap.min(0.55).div(cap)), dye.w.mul(c.a).mul(cloth.select(float(1), float(0)))));

    const sky: N = n.y.mul(0.5).add(0.5);
    const damp: N = wet.mul(smoothstep(0.1, 0.75, sky)).toVar();
    // Beads and runs that catch light on shoulders and hoods.
    const bead: N = sin((uv() as N).x.mul(410).add(seed.mul(50))).mul(sin((uv() as N).y.mul(390))).mul(sin((uv() as N).x.add((uv() as N).y).mul(213))).smoothstep(0.35, 0.6).mul(damp).toVar();

    const rough: N = mix(float(0.86), float(0.42), gloss.mul(2.2).clamp()).toVar();
    const albedo: N = c.rgb.toVar();
    rough.assign(cloth.select(mix(rough, float(0.34), damp.mul(0.7)).sub(bead.mul(0.16)), rough));
    albedo.mulAssign(cloth.select(mix(float(1), float(0.55), damp), float(1)));

    // Skin: oil on the raised parts, and rain on top of it.
    const skinRough: N = mix(float(0.56), float(0.36), gloss.mul(5).clamp()).sub(damp.mul(0.14));
    const hairy: N = shade.y.mul(flesh.select(float(1), float(0))).toVar();
    rough.assign(flesh.select(mix(skinRough, float(0.46), hairy), rough));
    albedo.assign(flesh.select(albedo.mul(mix(mix(vec3(1), paint.hair.rgb, paint.hair.w), paint.skin.rgb, hairy.oneMinus())), albedo));
    body.flesh.assign(flesh.select(vec3(1, 0.36, 0.2).mul(hairy.oneMinus()), vec3(0)));
    body.strand.assign(hairy);
    body.along.assign(down.add(n.mul(0.001)).normalize());
    s.soft.assign(cloth.select(mix(float(0.45), float(0.15), damp), float(0.1)));

    // Eyes: wet, with a lamp always in them.
    const eye: N = is(Region.eye);
    const spark: N = smoothstep(0.93, 0.97, n.dot(view.add(vec3(0.22, 0.6, 0)).normalize()));
    rough.assign(eye.select(float(0.08), rough));
    albedo.assign(eye.select(albedo.mul(0.75), albedo));
    glow.addAssign(eye.select(gi.irradiance(positionWorld, view).mul(spark).mul(0.9), vec3(0)));
    s.ao.assign(eye.select(float(0.7), s.ao));
    albedo.assign(is(Region.mouth).select(albedo.mul(0.45), albedo));

    // Coat: a waxed or rubber shell with its own colour.
    const coat: N = is(Region.coat);
    const crease: N = sin((positionWorld as N).y.mul(31).add(sin((uv() as N).x.mul(23)).mul(2))).mul(0.5).add(0.5);
    albedo.assign(coat.select(paint.coat.rgb.mul(crease.mul(0.15).add(0.85)), albedo));
    rough.assign(coat.select(mix(float(0.72), float(0.24), paint.coat.w).sub(damp.mul(0.1)).sub(bead.mul(0.08)), rough));
    s.soft.assign(coat.select(float(0.25), s.soft));

    s.albedo.assign(albedo.max(0.002).min(0.85));
    s.rough.assign(rough.clamp(0.06, 1));
    s.normal.assign(n);
    return vec4(s.albedo, 1);
  })();
  m.normalNode = (cameraViewMatrix as N).mul(vec4(s.normal, 0)).xyz.normalize();
  m.emissiveNode = glow;
  return m;
}

export const stampNode = (): N => uniform(0, 'uint');
