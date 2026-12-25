import { float, If, smoothstep, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { StorageTexture } from 'three/webgpu';
import { SKY } from '../sky/skyState';

/**
 * Share of a point covered by foam: a lapping line where water meets anything solid, a faint second one it leaves behind,
 * froth on wakes, and white horses in a storm.
 * `fold`: crest sharpness. `ripple`: interactive wavelets. `shore`: metres to land. `gap`: metres to the solid seen through the water.
 */
export const foamOn = (noise: StorageTexture, xz: N, slope: N, fold: N, ripple: N, shore: N, gap: N, pixel: N): N => {
  const froth: N = tile(noise, xz.div(3.1).add(slope.mul(0.4)).add(vec2(G.time.mul(0.012), G.time.mul(-0.007)))).b.toVar();
  const slow: N = tile(noise, xz.div(29)).r.mul(20).toVar();
  const lap: N = G.time.mul(1.1).add(slow).sin().mul(0.5).add(0.5).toVar();
  const reach: N = lap.mul(0.12).add(0.1).add(SKY.swell.mul(0.3)).toVar();
  const wide: N = pixel.mul(1.2).toVar();
  const edge: N = gap.min(shore.abs().add(0.12)).add(froth.sub(0.5).mul(0.14)).toVar();
  const line: N = smoothstep(reach.add(wide), reach.mul(0.35), edge).mul(smoothstep(0.32, 0.6, froth).mul(0.5).add(0.42)).mul(smoothstep(0.35, 0.05, pixel).mul(0.45).add(0.2).add(SKY.swell.mul(0.35)));
  // Left behind as the water draws back, drifting out and breaking up.
  const age: N = G.time.mul(0.16).add(slow.mul(0.31)).fract().toVar();
  const trail: N = smoothstep(wide.add(0.07), 0, gap.sub(age.mul(0.9).add(0.25)).abs()).mul(smoothstep(0.42, 0.62, froth)).mul(age.oneMinus()).mul(smoothstep(0, 0.12, age)).mul(0.4);
  // Solid where a crest breaks, torn to lace around it, then drawn out by the wind into long pale lines.
  const horses: N = float(0).toVar();
  If(SKY.swell.greaterThan(0.3), () => {
    const lace: N = tile(noise, xz.div(4.1).add(slope.mul(0.3))).a.toVar();
    const lumps: N = tile(noise, xz.mul(vec2(-1, 1)).div(2.3).add(slope.mul(0.5))).b.toVar();
    const bubbles: N = tile(noise, xz.div(0.83)).b.toVar();
    const force: N = smoothstep(0.75, 2.2, fold).toVar();
    const dense: N = force.mul(1.5).add(lumps.mul(0.7)).add(bubbles.mul(0.35)).sub(1.02).toVar();
    const breaking: N = smoothstep(0, 1.1, dense).add(smoothstep(-0.35, 0.1, dense).mul(lace).mul(0.5)).mul(smoothstep(0, 0.12, force)).mul(bubbles.mul(0.7).add(0.5)).min(0.95);
    const downwind: N = vec2(xz.x.mul(0.94).add(xz.y.mul(0.34)).div(31), xz.y.mul(0.94).sub(xz.x.mul(0.34)).div(3.7)).add(slope.mul(0.12)).toVar();
    const lines: N = smoothstep(0.54, 0.86, tile(noise, downwind).b.add(lace.mul(0.2))).mul(smoothstep(-0.3, 0.9, fold)).mul(0.3);
    horses.assign(breaking.add(lines).mul(smoothstep(0.3, 0.9, SKY.swell)));
  });
  const wake: N = smoothstep(0.09, 0.35, ripple.yz.length()).mul(smoothstep(0.45, 0.68, froth)).mul(0.5);
  return line.add(trail).add(horses).add(wake).mul(smoothstep(-0.9, -0.2, shore).max(float(0.35))).clamp(0, 1);
};
