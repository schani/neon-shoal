import { BufferAttribute, BufferGeometry, Mesh, NodeMaterial, NoBlending, type PerspectiveCamera, type Scene } from 'three/webgpu';
import {
  cameraFar,
  cameraNear,
  cameraPosition,
  cameraViewMatrix,
  dot,
  exp,
  float,
  Fn,
  If,
  mix,
  perspectiveDepthToViewZ,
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
  viewportDepthTexture,
  viewportSharedTexture,
} from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import { noiseAt } from '../pipeline/noise';
import { hash21, hash22, tile } from '../sky/noise';
import type { Sky } from '../sky/sky';
import { SKY } from '../sky/skyState';
import { glints } from './glints';
import { PlanarReflection } from './reflection';
import { Ripples } from './ripples';
import { Seabed } from './seabed';
import { Shore } from './shore';
import { Waves } from './waves';

const F = Fn as N;
const EDGE = 2380;
/** How much air the frame puts in front of the sky, in metres. */
const SKY_DISTANCE = 420;

/** The sea: waves, mirror, shallows, foam, and what lies beneath. */
export class Water {
  readonly shore: Shore;
  readonly mesh: Mesh;
  private readonly waves: Waves;
  private readonly ripples: Ripples;
  private readonly mirror: PlanarReflection;
  /** Radians from the top to the bottom of the view. */
  private readonly view: N = (uniform as N)(0.6);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly sky: Sky,
    private readonly camera: PerspectiveCamera,
    private readonly fog: Fog,
  ) {
    const { renderer } = gi;
    this.waves = new Waves(renderer, sky.noise);
    this.shore = new Shore(renderer);
    this.ripples = new Ripples(renderer, this.shore);
    this.mirror = new PlanarReflection(renderer, scene, this.shore);
    new Seabed(scene, gi, sky.noise, this.shore);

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
      const lift: N = this.waves.height(p.xz).mul(smoothstep(420, 60, reach)).add(this.ripples.sample(p.xz).x.mul(0.6));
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
  }

  /** xy: slope with ripples and rain. z: crest fold. w: slope variance below pixel size. */
  private surface(): N {
    return F(() => {
      const xz: N = positionWorld.xz.toVar();
      const away: N = positionWorld.sub(cameraPosition).length().toVar();
      const footprint: N = away.mul(this.view).div(screenSize.y).div(positionWorld.sub(cameraPosition).y.abs().div(away).max(0.05)).toVar();
      const w: N = this.waves.surface(xz, footprint).toVar();
      const calm: N = smoothstep(-1, 14, this.shore.distance(xz, 2)).mul(0.45).add(0.55);
      const slope: N = w.xy.mul(calm).add(this.ripples.sample(xz).yz.mul(0.85)).toVar();
      const variance: N = w.w.mul(calm).toVar();
      If(G.rain.greaterThan(0.01), () => {
        const near: N = smoothstep(0.09, 0.02, footprint).toVar();
        If(near.greaterThan(0), () => {
          for (const layer of [0, 1, 2]) slope.addAssign(rainRing(xz, layer).mul(near));
        });
        variance.addAssign(G.rain.mul(near.oneMinus()).mul(0.0035));
      });
      return vec4(slope, w.z, variance);
    })();
  }

  private shade(surface: N): N {
    const { gi, sky, shore, ripples, mirror } = this;
    const { noise } = sky;
    const behind: N = viewportSharedTexture(screenUV);
    const depth: N = viewportDepthTexture(screenUV);
    return F(() => {
      const P: N = positionWorld.toVar();
      const toEye: N = cameraPosition.sub(P).toVar();
      const away: N = toEye.length().toVar();
      const V: N = toEye.div(away).toVar();
      const pixel: N = away.mul(this.view).div(screenSize.y).toVar();
      const slope: N = surface.xy.toVar();
      const variance: N = surface.w.toVar();
      const n: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar();
      const d: N = shore.distance(P.xz).toVar();
      const near: N = smoothstep(26, 0, d).toVar();
      const ripple: N = ripples.sample(P.xz).toVar();
      // The city's light thins out long before the light volume ends, so its border never shows.
      const reached: N = smoothstep(140, 70, P.x.abs().max(P.z.abs()));
      const neon: N = mix(skyIrradiance(vec3(0, 1, 0)), gi.irradiance(P.add(vec3(0, 0.4, 0)), vec3(0, 1, 0)), reached).toVar();
      const sunUp: N = G.sunDir.y.max(0);

      // What light the water itself gives back: sky and sun by day, neon by night, never black.
      const skyFill: N = G.skyZenith.mul(0.55).add(G.skyHorizon.mul(0.3));
      const cloudy: N = sky.clouds.shadow(P).toVar();
      const patches: N = tile(noise, P.xz.div(520).add(SKY.drift.div(-900))).g.sub(0.5).mul(0.7).add(1);
      const daylight: N = G.sunColor.mul(sunUp.mul(0.16).add(0.02)).mul(cloudy).toVar();
      const deepTint: N = mix(vec3(0.008, 0.095, 0.155), vec3(0.012, 0.28, 0.4), G.night).mul(SKY.gloom.mul(-0.3).add(1));
      const shoalTint: N = mix(vec3(0.022, 0.26, 0.25), vec3(0.05, 0.58, 0.52), G.night);
      const clear: N = smoothstep(22, 1, d.add(tile(noise, P.xz.div(66)).r.sub(0.5).mul(14))).toVar();
      const crest: N = surface.z.max(0).mul(0.12).add(dot(slope, V.xz).mul(-0.9)).clamp(-0.2, 0.5);
      const inLight: N = daylight.add(skyFill.mul(G.night.mul(-0.4).add(1))).add(neon.mul(0.3));
      const body: N = inLight.mul(mix(deepTint, shoalTint, clear.mul(0.7))).mul(patches).mul(crest.add(1)).toVar();

      // Look through the surface at whatever was drawn below it.
      const ownZ: N = positionView.z.toVar();
      const straightZ: N = perspectiveDepthToViewZ(depth.sample(screenUV).r, cameraNear, cameraFar).toVar();
      const thick: N = ownZ.sub(straightZ).max(0);
      const bend: N = slope.mul(thick.min(6).mul(0.32)).div(away.max(4)).toVar();
      const side: N = vec2(V.z, V.x.negate()).normalize();
      const shift: N = vec2(dot(bend, side), dot(bend, V.xz.div(V.xz.length().max(1e-3))).mul(-1));
      const bentUv: N = screenUV.add(shift).clamp(0.001, 0.999).toVar();
      const bentZ: N = perspectiveDepthToViewZ(depth.sample(bentUv).r, cameraNear, cameraFar).toVar();
      const valid: N = bentZ.lessThan(ownZ.sub(0.02));
      const seenUv: N = valid.select(bentUv, screenUV);
      const seenZ: N = valid.select(bentZ, straightZ).toVar();
      const ratio: N = seenZ.div(ownZ.min(-0.01)).max(1).toVar();
      const path: N = ratio.sub(1).mul(away).min(400).toVar();
      const bed: N = cameraPosition.sub(toEye.mul(ratio)).toVar();
      const drop: N = bed.y.negate().max(0).toVar();
      const murk: N = mix(vec3(0.27, 0.07, 0.062), vec3(0.2, 0.034, 0.036), clear);
      const seen: N = exp(murk.mul(path.add(drop.mul(0.5))).negate()).toVar();

      // Light focused by the waves dances over the floor and the quay walls.
      const at: N = bed.xz.add(bed.y.mul(0.35)).toVar();
      const sway: N = vec2(tile(noise, at.div(39).add(G.time.mul(0.006))).r, tile(noise, at.div(43).sub(G.time.mul(0.005))).g).sub(0.5).mul(0.2);
      const net: N = tile(noise, at.div(19).add(sway).add(slope.mul(0.05))).a.toVar();
      const soft: N = tile(noise, at.mul(vec2(-1, 1)).div(33).sub(sway)).a;
      // Bright only in drifting patches, so the net never reads as a pattern.
      const gather: N = smoothstep(0.4, 0.62, tile(noise, at.div(71).sub(G.time.mul(0.004))).g).mul(0.85).add(0.15);
      const web: N = net.mul(net).mul(gather).mul(1.7).add(soft.mul(0.3)).mul(exp(drop.mul(-0.14))).mul(smoothstep(0.1, 1, drop)).toVar();
      const focused: N = daylight.mul(5).add(neon.mul(0.9)).add(skyFill.mul(0.6)).mul(vec3(0.6, 1, 0.9)).mul(web).mul(smoothstep(0.45, 0.06, pixel).mul(0.75).add(0.25)).mul(G.night.mul(-0.45).add(1)).mul(SKY.gloom.mul(-0.8).add(1));

      // Plankton glows where the water is stirred.
      const swirl: N = vec2(tile(noise, P.xz.div(47).add(G.time.mul(0.003))).r, tile(noise, P.xz.div(41)).g).mul(0.6);
      const wisps: N = tile(noise, P.xz.div(38).add(swirl).add(slope.mul(0.15))).g;
      const grain: N = smoothstep(0.13, 0.0, wisps.sub(0.5).abs()).mul(tile(noise, P.xz.div(8).add(swirl)).r.mul(0.9).add(0.25)).toVar();
      const speck: N = hash21(P.xz.mul(5).floor()).toVar();
      const stir: N = ripple.w.min(0.8).add(smoothstep(3.2, 0, d).mul(0.35)).add(surface.z.sub(0.35).max(0).mul(0.4)).clamp(0, 1.6);
      const living: N = grain.mul(stir.add(clear.mul(0.13)))
        .add(speck.greaterThan(0.985).select(G.time.mul(1.7).add(speck.mul(900)).sin().max(0).mul(smoothstep(0.12, 0.03, pixel)).mul(stir.add(clear.mul(0.4))), float(0)));
      const plankton: N = vec3(0.01, 0.62, 0.66).mul(living).mul(smoothstep(0.45, 1, G.night)).mul(0.2);

      const below: N = behind.sample(seenUv).rgb.min(24);
      const under: N = below.add(focused.mul(G.night.mul(0.24).add(0.16))).mul(seen).add(body.mul(seen.oneMinus())).add(plankton).toVar();

      // Mirror: the wave throws the view ray up; ask the mirror camera what stands about there.
      const cosine: N = dot(n, V).clamp(0.02, 1).toVar();
      const fresnel: N = cosine.oneMinus().pow(5).mul(0.96).div(variance.mul(14).add(1)).add(0.035).toVar();
      const spread: N = variance.mul(1.5).add(0.0011).sqrt().toVar();
      const R: N = reflect(V.negate(), n).toVar();
      R.y.assign(R.y.abs().max(0.015));
      const skyLevel: N = spread.mul(26).add(1).log2().add(1.8).clamp(0, 6);
      // Exaggerated tilt sideways: cloud edges would otherwise mirror as ruler-straight verticals.
      const loose: N = reflect(V.negate(), vec3(slope.x.mul(-2.2), 1, slope.y.mul(-2.2)).normalize()).toVar();
      loose.y.assign(R.y);
      const above: N = sky.reflection(loose.normalize(), skyLevel).toVar();
      const city: N = vec4(0).toVar();
      If(mirror.active.greaterThan(0.5), () => {
        const throwTo: N = d.max(0).mul(1.25).add(5).toVar();
        const ahead: N = V.xz.div(V.xz.length().max(1e-3)).toVar();
        const TAPS = 5;
        const jitter: N = noiseAt(screenCoordinate.xy).x.sub(0.5);
        const blur: N = spread.mul(2.2).mul(throwTo).div(throwTo.add(away)).div(mirror.texel).mul(1 / TAPS).max(1).log2().add(0.8).min(5);
        for (let i = 0; i < TAPS; i++) {
          const t = ((i + 0.5) / TAPS) * 2 - 1;
          const s: N = slope.add(ahead.mul(jitter.mul(2 / TAPS).add(t).mul(spread).mul(2.4)));
          const r: N = reflect(V.negate(), vec3(s.x.negate(), 1, s.y.negate()).normalize()).toVar();
          const up: N = vec3(r.x, r.y.abs().max(0.02), r.z);
          city.addAssign(mirror.sample(P.add(up.mul(throwTo)), blur).mul(Math.exp(-t * t * 1.4)));
        }
        let sum = 0;
        for (let i = 0; i < TAPS; i++) sum += Math.exp(-((((i + 0.5) / TAPS) * 2 - 1) ** 2) * 1.4);
        city.mulAssign(1 / sum);
      });

      // Oil: thin-film colours in slicks that drift off the quays.
      const slickAt: N = P.xz.div(97).add(vec2(tile(noise, P.xz.div(160).add(G.time.mul(0.0012))).g, tile(noise, P.xz.div(140)).r).mul(0.45));
      const film: N = tile(noise, slickAt).r.toVar();
      const slick: N = smoothstep(0.52, 0.66, film).mul(smoothstep(60, 6, d)).mul(smoothstep(-0.5, 1.5, d)).mul(SKY.swell.oneMinus()).toVar();
      const order: N = film.mul(26).add(cosine.mul(3)).add(tile(noise, slickAt.mul(3.1)).g.mul(3));
      const sheen: N = vec3(order, order.add(2.1), order.add(4.2)).sin().mul(0.5).add(0.5);

      const mirrored: N = above.mul(city.a.oneMinus()).mul(fresnel).add(city.rgb.min(30).mul(fresnel.mul(G.night.mul(1.1).add(1.4)).add(G.night.mul(0.035).add(0.015)))).toVar();
      mirrored.mulAssign(mix(vec3(1), sheen.mul(1.5).add(0.35), slick.mul(0.75)));
      mirrored.addAssign(sheen.mul(slick).mul(skyFill.add(neon).add(daylight)).mul(0.035));

      // Foam: a lapping line on the quay, rings behind it, and white horses in a storm.
      const froth: N = tile(noise, P.xz.div(4.3).add(slope.mul(0.5)).add(vec2(G.time.mul(0.01), G.time.mul(-0.006)))).b.toVar();
      const lap: N = G.time.mul(0.9).add(tile(noise, P.xz.div(37)).r.mul(18)).sin().mul(0.16);
      const line: N = smoothstep(0.62, 0.05, d.sub(lap).sub(froth.sub(0.5).mul(0.7)));
      const wash: N = d.mul(1.9).sub(G.time.mul(0.55)).add(tile(noise, P.xz.div(19)).g.mul(5)).toVar();
      const rings: N = smoothstep(0.84, 0.98, wash.sin()).mul(smoothstep(5.5, 0.6, d)).mul(smoothstep(0.38, 0.62, froth)).mul(0.38);
      const horses: N = smoothstep(0.55, 1.25, surface.z.add(froth.sub(0.5).mul(1.1))).mul(SKY.swell).mul(smoothstep(0.35, 0.6, froth));
      const ringFoam: N = smoothstep(0.05, 0.3, ripple.yz.length()).mul(smoothstep(0.42, 0.66, froth)).mul(0.55);
      const foam: N = line.mul(smoothstep(0.25, 0.55, froth).mul(0.6).add(0.4)).add(rings).add(horses).add(ringFoam).mul(smoothstep(-0.6, 0, d)).clamp(0, 1).toVar();
      const foamLight: N = daylight.mul(2.6).add(skyFill.mul(1.1)).add(neon.mul(0.75)).add(vec3(0.01, 0.2, 0.17).mul(G.night).mul(near));

      // The picture below already carries the air in front of it; everything the surface adds still needs its share.
      const haze: N = this.fog.transparent(vec3(0), P).toVar();
      const air: N = this.fog.transparent(vec3(1), P).sub(haze).toVar();
      const lid: N = fresnel.oneMinus().mul(foam.mul(-0.72).add(1)).toVar();
      const color: N = mix(under.mul(fresnel.oneMinus()).add(mirrored), foamLight, foam.mul(0.72)).toVar();
      const shine: N = G.sunColor.mul(mix(float(0.6), float(0.2), G.night)).mul(cloudy).mul(smoothstep(0, 0.06, sunUp));
      color.addAssign(glints(P.xz, V, slope, variance, pixel, shine).mul(city.a.oneMinus()).mul(foam.oneMinus()).mul(SKY.haze.mul(-0.6).add(1)));
      color.addAssign(vec3(0.55, 0.7, 1).mul(G.flash).mul(fresnel.mul(1.5).add(0.05)));
      // The far sea dissolves into the sky so its edge never shows.
      const level: N = vec3(V.x.negate(), 0, V.z.negate()).normalize().toVar();
      const horizon: N = this.fog.transparent(sky.radiance(level), cameraPosition.add(level.mul(SKY_DISTANCE)));
      const through: N = below.mul(seen).mul(lid).toVar();
      const fogged: N = through.add(color.sub(through).mul(air)).add(haze.mul(seen.mul(lid).oneMinus()));
      return mix(fogged, horizon, smoothstep(700, 2100, away)).max(0);
    })();
  }

  /** Where land is: one byte per texel, 255 = platform, over the square [-144, 144]² (z rows, x columns, 512 a side). Drives shallows, foam and glow. */
  setShore(mask: Uint8Array, size: number): void {
    this.shore.set(mask, size);
    this.sky.setCity(Math.min(1, this.shore.bounds.share * 4));
  }

  /** Expanding ring, e.g. when a platform rises or a boat passes. */
  splash(x: number, z: number, strength: number): void {
    this.ripples.drop(x, z, strength, 1.4 + strength * 2.2);
  }

  /** Height of the swell, for things that float. */
  heightAt(x: number, z: number): number {
    return this.waves.heightAt(x, z);
  }

  update(dt: number): void {
    const { camera } = this;
    this.view.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    this.waves.update(dt);
    this.ripples.update(dt);
    this.mirror.update(camera);
  }
}

/** Slope of rain rings: one drop per cell, reborn at random. */
const rainRing = (xz: N, layer: number): N => {
  const p: N = xz.mul(1.35 + layer * 0.45).add(layer * 17.3).toVar();
  const cell: N = p.floor();
  const r: N = hash22(cell.add(layer * 57)).toVar();
  const clock: N = G.time.mul(1.15).add(r.x.mul(7)).toVar();
  const age: N = clock.fract().toVar();
  const s: N = hash22(cell.add(clock.floor().mod(97).mul(13.1))).toVar();
  const off: N = p.fract().sub(s.mul(0.5).add(0.25)).toVar();
  const dist: N = off.length().max(1e-3).toVar();
  const front: N = dist.sub(age.mul(0.42)).toVar();
  const wave: N = front.mul(46).sin().mul(exp(front.mul(front).mul(-520))).mul(age.oneMinus().mul(age.oneMinus()));
  return off.div(dist).mul(wave).mul(s.y.lessThan(G.rain.mul(0.85).add(0.15)).select(float(0.42), float(0)));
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
