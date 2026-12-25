import type { PerspectiveCamera, RenderTarget, Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import type { BloomPass } from './bloom';
import { dropletOffset } from './droplets';
import type { Exposure } from './exposure';
import type { GradeUniforms } from './grades';
import { dirt, noiseAt } from './noise';
import { input, ScreenPass, tap } from './screenPass';
import { clipToUv, V, worldAt } from './view';
import { float, Fn, If, ivec2, log2, Loop, luminance, max, min, mix, pow, screenCoordinate, smoothstep, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Lens and film strengths as uniforms, shared by every developed image. */
export const film = {
  bloom: uniform(0.5) as N,
  streak: uniform(1) as N,
  vignette: uniform(0.4) as N,
  grain: uniform(0.3) as N,
  aberration: uniform(0.2) as N,
  motionBlur: uniform(0) as N,
  droplets: uniform(0) as N,
  sharpen: uniform(0.5) as N,
};

/** Filmic curve on one value: toe, near-linear middle through 0.18, long shoulder reaching 1 at `WHITE`. */
const curve = (x: N): N => {
  const p: N = pow(x.max(0), CONTRAST).toVar();
  return p.div(pow(p, SHOULDER).mul(B).add(C)).min(1);
};
const CONTRAST = 1.18;
const SHOULDER = 0.96;
const WHITE = 14;
const MID_IN = 0.18;
const MID_OUT = 0.185;
const wa = WHITE ** (CONTRAST * SHOULDER);
const ma = MID_IN ** (CONTRAST * SHOULDER);
const B = (MID_IN ** CONTRAST * -1 + WHITE ** CONTRAST * MID_OUT) / ((wa - ma) * MID_OUT);
const C = (wa * MID_IN ** CONTRAST - WHITE ** CONTRAST * ma * MID_OUT) / ((wa - ma) * MID_OUT);

/** Tone mapping that compresses along the hue: neon stays coloured in its core and drifts to white only when very hot. */
const toneMap = (c: N, bleach: N): N => {
  const peak: N = max(c.r, c.g, c.b, 1e-5).toVar();
  const shown: N = curve(peak).toVar();
  const hue: N = c.div(peak).mul(shown).toVar();
  const hot: N = log2(peak).sub(0.5).div(5.5).clamp(0, 1).mul(bleach);
  return mix(mix(hue, vec3(shown), hot), vec3(curve(c.r), curve(c.g), curve(c.b)), 0.22);
};

const encodeSrgb = (c: N): N => c.lessThanEqual(0.0031308).select(c.mul(12.92), pow(c.max(1e-6), vec3(1 / 2.4)).mul(1.055).sub(0.055));

/** Turns the resolved HDR image into the picture: optics, exposure, grade, tone curve and film. */
export class DevelopPass {
  private readonly sharp: N;
  private readonly blurred: N;
  private readonly pass: ScreenPass;

  constructor(sharp: Texture, blurred: Texture, depth: N, bloom: BloomPass, exposure: Exposure, grade: GradeUniforms) {
    this.sharp = input(sharp);
    this.blurred = input(blurred);
    this.pass = new ScreenPass('Develop', this.node(depth, bloom, exposure, grade));
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera, target: RenderTarget | null, sharp: Texture, blurred: Texture): void {
    this.sharp.value = sharp;
    this.blurred.value = blurred;
    this.pass.render(renderer, target, camera);
  }

  passes(target: RenderTarget | null): [ScreenPass, RenderTarget | null][] {
    return [[this.pass, target]];
  }

  dispose(): void {
    this.pass.dispose();
  }

  private node(depth: N, bloom: BloomPass, exposure: Exposure, grade: GradeUniforms): N {
    const glow: N = input(bloom.texture);
    const streak: N = input(bloom.streakTexture);
    const ambient: N = input(bloom.ambient);
    return Fn(() => {
      const at: N = uv().toVar();
      const aspect: N = V.outSize.x.div(V.outSize.y);
      const water: N = float(0).toVar();
      If(film.droplets.greaterThan(0.001), () => {
        const d: N = dropletOffset(at, aspect, film.droplets).toVar();
        at.assign(at.sub(d.xy).clamp(0.001, 0.999));
        water.assign(d.z);
      });

      const px: N = V.outSize.reciprocal().toVar();
      const centre: N = tap(this.sharp, at).rgb.toVar();
      const c: N = centre.toVar();
      const moved: N = float(0).toVar();
      If(film.motionBlur.greaterThan(0.01), () => {
        const d: N = depth.load(ivec2(at.mul(V.size)).clamp(ivec2(0), ivec2(V.size).sub(1))).r;
        const world: N = vec4(worldAt(at, d), 1).toVar();
        const v: N = clipToUv(V.cleanViewProj.mul(world)).sub(clipToUv(V.prevViewProj.mul(world))).mul(film.motionBlur).toVar();
        const speed: N = v.mul(V.outSize).length().toVar();
        v.mulAssign(min(float(1), V.outSize.y.mul(0.05).div(speed.max(1e-3))));
        moved.assign(smoothstep(1, 4, speed));
        If(moved.greaterThan(0), () => {
          const spread: N = noiseAt(screenCoordinate.xy).z.toVar();
          const sum: N = vec3(0).toVar();
          Loop(8, ({ i }: N) => {
            sum.addAssign(tap(this.sharp, at.add(v.mul(float(i).add(spread).div(8).sub(0.5)))).rgb);
          });
          c.assign(mix(centre, sum.div(8), moved));
        });
      });

      const n: N = tap(this.sharp, at.sub(vec2(0, px.y))).rgb.toVar();
      const s: N = tap(this.sharp, at.add(vec2(0, px.y))).rgb.toVar();
      const w: N = tap(this.sharp, at.sub(vec2(px.x, 0))).rgb.toVar();
      const e: N = tap(this.sharp, at.add(vec2(px.x, 0))).rgb.toVar();
      const low: N = min(n, s, w, e, centre).toVar();
      const high: N = max(n, s, w, e, centre).toVar();
      const crisp: N = centre.add(centre.sub(n.add(s).add(w).add(e).mul(0.25)).mul(film.sharpen)).clamp(low.mul(0.9), high.mul(1.06));
      c.assign(mix(crisp, c, moved));

      const off: N = at.sub(0.5).toVar();
      const r2: N = off.mul(vec2(aspect, 1)).dot(off.mul(vec2(aspect, 1))).toVar();
      const split: N = off.mul(r2).mul(film.aberration).mul(0.006).toVar();
      c.r.addAssign(tap(this.sharp, at.sub(split)).r.sub(centre.r));
      c.b.addAssign(tap(this.sharp, at.add(split)).b.sub(centre.b));
      c.assign(c.max(0));

      const soft: N = tap(this.blurred, at).toVar();
      c.assign(mix(c, soft.rgb, soft.a));

      const wide: N = tap(glow, at).rgb.toVar();
      const share: N = film.bloom.mul(grade.glow).mul(0.27).clamp(0, 0.6).toVar();
      const specks: N = tap(dirt, at.mul(vec2(aspect, 1)).mul(0.8)).r;
      c.assign(mix(c, wide, share.mul(water.mul(0.8).add(1)).min(0.7)));
      c.addAssign(wide.mul(specks).mul(film.bloom).mul(0.1));
      c.addAssign(tap(streak, at).rgb.mul(vec3(0.75, 0.9, 1.15)).mul(film.bloom).mul(film.streak).mul(0.2));

      const surround: N = luminance(tap(ambient, at).rgb).mul(exposure.value).max(1e-3).toVar();
      const local: N = pow(surround.div(0.16), -0.13).clamp(0.75, 1.3);
      c.mulAssign(exposure.value.mul(local));

      const shade: N = r2.mul(film.vignette.mul(grade.vignette)).mul(1.1).add(1);
      c.divAssign(shade.mul(shade));

      c.mulAssign(grade.balance.mul(grade.gain));
      const lum: N = luminance(c).max(1e-5).toVar();
      c.mulAssign(pow(lum.div(MID_IN), grade.contrast.sub(1)).min(4));
      const tone: N = smoothstep(-5, 2.5, log2(lum.div(MID_IN)));
      c.mulAssign(mix(grade.shadows, grade.highlights, tone));
      const grey: N = c.dot(grade.weights).toVar();
      const chroma: N = max(c.r, c.g, c.b).sub(min(c.r, c.g, c.b)).div(max(c.r, c.g, c.b).max(1e-5));
      c.assign(mix(vec3(grey), c, grade.saturation.add(grade.vibrance.mul(chroma.oneMinus()))).max(0));

      const shown: N = toneMap(c, grade.bleach).toVar();
      shown.assign(shown.mul(grade.lift.oneMinus()).add(grade.lift).clamp(0, 1));
      const code: N = encodeSrgb(shown).toVar();

      const grit: N = noiseAt(screenCoordinate.xy).toVar();
      const level: N = luminance(code).toVar();
      const grainy: N = level.mul(level.oneMinus()).mul(3).add(0.12).mul(film.grain).mul(grade.grain).mul(0.055);
      code.addAssign(mix(vec3(grit.x), grit.xyz, 0.25).sub(0.5).mul(grainy));
      code.addAssign(grit.yzw.sub(0.5).div(255));
      return vec4(code.clamp(0, 1), 1);
    })();
  }
}
