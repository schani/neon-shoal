import { type BufferAttribute, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, Fn, mix, positionLocal, property, screenUV, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { depthFade } from '../holo/hologram';
import { behind, zBehind } from '../pipeline/behind';
import type { N } from '../nodes';

const MOST = 192;
/** Metres from the camera, times the tangent of half its angle, within which jets show their flame and the air behind them bends the picture. */
export const SHIMMER = 80;
/** Metres by which hot air shifts what is behind it. */
const BEND = 0.03;
/** Wider openings are ducts that blow cold air. */
const NOZZLE = 0.3;

/** Jets: a short flame, its glow in the air around, and the picture wavering in the heat behind. */
export class Exhaust {
  readonly mesh: Mesh;
  private readonly at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly along = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly tone = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly drift = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
  private readonly geometry = new InstancedBufferGeometry();
  private count = 0;

  constructor(fog: Fog, later: N) {
    const quad = new PlaneGeometry(2, 1);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position') as BufferAttribute);
    this.geometry.setAttribute('at', this.at);
    this.geometry.setAttribute('along', this.along);
    this.geometry.setAttribute('tone', this.tone);
    this.geometry.setAttribute('drift', this.drift);
    this.geometry.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor });
    const at: N = (attribute('at', 'vec4') as N).add(vec4((attribute('drift', 'vec3') as N).mul(later), 0));
    const along: N = attribute('along', 'vec4');
    const r: N = varying(at.w);
    const eye: N = (cameraPosition as N).sub(at.xyz);
    const heat: N = varying(along.w);
    // Along its own axis a jet has no side to see.
    const side: N = varying(along.xyz.dot(eye.normalize()).abs().smoothstep(0.97, 0.6));
    const away: N = varying(eye.length());
    const tone: N = varying(attribute('tone', 'vec3') as N);
    const world: N = varying(at.xyz);
    // Metres from the middle of the nozzle, across and along; the glow reaches back round it.
    const back: N = at.w.min(NOZZLE).mul(2.2);
    const long: N = along.w.mul(2.6).add(1);
    const wide: N = at.w.mul(1.4).add(0.42);
    const q: N = vec2((positionLocal as N).x.mul(wide), (positionLocal as N).y.add(0.5).mul(long.add(back)).sub(back));
    const p: N = varying(q);
    const place: N = at.xyz.add(along.xyz.mul(q.y)).add(along.xyz.cross(eye).add(vec3(1e-4, 0, 0)).normalize().mul(q.x));
    const seen: N = (cameraViewMatrix as N).mul(vec4(place, 1));
    const height: N = varying(place.y);
    const depth: N = varying(seen.z);
    const length: N = varying(long);
    m.vertexNode = (cameraProjectionMatrix as N).mul(seen);
    const cover: N = property('float', 'gHeat');
    m.colorNode = Fn(() => {
      const t: N = (G.time as N).mul(9);
      const y: N = p.y.div(length).toVar();
      const spread: N = r.mul(p.y.max(0).mul(0.45).add(1)).toVar();
      const x: N = p.x.div(spread).toVar();
      const wave: N = vec2(sin(p.y.mul(8).sub(t).add(sin(p.x.mul(9).add(t.mul(0.37))).mul(1.4))), sin(p.x.mul(13).add(p.y.mul(2.6)).sub(t.mul(0.8))));
      const body: N = smoothstep(1.7, 0.6, x.abs()).mul(smoothstep(-0.02, 0.12, y)).mul(smoothstep(1, 0.3, y)).mul(side).toVar();
      const bend: N = wave.mul(body).mul(heat.min(1)).mul(BEND).mul(vec2((cameraProjectionMatrix as N).element(0).x, (cameraProjectionMatrix as N).element(1).y)).div(away.max(4));
      const fade: N = depthFade(0.25);
      // The picture behind has no water in it, so nothing wavers where the sea is next.
      const eyes: N = (cameraPosition as N).y;
      const dry: N = height.sub(eyes).mul(zBehind().div(depth)).add(eyes).smoothstep(-0.4, 0.05);
      cover.assign(body.mul(fade).mul(heat.mul(4).min(1)).mul(dry));
      // Flame, white where it is hottest, then the lit haze; daylight takes more to outshine.
      const flicker: N = sin(t.mul(3.7).add(p.y.mul(11)).add(world.x)).mul(0.12).add(0.88);
      const day: N = (G.night as N).oneMinus();
      // By day only the root of the flame outshines the air behind it.
      const burn: N = r.mul(heat.mul(2.4).add(0.8)).mul(day.mul(-0.75).add(1));
      const down: N = p.y.max(0).div(burn).toVar();
      // It burns to a point.
      const jet: N = x.mul(x).mul(down.mul(-2.4).sub(2.6)).exp().mul(down.mul(-1.25).exp()).mul(smoothstep(-0.6, 0.1, p.y.div(r))).mul(side.mul(0.85).add(0.15)).mul(flicker);
      const d: N = p.div(r.mul(1.5)).length();
      const halo: N = d.mul(d).add(1).reciprocal().mul(p.length().div(r.mul(2.6).add(0.42)).oneMinus().max(0));
      const shine: N = mix(tone, vec3(1, 0.92, 0.85), jet.mul(jet).mul(0.5)).mul(jet.mul(6)).add(tone.mul(halo).mul(day.mul(-0.6).add(0.7))).mul(day.mul(2).add(1)).mul(heat).mul(fade).mul(float(r).lessThan(NOZZLE).select(1, 0));
      const air: N = fog.transparent(vec3(1), world).sub(fog.transparent(vec3(0), world)).clamp(0, 1);
      // Heat blurs as much as it bends.
      const blur: N = vec2(0.6, 1).mul(body).mul(BEND * 0.45).div(away.max(4));
      const hazy: N = [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => behind.picture.sample((screenUV as N).add(bend).add(blur.mul(vec2(a!, b!)))).rgb.min(vec3(12))).reduce((s, c) => s.add(c)).div(5);
      return hazy.mul(cover).add(shine.mul(air)).clamp(0, 60);
    })();
    m.opacityNode = cover;
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'vehicle exhaust';
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** `r` is the radius of the nozzle, `heat` 0..1, `tone` the colour it burns in, `drift` its way since the last frame. */
  add(at: readonly [number, number, number], dir: readonly [number, number, number], r: number, heat: number, tone: readonly [number, number, number], drift: readonly [number, number, number]): void {
    if (this.count >= MOST || heat < 0.05) return;
    this.at.set([...at, r], this.count * 4);
    this.along.set([...dir, heat], this.count * 4);
    this.tone.set(tone, this.count * 3);
    this.drift.set(drift, this.count * 3);
    this.count++;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) this.at.needsUpdate = this.along.needsUpdate = this.tone.needsUpdate = this.drift.needsUpdate = true;
  }
}
