import type { StorageTexture } from 'three/webgpu';
import { exp, float, mix, smoothstep, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from './noise';
import { SKY } from './skyState';

/**
 * Clear-sky colour along a unit direction: thin blue air above, a band of haze at the horizon, sun glow through both.
 * Towards a low sun the band runs gold, rose, violet; on the far side the earth's shadow stands under a faint rose belt.
 * Close to `G.fogColor` at and below the horizon, so distant fogged surfaces dissolve into it.
 */
export const skyRadiance = (dir: N): N => {
  const y: N = dir.y.max(0);
  const sun: N = SKY.sunPos;
  const heading: N = dir.xz.div(dir.xz.length().max(0.02)).dot(sun.xz.div(sun.xz.length().max(0.02)));
  const towards: N = smoothstep(-0.55, 0.95, heading);
  /** 1 while a low sun paints the sky. */
  const dusk: N = smoothstep(0.02, 0.4, SKY.glow.r).mul(smoothstep(0.42, 0.06, sun.y));
  const clear: N = SKY.haze.oneMinus();

  const low: N = mix(SKY.shade, G.skyHorizon, towards);
  const depth: N = exp(y.mul(mix(float(-2.3), dusk.mul(-2.6).add(-4.6), clear))).mul(dusk.mul(towards.oneMinus()).mul(-0.45).add(1));
  const air: N = mix(G.skyZenith, low, depth);
  const belt: N = exp(y.sub(0.13).div(0.075).pow(2).negate()).mul(dusk).mul(towards.oneMinus()).mul(clear).mul(0.3);

  const rim: N = mix(SKY.shade.mul(0.92), G.fogColor, towards.mul(0.7).add(0.3));
  const haze: N = smoothstep(0, SKY.haze.mul(0.16).add(0.05), y);
  const facing: N = dir.dot(sun).max(0);
  // A gold rim hugging the horizon, then Rayleigh-like and Mie-like lobes flattened against it.
  const gold: N = exp(y.mul(-13)).mul(towards.mul(towards)).mul(dusk).mul(0.55);
  const lobe: N = facing.pow(6).mul(0.26).add(facing.pow(28).mul(0.5)).add(facing.pow(220).mul(0.8)).add(facing.pow(3).mul(SKY.dust).mul(0.5)).mul(exp(y.mul(-3.1)));
  return mix(rim, air, haze).add(G.skyHorizon.mul(belt)).add(SKY.glow.mul(lobe.add(gold))).add(G.flash.mul(0.05));
};

/**
 * Light of the megacity across the bay, scattered by the haze above its roofs. Sodium orange with districts of teal.
 * `streaks` 0..1 adds single bright districts, for the sea to draw out into columns.
 */
export const cityGlow = (noise: StorageTexture, dir: N, streaks: N | number): N => {
  const az: N = dir.z.atan(dir.x).div(Math.PI * 2).add(0.5).toVar();
  const y: N = dir.y.max(0).toVar();
  const broad: N = smoothstep(0.3, 0.7, tile(noise, vec2(az.mul(3), 0.21), 0).r).mul(0.85).add(0.2).toVar();
  const hue: N = smoothstep(0.42, 0.62, tile(noise, vec2(az.mul(4), 0.63), 0).g).toVar();
  const fine: N = tile(noise, vec2(az.mul(31), 0.4), 0).r.sub(0.42).max(0).mul(4.4).pow(2).add(tile(noise, vec2(az.mul(83), 0.77), 0).g.sub(0.46).max(0).mul(4.6).pow(2));
  const dome: N = exp(y.div(SKY.haze.mul(0.07).add(0.055)).negate()).mul(0.085).add(exp(y.mul(-5)).mul(0.02));
  const roofs: N = exp(y.div(-0.055).sub(SKY.dust.mul(5))).mul(fine).mul(streaks).mul(3.4);
  return mix(vec3(1, 0.5, 0.21), vec3(0.24, 0.62, 0.66), hue.mul(0.75)).mul(dome.add(roofs)).mul(broad).mul(G.night.mul(G.night)).mul(SKY.haze.mul(0.7).add(G.rain.mul(0.5)).add(0.6));
};
