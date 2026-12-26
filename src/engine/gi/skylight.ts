import { exp, luminance, mix, smoothstep, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';

/** What the dark sea returns, as a share of the horizon. */
const SEA = 0.14;

/** Daylight that comes through and off the clouds, which are brighter than the blue behind them. */
const deck = (): N => SKY.cloudSun.mul(SKY.gloom.mul(-0.6).add(1)).mul(0.12);
/** The visible sky is printed darker than it lights: by day it fills shade to two or three stops under the sun, as reflectors on a set do, and with less of its blue. */
const FILL = 1.8;
const PALE = 0.2;
/** From above shade is lighter and bluer, or whole fronts would go black. */
const ALOFT = [2.9, 3.1, 3.4] as const;
const filled = (open: N): N => mix(mix(mix(open, vec3((luminance as N)(open)), PALE).mul(FILL), open.mul(vec3(...ALOFT)), G.aloft), open, G.night);
const clouded = (open: N): N => mix(filled(open), open.mul(0.5).add(deck()), smoothstep(0.1, 0.8, SKY.cover));
/** Lights of the far city on the underside of low cloud: what still shows walls and ground where no lamp reaches. */
const afterglow = (): N => vec3(0.074, 0.091, 0.115).mul(G.night.mul(G.night)).mul(SKY.cover.mul(0.6).add(0.4)).mul(SKY.dust.oneMinus());
/** What low cloud and dust send back down of the lamps on both shores: slate, or amber. */
const CLOUD = [0.1, 0.125, 0.155] as const;
const AMBER = [0.72, 0.49, 0.26] as const;
/** How many times as much cloud light a hamlet seen from above gets: few lamps of its own show its dark fronts. */
const HAMLET = 4;
/** Dust colours the air in front of things far more than the light that falls on them. */
const settled = (c: N): N => mix(c, vec3((luminance as N)(c)), SKY.dust.mul(0.7));

/** Smooth stand-in for the sky and the sea around the city, cheap enough for every ray. */
export const skyRadiance = (dir: N): N => {
  const y: N = dir.y.max(0);
  const lobe: N = dir.dot(SKY.sunPos).max(0).pow(5).mul(0.34).mul(exp(y.mul(-3.1)));
  const up: N = mix(G.skyZenith, G.skyHorizon, exp(y.mul(-3.6))).add(SKY.glow.mul(lobe));
  return settled(mix(G.skyHorizon.mul(SEA), clouded(up).add(afterglow()), dir.y.mul(8).add(0.5).saturate()));
};

/** Light from above on roofs, trees and fronts no lamp reaches at night. Not part of the sky, or sea and far shore would shine too. */
export const returned = (dir: N): N =>
  mix(vec3(...CLOUD).mul(SKY.cover.mul(0.6).add(0.4)).mul(G.homely.mul(G.street.oneMinus()).mul(HAMLET - 1).add(1)), vec3(...AMBER), SKY.dust).mul(G.night.mul(G.night)).mul(dir.y.mul(8).add(0.5).saturate());

/** Irradiance / π of the open sky on a surface facing `n`. */
export const skyIrradiance = (n: N): N => settled(mix(G.skyHorizon.mul(SEA), clouded(mix(G.skyZenith, G.skyHorizon, 0.3)).add(afterglow()), n.y.mul(0.5).add(0.5)));

/** Mean radiance around a point in open air. */
export const openAir = (): N => settled(clouded(mix(G.skyZenith, G.skyHorizon, 0.35)).add(afterglow()).add(G.skyHorizon.mul(SEA)).mul(0.5));
