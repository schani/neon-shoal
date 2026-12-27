import { BufferAttribute, BufferGeometry, Mesh, NodeMaterial, NoBlending, type PerspectiveCamera, type Scene } from 'three/webgpu';
import {
  cameraPosition,
  cameraViewMatrix,
  dot,
  exp,
  float,
  Fn,
  If,
  mix,
  positionLocal,
  positionView,
  positionWorld,
  reflect,
  screenCoordinate,
  screenSize,
  screenUV,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { FarShore } from '../farshore/farShore';
import { type Fog, SKY_DISTANCE, SKY_REACH } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import { behind, zBehind } from '../pipeline/behind';
import { noiseAt } from '../pipeline/noise';
import { hash22, tile } from '../sky/noise';
import { cityGlow } from '../sky/radiance';
import type { Sky } from '../sky/sky';
import { SKY } from '../sky/skyState';
import { BowWaves, type Waterline } from './bowWaves';
import { flotsam } from './flotsam';
import { foamOn } from './foam';
import { glitter } from './glints';
import { plankton } from './plankton';
import { PlanarReflection } from './reflection';
import { Ripples } from './ripples';
import { Seabed } from './seabed';
import type { Body, Ride } from './seakeeping';
import { Shore } from './shore';
import { Streaks } from './streaks';
import { Waves } from './waves';

const F = Fn as N;
/** Metres beyond which what the sea mirrors counts as far. */
const FAR = 300;
/** What stands within so many metres along the mirrored ray lies on the water as in a harbour's lee; beyond the second the waves have their way. */
const LEE = [8, 60] as const;
/** Metres below the mirrored ray in which it is looked for as well. */
const LOWER = 3;
/** In the lee: share left of the waves' slope and of their blur, light mirrored at least, and light kept from the water below. */
const CALM = 0.4;
const SMOOTH = 0.3;
const LEAST = 0.16;
const SHADE = 0.5;
/** Share of the sun that reaches the water in a shadow, scattered in from the sides. */
const MURK = 0.35;
const EDGE = 2380;
/** Daylight too weak to show a shadow in the water. */
const FAINT = 0.02;
/** Share of light that may be lost. */
const DARK = 5e-4;
/** How many times as steep as ever in a basin waves get in a storm at sea, less one. */
const STORMY = 3.4;

/** The sea: waves, mirror, shallows, foam, and what lies beneath. */
export class Water {
  readonly shore: Shore;
  readonly mesh: Mesh;
  readonly seabed: Seabed;
  private readonly waves: Waves;
  private readonly ripples: Ripples;
  private readonly mirror: PlanarReflection;
  private readonly bows: BowWaves;
  private readonly streaks: Streaks;
  /** Radians from the top to the bottom of the view. */
  private readonly view: N = (uniform as N)(0.6);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly sky: Sky,
    private readonly camera: PerspectiveCamera,
    private readonly fog: Fog,
    private readonly beyond: FarShore,
  ) {
    const { renderer } = gi;
    this.waves = new Waves(renderer, sky.noise);
    this.shore = new Shore(renderer);
    this.ripples = new Ripples(renderer, this.shore);
    this.mirror = new PlanarReflection(renderer, scene, this.shore, beyond.boxes);
    this.streaks = new Streaks(gi.lamps, this.shore, camera);
    this.seabed = new Seabed(scene, sky.noise, this.shore);

    const m = new NodeMaterial();
    m.name = 'sea';
    m.lights = false;
    m.fog = false;
    // Drawn after every opaque object, whose picture it refracts.
    m.transparent = true;
    m.blending = NoBlending;
    const reach: N = positionLocal.xz.length();
    m.positionNode = F(() => {
      const p: N = positionLocal.add(vec3(cameraPosition.x, 0, cameraPosition.z)).toVar();
      const lift: N = this.heave(p.xz).mul(smoothstep(420, 60, reach)).add(this.ripples.sample(p.xz).x.mul(0.6));
      return vec3(p.x, lift.sub(smoothstep(500, EDGE, reach).mul(0.5)), p.z);
    })();
    const surface: N = this.surface().toVar();
    m.normalNode = cameraViewMatrix.transformDirection(vec3(surface.x.negate(), 1, surface.y.negate()).normalize());
    m.colorNode = vec4(this.shade(surface), 1);
    this.mesh = new Mesh(discGeometry(), m);
    this.mesh.name = 'sea';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    scene.add(this.mesh);
    this.bows = new BowWaves(scene, gi, sky, fog, camera, (xz) => this.heave(xz).add(this.ripples.sample(xz).x.mul(0.6)));
  }

  /** The swell, which does not get into basins. */
  private heave(xz: N): N {
    return this.waves.height(xz).mul(this.shore.open(xz));
  }

  /** xy: slope with ripples and rain. z: crest fold. w: slope variance below pixel size. */
  private surface(): N {
    return F(() => {
      const xz: N = positionWorld.xz.toVar();
      const away: N = positionWorld.sub(cameraPosition).length().toVar();
      const pixel: N = away.mul(this.view).div(screenSize.y).toVar();
      const footprint: N = pixel.div(positionWorld.sub(cameraPosition).y.abs().div(away).max(0.05)).toVar();
      const w: N = this.waves.surface(xz, pixel, footprint, smoothstep(0, 0.12, this.ripples.wash(xz))).toVar();
      const lee: N = mix(SKY.swell.mul(STORMY).add(1).reciprocal(), float(1), this.shore.open(xz)).toVar();
      const calm: N = smoothstep(-1, 14, this.shore.distance(xz, 2)).mul(0.45).add(0.55).mul(lee).toVar();
      const slope: N = w.xy.mul(calm).add(this.ripples.sample(xz).yz.mul(0.85)).toVar();
      const variance: N = w.w.mul(calm).toVar();
      If(G.rain.greaterThan(0.01), () => {
        const near: N = smoothstep(0.09, 0.02, footprint).toVar();
        If(near.greaterThan(0), () => {
          for (const cell of [0.47, 0.71, 1.13, 1.7]) slope.addAssign(rainRing(xz, cell, footprint).mul(near));
        });
        variance.addAssign(G.rain.mul(near.oneMinus()).mul(0.0035));
      });
      return vec4(slope, w.z.mul(lee), variance);
    })();
  }

  private shade(surface: N): N {
    const { gi, sky, shore, ripples, mirror } = this;
    const { noise } = sky;
    return F(() => {
      const P: N = positionWorld.toVar();
      const toEye: N = cameraPosition.sub(P).toVar();
      const away: N = toEye.length().toVar();
      const V: N = toEye.div(away).toVar();
      const flat: N = V.xz.length().max(1e-3).toVar();
      const pixel: N = away.mul(this.view).div(screenSize.y).toVar();
      const slope: N = surface.xy.toVar();
      const variance: N = surface.w.toVar();
      const n: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar();
      const d: N = shore.distance(P.xz).toVar();
      const ripple: N = ripples.sample(P.xz).toVar();
      const jitter: N = noiseAt(screenCoordinate.xy).toVar();
      // The city's light thins out long before the light volume ends, so its border never shows.
      const reached: N = smoothstep(140, 70, P.x.abs().max(P.z.abs()));
      const neon: N = skyIrradiance(vec3(0, 1, 0)).toVar();
      If(reached.greaterThan(0), () => {
        neon.assign(mix(neon, gi.irradiance(P.add(vec3(0, 0.4, 0)), vec3(0, 1, 0)), reached));
      });
      const sunUp: N = G.sunDir.y.max(0);

      // Murky harbour water returns a few percent of the light that enters it, grey-green far out and green-brown over the mud.
      const skyFill: N = mix(G.skyZenith, G.skyHorizon, 0.4).toVar();
      const cloudy: N = sky.clouds.shadow(P).toVar();
      const daylight: N = G.sunColor.mul(sunUp).mul(cloudy).mul(1 / Math.PI).toVar();
      If(daylight.x.max(daylight.y).max(daylight.z).greaterThan(FAINT), () => {
        daylight.mulAssign(mix(float(MURK), float(1), gi.sunVisibility(P.add(vec3(0, 1, 0)))));
      });
      const clear: N = smoothstep(15, 0, d.add(tile(noise, P.xz.div(83)).r.sub(0.5).mul(5))).toVar();
      const crest: N = surface.z.max(0).mul(0.3).add(dot(slope, V.xz).mul(-1.4)).clamp(-0.3, 1);
      const body: N = daylight.add(mix(skyFill, neon, 0.7)).mul(mix(mix(vec3(0.016, 0.03, 0.029), vec3(0.042, 0.048, 0.03), clear), mix(vec3(0.0075, 0.0118, 0.0112), vec3(0.0138, 0.0142, 0.0112), clear), G.night)).mul(tile(noise, P.xz.div(47).add(0.6)).g.add(0.5)).mul(crest.add(1)).toVar();

      // Look through the surface at whatever was drawn below it.
      const ownZ: N = positionView.z.toVar();
      const straightZ: N = zBehind(screenUV).toVar();
      const thick: N = ownZ.sub(straightZ).max(0).toVar();
      const bend: N = slope.mul(thick.min(9).mul(0.3)).div(away.max(4)).toVar();
      const side: N = vec2(V.z, V.x.negate()).div(flat);
      const shift: N = vec2(dot(bend, side), dot(bend, V.xz.div(flat)).mul(-1)).toVar();
      // Depth blurs: every ripple on the way bends the ray a little further.
      const haziness: N = thick.sub(5).max(0).min(40).mul(0.011).div(away.max(4)).toVar();
      const bentUv: N = screenUV.add(shift).clamp(0.001, 0.999).toVar();
      const bentZ: N = zBehind(bentUv).toVar();
      const valid: N = bentZ.lessThan(ownZ.sub(0.02));
      const seenUv: N = valid.select(bentUv, screenUV);
      const seenZ: N = valid.select(bentZ, straightZ).toVar();
      const ratio: N = seenZ.div(ownZ.min(-0.01)).max(1).toVar();
      const path: N = ratio.sub(1).mul(away).min(400).toVar();
      const bed: N = cameraPosition.sub(toEye.mul(ratio)).toVar();
      const drop: N = bed.y.negate().max(0).toVar();
      const murk: N = mix(vec3(0.165, 0.12, 0.18), vec3(0.46, 0.455, 0.52), clear);
      // Daylight is dimmed on the way down as well; the lamps of the old town are not.
      const seen: N = exp(murk.mul(path.add(drop.mul(G.night.mul(-0.9).add(1.4)))).negate()).toVar();

      const below: N = vec3(0).toVar();
      const focused: N = vec3(0).toVar();
      If(seen.x.max(seen.y).max(seen.z).greaterThan(DARK), () => {
        // Light focused by the waves dances over the floor and the quay walls.
        const at: N = bed.xz.add(bed.y.mul(0.35)).toVar();
        const sway: N = vec2(tile(noise, at.div(39).add(G.time.mul(0.006))).r, tile(noise, at.div(43).sub(G.time.mul(0.005))).g).sub(0.5).mul(0.2);
        const net: N = tile(noise, at.div(19).add(sway).add(slope.mul(0.05))).a.toVar();
        const soft: N = tile(noise, at.mul(vec2(-1, 1)).div(33).sub(sway)).a;
        const web: N = net.mul(net).mul(soft.mul(0.9).add(0.55)).add(soft.mul(0.22)).mul(exp(drop.mul(-0.24))).mul(smoothstep(0.1, 1, drop)).toVar();
        focused.assign(daylight.mul(G.night.oneMinus().mul(0.9).add(0.1)).add(neon.mul(0.05)).mul(vec3(0.7, 1, 0.92)).mul(web).mul(smoothstep(0.45, 0.06, pixel).mul(0.75).add(0.25)).mul(smoothstep(0.1, 1.2, shore.distance(bed.xz)).mul(0.85).add(0.15)));

        below.assign(behind.picture.sample(seenUv).rgb.min(24));
        // Less than a pixel shows nothing.
        If(haziness.mul(screenSize.x).greaterThan(0.7), () => {
          const a: N = jitter.x.mul(Math.PI * 2).toVar();
          for (let i = 0; i < 5; i++) {
            const r = Math.sqrt((i + 0.6) / 5);
            const to: N = vec2(a.add(i * 2.4).cos().mul(r), a.add(i * 2.4).sin().mul(r * 1.7)).mul(haziness);
            below.addAssign(behind.picture.sample(seenUv.add(to).clamp(0.001, 0.999)).rgb.min(24));
          }
          below.divAssign(6);
        });
      });
      const alive: N = plankton(noise, P.xz, slope, surface.z, ripple.w, d, pixel).toVar();
      const under: N = below.add(focused.mul(0.3)).mul(seen).add(body.mul(seen.oneMinus())).add(alive).toVar();

      // Mirror: the wave throws the view ray up. Of a rough patch we mostly see the facets that lean towards us.
      const cosine: N = dot(n, V).clamp(0.02, 1).toVar();
      // Mean Fresnel of a rough sea with index 1.333, after Bruneton.
      const sigma: N = variance.sqrt().toVar();
      const fresnel: N = cosine.oneMinus().pow(exp(sigma.mul(-2.69)).mul(5)).div(sigma.pow(1.5).mul(22.7).add(1)).mul(0.98).add(0.02).toVar();
      const spread: N = variance.mul(1.5).add(0.0011).sqrt().toVar();
      const lean: N = V.xz.div(flat).mul(spread.mul(smoothstep(0.5, 0.05, V.y)).mul(0.9));
      const R: N = reflect(V.negate(), vec3(lean.x.sub(slope.x), 1, lean.y.sub(slope.y)).normalize()).toVar();
      R.y.assign(R.y.abs().max(0.015));
      // Seen from above, a wave mirrors a wide patch of sky, and rain roughens it further.
      const skyLevel: N = spread.mul(26).add(1).log2().add(smoothstep(0.06, 0.4, V.y).mul(1.2)).add(G.rain.mul(1.5)).add(2.6).clamp(0, 6.5);
      const up: N = R.normalize().toVar();
      const above: N = this.fog.overhead(sky.reflection(up, skyLevel), up, away).toVar();
      // Under a high sun the lens wears a polariser: it takes part of the sky off the water and leaves the sun's sparkle.
      above.mulAssign(smoothstep(0.03, 0.2, V.y).mul(smoothstep(0.3, 0.6, SKY.sunPos.y)).mul(SKY.dust.oneMinus()).mul(-0.55).add(1));
      const city: N = vec4(0).toVar();
      const close: N = float(0).toVar();
      If(mirror.active.greaterThan(0.5), () => {
        const ahead: N = V.xz.div(flat).toVar();
        // In the lee of the ships and quays over there the sea lies calm enough to show their hulls.
        const rough: N = spread.mul(smoothstep(10, 150, this.beyond.distance(P.xz)).mul(0.75).add(0.25)).toVar();
        const TAPS = 5;
        const WIDE = 2.4;
        const thrown = (s: N): N => {
          const r: N = reflect(V.negate(), vec3(s.x.negate(), 1, s.y.negate()).normalize()).toVar();
          return vec3(r.x, r.y.abs().max(0.02), r.z);
        };
        // From low down lights lie on the water in long columns.
        const slim: N = vec2(V.y.mul(1.5).clamp(0.25, 1), 1).toVar();
        // How far off things stand: first as on a still sea, then where the wave throws the ray.
        const metres = (at: N, turn: N, wide: number, looks?: number): N => {
          const reach: N = mirror.reach(P, at, away, slim.mul(rough.mul(wide).div(mirror.texel)), turn.mul(Math.PI * 2), looks).clamp(0.002, 0.98).toVar();
          return away.mul(reach).div(reach.oneMinus()).toVar();
        };
        const still: N = metres(P, jitter.z, 0.15);
        // What stands there may end just below where the still sea looks.
        const lower: N = metres(P.sub(vec3(ahead.x, 0, ahead.y).mul(flat.div(V.y.max(0.02)).mul(LOWER).min(away.mul(0.5)))), jitter.w, 0.15, 1);
        close.assign(smoothstep(LEE[1], LEE[0], still.min(lower)));
        const wavy: N = slope.mul(mix(float(1), float(CALM), close)).toVar();
        rough.mulAssign(mix(float(1), float(SMOOTH), close));
        const throwTo: N = metres(P.add(thrown(wavy).mul(still)), jitter.x, 0.7).clamp(0.2, FAR).toVar();
        // Each tap is half as blurred as the taps are far apart, and in the lee, where few pixels share the noise, as much as that. They move from frame to frame, so together they draw one unbroken streak.
        const blur: N = slim.mul(rough.mul((WIDE * 2) / TAPS).mul(throwTo).div(throwTo.add(away)).div(mirror.texel).mul(close.add(1)).min(32)).max(1).toVar();
        const faced: N = float(0).toVar();
        for (let i = 0; i < TAPS; i++) {
          const t: N = jitter.y.add(i).mul(2 / TAPS).sub(1);
          const s: N = wavy.add(ahead.mul(rough.mul(t).mul(WIDE))).toVar();
          // Facets that lean towards us show more of themselves: from low down the sea mirrors what is high up.
          const weight: N = V.y.sub(dot(s, V.xz)).max(0).mul(exp(t.mul(t).mul(-1.4))).toVar();
          city.addAssign(mirror.sample(P.add(thrown(s).mul(throwTo)), blur).mul(weight));
          faced.addAssign(weight);
        }
        city.divAssign(faced.max(1e-4));
      });
      const gain: N = mix(fresnel, float(1), close.mul(LEAST)).toVar();
      const held: N = mix(fresnel, gain, city.a).toVar();
      const mirrored: N = above.mul(city.a.oneMinus()).mul(fresnel).add(city.rgb.min(40).mul(gain.mul(G.night.mul(close.oneMinus()).mul(0.7).add(1.15)).add(G.night.mul(0.02).add(0.01)))).toVar();

      // A film of oil here and there by the quays, thin enough to split the light into colours.
      const calm: N = smoothstep(12, 2, d).mul(smoothstep(0.05, 0.015, pixel)).mul(SKY.swell.mul(-2).add(1).max(0)).toVar();
      If(calm.greaterThan(0), () => {
        const slick: N = smoothstep(0.65, 0.78, tile(noise, P.xz.div(67).add(slope.mul(0.02)).add(SKY.drift.mul(0.0004))).g).mul(calm);
        const film: N = tile(noise, P.xz.div(23).add(slope.mul(0.05))).r.mul(3.2).add(0.6).mul(cosine.mul(0.5).add(0.7)).toVar();
        mirrored.mulAssign(mix(vec3(1), vec3(film, film.mul(1.2), film.mul(1.45)).mul(Math.PI * 2).cos().mul(0.75).add(1.7), slick.mul(0.45)));
      });

      const gap: N = path.mul(flat).add(drop.mul(0.4)).toVar();
      // Waves strike what faces the wind across open water.
      const hit = (): N => {
        const out: N = shore.outward(P.xz).toVar();
        return smoothstep(7, 15, shore.distance(P.xz.add(out.mul(18)), 1)).mul(dot(out, G.wind).div(G.wind.length().max(0.1)).mul(-0.5).add(0.6).clamp(0.1, 1)).mul(SKY.swell.mul(0.7).add(0.35));
      };
      const foam: N = foamOn(noise, P.xz, slope, surface.z, ripples.wash(P.xz), d, gap, hit, pixel).toVar();
      const foamLight: N = daylight.add(mix(skyFill, neon, 0.7)).mul(dot(slope, V.xz).mul(-0.9).add(0.8).clamp(0.4, 1.2)).mul(SKY.swell.mul(0.5).add(0.5));

      // The picture below already carries the air in front of it; everything the surface adds still needs its share.
      const { rgb: haze, a: air } = this.fog.before(P).toVar();
      const waste: N = flotsam(noise, P.xz, slope, d, pixel).toVar();
      const dimmed: N = held.oneMinus().mul(city.a.mul(close).mul(SHADE).oneMinus()).toVar();
      const lid: N = dimmed.mul(foam.mul(-0.8).add(1)).mul(waste.a.oneMinus()).toVar();
      const color: N = mix(mix(under.mul(dimmed).add(mirrored), foamLight.mul(waste.rgb), waste.a), foamLight, foam.mul(0.8)).toVar();
      // A high sun shines on the water as it does on the ground; a low one also has to show its disc between the clouds.
      const moonlit: N = SKY.sunPos.y.greaterThan(-0.01).select(float(0), float(1)).toVar();
      const lamp: N = mix(SKY.sunPos, SKY.moonPos, moonlit).toVar();
      const bare: N = sky.clouds.sample(lamp, 3).a.min(1).oneMinus().pow(2).max(smoothstep(0.12, 0.4, lamp.y).mul(0.8)).toVar();
      const shine: N = G.sunColor.mul(cloudy).mul(bare.mul(0.95).add(0.05)).mul(smoothstep(-0.01, 0.05, lamp.y)).mul(G.night.mul(-0.85).add(1));
      color.addAssign(glitter(V, lamp, moonlit, slope, variance, shine).mul(city.a.oneMinus()).mul(foam.oneMinus()).mul(SKY.haze.mul(-0.6).add(1)));
      color.addAssign(this.streaks.at(P, V, slope, variance).mul(foam.oneMinus()));
      color.addAssign(vec3(0.55, 0.7, 1).mul(G.flash).mul(fresnel.mul(0.5).add(0.03)));
      // The far sea dissolves into the sky so its edge never shows.
      const level: N = vec3(V.x.negate(), 0, V.z.negate()).normalize().toVar();
      // Haze low over the bay holds the glow of the city behind it.
      const low: N = exp(away.sub(60).max(0).mul(G.fogDensity).mul(-0.8)).oneMinus().mul(exp(V.y.mul(-11))).mul(0.5).toVar();
      If(low.greaterThan(DARK), () => {
        color.addAssign(cityGlow(noise, level).mul(low).mul(city.a.mul(-0.7).add(1)));
      });
      const through: N = below.mul(seen).mul(lid).toVar();
      const fogged: N = through.add(color.sub(through).mul(air)).add(haze.mul(seen.mul(lid).oneMinus())).toVar();
      If(away.greaterThan(700), () => {
        fogged.assign(mix(fogged, this.fog.transparent(sky.horizon(level), cameraPosition.add(level.mul(SKY_DISTANCE)), float(SKY_REACH)), smoothstep(700, 2100, away)));
      });
      return fogged.max(0);
    })();
  }

  /** Where land is: one byte per texel, 255 = platform, over the square [-144, 144]² (z rows, x columns, 512 a side). Drives shallows, foam and glow. */
  setShore(mask: Uint8Array, size: number): void {
    this.shore.set(mask, size);
    this.sky.setCity(Math.min(1, this.shore.bounds.share * 4));
  }

  /** Expanding ring, e.g. when a platform rises. */
  splash(x: number, z: number, strength: number): void {
    this.stir(x, z, 1.4 + strength * 2.2, strength * 0.9, strength * 2.9);
  }

  /** `dip`: metres a second at which something pushes the water down within `radius`. `froth`: foam it leaves, 1 for whole. */
  stir(x: number, z: number, radius: number, dip: number, froth: number): void {
    this.ripples.drop(x, z, radius, dip, froth);
  }

  /** Foam round a hull under way, asked for every frame. `aside`, `turn`: metres a second its middle and radians a second it all goes to port. `way`: metres it has run. `presence`: 0..1. */
  plough(line: Waterline, x: number, y: number, z: number, yaw: number, speed: number, aside: number, turn: number, way: number, presence: number): void {
    this.bows.add(line, x, y, z, yaw, speed, aside, turn, way, presence);
  }

  /** Height of the swell, for things that float. */
  heightAt(x: number, z: number): number {
    return this.waves.heightAt(x, z) * this.shore.openAt(x, z);
  }

  /** For a hull that is to ride the swell; `carry` takes it along, every frame. */
  board(body: Body): Ride {
    return this.waves.board(body);
  }

  carry(ride: Ride, dt: number, x: number, z: number, yaw: number, speed: number): void {
    this.waves.carry(ride, dt, x, z, yaw, speed, this.shore.openAt(x, z));
  }

  /** `mirror`: resolution of the mirror as a share of the canvas. */
  fit(mirror: number): void {
    this.mirror.scale = mirror;
  }

  /** Shaders of everything that the water mirrors. */
  compile(): Promise<void> {
    return this.mirror.compile(this.camera);
  }

  update(dt: number): void {
    const { camera } = this;
    this.view.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    this.waves.update(dt);
    this.ripples.update(dt);
    this.mirror.update(camera);
    this.bows.update();
    this.streaks.update();
  }
}

/**
 * Slope of rain rings: at most one drop at a time in every `cell` metres, big or small, each with its own clock.
 * Grids of several sizes, turned against each other, let rings run through one another.
 */
const rainRing = (xz: N, cell: number, footprint: N): N => {
  const a = cell * 9;
  const p: N = vec2(xz.x.mul(Math.cos(a)).sub(xz.y.mul(Math.sin(a))), xz.x.mul(Math.sin(a)).add(xz.y.mul(Math.cos(a)))).div(cell).toVar();
  const id: N = p.floor().add(Math.round(cell * 700)).toVar();
  const r: N = hash22(id).toVar();
  const clock: N = G.time.mul(r.y.mul(0.8).add(0.6)).add(r.x.mul(7)).toVar();
  const s: N = hash22(id.add(clock.floor().mod(97).mul(13.1))).toVar();
  const size: N = s.x.mul(37).fract().pow(2).toVar();
  // Small drops are spent sooner.
  const age: N = clock.fract().mul(mix(float(2.4), float(1), size)).min(1).toVar();
  const off: N = p.fract().sub(s.mul(0.4).add(0.3)).mul(cell).toVar();
  const dist: N = off.length().max(1e-3).toVar();
  const front: N = dist.sub(age.mul(mix(float(0.16), float(0.29), size)).mul(cell)).toVar();
  // Two or three crests that lengthen as they run, never finer than the pixels can hold.
  const k: N = mix(float(230), float(95), age).min(footprint.max(1e-4).reciprocal().mul(1.5)).toVar();
  const crest: N = front.mul(k).sin().mul(exp(front.mul(k).mul(0.33).pow(2).negate()));
  const strength: N = age.oneMinus().pow(2).mul(mix(float(0.05), float(0.17), size)).mul(s.y.lessThan(G.rain.mul(0.85).add(0.06)).select(float(1), float(0)));
  const turned: N = off.div(dist).mul(crest).mul(strength).toVar();
  return vec2(turned.x.mul(Math.cos(a)).add(turned.y.mul(Math.sin(a))), turned.y.mul(Math.cos(a)).sub(turned.x.mul(Math.sin(a))));
};

/** Rings that widen with distance, so triangles stay about the same size on screen. */
function discGeometry(): BufferGeometry {
  const SEG = 180;
  const RINGS = 150;
  const pos: number[] = [0, 0, 0];
  const index: number[] = [];
  for (let r = 1; r <= RINGS; r++) {
    const radius = 0.6 * ((EDGE / 0.6) ** ((r - 1) / (RINGS - 1)));
    for (let s = 0; s < SEG; s++) {
      const a = ((s + (r % 2) * 0.5) / SEG) * Math.PI * 2;
      pos.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
      const i = 1 + (r - 1) * SEG + s;
      const j = 1 + (r - 1) * SEG + ((s + 1) % SEG);
      if (r === 1) index.push(0, j, i);
      else index.push(i, i - SEG, j, j, i - SEG, j - SEG);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  return g;
}
