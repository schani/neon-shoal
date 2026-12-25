import { HalfFloatType, FloatType, NearestFilter, type PerspectiveCamera, RenderTarget, type WebGPURenderer } from 'three/webgpu';
import { ambient } from '../gi/ambient';
import type { RadianceVolume } from '../gi/radianceVolume';
import { KIND } from '../lights/lamps.wgsl';
import type { N } from '../nodes';
import { noiseAt } from './noise';
import { input, ScreenPass } from './screenPass';
import { clipToUv, linearDepth, octDecode, V, worldAt } from './view';
import { Break, float, Fn, If, int, ivec2, Loop, mat4, mix, outputStruct, screenCoordinate, vec2, vec3, vec4 } from './tsl';

/** What the opaque pass left behind. For `paint` and `matter` see `defer`. */
export interface Surfaces {
  depth: N;
  surface: N;
  paint: N;
  matter: N;
}

const MARCH = 6;

/**
 * Everything but the sun on opaque surfaces. Lamps and reflections are looked up at one pixel in four, another one each frame, and every pixel takes
 * from its neighbours on the same surface what falls on it. Texture, relief, highlights and bounced light are its own.
 */
export class LampPass {
  private readonly target = new RenderTarget(1, 1, { count: 3, depthBuffer: false, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false });
  private readonly gather: ScreenPass;

  constructor(
    private readonly s: Surfaces,
    /** Of this frame, at half the resolution. */
    private readonly occlusion: N,
    /** See `ReflectionPass`. */
    private readonly mirrors: N,
    private readonly gi: RadianceVolume,
  ) {
    const { textures } = this.target;
    ['Lamp fill', 'Lamp flow', 'Lamp picks'].forEach((name, i) => (textures[i]!.name = name));
    textures[2]!.type = FloatType;
    this.gather = new ScreenPass('Lamps', this.gatherNode());
  }

  resize(width: number, height: number): void {
    this.target.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
    this.gather.render(renderer, this.target, camera);
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.gather, this.target]];
  }

  dispose(): void {
    this.gather.dispose();
    this.target.dispose();
  }

  /** Shader: light from the surface at `pixel` towards the eye. */
  shine(pixel: N, d: N, position: N): N {
    const { surface, paint, matter } = this.s;
    const [fill, flow, picks] = this.target.textures.map(input);
    return Fn(() => {
      const out: N = vec4(0).toVar();
      const p: N = paint.load(pixel).toVar();
      const m: N = matter.load(pixel).toVar();
      If(p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(d.lessThan(1)), () => {
        const g: N = surface.load(pixel).toVar();
        const view: N = V.position.sub(position).normalize().toVar();
        const normal: N = octDecode(g).toVar();
        const found: N = this.gi.lamps.shine({ pixel, shift: V.turn, depth: linearDepth(d), position, normal, view, rough: g.b, paint: p.rgb, tilt: p.a, matter: m, noise: noiseAt(pixel).w, surface }, { fill, flow, picks, mirrors: this.mirrors }).toVar();
        const [lamps, seen] = [0, 1].map((i) => found.element(int(i)).toVar()) as [N, N];
        const metal: N = m.r.mul(2).sub(1).max(0).toVar();
        const albedo: N = p.rgb.mul(p.rgb).toVar();
        const f0: N = mix(vec3(metal.greaterThan(0).select(float(0.04), m.r.mul(0.32))), albedo, metal);
        const kind: N = m.b.mul(4).toVar();
        const share: N = kind.fract().sub(0.05).div(0.91).clamp();
        const fuzz: N = kind.greaterThanEqual(KIND.hair).select(share.mul(0.12), kind.greaterThanEqual(KIND.cloth).and(kind.lessThan(KIND.skin)).select(share.sub(0.1).max(0).mul(0.4), float(0)));
        const mirror = (bounced: N): N => seen.a.lessThan(0).select(bounced, seen.rgb);
        out.rgb.assign(lamps.rgb.add(ambient(this.gi, { position, normal, view, albedo, metal, f0, rough: g.b, ao: m.g, near: lamps.a.mul(lamps.a), fuzz, coat: m.b.lessThan(0.002).select(float(1), float(0)) }, mirror)));
      });
      return out.rgb;
    })();
  }

  private gatherNode(): N {
    const { depth, surface, paint, matter } = this.s;
    const all: N = Fn(() => {
      const fill: N = vec4(0).toVar();
      const flow: N = vec4(0).toVar();
      const picks: N = vec4(-1).toVar();
      const texel: N = ivec2(screenCoordinate.xy).toVar();
      const pixel: N = texel.mul(2).add(V.turn).min(ivec2(V.size).sub(1)).toVar();
      const d: N = depth.load(pixel).r.toVar();
      const p: N = paint.load(pixel).toVar();
      const m: N = matter.load(pixel).toVar();
      If(p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(d.lessThan(1)), () => {
        const position: N = worldAt(vec2(pixel).add(0.5).div(V.size), d).toVar();
        const g: N = surface.load(pixel).toVar();
        const normal: N = octDecode(g).toVar();
        const noise: N = noiseAt(texel).toVar();
        const view: N = V.position.sub(position).normalize().toVar();
        const r: N = this.gi.lamps.gather({ position, normal, view, rough: g.b, matter: m.b, noise: noise.xy }, p.rgb).toVar();
        const z: N = linearDepth(d).toVar();
        const left: N = this.contact(position, normal, z, r.element(int(3)).xyz, r.element(int(0)).w, noise.z).toVar();
        const near: N = this.occlusion.load(texel).r.max(0.02).pow(0.75);
        fill.assign(vec4(r.element(int(0)).xyz.mul(left).min(6e4), z));
        flow.assign(vec4(r.element(int(1)).xyz.mul(left), near));
        picks.assign(vec4(r.element(int(2)).xyz, left));
      });
      return mat4(fill, flow, picks, vec4(0));
    })().toVar();
    return outputStruct(...[0, 1, 2].map((i) => all.element(int(i))));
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
