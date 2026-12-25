import { exp, float, Fn, mix, smoothstep, vec2 } from 'three/tsl';
import type { N } from '../nodes';

const F = Fn as N;
/** Radiance of the brightest flash, as a multiple of the light's irradiance: beyond what film holds, short of what would flood the lens. */
const FLASH = 5;

/**
 * Sun or moon glitter: every wave flashes where its flank mirrors the light, a dash along the crest. Cox and Munk's slope distribution
 * covers the ripples on that flank; where waves shrink to the height of a pixel it widens, and the dashes merge into a path.
 * `lamp`: towards the sun or moon. `moonlit`: 1 for the moon. `slope`: resolved wave slope. `variance`: unresolved slope variance. `light`: irradiance.
 */
export const glitter: N = F(([view, lamp, moonlit, slope, variance, light]: N[]) => {
  const half: N = view.add(lamp).normalize().toVar();
  // Slope that throws the light at us, and how far this wave is from it.
  const need: N = half.xz.negate().div(half.y.max(0.05)).toVar();
  const miss: N = need.sub(slope).toVar();
  const spread: N = variance.mul(smoothstep(0.22, 0.05, view.y).mul(0.42).add(0.08)).add(0.0001).toVar();
  const fresnel: N = float(1).sub(view.dot(half).clamp(0, 1)).pow(5).mul(0.98).add(0.02);
  const peak: N = fresnel.div(spread.mul(Math.PI * 8).mul(view.y.max(0.12)).mul(half.y.max(0.2).pow(4))).min(FLASH);
  const flash: N = peak.mul(exp(miss.dot(miss).div(spread.mul(-2))));
  // Of the moon's light only a narrow path straight below it is bright enough to see.
  const aside: N = need.dot(vec2(view.z, view.x.negate()).div(view.xz.length().max(1e-4))).div(0.055);
  return light.mul(flash).mul(mix(float(1), exp(aside.mul(aside).negate()), moonlit));
});
