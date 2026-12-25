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

/** Lamps too far away to have a shape: dots of at least a pixel that carry the light the lamp sends this way. */
export class Sparks {
  readonly mesh: Mesh;
  private readonly place = new Float32Array(MOST * 4);
  private readonly tone = new Float32Array(MOST * 4);
  private readonly attributes = [new InstancedBufferAttribute(this.place, 4), new InstancedBufferAttribute(this.tone, 4)];
  private readonly geometry = new InstancedBufferGeometry();
  /** Metres that a pixel covers at one metre. */
  private readonly pixel: N = uniform(0.001);
  private count = 0;

  constructor(fog: Fog) {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.setIndex(quad.getIndex());
    for (const k of ['position', 'uv']) this.geometry.setAttribute(k, quad.getAttribute(k) as BufferAttribute);
    this.geometry.setAttribute('place', this.attributes[0]!);
    this.geometry.setAttribute('tone', this.attributes[1]!);
    this.geometry.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const place: N = attribute('place', 'vec4');
    const tone: N = attribute('tone', 'vec4');
    const eye: N = (cameraViewMatrix as N).mul(vec4(place.xyz, 1));
    const least: N = eye.z.negate().mul(this.pixel).mul(DOT);
    // The dot is half a radius nearer than the lens it stands for, clear of the housing.
    m.vertexNode = Fn(() => (cameraProjectionMatrix as N).mul(eye.add(vec4((positionLocal as N).xy.mul(least).mul(1.6), place.w.add(0.15), 0))))();
    const near: N = place.w.div(least).smoothstep(1.6, 0.8);
    const light: N = varying(tone.xyz.mul(NIT / (Math.PI / 4)).div(least.mul(least)).min(vec3(45)).mul(near));
    const world: N = varying(place.xyz);
    m.colorNode = Fn(() => {
      const r2: N = (uv() as N).sub(0.5).mul(2).dot((uv() as N).sub(0.5).mul(2)).mul(2.56);
      const air: N = fog.transparent(vec3(1), world).sub(fog.transparent(vec3(0), world)).clamp(0, 1);
      return light.mul(r2.mul(-4).exp()).mul(air).mul(depthFade(0.05));
    })();
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'vehicle sparks';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.layers.enable(LAYER_REFLECT);
  }

  begin(pixel: number): void {
    this.count = 0;
    this.pixel.value = pixel;
  }

  /** Candela towards the camera; `r` is the radius of the lens. */
  add(s: { x: number; y: number; z: number; r: number; g: number; b: number }, r: number): void {
    if (this.count >= MOST) return;
    this.place.set([s.x, s.y, s.z, r], this.count * 4);
    this.tone.set([s.r, s.g, s.b, 0], this.count * 4);
    this.count++;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) for (const a of this.attributes) a.needsUpdate = true;
  }
}
