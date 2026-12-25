import { DataTexture, FloatType, RGBAFormat, type Texture } from 'three/webgpu';
import type { N } from '../nodes';
import { noiseAt } from './noise';
import { input } from './screenPass';
import { clipToUv, V } from './view';
import { Break, context, float, floor, Fn, If, int, ivec2, Loop, mix, pow, positionWorld, property, screenCoordinate, smoothstep, vec2, vec4 } from './tsl';

const blank = (r: number, g: number, b: number, a: number): Texture => {
  const t = new DataTexture(new Float32Array([r, g, b, a]), 1, 1, RGBAFormat, FloatType);
  t.needsUpdate = true;
  return t;
};

/** Neutral stand-ins for passes that are switched off. */
export const NO_OCCLUSION = blank(1, 1, 0, 1);
export const NO_REFLECTION = blank(0, 0, 0, 0);

/**
 * Last frame's screen-space results, reprojected into this frame's materials: r = ambient occlusion, g = contact shadow,
 * b = view depth; and reflected radiance with coverage in alpha. Both share the half-resolution grid.
 */
export const screenInputs = { occlusion: input(NO_OCCLUSION), reflection: input(NO_REFLECTION) };

/** Set on the scene pass only, so mirrors, shadow maps and previews ignore screen-space data. */
export const screenLightContext = (): N => context({ screenLight: true });

const active = (builder: N): boolean => builder.context.screenLight === true && builder.material?.transparent !== true;

/** Where to look, in texels, for the surface a passer-by just uncovered: mostly sideways, where the ground is as far away. */
const NEARBY = [[3, 0], [-3, 0], [7, 2], [-7, -2], [14, -3], [-14, 3], [26, 2], [-26, -2]] as const;

/**
 * Depth-aware bilinear fetch at the previous position of the shaded point; where someone stood there, from the same
 * surface nearby. `miss` is returned where history has no matching surface.
 */
const fetch = (tex: N, miss: N): N => {
  const clip: N = V.prevViewProj.mul(vec4(positionWorld, 1)).toVar();
  const size: N = vec2(screenInputs.occlusion.size(int(0))).toVar();
  const p: N = clipToUv(clip).mul(size).sub(0.5).toVar();
  const base: N = floor(p).toVar();
  const f: N = p.sub(base).toVar();
  const tolerance: N = clip.w.mul(0.025).add(0.1).toVar();
  const sum: N = vec4(0).toVar();
  const total: N = float(0).toVar();
  const inside: N = p.greaterThan(-1).all().and(p.lessThan(size).all()).and(clip.w.greaterThan(0)).select(float(1), float(0));
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const at: N = ivec2(base.add(vec2(x, y)).clamp(vec2(0), size.sub(1))).toVar();
    const bilinear: N = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.02);
    const dz: N = screenInputs.occlusion.load(at).b.sub(clip.w).abs();
    const w: N = bilinear.mul(smoothstep(tolerance.mul(2), tolerance, dz)).toVar();
    sum.addAssign(tex.load(at).mul(w));
    total.addAssign(w);
  }
  If(total.lessThan(0.05).and(inside.greaterThan(0.5)), () => {
    for (const [x, y] of NEARBY) {
      const at: N = ivec2(p.add(vec2(x + 0.5, y + 0.5)).clamp(vec2(0), size.sub(1))).toVar();
      const w: N = smoothstep(tolerance.mul(2), tolerance, screenInputs.occlusion.load(at).b.sub(clip.w).abs()).div(Math.hypot(x, y)).toVar();
      sum.addAssign(tex.load(at).mul(w));
      total.addAssign(w);
    }
  });
  const known: N = smoothstep(0, 0.05, total).mul(inside);
  return mix(miss, sum.div(total.max(1e-4)), known);
};

/** Ambient occlusion for indirect light at the shaded point. */
export const ambientOcclusion: () => N = () =>
  Fn((_: N, builder: N) => (active(builder) ? pow(fetch(screenInputs.occlusion, vec4(1)).r.max(0.02), 1.5) : float(1)))();

/** Screen-traced contact shadow of the key light. */
export const contactShadow: () => N = () =>
  Fn((_: N, builder: N) => (active(builder) ? fetch(screenInputs.occlusion, vec4(1)).g : float(1)))();

/** How much of the last `hybridReflection` was seen on screen, lamps included. */
export const mirrored: N = property('float', 'sMirrored');

/** Screen-space reflections where they hit, `fallback` elsewhere, occluded in corners the fallback cannot see. */
export const hybridReflection = (fallback: N, roughness: N): N =>
  Fn((_: N, builder: N) => {
    if (!active(builder)) return fallback;
    const ao: N = fetch(screenInputs.occlusion, vec4(1)).r;
    const occluded: N = fallback.mul(mix(float(1), ao, float(roughness).mul(0.5).add(0.5)));
    const ssr: N = fetch(screenInputs.reflection, vec4(0)).toVar();
    mirrored.assign(ssr.a);
    return occluded.mul(ssr.a.oneMinus()).add(ssr.rgb);
  })();

/** Noise that turns the lamps' shadow filter; steady where nothing averages it out. */
export const lampNoise: () => N = () => Fn((_: N, builder: N) => (builder.context.screenLight === true ? noiseAt(screenCoordinate.xy).xy : vec2(0.5)))();

const MARCH = 6;
/**
 * Short march through last frame's depth towards the strongest lamp without a shadow map, so small things still touch the
 * ground. `key`: direction, `share`: how much of the light is this lamp's. Returns what is left of all light.
 */
export const lampContact = (normal: N, key: N, share: N): N =>
  Fn((_: N, builder: N) => {
    const left: N = float(1).toVar();
    if (!active(builder)) return left;
    If(share.greaterThan(0.12), () => {
      const size: N = vec2(screenInputs.occlusion.size(int(0))).toVar();
      const away: N = V.prevViewProj.mul(vec4(positionWorld, 1)).w.toVar();
      const span: N = away.mul(0.02).clamp(0.16, 0.5).toVar();
      const start: N = positionWorld.add(normal.mul(away.mul(0.0015).add(0.012))).toVar();
      const slide: N = noiseAt(screenCoordinate.xy).z.toVar();
      Loop(MARCH, ({ i }: N) => {
        const t: N = float(i).add(slide).add(0.15).div(MARCH).toVar();
        const clip: N = V.prevViewProj.mul(vec4(start.add(key.mul(span).mul(t)), 1)).toVar();
        const p: N = clipToUv(clip).toVar();
        const behind: N = clip.w.sub(screenInputs.occlusion.load(ivec2(p.mul(size).clamp(vec2(0), size.sub(1)))).b).toVar();
        const hit: N = behind.greaterThan(clip.w.mul(0.0025).add(0.01)).and(behind.lessThan(span.mul(0.6))).and(p.greaterThan(0).all()).and(p.lessThan(1).all());
        If(hit, () => {
          left.assign(share.mul(t.mul(t).oneMinus()).oneMinus());
          Break();
        });
      });
    });
    return left;
  })();
