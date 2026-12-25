import { HalfFloatType, LinearMipmapLinearFilter, RepeatWrapping, StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { exp, float, Fn, instanceIndex, Loop, mix, smoothstep, texture, textureStore, uint, uniform, uvec2, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from './noise';
import { SKY } from './skyState';

const F = Fn as N;
const W = 2048;
const H = 512;
/** The panorama refreshes in this many interleaved steps per side. */
const STRIDE = 4;
const BASE = 230;
const TOP = 375;

/** Billowing cells with depth: 2D noise sheared differently in every layer of height, blended between layers. */
const billows = (noise: StorageTexture, p: N, h: N): N => {
  const y: N = h.mul(3).toVar();
  const k: N = y.floor();
  const at = (i: N) => (tile(noise, p.add(vec2(i.mul(0.37), i.mul(0.61))), 0) as N).b;
  return mix(at(k), at(k.add(1)), y.fract());
};

/** Second axis for the finer octave, so the two never share a grid. */
const turned = (p: N): N => vec2(p.x.mul(0.78).sub(p.y.mul(0.63)), p.x.mul(0.63).add(p.y.mul(0.78)));

const broad = (noise: StorageTexture, p: N): N => tile(noise, p.div(2300), 0).r.mul(0.6).add(tile(noise, turned(p).div(870).add(0.37), 0).g.mul(0.4)).sub(mix(float(0.6), float(0.3), SKY.cover));

/** Cloud density at a point of the deck. `h` runs 0 at the base to 1 at the top. */
const density = (noise: StorageTexture, xz: N, h: N, fine = true): N => {
  // Crowns lean downwind.
  const p: N = xz.add(SKY.drift.mul(2.5)).add(vec2(h.mul(-70), h.mul(-45))).toVar();
  // Rounded crowns: the higher, the more cloud it takes.
  const body: N = broad(noise, p).sub(h.pow(1.4).mul(0.27)).mul(5.5).clamp(0, 1.2).mul(smoothstep(0, 0.16, h.sub(tile(noise, turned(p).div(430), 0).r.sub(0.4).mul(0.6)))).toVar();
  const lumps: N = billows(noise, p.div(760), h).oneMinus().mul(1.05);
  const curls: N = fine ? billows(noise, turned(p).div(210), h).oneMinus().mul(0.5) : float(0.22);
  return body.sub(lumps.add(curls).mul(body.mul(0.55).oneMinus().max(0.2))).clamp(0, 1);
};

/** Direction ↔ panorama. Rows bunch up at the horizon, where clouds are small. */
export const panoramaUv = (dir: N): N => vec2(dir.z.atan(dir.x).div(Math.PI * 2).add(0.5), dir.y.clamp(0, 1).sqrt());

/**
 * A slab of cloud marched into a panorama of the upper sky, a sixteenth of it per frame.
 * rgb: light scattered towards the viewer. a: how much sky it hides.
 */
export class Clouds {
  readonly map = new StorageTexture(W, H);
  private readonly phase: N = (uniform as N)(0, 'uint');
  private readonly step: N;
  private index = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly noise: StorageTexture,
  ) {
    const { map } = this;
    map.type = HalfFloatType;
    map.wrapS = RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 4;
    this.step = F(() => {
      const cols = uint(W / STRIDE);
      const id: N = uvec2(
        instanceIndex.mod(cols).mul(STRIDE).add(this.phase.mod(uint(STRIDE))),
        instanceIndex.div(cols).mul(STRIDE).add(this.phase.div(uint(STRIDE))),
      ).toVar();
      const az: N = float(id.x).add(0.5).div(W).sub(0.5).mul(Math.PI * 2);
      const v: N = float(id.y).add(0.5).div(H);
      const y: N = v.mul(v).max(0.0004).toVar();
      const flat: N = y.mul(y).oneMinus().max(0).sqrt();
      const dir: N = vec3(az.cos().mul(flat), y, az.sin().mul(flat)).toVar();
      textureStore(map, id, this.march(dir, id)).toWriteOnly();
    })().compute((W / STRIDE) * (H / STRIDE));
  }

  private march(dir: N, id: N): N {
    const { noise } = this;
    const STEPS = 30;
    // A curved deck: it meets the horizon instead of running to infinity.
    const bend: N = dir.y.add(0.035);
    const near: N = float(BASE).div(bend).toVar();
    const stride: N = float(TOP - BASE).div(bend).min(900).div(STEPS).toVar();
    const light: N = vec3(0).toVar();
    const through: N = float(1).toVar();
    const sun: N = SKY.sunPos;
    const toSun: N = vec2(sun.x, sun.z).normalize().mul(sun.y.max(0).oneMinus().mul(70).add(12)).toVar();
    const facing: N = dir.dot(sun).toVar();
    const phase: N = facing.mul(0.5).add(0.5).pow(3).mul(0.7).add(facing.max(0).pow(24).mul(1.6)).add(0.35).toVar();
    const facingMoon: N = dir.dot(SKY.moonPos).max(0).toVar();
    const moon: N = vec3(0.45, 0.7, 1).mul(SKY.moon).mul(facingMoon.pow(10).mul(0.5).add(facingMoon.pow(90).mul(0.9)).add(0.045)).toVar();
    // Interleaved gradient noise: neighbouring texels start at different depths, so steps never line up into bands.
    const start: N = vec2(id).dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().toVar();
    Loop(STEPS, ({ i }: { i: N }) => {
      const k: N = float(i).add(start).toVar();
      const h: N = k.div(STEPS).toVar();
      const at: N = dir.xz.mul(near.add(k.mul(stride))).toVar();
      at.addAssign(vec2(tile(noise, at.div(1500), 0).g, tile(noise, at.div(1370).add(0.4), 0).r).sub(0.5).mul(420));
      const d: N = density(noise, at, h).toVar();
      const shade: N = density(noise, at.add(toSun), h.add(0.18).min(0.95), false).add(density(noise, at.add(toSun.mul(2.6)), h.add(0.35).min(0.95), false).mul(1.4)).toVar();
      const sunlit: N = exp(shade.mul(-2.1)).mul(exp(d.mul(-1.5)).oneMinus().mul(0.6).add(0.4));
      const ambient: N = mix(G.skyHorizon, G.skyZenith.mul(1.15), h.mul(0.8)).mul(h.mul(0.45).add(0.4)).mul(SKY.gloom.mul(-0.55).add(1));
      // Neon from below: patches of rose and teal, strongest over the town and along the horizon.
      const hue: N = tile(noise, at.div(2300).add(0.61), 0).g.sub(0.36).mul(3.6).clamp(0, 1);
      const over: N = exp(at.length().div(-620)).mul(SKY.city).mul(2.2).add(0.42);
      const below: N = mix(vec3(0.5, 0.09, 0.42), vec3(0.03, 0.36, 0.42), hue).mul(over).mul(exp(h.mul(-3.2))).mul(G.night.mul(G.night)).mul(0.16);
      const lit: N = SKY.cloudSun.mul(phase).mul(sunlit).add(ambient).add(moon.mul(exp(shade.mul(-1.2)))).add(below);
      const t: N = exp(d.mul(stride.min(60)).mul(-0.085)).toVar();
      light.addAssign(lit.mul(through).mul(t.oneMinus()));
      through.mulAssign(t);
    });
    const fade: N = exp(near.div(mix(float(-5200), float(-1500), SKY.haze))).mul(smoothstep(0, 0.03, dir.y));
    return vec4(light.mul(fade), through.oneMinus().mul(fade)).max(0);
  }

  /** Panorama lookup. `level` blurs. */
  sample(dir: N, level: N): N {
    return (texture(this.map, panoramaUv(dir)) as N).level(level);
  }

  /** Full-resolution lookup for the visible sky: four taps wash out the march's dither. */
  sharp(dir: N): N {
    const uv: N = panoramaUv(dir).toVar();
    let sum: N = vec4(0);
    for (const [x, y] of [[-0.75, -0.25], [0.25, -0.75], [0.75, 0.25], [-0.25, 0.75]] as const) sum = sum.add((texture(this.map, uv.add(vec2(x / W, y / H))) as N).level(0.3));
    return sum.mul(0.25);
  }

  /** Sunlight reaching the ground through the deck, 0..1. */
  shadow(worldPos: N): N {
    const l: N = G.sunDir;
    const at: N = worldPos.xz.add(l.xz.div(l.y.max(0.25)).mul(BASE));
    const p: N = at.add(SKY.drift.mul(2.5));
    return smoothstep(0.02, 0.16, broad(this.noise, p)).mul(SKY.gloom.oneMinus()).mul(0.5).oneMinus();
  }

  update(whole = false): void {
    const n = STRIDE * STRIDE;
    for (let k = 0; k < (whole ? n : 1); k++) {
      // 7 is coprime with 16, so neighbours refresh far apart in time.
      this.phase.value = (this.index++ * 7) % n;
      this.renderer.compute(this.step);
    }
  }
}
