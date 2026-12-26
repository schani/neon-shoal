import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import type { DepthOfFieldPass } from './depthOfField';
import { dropletOffset } from './droplets';
import type { Exposure } from './exposure';
import type { Film } from './film';
import type { GlarePass } from './glare';
import type { LocalExposure } from './localExposure';
import type { MotionBlurPass } from './motionBlur';
import { grain, noiseAt, noiseFrame } from './noise';
import { input, ScreenPass, tap } from './screenPass';
import { V } from './view';
import { float, Fn, fract, If, luminance, max, min, mix, pow, screenCoordinate, smoothstep, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Lens and film strengths as uniforms, shared by every developed image. 1 is the look of the film. */
export const optics = {
  glare: uniform(1) as N,
  streak: uniform(1) as N,
  vignette: uniform(1) as N,
  grain: uniform(1) as N,
  aberration: uniform(1) as N,
  droplets: uniform(0) as N,
  sharpen: uniform(0.5) as N,
  /** Barrel of a wide anamorphic lens. Off where the pointer has to hit what it sees. */
  distortion: uniform(0) as N,
};

/** Share of the light a clean cinema lens scatters. */
const SCATTER = 0.055;
/** What film base sends back is red-orange: blue and green are absorbed on the way. */
const BASE_GLOW = [1, 0.27, 0.05] as const;
const STREAK = [0.5, 0.78, 1.2] as const;
/** Reflections between lens elements: scale of the image they throw (negative is upside down), strength, coating colour. */
const GHOSTS = [
  [-0.38, 0.6, [0.35, 0.8, 1]],
  [-0.8, 1, [1, 0.62, 0.3]],
  [0.45, 0.45, [0.4, 1, 0.75]],
] as const;
/** Grains across the frame height. */
const GRAINS = 1000;

interface Developing {
  dof: DepthOfFieldPass;
  blur: MotionBlurPass;
  glare: GlarePass;
  local: LocalExposure;
  exposure: Exposure;
  film: Film;
}

/** Turns the resolved HDR image into the picture: lens, exposure, film. */
export class DevelopPass {
  private readonly source: N;
  private readonly dry: ScreenPass;
  /** With water on the lens. */
  private readonly wet: ScreenPass;
  /** 1 while it rains. */
  readonly drops: N = uniform(0);

  /** `rain`: this frame's drops, at internal resolution and with its jitter. */
  constructor(source: Texture, rain: Texture, stages: Developing) {
    this.source = input(source);
    [this.dry, this.wet] = [false, true].map((wet) => new ScreenPass('Develop', this.node(input(rain), stages, wet))) as [ScreenPass, ScreenPass];
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera, target: RenderTarget | null, source: Texture): void {
    this.source.value = source;
    (optics.droplets.value > 0.001 ? this.wet : this.dry).render(renderer, target, camera);
  }

  passes(target: RenderTarget | null): [ScreenPass, RenderTarget | null][] {
    return [[this.dry, target], [this.wet, target]];
  }

  private node(rain: N, { dof, blur, glare, local, exposure, film }: Developing, wet: boolean): N {
    const wide: N = input(glare.texture);
    const streak: N = input(glare.streakTexture);
    const half: N = input(glare.half);
    const ghost: N = input(glare.ghostTexture);
    return Fn(() => {
      const aspect: N = V.outSize.x.div(V.outSize.y).toVar();
      const plain: N = uv().sub(0.5).toVar();
      // Corners stay where they are, so nothing from outside the frame is needed.
      const bend: N = plain.dot(plain).mul(2).oneMinus().mul(optics.distortion);
      const at: N = plain.mul(bend.oneMinus()).add(0.5).toVar();
      const water: N = float(0).toVar();
      if (wet) {
        const d: N = dropletOffset(at, aspect, optics.droplets).toVar();
        at.assign(at.sub(d.xy).clamp(0.001, 0.999));
        water.assign(d.z);
      }
      const off: N = at.sub(0.5).toVar();
      const field: N = off.mul(vec2(aspect, 1)).length().div(vec2(aspect, 1).length().mul(0.5)).toVar();

      const px: N = V.outSize.reciprocal().toVar();
      const centre: N = tap(this.source, at).toVar();
      const c: N = this.crisp(centre.rgb, at, px).toVar();
      const split: N = off.mul(field.mul(field)).mul(optics.aberration).mul(0.0011).toVar();
      c.r.addAssign(tap(this.source, at.sub(split)).r.sub(centre.r));
      c.b.addAssign(tap(this.source, at.add(split)).b.sub(centre.b));
      c.assign(dof.compose(vec4(c.max(0), centre.a), at));
      c.assign(blur.over(c, at));
      If(this.drops.greaterThan(0), () => {
        c.addAssign(tap(rain, at.add(V.jitter.div(V.size))).rgb);
      });

      const around: N = tap(half, at).toVar();
      c.assign(mix(c, around.rgb, smoothstep(0.75, 1.3, field).mul(0.35).max(water.mul(0.6))));

      const stray: N = tap(wide, at).toVar();
      c.assign(mix(c, stray.rgb, optics.glare.mul(film.glow).mul(SCATTER).mul(water.mul(3).add(1)).min(0.5)));

      c.mulAssign(exposure.value.mul(local.factor(c, at, exposure)).mul(exposure.anchor(luminance(c))).mul(exposure.balance));
      c.addAssign(vec3(...BASE_GLOW).mul(stray.a).mul(film.halation).mul(0.02));
      c.addAssign(tap(streak, at).rgb.mul(vec3(...STREAK)).mul(exposure.value).mul(exposure.balance).mul(optics.streak).mul(optics.glare).mul(0.035));
      for (const [place, strength, tone] of GHOSTS) {
        const from: N = off.div(place).toVar();
        const seen: N = smoothstep(0.5, 0.3, from.x.abs().max(from.y.abs()));
        c.addAssign(tap(ghost, from.add(0.5)).rgb.mul(vec3(...tone)).mul(seen).mul(optics.streak).mul(optics.glare).mul(strength * 0.012));
      }
      const shade: N = field.mul(field).mul(optics.vignette).mul(film.vignette).mul(0.2).add(1);
      c.divAssign(shade.mul(shade));

      const code: N = film.develop(c).toVar();
      const level: N = luminance(code).toVar();
      const shake: N = fract(vec2(0.7548777, 0.5698403).mul(noiseFrame));
      const grit: N = tap(grain, at.mul(vec2(aspect, 1)).mul(GRAINS / 256).add(shake)).rgb.sub(0.5);
      const visible: N = pow(level.add(0.012), 0.55).mul(level.oneMinus().max(0)).mul(optics.grain).mul(film.grain).mul(0.115);
      code.addAssign(grit.mul(visible));
      code.addAssign(noiseAt(screenCoordinate.xy).xyz.sub(0.5).div(255));
      return vec4(code.clamp(0, 1), 1);
    })();
  }

  /** Contrast-adaptive sharpening: strong in soft texture, none at edges that are already hard. */
  private crisp(centre: N, at: N, px: N): N {
    const near = (x: number, y: number): N => tap(this.source, at.add(vec2(x, y).mul(px))).rgb.toVar();
    const n: N = near(0, -1);
    const s: N = near(0, 1);
    const w: N = near(-1, 0);
    const e: N = near(1, 0);
    const low: N = min(n, s, w, e, centre).toVar();
    const high: N = max(n, s, w, e, centre).toVar();
    const even: N = low.div(high.max(1e-6)).clamp(0, 1).toVar();
    const amount: N = max(even.x, even.y, even.z).sqrt().mul(optics.sharpen).mul(-0.2).toVar();
    return n.add(s).add(w).add(e).mul(amount).add(centre).div(amount.mul(4).add(1)).clamp(low, high);
  }
}
