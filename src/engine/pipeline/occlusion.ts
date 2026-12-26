import { G } from '../globals';
import { KIND } from '../lights/lamps.wgsl';
import type { N } from '../nodes';
import { Computed } from './computed';
import { noiseAt } from './noise';
import { FAINT } from './shadows';
import { linearDepth, octDecode, V, viewAt } from './view';
import { acos, cos, cross, dot, float, If, int, ivec2, Loop, max, min, mix, normalize, sin, smoothstep, sqrt, texture, uniform, vec2, vec3, vec4 } from './tsl';

/** Metres around a point that shade it: from above, and in a street, where by day eaves and counters keep the sky off what is below. */
const RADIUS = 3.2;
const DAY_RADIUS = 2.6;
const NIGHT_RADIUS = 1.3;
/** Light finds its way round people, which a picture of depth does not show: by day, on the street and walls, only so much of the sky is lost behind them, but for what is this near, in metres. */
const PASSERS = 0.4;
const TOUCH = [0.08, 0.3] as const;

/**
 * Half-resolution ground-truth ambient occlusion and contact shadows, denoised with depth weights.
 * Output: r = ambient occlusion, g = contact shadow, b = view depth.
 */
export class OcclusionPass {
  readonly target: Computed;
  private readonly raw: Computed;
  readonly slices: N = uniform(2);

  constructor(depth: N, normals: N, matter: N) {
    this.raw = new Computed('Occlusion trace', (_, pixel) => this.trace(pixel, depth, normals, matter), { nearest: true });
    this.target = new Computed('Occlusion denoise', (_, pixel) => this.denoise(pixel), { nearest: true });
  }

  resize(width: number, height: number): void {
    for (const s of this.steps) s.resize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  get steps(): Computed[] {
    return [this.raw, this.target];
  }

  private trace(pixel: N, depth: N, normals: N, matter: N): N {
    const STEPS = 4;
    const full: N = pixel.mul(2).min(ivec2(V.size).sub(1)).toVar();
    const d: N = depth.load(full).r.toVar();
    const z: N = linearDepth(d).toVar();
    const uv: N = vec2(full).add(0.5).div(V.size).toVar();
    const p: N = viewAt(uv, d).toVar();
    const n: N = V.view.mul(vec4(octDecode(normals.load(full)), 0)).xyz.toVar();
    const toEye: N = normalize(p.negate()).toVar();
    const origin: N = p.add(toEye.mul(z.mul(0.0012))).add(n.mul(z.mul(0.0008))).toVar();
    const noise: N = noiseAt(pixel).toVar();
    const ao: N = float(1).toVar();
    const contact: N = float(1).toVar();

    const texel = (at: N): N => ivec2(at.mul(V.size)).clamp(ivec2(0), ivec2(V.size).sub(1));
    const scene = (at: N): N => viewAt(at, depth.load(texel(at)).r);
    const body = (at: N): N => matter.load(at).b.greaterThan(KIND.cloth / 4);

    If(d.lessThan(1), () => {
      const radius: N = mix(float(RADIUS), mix(float(DAY_RADIUS), float(NIGHT_RADIUS), G.night), G.street).toVar();
      const reach: N = min(radius.mul(V.proj.element(1).element(1)).mul(0.5).div(z), 0.12).toVar();
      const spared: N = body(full).select(float(0), G.street.mul(G.night.oneMinus()).mul(1 - PASSERS)).toVar();
      const aspect: N = vec2(V.size.y.div(V.size.x), -1);
      const sum: N = float(0).toVar();

      Loop({ start: int(0), end: int(this.slices), type: 'int', condition: '<' }, ({ i }: N) => {
        const angle: N = float(i).add(noise.x).div(this.slices).mul(Math.PI).toVar();
        const dir: N = vec2(cos(angle), sin(angle)).toVar();
        const along: N = vec3(dir, 0);
        const axis: N = normalize(cross(along, toEye)).toVar();
        const tangent: N = cross(toEye, axis).toVar();
        const projected: N = n.sub(axis.mul(dot(n, axis))).toVar();
        const weight: N = projected.length().max(1e-4).toVar();
        const cosN: N = dot(projected, toEye).div(weight).clamp(-1, 1).toVar();
        const sinN: N = sqrt(cosN.mul(cosN).oneMinus()).mul(dot(projected, tangent).lessThan(0).select(float(-1), float(1))).toVar();
        const way: N = dir.mul(aspect).toVar();

        for (const side of [1, -1]) {
          const limit: N = sinN.mul(-side).toVar();
          const h: N = limit.toVar();
          for (let s = 0; s < STEPS; s++) {
            const t: N = float(s).add(noise.y.mul(0.9).add(0.1)).div(STEPS);
            const at: N = uv.add(way.mul(reach.mul(t).mul(t).add(V.size.y.reciprocal().mul(1.5)).mul(side))).toVar();
            const delta: N = scene(at).sub(origin).toVar();
            const up: N = dot(delta, toEye).toVar();
            const len: N = delta.length().max(1e-4).toVar();
            // A post in front of a wall hides little of its sky, and what is found at the end of the reach comes and goes with the noise.
            const apart: N = delta.add(toEye.mul(up.max(0))).length();
            const fade: N = at.greaterThanEqual(0).all().and(at.lessThanEqual(1).all()).select(smoothstep(1, 0.35, apart.div(radius)).mul(smoothstep(1, 0.4, t.mul(t))), float(0)).toVar();
            If(spared.greaterThan(0.01), () => {
              fade.mulAssign(body(texel(at)).select(spared.mul(smoothstep(...TOUCH, len)).oneMinus(), float(1)));
            });
            h.assign(max(h, mix(limit, up.div(len), fade)));
          }
          // The arc from the horizon at h to the normal at γ: cos γ − cos(2h − γ) + 2h sin γ.
          const c: N = h.clamp(-1, 1).toVar();
          const twice: N = vec2(c.mul(c).mul(2).sub(1), c.mul(sqrt(c.mul(c).oneMinus())).mul(2 * side));
          sum.addAssign(weight.mul(cosN.sub(dot(twice, vec2(cosN, sinN))).add(acos(c).mul(sinN).mul(2 * side))).mul(0.25));
        }
      });
      ao.assign(sum.div(this.slices).clamp(0, 1));

      const sun: N = V.view.mul(vec4(G.sunDir, 0)).xyz.toVar();
      If(dot(n, sun).greaterThan(0.02).and(max(G.sunColor.r, G.sunColor.g, G.sunColor.b).greaterThanEqual(FAINT)), () => {
        const span: N = z.mul(0.014).clamp(0.12, 1.6).toVar();
        const start: N = p.add(n.mul(z.mul(0.0015).add(0.004))).toVar();
        Loop(8, ({ i }: N) => {
          const t: N = float(i).add(noise.z).div(8).mul(span).toVar();
          const at: N = start.add(sun.mul(t)).toVar();
          const clip: N = V.proj.mul(vec4(at, 1)).toVar();
          const suv: N = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).toVar();
          const behind: N = at.z.negate().sub(linearDepth(depth.load(texel(suv)).r)).toVar();
          const hit: N = behind.greaterThan(z.mul(0.0008).add(0.004)).and(behind.lessThan(span.mul(0.5).add(0.08))).and(suv.greaterThan(0).all()).and(suv.lessThan(1).all());
          If(hit, () => {
            contact.assign(min(contact, smoothstep(0.5, 1, t.div(span))));
          });
        });
      });
    });
    return vec4(ao, contact, z, 1);
  }

  private denoise(pixel: N): N {
    const raw: N = texture(this.raw.texture);
    const limit: N = ivec2(raw.size(int(0))).sub(1).toVar();
    const centre: N = raw.load(pixel).toVar();
    const sum: N = centre.xy.mul(2).toVar();
    const total: N = float(2).toVar();
    const slack: N = centre.z.mul(0.012).add(0.02).toVar();
    const ring = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [-2, 0], [0, 2], [0, -2]] as const;
    for (const [x, y] of ring) {
      const s: N = raw.load(pixel.add(ivec2(x, y)).clamp(ivec2(0), limit)).toVar();
      const w: N = s.z.sub(centre.z).abs().div(slack).oneMinus().max(0).mul(Math.abs(x) + Math.abs(y) > 1 ? 0.6 : 1).toVar();
      sum.addAssign(s.xy.mul(w));
      total.addAssign(w);
    }
    return vec4(sum.div(total), centre.z, 1);
  }
}
