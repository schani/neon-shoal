import { DataTexture, FloatType, RGBAFormat, type Texture } from 'three/webgpu';
import { KIND } from '../lights/lamps.wgsl';
import type { Body } from '../lights/lights';
import type { N } from '../nodes';
import { input } from './screenPass';
import { clipToUv, V } from './view';
import { atan, context, cross, diffuseColor, float, floor, Fn, If, int, ivec2, mix, pow, positionWorld, property, smoothstep, vec2, vec3, vec4 } from './tsl';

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

/**
 * What the lamps need to know about an opaque surface; they light it once everything is drawn (see `LampPass`). Zero stays dark.
 * paint: √albedo. matter: metal and F0 of anything else · ambient occlusion · what it is (a quarter for each `KIND`) and how soft, or how much
 * skin or hair · how much the reflections leave of the lamps' mirror images; for hair the turn of its strands in `lampFrame`, while the
 * alpha of paint is how far they rise. For a decal both alphas are its cover.
 */
export const lampPaint: N = property('vec4', 'lampPaint');
export const lampMatter: N = property('vec4', 'lampMatter');

/** Leaves the lamps of a surface to `LampPass`. False where there is no such pass, and the material has to do it. */
export function deferLamps(builder: N, s: { normal: N; albedo: N; metal: N; f0: N; ao: N; soft: N; mirror?: N }, body?: Body): boolean {
  if (!active(builder)) return false;
  const cover: N = diffuseColor.a;
  const code: N = s.metal.greaterThan(0.004).select(s.metal.mul(0.5).add(0.5), s.f0.x.max(s.f0.y).max(s.f0.z).div(0.32).clamp(0, 0.5));
  const mirror: N = s.mirror ?? float(1);
  const paint: N = s.albedo.clamp(0, 1).sqrt();
  if (body) {
    const level: N = vec3(s.normal.z.add(1e-4), 0, s.normal.x.negate()).normalize().toVar();
    const hair: N = body.strand.greaterThan(body.flesh.x.mul(0.5));
    const skin: N = body.flesh.x.greaterThan(0.01);
    const kind = (k: number, share: N): N => share.clamp(0, 1).mul(0.92).add(k + 0.04).div(4);
    lampPaint.assign(vec4(paint, body.along.dot(s.normal).mul(0.5).add(0.5)));
    const turn: N = atan(body.along.dot(cross(level, s.normal)), body.along.dot(level)).div(2 * Math.PI).fract();
    lampMatter.assign(vec4(code, s.ao, hair.select(kind(KIND.hair, body.strand), skin.select(kind(KIND.skin, body.flesh.x), kind(KIND.cloth, s.soft))), hair.select(turn, mirror)));
  } else {
    lampPaint.assign(vec4(paint, cover));
    lampMatter.assign(vec4(code, s.ao, s.soft.clamp(0, 1).mul(0.92).add(0.04).div(4), builder.material.depthWrite === false ? cover : mirror));
  }
  return true;
}
