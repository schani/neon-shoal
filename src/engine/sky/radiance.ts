import type { StorageTexture } from 'three/webgpu';
import { exp, float, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from './clouds';
import { tile } from './noise';
import { SKY } from './skyState';

/** Where the light of the city itself comes from once the sky is dark. */
const DOWNTOWN = vec2(-0.86, 0.51);
/** Along the ground, where the sky is brightest: a little to one side of the sun, so that no tower shows two equal walls, and at night over the middle of the city. */
export const brightSide = (): N => {
  const sun: N = SKY.sunPos.xz.div(SKY.sunPos.xz.length().max(0.02));
  const [c, s] = [Math.cos(0.6), Math.sin(0.6)];
  return mix(vec2(sun.dot(vec2(c, -s)), sun.dot(vec2(s, c))), DOWNTOWN, smoothstep(0.86, 1, G.night));
};

/** Factors on shade and sun for distant walls by day: haze will take most of their difference. */
export const sculpted = (): N => mix(vec2(0.55, 1.35), vec2(1), G.night);

/** Along level `dir` towards the sun, -1..1. */
const heading = (dir: N): N => dir.xz.div(dir.xz.length().max(0.02)).dot(SKY.sunPos.xz.div(SKY.sunPos.xz.length().max(0.02)));

/** 1 while a low sun paints the sky. */
export const dusk = (): N => smoothstep(0.02, 0.4, SKY.glow.r).mul(smoothstep(0.56, 0.28, SKY.sunPos.y));

/** What a low sun makes of clean air: gold on its own side, blue on the other. Factor for haze and clouds along a direction. */
export const sided = (dir: N): N => mix(vec3(1), mix(vec3(0.5, 0.8, 1.3), vec3(1.75, 1.02, 0.5), smoothstep(-0.95, 0.05, heading(dir))), dusk().mul(SKY.haze.oneMinus()));

/** How far `dir` looks towards the sun, 0..1. */
const sunward = (dir: N): N => smoothstep(-0.55, 0.95, heading(dir));

/** Air at the horizon. */
const rim = (dir: N): N => mix(SKY.shade.mul(0.92), G.fogColor, sunward(dir).mul(0.7).add(0.3));

/** Factor on the sky for the rose light of blue hour, at height `y` of a direction. */
const rosy = (y: N): N => mix(vec3(1), vec3(3, 1.4, 0.72), SKY.rose.mul(exp(y.mul(-13))));

/** Colour of the haze that lies on the bay, along a direction. */
export const lowHaze = (dir: N): N => rim(dir).mul(sided(dir)).mul(rosy(float(0)));

/**
 * Clear-sky colour along a unit direction: thin blue air above, a band of haze at the horizon, sun glow through both.
 * Towards a low sun the band runs gold, rose, violet; on the far side the earth's shadow stands under a faint rose belt.
 * Close to `G.fogColor` at and below the horizon, so distant fogged surfaces dissolve into it.
 */
export const skyRadiance = (dir: N): N => {
  const y: N = dir.y.max(0);
  const sun: N = SKY.sunPos;
  const towards: N = sunward(dir).toVar();
  const late: N = dusk().toVar();
  const clear: N = SKY.haze.oneMinus();

  const low: N = mix(SKY.shade, G.skyHorizon, towards);
  const depth: N = exp(y.mul(mix(float(-2.3), late.mul(-2.6).add(-4.6), clear))).mul(late.mul(towards.oneMinus()).mul(-0.45).add(1));
  const air: N = mix(G.skyZenith, low, depth);
  const belt: N = exp(y.sub(0.13).div(0.075).pow(2).negate()).mul(late).mul(towards.oneMinus()).mul(clear).mul(0.3);

  const haze: N = smoothstep(0, SKY.haze.mul(0.16).add(0.05), y);
  const facing: N = dir.dot(sun).max(0);
  // A gold rim hugging the horizon, then Rayleigh-like and Mie-like lobes flattened against it.
  const gold: N = exp(y.mul(-13)).mul(towards.mul(towards)).mul(late).mul(0.55);
  const lobe: N = facing.pow(6).mul(0.26).add(facing.pow(28).mul(0.5)).add(facing.pow(220).mul(0.8)).add(facing.pow(3).mul(SKY.dust).mul(0.5)).mul(exp(y.mul(-3.1)));
  return mix(rim(dir), air, haze).mul(sided(dir)).mul(rosy(y)).add(G.skyHorizon.mul(vec3(1.35, 0.85, 0.9)).mul(belt)).add(SKY.glow.mul(lobe.add(gold))).add(G.flash.mul(0.05));
};

/** Light of the megacity across the bay, scattered by the haze above its roofs. Sodium orange with districts of teal. */
export const cityGlow = (noise: StorageTexture, dir: N): N => {
  const az: N = dir.z.atan(dir.x).div(Math.PI * 2).add(0.5).toVar();
  const y: N = dir.y.max(0).toVar();
  const broad: N = smoothstep(0.3, 0.7, tile(noise, vec2(az.mul(3), 0.21), 0).r).mul(0.85).add(0.2).toVar();
  const hue: N = smoothstep(0.42, 0.62, tile(noise, vec2(az.mul(4), 0.63), 0).g).toVar();
  const dome: N = exp(y.div(SKY.haze.mul(0.07).add(0.055)).negate()).mul(0.085).add(exp(y.mul(-5)).mul(0.02));
  return mix(vec3(1, 0.5, 0.21), vec3(0.24, 0.62, 0.66), hue.mul(0.75)).mul(dome).mul(broad).mul(G.night.mul(G.night)).mul(SKY.haze.mul(0.7).add(G.rain.mul(0.5)).add(0.6));
};

/** 0 on a clear day or at night → 1 on a misty day. */
export const misty = (): N => smoothstep(0.14, 0.32, SKY.haze).mul(G.night.oneMinus());

/** Colour that air gives to distant things along `dir`: the sky low over the water, whatever clouds stand behind them. `glow`: `cityGlow` there. */
export const distantHaze = (clouds: Clouds, dir: N, glow: N): N => {
  const low: N = vec3(dir.x, 0.09, dir.z).normalize().toVar();
  const cloud: N = clouds.sample(low, 6).toVar();
  return skyRadiance(low).mul(cloud.a.min(1).oneMinus()).add(cloud.rgb).add(glow);
};

/** Factor on that colour for `metres` of air: a thin layer is darker, and bluer on a clear day. */
export const shallow = (metres: N | number): N => {
  const deep: N = (float as N)(metres).sub(2500).div(6500).clamp(0, 1);
  return mix(mix(vec3(0.42, 0.53, 0.66), vec3(1), misty()), vec3(0.7), G.night).max(deep).max(SKY.dust);
};
