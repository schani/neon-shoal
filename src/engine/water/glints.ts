import { exp, float, Fn, mix, smoothstep, vec2 } from 'three/tsl';
import type { N } from '../nodes';

const F = Fn as N;
/** Radiance of the brightest flash, as a multiple of the light's irradiance: beyond what film holds, short of what would flood the lens. */
const FLASH = 3;

/**
 * Sun or moon glitter: every wave flashes where its flank mirrors the light, a dash along the crest. Cox and Munk's slope distribution
 * covers the ripples on that flank; where waves shrink to the height of a pixel it widens, and the dashes merge into a path.
 * `lamp`: towards the sun or moon. `moonlit`: 1 for the moon. `slope`: resolved wave slope. `variance`: unresolved slope variance. `light`: irradiance.
 */
export const glitter: N = F(([view, lamp, moonlit, slope, variance, light]: N[]) => {
  const half: N = view.add(lamp).normalize().toVar();
  // Slope that throws the light at us, along the line of sight and across it.
  const ahead: N = view.xz.div(view.xz.length().max(1e-4)).toVar(), aside: N = vec2(ahead.y, ahead.x.negate()).toVar();
  const need: N = half.xz.negate().div(half.y.max(0.05)).toVar();
  const miss: N = need.sub(slope).toVar();
  const spread: N = variance.mul(smoothstep(0.22, 0.05, view.y).mul(0.42).add(0.08)).add(0.0001).toVar();
  const fresnel: N = float(1).sub(view.dot(half).clamp(0, 1)).pow(5).mul(0.98).add(0.02);
  // Seen low, a flank leaning sideways turns the light less than one leaning towards us: flashes are wide and flat.
  const low: N = view.y.clamp(0.25, 1).toVar();
  const off: N = vec2(miss.dot(ahead), miss.dot(aside).mul(low)).toVar();
  const peak: N = fresnel.mul(low).div(spread.mul(Math.PI * 8).mul(view.y.max(0.12)).mul(half.y.max(0.2).pow(4))).min(FLASH);
  const flash: N = peak.mul(exp(off.dot(off).div(spread.mul(-2))));
  // The moon is bright enough to see only in a narrow path around its mirror image.
  const path: N = vec2(need.dot(ahead).div(0.07), need.dot(aside).div(0.05)).toVar();
  return light.mul(flash).mul(mix(float(1), exp(path.dot(path).negate()), moonlit));
});
