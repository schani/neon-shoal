import { exp, float, mix, smoothstep } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { SKY } from './skyState';

/**
 * Clear-sky colour along a unit direction: thin blue air above, thick haze at the horizon, sun glow through both.
 * Close to `G.fogColor` at and below the horizon, so distant fogged surfaces dissolve into it.
 */
export const skyRadiance = (dir: N): N => {
  const y: N = dir.y.max(0);
  const depth: N = exp(y.mul(mix(float(-4.6), float(-2.2), SKY.haze)));
  const heading: N = smoothstep(-0.75, 0.85, dir.xz.div(dir.xz.length().max(0.02)).dot(SKY.sunPos.xz.div(SKY.sunPos.xz.length().max(0.02))));
  const air: N = mix(G.skyZenith, mix(SKY.shade, G.skyHorizon, heading), depth);
  const rim: N = mix(SKY.shade.mul(0.92), G.fogColor, heading.mul(0.7).add(0.3));
  const haze: N = smoothstep(0, SKY.haze.mul(0.16).add(0.05), y);
  const facing: N = dir.dot(SKY.sunPos).max(0);
  // Rayleigh-like wide lobe and a tight Mie lobe, both flattened against the horizon.
  const lobe: N = facing.pow(5).mul(0.34).add(facing.pow(28).mul(0.5)).add(facing.pow(220).mul(0.8));
  return mix(rim, air, haze).add(SKY.glow.mul(lobe).mul(exp(y.mul(-3.1)))).add(G.flash.mul(0.05));
};
