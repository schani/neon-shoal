import { exp, float, mix } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';

/** The air thins out with height: a low layer that hides feet, and a tall one that separates towers. Metres. */
const LOW = 20;
const TALL = 130;
const LOW_SHARE = 0.75;

/** Extinction per metre at height `y` ≥ 0. */
export const baseDensity = (y: N): N => G.fogDensity.mul(exp(y.div(-LOW)).mul(LOW_SHARE).add(exp(y.div(-TALL)).mul(1 - LOW_SHARE)));

/** Extinction summed along a straight path of `length` metres between two heights. */
export const pathDensity = (y0: N, y1: N, length: N): N => {
  const a: N = y0.max(0);
  const b: N = y1.max(0);
  const gap: N = b.sub(a);
  const flat: N = gap.abs().lessThan(0.05);
  const span: N = flat.select(float(1), gap);
  const layer = (h: number): N => flat.select(exp(a.div(-h)), exp(a.div(-h)).sub(exp(b.div(-h))).mul(h).div(span));
  return G.fogDensity.mul(length).mul(layer(LOW).mul(LOW_SHARE).add(layer(TALL).mul(1 - LOW_SHARE)));
};

/** Henyey-Greenstein, mostly forward with a little back-scatter. `c`: cosine between view ray and light. */
export const phase = (c: N): N => {
  const lobe = (g: number): N => float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(c.mul(2 * g)).max(1e-3).pow(1.5));
  return mix(lobe(-0.15), lobe(0.66), 0.62);
};
