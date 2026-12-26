import { exp, float, mix, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';

/** The air thins out with height: a low layer that hides feet, and a tall one that separates towers. Metres. */
const LOW = 20;
const TALL = 130;
/** Depth of the haze that lies on the open bay from dusk to dawn and softens ships, moles and quays. Metres. */
const BANK = 9;
const LOW_SHARE: N = mix(float(0.75), float(0.3), SKY.dust);

/** Extinction per metre at height `y` ≥ 0. */
export const baseDensity = (y: N): N => G.fogDensity.mul(exp(y.div(-LOW)).mul(LOW_SHARE).add(exp(y.div(-TALL)).mul(LOW_SHARE.oneMinus())));

/** Mean of a layer that thins out over `h` metres, along a straight path between two heights. */
const along = (y0: N, y1: N): ((h: number) => N) => {
  const a: N = y0.max(0);
  const b: N = y1.max(0);
  const gap: N = b.sub(a);
  const flat: N = gap.abs().lessThan(0.05);
  const span: N = flat.select(float(1), gap);
  return (h) => flat.select(exp(a.div(-h)), exp(a.div(-h)).sub(exp(b.div(-h))).mul(h).div(span));
};

/** Extinction summed along a straight path of `length` metres between two heights. */
export const pathDensity = (y0: N, y1: N, length: N): N => {
  const layer = along(y0, y1);
  return G.fogDensity.mul(length).mul(layer(LOW).mul(LOW_SHARE).add(layer(TALL).mul(LOW_SHARE.oneMinus())));
};

/** The same for the haze on the bay. */
export const bankDensity = (y0: N, y1: N, length: N): N => SKY.bank.mul(length).mul(along(y0, y1)(BANK));

/** Extinction of the haze on the bay from `start` metres on, along a ray that leaves the water upwards. */
export const bankAbove = (rise: N, start: N): N => SKY.bank.mul(BANK).div(rise).mul(exp(rise.mul(start).div(-BANK)));

/** What the air makes of the light it scatters. At night it takes the colour of the lamps. */
export const airTint: N = mix(vec3(1), vec3(1.12, 0.95, 0.72), SKY.dust.mul(G.night.oneMinus()));

/** Henyey-Greenstein, mostly forward with a little back-scatter. `c`: cosine between view ray and light. */
export const phase = (c: N): N => {
  const lobe = (g: number): N => float((1 - g * g) / (4 * Math.PI)).div(float(1 + g * g).sub(c.mul(2 * g)).max(1e-3).pow(1.5));
  return mix(lobe(-0.15), lobe(0.66), 0.62);
};
