import { FloatType, HalfFloatType } from 'three/webgpu';
import { ambient } from '../gi/ambient';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { ON_HEAD } from '../lights/deferred.wgsl';
import { KIND } from '../lights/lamps.wgsl';
import type { N } from '../nodes';
import { Computed } from './computed';
import type { Exposure } from './exposure';
import { driftAt } from './motion';
import { noiseAt } from './noise';
import { input } from './screenPass';
import { clipToUv, linearDepth, octDecode, V, worldAt } from './view';
import { Break, float, Fn, If, int, ivec2, Loop, luminance, mix, vec2, vec3, vec4 } from './tsl';

/** What the opaque pass left behind. For `paint` and `matter` see `defer`. */
export interface Surfaces {
  depth: N;
  surface: N;
  paint: N;
  matter: N;
  motion: N;
}

const MARCH = 6;
/** Contrast of what is shut in by day in a street, where 0.75 is the usual. */
const SHUT = 1.2;
/** What black flags leave of the light from all around on people at night, so that they have a shadow side. */
const FLAGGED = 0.4;
/** On foot at night whoever brushes past the lens gets this share of the light, less than those a few metres on. */
const PASSING = 0.4;
const PAST = [1.8, 3.4] as const;
/** Metres around the head of the one the scene is about where the gaffer's extra light falls. */
const HALO = [1.1, 0.5] as const;

/**
 * Everything but the sun on opaque surfaces. Lamps and reflections are looked up at one pixel in four, another one each frame, and every pixel takes
 * from its neighbours on the same surface what falls on it. Texture, relief, highlights and bounced light are its own.
 */
export class LampPass {
  /** Fill, flow and picks, see `gatherLamps`. */
  readonly gathered: Computed;

  constructor(
    private readonly s: Surfaces,
    /** Of this frame, at half the resolution. */
    private readonly occlusion: N,
    /** See `ReflectionPass`. */
    private readonly mirrors: N,
    private readonly gi: RadianceVolume,
    private readonly exposure: Exposure,
  ) {
    this.gathered = new Computed('Lamps', (_, texel) => this.gather(texel), { nearest: true, types: [HalfFloatType, HalfFloatType, FloatType] });
  }

  resize(width: number, height: number): void {
    this.gathered.resize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  /** Shader: light from the surface at `pixel` towards the eye. */
  shine(pixel: N, d: N, position: N): N {
    const { surface, paint, matter } = this.s;
    const [fill, flow, picks] = this.gathered.textures.map(input);
    return Fn(() => {
      const out: N = vec4(0).toVar();
      const p: N = paint.load(pixel).toVar();
      const m: N = matter.load(pixel).toVar();
      If(p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(d.lessThan(1)), () => {
        const g: N = surface.load(pixel).toVar();
        const view: N = V.position.sub(position).normalize().toVar();
        const normal: N = octDecode(g).toVar();
        const staged: N = G.subject.w.mul(position.distance(G.subject.xyz).smoothstep(...HALO)).toVar();
        const found: N = this.gi.lamps.shine({ pixel, shift: V.turn, depth: linearDepth(d), grain: V.proj.element(int(1)).y.mul(V.size.y).reciprocal().mul(2), gain: this.exposure.metered, position, normal, view, rough: g.b, paint: p.rgb, tilt: p.a, matter: m, staged, surface }, { fill, flow, picks, mirrors: this.mirrors }).toVar();
        const [lamps, seen] = [0, 1].map((i) => found.element(int(i)).toVar()) as [N, N];
        const metal: N = m.r.mul(2).sub(1).max(0).toVar();
        const albedo: N = p.rgb.mul(p.rgb).toVar();
        const f0: N = mix(vec3(metal.greaterThan(0).select(float(0.04), m.r.mul(0.32))), albedo, metal);
        const kind: N = m.b.mul(4).toVar();
        const share: N = kind.fract().sub(0.05).div(0.91).clamp();
        const fuzz: N = kind.greaterThanEqual(KIND.hair).select(share.mul(0.12), kind.greaterThanEqual(KIND.cloth).and(kind.lessThan(KIND.skin)).select(share.sub(0.1).max(0).mul(0.4), float(0)));
        const mirror = (bounced: N): N => seen.a.lessThan(0).select(bounced, seen.rgb);
        const body: N = kind.greaterThanEqual(KIND.cloth).toVar();
        const around: N = body.select(mix(float(1), float(FLAGGED), G.night), float(1));
        const passing: N = body.select(mix(float(1), mix(float(PASSING), float(1), linearDepth(d).smoothstep(...PAST).max(staged)), G.street.mul(G.night)), float(1));
        const bounced: N = around.mul(ambient(this.gi, { position, normal, view, albedo, metal, f0, rough: g.b, ao: m.g, near: lamps.a.mul(lamps.a), fuzz, coat: m.b.lessThan(0.002).select(float(1), float(0)), thin: kind.lessThan(KIND.cloth).select(share, float(0)) }, mirror)).toVar();
        const pale: N = albedo.mul(luminance(bounced).div(luminance(albedo).max(1e-4)));
        bounced.assign(mix(bounced, pale, kind.greaterThanEqual(KIND.skin).select(G.night.mul(1 - ON_HEAD), float(0))));
        out.rgb.assign(passing.mul(lamps.rgb.add(bounced)));
      });
      return out.rgb;
    })();
  }

  /** Normal of what is built at `pixel`, without the relief of its material: along the nearer neighbour in the picture on either axis. */
  private face(pixel: N, position: N): N {
    const along = (step: N): N => {
      const [back, on] = [pixel.sub(step), pixel.add(step)].map((p) =>
        worldAt(vec2(p).add(0.5).div(V.size), this.s.depth.load(p.clamp(ivec2(0), ivec2(V.size).sub(1))).r.min(0.99999)).sub(position).toVar(),
      ) as [N, N];
      return back.dot(back).lessThan(on.dot(on)).select(back.negate(), on);
    };
    return along(ivec2(0, 1)).cross(along(ivec2(1, 0))).normalize();
  }

  private gather(texel: N): N[] {
    const { depth, surface, paint, matter, motion } = this.s;
    const fill: N = vec4(0).toVar();
    const flow: N = vec4(0).toVar();
    const picks: N = vec4(-1).toVar();
    const pixel: N = texel.mul(2).add(V.turn).min(ivec2(V.size).sub(1)).toVar();
    const d: N = depth.load(pixel).r.toVar();
    const p: N = paint.load(pixel).toVar();
    const m: N = matter.load(pixel).toVar();
    If(p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(d.lessThan(1)), () => {
      const position: N = worldAt(vec2(pixel).add(0.5).div(V.size), d).toVar();
      const g: N = surface.load(pixel).toVar();
      const normal: N = octDecode(g).toVar();
      const face: N = m.b.greaterThanEqual(KIND.cloth / 4).select(normal, this.face(pixel, position)).toVar();
      const noise: N = noiseAt(texel).toVar();
      const eye: N = V.position.sub(position).toVar();
      const away: N = eye.length().toVar();
      const pigment: N = luminance(p.rgb.mul(p.rgb)).toVar();
      const gloss: N = m.r.greaterThan(0.5).select(pigment, m.r.mul(0.32)).mul(Math.PI).div(pigment.mul(m.r.mul(2).sub(1).max(0).oneMinus()).max(0.002)).max(0.01).toVar();
      const r: N = this.gi.lamps.gather({ position, drift: driftAt(position, motion.load(pixel)), away, normal, face, view: eye.div(away), rough: g.b, matter: m.b, gloss, noise: noise.xy }, p.rgb).toVar();
      const z: N = linearDepth(d).toVar();
      const left: N = this.contact(position, normal, z, r.element(int(3)).xyz, r.element(int(0)).w, noise.z).toVar();
      const near: N = this.occlusion.load(texel).r.max(0.02).pow(mix(float(0.75), float(SHUT), G.street.mul(G.night.oneMinus())));
      fill.assign(vec4(r.element(int(0)).xyz.mul(left).min(6e4), z));
      flow.assign(vec4(r.element(int(1)).xyz.mul(left), near));
      picks.assign(vec4(r.element(int(2)).xyz, left));
    });
    return [fill, flow, picks];
  }

  /**
   * Short march towards the strongest lamp without a shadow map, so small things still touch the ground. `key`: its direction, `share`: how much
   * of the light is its. Returns what is left of all light.
   */
  private contact(position: N, normal: N, z: N, key: N, share: N, noise: N): N {
    const left: N = float(1).toVar();
    If(share.greaterThan(0.12), () => {
      const span: N = z.mul(0.02).clamp(0.16, 0.5).toVar();
      const start: N = position.add(normal.mul(z.mul(0.0015).add(0.012))).toVar();
      Loop(MARCH, ({ i }: N) => {
        const t: N = float(i).add(noise).add(0.15).div(MARCH).toVar();
        const clip: N = V.viewProj.mul(vec4(start.add(key.mul(span).mul(t)), 1)).toVar();
        const at: N = clipToUv(clip).toVar();
        const behind: N = clip.w.sub(linearDepth(this.s.depth.load(ivec2(at.mul(V.size)).clamp(ivec2(0), ivec2(V.size).sub(1))).r)).toVar();
        If(behind.greaterThan(clip.w.mul(0.0025).add(0.01)).and(behind.lessThan(span.mul(0.6))).and(at.greaterThan(0).all()).and(at.lessThan(1).all()), () => {
          left.assign(share.mul(t.mul(t).oneMinus()).oneMinus());
          Break();
        });
      });
    });
    return left;
  }
}
