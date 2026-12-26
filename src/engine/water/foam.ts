import { float, If, mix, smoothstep, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { StorageTexture } from 'three/webgpu';
import { SKY } from '../sky/skyState';

/**
 * Share of a point covered by foam: froth round whatever stands in the water, wash where waves run against an open quay, froth on wakes, and white horses in a storm.
 * `fold`: crest sharpness. `ripple`: interactive wavelets. `churned`: 0..1 behind a hull. `shore`: metres to land. `gap`: metres to the solid seen through the water.
 * `hit`: how hard waves strike the nearest land, 0 in a basin; asked close to land only.
 */
export const foamOn = (noise: StorageTexture, xz: N, slope: N, fold: N, ripple: N, churned: N, shore: N, gap: N, hit: () => N, pixel: N): N => {
  const froth = (): N => tile(noise, xz.div(3.1).add(slope.mul(0.4)).add(vec2(G.time.mul(0.012), G.time.mul(-0.007)))).b;
  const wash: N = float(0).toVar();
  const lip: N = float(0).toVar();
  If(shore.lessThan(4), () => {
    const force: N = hit().toVar();
    // Only some stretches break at a time, and each lets go again before the next wave.
    const place: N = tile(noise, xz.div(37).add(G.time.mul(0.0011))).r.toVar();
    const beat: N = G.time.mul(0.9).add(place.mul(40)).sin().mul(0.5).add(0.5).toVar();
    const breaks: N = smoothstep(0, 0.13, place.add(beat.mul(0.07)).sub(mix(float(0.74), float(0.4), force))).toVar();
    const reach: N = force.mul(1.1).add(0.25).mul(beat.mul(0.5).add(0.5)).toVar();
    const wide: N = reach.max(pixel.mul(1.5)).toVar();
    const near: N = gap.min(shore.abs().add(0.15)).toVar();
    const lace: N = tile(noise, xz.div(1.7).add(slope.mul(0.6))).a.toVar();
    const thick: N = smoothstep(wide, 0, near).mul(0.8).add(froth().sub(0.5).mul(1.3)).add(lace.mul(0.35)).toVar();
    // Even in a basin the water laps at walls and rocks.
    const thin: N = pixel.mul(1.6).max(beat.mul(0.07).add(0.09)).toVar();
    lip.assign(smoothstep(thin, 0, gap).mul(smoothstep(0.28, 0.6, froth().mul(0.6).add(lace.mul(0.45)))).mul(float(0.13).div(thin).min(1)).mul(0.8));
    wash.assign(smoothstep(0.55, 1.15, thick).mul(breaks).mul(reach.div(wide)).mul(force.greaterThan(0.02).select(float(0.75), float(0))));
  });
  // Solid where a crest breaks, torn to lace around it, then drawn out by the wind into long pale lines.
  const horses: N = float(0).toVar();
  If(SKY.swell.greaterThan(0.3).and(fold.greaterThan(-0.3)), () => {
    const lace: N = tile(noise, xz.div(4.1).add(slope.mul(0.3))).a.toVar();
    const breaking: N = float(0).toVar();
    If(fold.greaterThan(0.75), () => {
      const lumps: N = tile(noise, xz.mul(vec2(-1, 1)).div(2.3).add(slope.mul(0.5))).b.toVar();
      const bubbles: N = tile(noise, xz.div(0.83)).b.toVar();
      const force: N = smoothstep(0.75, 2.2, fold).toVar();
      const dense: N = force.mul(1.5).add(lumps.mul(0.7)).add(bubbles.mul(0.35)).sub(1.02).toVar();
      breaking.assign(smoothstep(0, 1.1, dense).add(smoothstep(-0.35, 0.1, dense).mul(lace).mul(0.5)).mul(smoothstep(0, 0.12, force)).mul(bubbles.mul(0.7).add(0.5)).min(0.95));
    });
    const downwind: N = vec2(xz.x.mul(0.94).add(xz.y.mul(0.34)).div(31), xz.y.mul(0.94).sub(xz.x.mul(0.34)).div(3.7)).add(slope.mul(0.12)).toVar();
    const lines: N = smoothstep(0.54, 0.86, tile(noise, downwind).b.add(lace.mul(0.2))).mul(smoothstep(-0.3, 0.9, fold)).mul(0.3);
    horses.assign(breaking.add(lines).mul(smoothstep(0.3, 0.9, SKY.swell)));
  });
  const wake: N = float(0).toVar();
  If(ripple.yz.length().greaterThan(0.09).or(churned.greaterThan(0.74)), () => {
    const lumps: N = froth().toVar();
    wake.assign(smoothstep(0.09, 0.35, ripple.yz.length()).mul(smoothstep(0.45, 0.68, lumps)).mul(0.5).add(smoothstep(0.74, 1, churned).mul(smoothstep(0.5, 0.95, tile(noise, xz.div(1.3).add(slope)).b.mul(0.6).add(lumps.mul(0.6)))).mul(0.4)));
  });
  return wash.max(lip).add(horses).add(wake).mul(smoothstep(-0.9, -0.2, shore).max(float(0.35))).clamp(0, 1);
};
