import { HalfFloatType, type Texture } from 'three/webgpu';
import type { RadianceVolume } from '../gi/radianceVolume';
import { sharpness } from '../gi/ambient';
import { G } from '../globals';
import { finite, type N } from '../nodes';
import { Computed } from './computed';
import type { Surfaces } from './lampPass';
import { noiseAt } from './noise';
import { input, tap } from './screenPass';
import { clipToUv, linearDepth, octDecode, V, viewAt, worldAt } from './view';
import { Break, cos, cross, dot, float, If, int, ivec2, Loop, luminance, max, min, mix, normalize, reflect, sin, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } from './tsl';

/** Rougher surfaces than this keep the voxel reflection. */
const MAX_ROUGHNESS = 0.6;
/** Samples of the final filter. */
const TAPS = 12;
/** The sea has its own planar mirror. */
const SEA_TOP = 0.7;
/** Metres across a living body. */
const BODY = 0.7;
/** Whether a surface shows any mirror image at all, see `sharpness`. */
const mirrors = (rough: N): N => sharpness(rough).greaterThan(0.01);
/** The pixel a texel at half resolution looks at. */
const at = (texel: N): N => texel.mul(2).add(V.turn).min(ivec2(V.size).sub(1));

/**
 * What glossy surfaces mirror, at half resolution: one GGX ray per pixel through this frame's depth, accumulated over time and filtered. It picks up
 * last frame's picture; where it finds nothing, a cone through the voxel city does. Output: radiance, and in alpha how much of it was seen on screen, or -1 without a surface.
 */
export class ReflectionPass {
  readonly output: N;
  private readonly raw: Computed;
  private readonly current: Computed;
  /** The picture, and what is accumulated for the next frame. */
  private readonly target: Computed;
  /** Last frame's resolved image. */
  private readonly lit: N;
  private readonly fresh: N = uniform(1);
  private lost = true;
  private readonly march: N = uniform(0);
  /** Steps of the ray, or 0. */
  reach = 20;

  constructor(
    lit: Texture,
    private readonly s: Surfaces,
    /** Of this frame, at half the resolution. */
    private readonly occlusion: N,
    private readonly gi: RadianceVolume,
  ) {
    this.lit = input(lit);
    this.raw = new Computed('Reflection trace', (_, pixel) => this.trace(pixel), { nearest: true });
    this.current = new Computed('Reflection accumulate', (_, pixel) => this.accumulate(pixel, texture(this.target.textures[1])));
    this.target = new Computed('Reflection filter', (_, pixel) => this.filter(pixel), { types: [HalfFloatType, HalfFloatType] });
    this.output = input(this.target.texture);
  }

  resize(width: number, height: number): void {
    const w = Math.ceil(width / 2);
    const h = Math.ceil(height / 2);
    this.lost = true;
    for (const s of this.all) s.resize(w, h);
  }

  /** Steps of one frame. `lit` is last frame's resolved image. Without `seek` all of the reflection comes from the voxel city. */
  steps(lit: Texture, seek: boolean): Computed[] {
    this.lit.value = lit;
    this.march.value = seek && V.continuous.value ? this.reach : 0;
    this.output.value = (seek ? this.target : this.raw).texture;
    this.fresh.value = this.lost || !V.continuous.value ? 1 : 0;
    this.lost = !seek;
    return seek ? this.all : [this.raw];
  }

  get all(): Computed[] {
    return [this.raw, this.current, this.target];
  }

  private trace(pixel: N): N {
    const { depth, surface, paint, matter } = this.s;
    const full: N = at(pixel).toVar();
    const d: N = depth.load(full).r.toVar();
    const g: N = surface.load(full).toVar();
    const uv: N = vec2(full).add(0.5).div(V.size).toVar();
    const rough: N = g.b.toVar();
    const out: N = vec4(0, 0, 0, -1).toVar();
    const world: N = worldAt(uv, d).toVar();
    const colour: N = paint.load(full).toVar();
    const lit: N = d.lessThan(1).and(colour.r.add(colour.g).add(colour.b).add(matter.load(full).r).greaterThan(0)).toVar();
    out.a.assign(lit.select(float(0), float(-1)));

    If(lit.and(this.march.greaterThan(0)).and(mirrors(rough)).and(world.y.greaterThan(SEA_TOP)), () => {
      const p: N = viewAt(uv, d).toVar();
      const z: N = p.z.negate().toVar();
      const n: N = normalize(V.view.mul(vec4(octDecode(g), 0)).xyz).toVar();
      const eye: N = normalize(p).toVar();
      const noise: N = noiseAt(pixel.add(ivec2(37, 17))).toVar();

      const a2: N = rough.pow(4).toVar();
      const xi: N = noise.x.mul(0.75).toVar();
      const cosT: N = sqrt(xi.oneMinus().div(xi.mul(a2.sub(1)).add(1))).toVar();
      const sinT: N = sqrt(cosT.mul(cosT).oneMinus().max(0)).toVar();
      const phi: N = noise.y.mul(Math.PI * 2).toVar();
      const up: N = n.z.abs().lessThan(0.99).select(vec3(0, 0, 1), vec3(1, 0, 0));
      const tx: N = normalize(cross(up, n)).toVar();
      const h: N = normalize(tx.mul(sinT.mul(cos(phi))).add(cross(n, tx).mul(sinT.mul(sin(phi)))).add(n.mul(cosT))).toVar();
      const r: N = reflect(eye, h).toVar();
      r.assign(dot(r, n).lessThan(0.02).select(reflect(eye, n), r));

      const far: N = z.mul(0.9).clamp(12, 90).toVar();
      const reach: N = r.z.greaterThan(0).select(min(far, z.sub(V.near).mul(0.98).div(r.z.max(1e-4))), far).toVar();
      const start: N = p.add(n.mul(z.mul(0.002).add(0.01))).toVar();
      const c0: N = V.proj.mul(vec4(start, 1)).toVar();
      const c1: N = V.proj.mul(vec4(start.add(r.mul(reach)), 1)).toVar();
      const s0: N = vec3(clipToUv(c0), c0.z.div(c0.w)).toVar();
      const s1: N = vec3(clipToUv(c1), c1.z.div(c1.w)).toVar();
      const ray: N = s1.sub(s0).toVar();
      const room: N = ray.xy.greaterThan(0).select(s0.xy.oneMinus(), s0.xy).div(ray.xy.abs().max(1e-5)).toVar();
      ray.mulAssign(min(room.x, room.y, 1));

      const count: N = int(this.march).toVar();
      const hitAt: N = float(-1).toVar();
      const lo: N = float(0).toVar();
      Loop({ start: int(0), end: count, type: 'int', condition: '<' }, ({ i }: N) => {
        const k: N = float(i).add(noise.z).div(float(count)).toVar();
        const t: N = k.mul(k.mul(0.7).add(0.3)).toVar();
        const q: N = s0.add(ray.mul(t)).toVar();
        const scene: N = linearDepth(depth.load(ivec2(q.xy.mul(V.size))).r).toVar();
        const own: N = linearDepth(q.z).toVar();
        const gap: N = own.sub(scene).toVar();
        const thick: N = own.mul(0.02).add(0.35).add(own.sub(linearDepth(s0.z.add(ray.z.mul(lo)))).abs());
        If(gap.greaterThan(own.mul(0.0008)).and(gap.lessThan(thick)), () => {
          hitAt.assign(t);
          Break();
        });
        lo.assign(t);
      });

      If(hitAt.greaterThan(0), () => {
        const hi: N = hitAt.toVar();
        for (let i = 0; i < 4; i++) {
          const mid: N = lo.add(hi).mul(0.5).toVar();
          const q: N = s0.add(ray.mul(mid)).toVar();
          const under: N = linearDepth(q.z).greaterThan(linearDepth(depth.load(ivec2(q.xy.mul(V.size))).r)).toVar();
          hi.assign(under.select(mid, hi));
          lo.assign(under.select(lo, mid));
        }
        const hit: N = s0.add(ray.mul(hi)).toVar();
        const texel: N = ivec2(hit.xy.mul(V.size)).toVar();
        const facing: N = dot(V.view.mul(vec4(octDecode(surface.load(texel)), 0)).xyz, r);
        const edge: N = min(hit.x, hit.x.oneMinus(), hit.y, hit.y.oneMinus());
        const met: N = worldAt(hit.xy, depth.load(texel).r).toVar();
        // Where that was a frame ago.
        const past: N = clipToUv(V.prevViewProj.mul(vec4(met, 1))).toVar();
        // Folds and curves of a living body are too small for the ray, and would only mirror themselves.
        const self: N = matter.load(full).b.mul(4).greaterThanEqual(1).select(float(BODY), float(0)).toVar();
        const cover: N = smoothstep(0, 0.09, min(edge, past.x, past.x.oneMinus(), past.y, past.y.oneMinus()))
          .mul(smoothstep(MAX_ROUGHNESS, MAX_ROUGHNESS - 0.2, rough))
          .mul(smoothstep(0.25, 0, facing))
          .mul(step(depth.load(texel).r, 0.99999))
          .mul(smoothstep(self.mul(0.6), self.max(1e-4), met.distance(world)))
          .toVar();
        const c: N = finite(tap(this.lit, past)).rgb.toVar();
        out.assign(vec4(c.mul(min(float(1), float(10).div(luminance(c).max(1e-3)))), 1).mul(cover));
      });
    });
    If(lit.and(out.a.lessThan(0.99)), () => {
      const n: N = octDecode(g).toVar();
      const eye: N = normalize(world.sub(V.position)).toVar();
      const near: N = this.occlusion.load(pixel).r;
      const far: N = vec3(0).toVar();
      If(mirrors(rough), () => {
        // Bumps must not look below their own surface.
        far.assign(this.gi.reflection(world.add(n.mul(0.12)), normalize(reflect(eye, n)), rough).mul(mix(float(1), near, rough.mul(0.5).add(0.5))));
      }).Else(() => {
        far.assign(this.gi.probes.irradiance(world, n));
      });
      out.rgb.addAssign(far.mul(out.a.oneMinus()));
    });
    return out;
  }

  private accumulate(pixel: N, history: N): N {
    const { depth, surface } = this.s;
    const raw: N = texture(this.raw.texture);
    const limit: N = ivec2(raw.size(int(0))).sub(1).toVar();
    const full: N = at(pixel).toVar();
    const rough: N = surface.load(full).b.toVar();
    const now: N = raw.load(pixel).toVar();
    If(now.a.greaterThanEqual(0).and(mirrors(rough)), () => {
      const m1: N = vec4(0).toVar();
      const m2: N = vec4(0).toVar();
      const count: N = float(0).toVar();
      for (let y = -1; y <= 1; y++) {
        for (let x = -1; x <= 1; x++) {
          const s: N = raw.load(pixel.add(ivec2(x, y)).clamp(ivec2(0), limit)).toVar();
          const w: N = step(0, s.a).toVar();
          m1.addAssign(s.mul(w));
          m2.addAssign(s.mul(s).mul(w));
          count.addAssign(w);
        }
      }
      const mean: N = m1.div(count.max(1)).toVar();
      const box: N = sqrt(m2.div(count.max(1)).sub(mean.mul(mean)).max(0)).mul(1.4).add(0.01).toVar();
      const uv: N = vec2(full).add(0.5).div(V.size);
      const past: N = clipToUv(V.prevViewProj.mul(vec4(worldAt(uv, depth.load(full).r), 1))).toVar();
      const old: N = tap(history, past).clamp(mean.sub(box), mean.add(box));
      const gone: N = max(this.fresh, past.lessThan(0).any().or(past.greaterThan(1).any()).select(float(1), float(0)));
      // Rings on a puddle are gone before a slow average shows them, and a mirror has no noise to hide.
      const lively: N = smoothstep(0.09, 0.06, rough).mul(G.rain.mul(10).min(1)).toVar();
      now.assign(mix(old, mix(mean, now, lively.mul(0.5).add(0.5)), max(lively.mul(0.4).add(0.1), gone)).max(0));
    });
    return now;
  }

  /** Rough surfaces smear reflections along the plane of incidence: on wet streets, into long vertical streaks. */
  private filter(pixel: N): N[] {
    const { depth, surface } = this.s;
    const current: N = texture(this.current.texture);
    const limit: N = ivec2(current.size(int(0))).sub(1).toVar();
    const z: N = linearDepth(depth.load(at(pixel)).r).toVar();
    const g: N = surface.load(at(pixel)).toVar();
    const centre: N = current.load(pixel).toVar();
    const sum: N = centre.toVar();
    const total: N = float(1).toVar();
    const wide: N = smoothstep(0.05, 0.4, g.b).toVar();
    const n: N = V.view.mul(vec4(octDecode(g), 0)).xyz.toVar();
    const along: N = normalize(n.xy.mul(vec2(1, -1)).add(vec2(0, 1e-4))).toVar();
    // How much shorter than long a streak is.
    const grazing: N = n.z.abs().max(0.12).mul(0.7).toVar();
    const long: N = V.size.y.mul(0.011).mul(wide).add(1).toVar();
    const turn: N = noiseAt(pixel).x.sub(0.5).toVar();
    // How far along the normal what lies a metre ahead at a texel is from the eye.
    const slope: N = n.xy.mul(V.lens.xy).div(V.size).toVar();
    const level: N = n.xy.dot(V.lens.zw).sub(n.z).toVar();
    const height = (texel: N): N => vec2(texel).add(0.5).dot(slope).add(level);
    const own: N = height(at(pixel)).mul(z).toVar();
    If(mirrors(g.b), () => {
      for (let i = 0; i < TAPS; i++) {
        const reach = (i + 1) / TAPS;
        const side = i % 2 ? -1 : 1;
        const across = Math.sin(i * 2.4) * reach;
        const off: N = along.mul(long.mul(turn.mul(1 / TAPS).add(reach).mul(side))).add(vec2(along.y.negate(), along.x).mul(long.mul(grazing).mul(across)));
        const q: N = pixel.add(ivec2(off.round())).clamp(ivec2(0), limit).toVar();
        // On the same plane, however steeply it recedes.
        const near: N = height(at(q)).mul(linearDepth(depth.load(at(q)).r)).sub(own).abs().div(z.mul(0.01).add(0.03)).oneMinus().max(0);
        const same: N = surface.load(at(q)).rg.sub(g.rg).abs().dot(vec2(12)).oneMinus().max(0);
        const w: N = near.mul(same).mul(wide.mul(1 - reach * reach * 0.6)).toVar();
        sum.addAssign(current.load(q).mul(w));
        total.addAssign(w);
      }
    });
    return [sum.div(total), centre];
  }
}
