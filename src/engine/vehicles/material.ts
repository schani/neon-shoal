import { CustomBlending, type ExternalTexture, FrontSide, MeshBasicNodeMaterial, type NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type StorageBufferAttribute } from 'three/webgpu';
import {
  attribute, bool, cameraPosition, cameraViewMatrix, float, Fn, interleavedGradientNoise, normalLocal, positionPrevious, positionView, positionWorld, property, screenCoordinate,
  storage, texture, unpackSnorm2x16, unpackUnorm2x16, vec2, vec3, vec4,
} from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { SurfaceLibrary } from '../materials/library';
import { SurfaceMaterial, surfaceVars } from '../materials/lit';
import { type N, toWorld } from '../nodes';
import type { TextureArray } from '../textures/textureArray';
import { FOLD } from './assets';
import { Coat } from './coats';
import { vehicleGlass, vehicleMask, vehicleSurface } from './shade.wgsl';

/** vec4 per vehicle: rows of its matrix now and last frame, paint + presence, second paint, glow + wheels down, state, beat, lamps, corners of its lit room + metres a stored place of 1 stands for, size + place on the page of dirt. */
export const ROWS = 15;
export const Row = { now: 0, before: 3, paint: 6, paint2: 7, glow: 8, state: 9, beat: 10, lamps: 11, low: 12, high: 13, body: 14 } as const;
/** Metres by which wheels are drawn up into their fairings. */
const STOW = 0.22;

interface VehicleInputs {
  gi: RadianceVolume;
  fog: Fog;
  surfaces: SurfaceLibrary;
  art: TextureArray;
  /** Pictures for the airship's screens. */
  film: ExternalTexture;
  /** `ROWS` rows per vehicle. */
  table: StorageBufferAttribute;
  /** Frames by which everything is further along its way. */
  later: N;
}

/** Vertex side of both materials: where a craft's triangle is, and what the pixel wants to know about it. */
class Craft {
  readonly who: N = attribute('who', 'uint');
  private readonly rows: N;
  /** Place and normal in the craft's own frame, before and after the vertex stage. */
  private readonly from: N;
  private readonly normal: N;
  readonly place: N;
  readonly facing: N;
  readonly uv: N;
  readonly worn: N;
  readonly coat: N;
  readonly id: N;
  private readonly picture: N;
  private readonly kind: N;

  constructor(table: StorageBufferAttribute, private readonly later: N) {
    this.rows = (storage(table, 'vec4') as N).toReadOnly();
    const [place, look]: N[] = [attribute('position', 'uvec2'), attribute('normal', 'uvec2')];
    const bits = (word: N, from: number, n: number): N => word.shiftRight(from).bitAnd((1 << n) - 1);
    const share = (word: N, from: number, n: number): N => bits(word, from, n).toFloat().div((1 << n) - 1);
    this.from = vec3(unpackSnorm2x16(place.x) as N, (unpackSnorm2x16(place.y) as N).x).mul(this.row(Row.low, this.who).w);
    const flat: N = vec2(bits(look.y, 0, 11).toFloat(), bits(look.y, 11, 11).toFloat()).sub(FOLD);
    const z: N = float(FOLD).sub(flat.x.abs()).sub(flat.y.abs());
    this.normal = vec3(flat.sub(flat.sign().mul(z.negate().max(0))), z).normalize();
    this.picture = unpackUnorm2x16(look.x);
    this.kind = bits(look.y, 22, 5);
    this.place = this.from.toVarying('vPlace');
    this.facing = this.normal.toVarying('vFacing');
    this.uv = this.picture.toVarying('vPicture');
    this.worn = vec4(share(look.y, 27, 5), share(place.y, 16, 5), share(place.y, 21, 5), share(place.y, 26, 6)).toVarying('vWorn');
    this.coat = this.kind.toVarying('vCoat');
    this.id = this.who.toVarying('vCraft');
  }

  row(i: number, who: N = this.id): N {
    return this.rows.element(who.mul(ROWS).add(i));
  }

  position(): N {
    return Fn(() => {
      const p: N = this.from.toVar();
      // On rubber and metal, which carry no picture, u marks what is drawn up in flight.
      const coat: N = this.kind;
      const gear: N = coat.greaterThanEqual(Coat.rubber).and(coat.lessThanEqual(Coat.steel)).and(this.picture.x.greaterThan(0.99));
      p.y.addAssign(gear.select(this.row(Row.glow, this.who).w.oneMinus().mul(STOW), float(0)));
      const n: N = this.normal.toVar();
      const at = (r: number): N[] => [0, 1, 2].map((i) => this.row(r + i, this.who).toVar());
      const apply = (m: N[]): N => vec3(...(m.map((r) => r.xyz.dot(p).add(r.w)) as [N, N, N]));
      const now = at(Row.now);
      (normalLocal as N).assign(vec3(...(now.map((r) => r.xyz.dot(n)) as [N, N, N])).add(vec3(0, 1e-6, 0)).normalize());
      // Lettering floats a little higher the further away it is, clear of coarser paint and the depth buffer's grain.
      const far: N = apply(now).sub(cameraPosition).length();
      p.addAssign(n.mul(coat.equal(Coat.decal).select(far.mul(1.5e-6).add(8e-4).mul(far), float(0))));
      const before: N = apply(at(Row.before)).toVar();
      const place: N = apply(now).toVar();
      const drift: N = place.sub(before).mul(this.later).toVar();
      (positionPrevious as N).assign(before.add(drift));
      return place.add(drift);
    })();
  }
}

const grain = (): N => (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
/** A direction in view space, turned into that of the craft. */
const inward = (rows: readonly N[], view: N): N => {
  const v = toWorld(view);
  return rows[0].mul(v.x).add(rows[1].mul(v.y)).add(rows[2].mul(v.z));
};

/** Everything of a vehicle but its windows. `firm`: without holes and all there, so that the chip shades only what is in front. */
export function bodyMaterial({ gi, surfaces, art, film, table, later }: VehicleInputs, firm = false): NodeMaterial {
  const craft = new Craft(table, later);
  const s = { ...surfaceVars(), coat: property('float', 'sCoat') as N };
  const glow: N = property('vec3', 'vGlow');
  const m = new SurfaceMaterial(s, gi);
  m.name = firm ? 'vehicles firm' : 'vehicles';
  m.userData.moves = true;
  m.positionNode = craft.position();
  const [first, ...others] = [...surfaces.maps, surfaces.noise] as N[];
  const scans = [texture(first), texture(first), ...others.map((t) => texture(t))];
  if (!firm) {
    const spin: N = craft.row(Row.beat).w;
    const mask = (dither: N): N => (vehicleMask as N)(craft.coat, craft.uv, craft.uv.dFdx(), craft.uv.dFdy(), spin, G.time, dither, texture(art.map as N), texture(first));
    m.maskNode = bool(mask(grain()).and(craft.row(Row.paint).w.greaterThan((interleavedGradientNoise as N)((screenCoordinate as N).yx.add((G.frame as N).toFloat().mod(64).mul(5.588238))).mul(0.998))));
    m.maskShadowNode = bool(mask(float(0.5)).and(craft.row(Row.paint).w.greaterThan(0.5)));
  }

  // Runs first; every other slot reads the variables it fills.
  m.colorNode = Fn(() => {
    const away: N = (cameraPosition as N).sub(positionWorld).toVar();
    const dist: N = away.length().toVar();
    const rows = [0, 1, 2].map((i) => craft.row(i).xyz.toVar());
    const r: N = (vehicleSurface as N)(
      positionWorld, away.div(dist.max(1e-4)), dist, craft.place, craft.facing.normalize(), inward(rows, (positionView as N).dFdx()), inward(rows, (positionView as N).dFdy()), craft.uv, craft.uv.dFdx(), craft.uv.dFdy(), craft.coat, craft.worn,
      craft.row(Row.paint).xyz, craft.row(Row.paint2).xyz, craft.row(Row.glow).xyz, craft.row(Row.state), craft.row(Row.beat), craft.row(Row.lamps), craft.row(Row.low).xyz, craft.row(Row.high).xyz, craft.row(Row.body), ...rows, vec4(G.night, G.wet, G.rain, 0), G.time, craft.row(Row.paint2).w, grain(), ...scans, texture(art.map as N), texture(film as N),
    ).toVar();
    const [a, b, c, d] = [0, 1, 2, 3].map((i) => r.element(i).toVar()) as [N, N, N, N];
    s.albedo.assign(a.xyz);
    s.metal.assign(a.w);
    s.normal.assign(b.xyz);
    s.rough.assign(b.w);
    glow.assign(c.xyz);
    s.ao.assign(c.w);
    s.f0.assign(d.xyz);
    s.soft.assign(d.w.max(0));
    s.coat.assign(d.w.negate().max(0));
    return vec4(s.albedo, 1);
  })();
  m.normalNode = (cameraViewMatrix as N).mul(vec4(s.normal, 0)).xyz.normalize();
  m.emissiveNode = glow;
  return m;
}

/** Windows: a dark tint, grime along the seals, rain, and the city in them. */
export function glassMaterial({ gi, fog, surfaces, table, later }: VehicleInputs): NodeMaterial {
  const craft = new Craft(table, later);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: FrontSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
  m.positionNode = craft.position();
  const noise = surfaces.noise as N;
  const first = surfaces.maps[0] as N;
  const cover: N = property('float', 'gCover');
  m.colorNode = Fn(() => {
    const away: N = (cameraPosition as N).sub(positionWorld).toVar();
    const dist: N = away.length().toVar();
    const view: N = away.div(dist.max(1e-4)).toVar();
    const rows = [0, 1, 2].map((i) => craft.row(i).xyz.toVar());
    const r: N = (vehicleGlass as N)(positionWorld, view, dist, craft.place, craft.facing.normalize(), inward(rows, (positionView as N).dFdx()), inward(rows, (positionView as N).dFdy()), craft.uv, craft.worn, craft.row(Row.state), craft.row(Row.lamps).z, craft.row(Row.lamps).w, ...rows, vec4(G.night, G.wet, G.rain, 0), G.time, texture(noise), texture(first)).toVar();
    const [a, b, lights] = [0, 1, 2].map((i) => r.element(i).toVar()) as [N, N, N];
    const n: N = a.xyz;
    const nv: N = n.dot(view).clamp(0.02, 1).toVar();
    const f: N = nv.oneMinus().pow(5).mul(0.94).add(0.06).toVar();
    const lamps = gi.lamps.shade({ position: positionWorld, normal: n, view, rough: a.w, f0: vec3(0.05) });
    const mirror: N = gi.reflection((positionWorld as N).add(n.mul(0.12)), view.negate().reflect(n).normalize(), a.w).add(lights.xyz);
    const around: N = gi.irradiance(positionWorld, n).add(lamps.diffuse).toVar();
    // Misted panes glow with the light behind them.
    const inside: N = craft.row(Row.state).x.lessThan(0.55).select(vec3(1, 0.74, 0.44), vec3(0.82, 1, 0.9)).mul(craft.row(Row.lamps).z).mul(0.16);
    const film: N = vec3(0.075, 0.068, 0.058).mul(around).mul(b.y).add(inside.add(around.mul(0.12)).mul(b.z));
    const there: N = craft.row(Row.paint).w;
    cover.assign(f.oneMinus().mul(b.x.oneMinus()).mul(b.y.oneMinus()).mul(b.z.oneMinus()).oneMinus().mul(there));
    const c: N = mirror.mul(f).add(lamps.specular).add(film).mul(there);
    return fog.transparent(c, positionWorld).sub(fog.transparent(vec3(0), positionWorld).mul(cover.oneMinus())).clamp(0, 60);
  })();
  m.opacityNode = cover;
  return m;
}
