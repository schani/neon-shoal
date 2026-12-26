import { DataTexture, FloatType, RGBAFormat, type Texture } from 'three/webgpu';
import { KIND } from '../lights/lamps.wgsl';
import type { Body } from '../lights/lights';
import type { N } from '../nodes';
import { input } from './screenPass';
import { clipToUv, V } from './view';
import { atan, context, cross, diffuseColor, float, floor, Fn, If, int, ivec2, mix, positionWorld, pow, property, smoothstep, vec2, vec3, vec4 } from './tsl';

const blank = (r: number, g: number, b: number, a: number): Texture => {
  const t = new DataTexture(new Float32Array([r, g, b, a]), 1, 1, RGBAFormat, FloatType);
  t.needsUpdate = true;
  return t;
};

/** Before there is any. */
export const NO_OCCLUSION = blank(1, 1, 0, 1);

/** Last frame's occlusion, reprojected into this frame's materials: r = ambient occlusion, g = contact shadow, b = view depth. At half resolution. */
export const screenInputs = { occlusion: input(NO_OCCLUSION) };

/** Set on the scene pass only, so mirrors, shadow maps and previews ignore screen-space data. */
export const screenLightContext = (): N => context({ screenLight: true });

/** Set on the sea's mirror, where nobody can tell from which side exactly a lamp shines on a wall. */
export const mirrorContext = (): N => context({ mirrored: true });
export const mirrored = (builder: unknown): boolean => (builder as N).context.mirrored === true;

const active = (builder: N): boolean => builder.context.screenLight === true && builder.material?.transparent !== true;

/** Where to look, in texels, for the surface a passer-by just uncovered: mostly sideways, where the ground is as far away. */
const NEARBY = [[3, 0], [-3, 0], [7, 2], [-7, -2], [14, -3], [-14, 3], [26, 2], [-26, -2]] as const;

/**
 * Depth-aware bilinear fetch at the previous position of the shaded point; where someone stood there, from the same
 * surface nearby. Open where history has no matching surface.
 */
const occlusion = (): N => {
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
    sum.addAssign(screenInputs.occlusion.load(at).mul(w));
    total.addAssign(w);
  }
  If(total.lessThan(0.05).and(inside.greaterThan(0.5)), () => {
    for (const [x, y] of NEARBY) {
      const at: N = ivec2(p.add(vec2(x + 0.5, y + 0.5)).clamp(vec2(0), size.sub(1))).toVar();
      const w: N = smoothstep(tolerance.mul(2), tolerance, screenInputs.occlusion.load(at).b.sub(clip.w).abs()).div(Math.hypot(x, y)).toVar();
      sum.addAssign(screenInputs.occlusion.load(at).mul(w));
      total.addAssign(w);
    }
  });
  const known: N = smoothstep(0, 0.05, total).mul(inside);
  return mix(vec4(1), sum.div(total.max(1e-4)), known);
};

/** Ambient occlusion for indirect light at the shaded point. */
export const ambientOcclusion: () => N = () =>
  Fn((_: N, builder: N) => (active(builder) ? pow(occlusion().r.max(0.02), 1.5) : float(1)))();

/** Screen-traced contact shadow of the key light. */
export const contactShadow: () => N = () =>
  Fn((_: N, builder: N) => (active(builder) ? occlusion().g : float(1)))();

/**
 * What everything but the sun needs to know about an opaque surface; it is lit once everything is drawn (see `LampPass`). Zero stays dark.
 * paint: √albedo. matter: metal and F0 of anything else · ambient occlusion · what it is (a quarter for each `KIND`) and how soft, or how much
 * skin or hair, nothing at all under a clear coat · for hair the turn of its strands in `lampFrame`, while the alpha of paint is how far they rise; for eyes how
 * far up they look, while the alpha of paint is the way they look round the compass. For a decal both alphas are its cover.
 */
export const lampPaint: N = property('vec4', 'lampPaint');
export const lampMatter: N = property('vec4', 'lampMatter');

/** Leaves lamps, bounce and reflections of a surface to `LampPass`. False where there is no such pass, and the material has to do it. */
export function defer(builder: N, s: { normal: N; albedo: N; metal: N; f0: N; ao: N; soft: N; coat?: N }, body?: Body): boolean {
  if (!active(builder)) return false;
  const cover: N = diffuseColor.a;
  const code: N = s.metal.greaterThan(0.004).select(s.metal.mul(0.5).add(0.5), s.f0.x.max(s.f0.y).max(s.f0.z).div(0.32).clamp(0, 0.5));
  const paint: N = s.albedo.clamp(0, 1).sqrt();
  if (body) {
    const level: N = vec3(s.normal.z.add(1e-4), 0, s.normal.x.negate()).normalize().toVar();
    const hair: N = body.strand.greaterThan(body.flesh.x.mul(0.5));
    const skin: N = body.flesh.x.greaterThan(0.01);
    const eye: N = skin.and(body.flesh.x.lessThan(0.1));
    const kind = (k: number, share: N): N => share.clamp(0, 1).mul(0.92).add(k + 0.04).div(4);
    lampPaint.assign(vec4(paint, eye.select(atan(body.along.x, body.along.z).div(2 * Math.PI).fract(), body.along.dot(s.normal).mul(0.5).add(0.5))));
    const turn: N = atan(body.along.dot(cross(level, s.normal)), body.along.dot(level)).div(2 * Math.PI).fract();
    lampMatter.assign(vec4(code, s.ao, hair.select(kind(KIND.hair, body.strand), skin.select(kind(KIND.skin, body.flesh.x), kind(KIND.cloth, s.soft))), hair.select(turn, eye.select(body.along.y.mul(0.5).add(0.5), 0))));
  } else {
    lampPaint.assign(vec4(paint, cover));
    const soft: N = s.soft.clamp(0, 1).mul(0.92).add(0.04).div(4);
    lampMatter.assign(vec4(code, s.ao, s.coat ? s.coat.greaterThan(0.3).select(0, soft) : soft, cover));
  }
  return true;
}
