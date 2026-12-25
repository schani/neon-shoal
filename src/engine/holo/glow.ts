import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, Fn, mix, positionLocal, sin, smoothstep, uv, varying, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { DUSK, G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { hash21 } from '../sky/noise';
import { depthFade } from './hologram';

const F = Fn as N;

/** lamp: steady, dims by day. strobe: aviation double flash. chase: runs along a row by phase. lantern: breathes and gutters. */
export const GLOW_MODES = ['lamp', 'strobe', 'chase', 'lantern'] as const;
export type GlowMode = (typeof GLOW_MODES)[number];

export interface GlowPoint {
  x: number;
  y: number;
  z: number;
  /** Halo radius in metres. */
  size: number;
  /** Linear RGB. */
  color: readonly [number, number, number];
  mode: GlowMode;
  /** 0..1 offset within the cycle. */
  phase: number;
}

/** Soft halos around small lamps, one draw call for the whole town. Far ones keep a minimum size, so strobes read across the bay. */
export class GlowPoints {
  readonly mesh: Mesh;

  constructor(private readonly fog: Fog) {
    this.mesh = new Mesh(new InstancedBufferGeometry(), this.material());
    this.mesh.name = 'holo:glow';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    // Something to compile the shaders for.
    this.fill([{ x: 0, y: 0, z: 0, size: 0, color: [0, 0, 0], mode: 'lamp', phase: 0 }]);
    this.mesh.visible = false;
  }

  set(points: readonly GlowPoint[]): void {
    this.mesh.visible = points.length > 0;
    if (points.length) this.fill(points);
  }

  private fill(points: readonly GlowPoint[]): void {
    const place = new Float32Array(points.length * 4);
    const tone = new Float32Array(points.length * 4);
    const cycle = new Float32Array(points.length);
    points.forEach((p, i) => {
      place.set([p.x, p.y, p.z, p.size], i * 4);
      tone.set([...p.color, GLOW_MODES.indexOf(p.mode)], i * 4);
      cycle[i] = p.phase;
    });
    const quad = new PlaneGeometry(2, 2);
    const g = new InstancedBufferGeometry();
    g.setIndex(quad.getIndex());
    for (const k of ['position', 'uv']) g.setAttribute(k, quad.getAttribute(k));
    g.setAttribute('place', new InstancedBufferAttribute(place, 4));
    g.setAttribute('tone', new InstancedBufferAttribute(tone, 4));
    g.setAttribute('cycle', new InstancedBufferAttribute(cycle, 1));
    g.instanceCount = points.length;
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
  }

  private material(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    const place: N = attribute('place', 'vec4');
    const tone: N = attribute('tone', 'vec4');
    const phase: N = attribute('cycle', 'float');
    const eye: N = (cameraViewMatrix as N).mul(vec4(place.xyz, 1));
    const least: N = eye.z.negate().mul(0.0035);
    const size: N = place.w.max(least);
    // Drawn a little nearer than its lamp, along the line of sight.
    const near: N = size.mul(0.35).div(eye.z.negate().max(0.01)).min(0.8).oneMinus();
    m.vertexNode = F(() => (cameraProjectionMatrix as N).mul(vec4(eye.xyz.add(vec3((positionLocal as N).xy.mul(size), 0)).mul(near), 1)))();
    const power: N = varying(
      F(() => {
        const t: N = G.time;
        const flash = (x: N, at: number): N => smoothstep(at, at + 0.015, x).mul(smoothstep(at + 0.11, at + 0.05, x));
        const beat: N = t.mul(0.55).add(phase).fract();
        const strobe: N = flash(beat, 0.02).add(flash(beat, 0.2)).mul(2.8).add(0.1);
        const chase: N = smoothstep(0.78, 1, t.mul(0.7).sub(phase).fract()).mul(3.2).add(0.35);
        const breath: N = sin(t.mul(1.7).add(phase.mul(40))).mul(0.08).add(1).mul(hash21(vec4(t.mul(11).floor(), phase.mul(91), 0, 0).xy).greaterThan(0.97).select(float(0.7), float(1)));
        const night: N = mix(float(0.01), float(1), smoothstep(...DUSK, G.night));
        const k: N = tone.w;
        // A lamp shrunk below its minimum size spreads the same light thinner.
        const thin: N = place.w.div(size);
        return k.lessThan(0.5).select(night, k.lessThan(1.5).select(strobe, k.lessThan(2.5).select(chase, breath.mul(night)))).mul(thin);
      })(),
    );
    const tint: N = varying(tone.xyz);
    const world: N = varying(place.xyz);
    const reach: N = varying(place.w);
    m.colorNode = F(() => {
      const r: N = (uv() as N).sub(0.5).length().mul(2);
      const halo: N = r.oneMinus().max(0).pow(3).mul(0.35);
      const core: N = smoothstep(0.22, 0.02, r).mul(1.6);
      const air: N = this.fog.transparent(vec4(1).xyz, world).sub(this.fog.transparent(vec4(0).xyz, world)).x.clamp(0, 1);
      return tint.mul(halo.add(core)).mul(power).mul(air).mul(depthFade(reach.mul(0.5).max(0.05))).clamp(0, 8);
    })();
    return m;
  }
}
