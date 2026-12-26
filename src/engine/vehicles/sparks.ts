import { AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, Fn, positionLocal, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { depthFade } from '../holo/hologram';
import { LAYER_REFLECT } from '../layers';
import { NIT } from '../lights/light';
import type { N } from '../nodes';

const MOST = 512;
/** Radius of the smallest dot, pixels. */
const DOT = 1.25;
/** Half-width of a lamp's glow in wet air, and of the dot it is measured against, radians. */
const GLOW = 0.0095;
const CORE = 0.0011;

/** Lamps too far away to have a shape: dots of at least a pixel that carry the light the lamp sends this way, in a glow of haze. */
export class Sparks {
  readonly mesh: Mesh;
  private readonly place = new Float32Array(MOST * 4);
  private readonly tone = new Float32Array(MOST * 4);
  private readonly drift = new Float32Array(MOST * 3);
  private readonly attributes = [new InstancedBufferAttribute(this.place, 4), new InstancedBufferAttribute(this.tone, 4), new InstancedBufferAttribute(this.drift, 3)];
  private readonly geometry = new InstancedBufferGeometry();
  /** Metres that a pixel covers at one metre. */
  private readonly pixel: N = uniform(0.001);
  private count = 0;

  constructor(fog: Fog, later: N) {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.setIndex(quad.getIndex());
    for (const k of ['position', 'uv']) this.geometry.setAttribute(k, quad.getAttribute(k) as BufferAttribute);
    this.geometry.setAttribute('place', this.attributes[0]!);
    this.geometry.setAttribute('tone', this.attributes[1]!);
    this.geometry.setAttribute('drift', this.attributes[2]!);
    this.geometry.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const place: N = (attribute('place', 'vec4') as N).add(vec4((attribute('drift', 'vec3') as N).mul(later), 0));
    const tone: N = attribute('tone', 'vec4');
    const eye: N = (cameraViewMatrix as N).mul(vec4(place.xyz, 1));
    const away: N = eye.z.negate();
    const least: N = away.mul(this.pixel).mul(DOT);
    const wide: N = away.mul(GLOW).max(least.mul(1.6));
    // The dot is half a radius nearer than the lens it stands for, clear of the housing.
    const nearer: N = place.w.min(0.3).add(0.15).div(eye.xyz.length()).oneMinus();
    m.vertexNode = Fn(() => (cameraProjectionMatrix as N).mul(vec4(eye.xyz.mul(nearer).add(vec3((positionLocal as N).xy.mul(wide), 0)), 1)))();
    const near: N = place.w.div(least).smoothstep(1.6, 0.8);
    const lit: N = tone.xyz.mul(NIT / (Math.PI / 4));
    const light: N = varying(lit.div(least.mul(least)).min(vec3(45)).mul(near));
    const glow: N = varying(lit.div(away.mul(away).mul(CORE * CORE)).min(vec3(45)).mul(0.035).mul(away.smoothstep(14, 40)));
    const spread: N = varying(wide.div(least));
    const world: N = varying(place.xyz);
    m.colorNode = Fn(() => {
      const out: N = (uv() as N).sub(0.5).length().mul(2).toVar();
      const dot: N = out.mul(spread);
      const halo: N = out.oneMinus().max(0).pow(2).div(out.mul(GLOW / CORE).pow(2).mul(0.4).add(1));
      const air: N = fog.transparent(vec3(1), world).sub(fog.transparent(vec3(0), world)).clamp(0, 1);
      return light.mul(dot.mul(dot).mul(-4).exp()).add(glow.mul(halo)).mul(air).mul(depthFade(0.05));
    })();
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'vehicle sparks';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
  }

  begin(pixel: number): void {
    this.count = 0;
    this.pixel.value = pixel;
  }

  /** Candela towards the camera; `r` is the radius of the lens, `drift` its way since the last frame. */
  add(s: { x: number; y: number; z: number; r: number; g: number; b: number }, r: number, drift: readonly [number, number, number]): void {
    if (this.count >= MOST) return;
    this.place.set([s.x, s.y, s.z, r], this.count * 4);
    this.tone.set([s.r, s.g, s.b, 0], this.count * 4);
    this.drift.set(drift, this.count * 3);
    this.count++;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) for (const a of this.attributes) a.needsUpdate = true;
  }
}
