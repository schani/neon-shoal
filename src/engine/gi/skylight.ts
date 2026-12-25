import { exp, mix } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';

/** What the dark sea returns, as a share of the horizon. */
const SEA = 0.14;

/** Smooth stand-in for the sky and the sea around the city, cheap enough for every ray. */
export const skyRadiance = (dir: N): N => {
  const y: N = dir.y.max(0);
  const lobe: N = dir.dot(SKY.sunPos).max(0).pow(5).mul(0.34).mul(exp(y.mul(-3.1)));
  const up: N = mix(G.skyZenith, G.skyHorizon, exp(y.mul(-3.6))).add(SKY.glow.mul(lobe));
  return mix(G.skyHorizon.mul(SEA), up, dir.y.mul(8).add(0.5).saturate());
};

/** Irradiance / π of the open sky on a surface facing `n`. */
export const skyIrradiance = (n: N): N => mix(G.skyHorizon.mul(SEA), mix(G.skyZenith, G.skyHorizon, 0.3), n.y.mul(0.5).add(0.5));

/** Mean radiance around a point in open air. */
export const openAir = (): N => mix(G.skyZenith, G.skyHorizon, 0.35).add(G.skyHorizon.mul(SEA)).mul(0.5);
