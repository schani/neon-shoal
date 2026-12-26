import type { StorageTexture } from 'three/webgpu';
import { float, If, smoothstep, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22, tile } from '../sky/noise';

/**
 * Glow of plankton on a few nights in a few places: thin threads along crests and sparks between them, only where
 * the water is stirred by wakes, rings and quays.
 * `fold`: crest sharpness. `energy`: how much interactive wavelets stir. `shore`: metres to land. `pixel`: metres per pixel.
 */
export const plankton = (noise: StorageTexture, xz: N, slope: N, fold: N, energy: N, shore: N, pixel: N): N => {
  const stirred: N = energy.mul(1.2).min(1.2).add(smoothstep(2.6, 0, shore).mul(0.18)).toVar();
  const light: N = vec3(0).toVar();
  If(stirred.greaterThan(0.002).and(G.night.greaterThan(0.7)), () => {
    const bloom: N = smoothstep(0.52, 0.68, tile(noise, xz.div(210).add(0.7)).r);
    const stir: N = stirred.mul(bloom.mul(0.85).add(0.15)).toVar();
    const drift: N = slope.mul(0.5).toVar();
    // Threads follow the level lines of two crossing noises, so they are long, thin and never close into blobs.
    const a: N = tile(noise, xz.div(27).add(drift.mul(0.4)).add(vec2(G.time.mul(0.0021), 0))).g.sub(0.5).abs();
    const b: N = tile(noise, xz.div(vec2(9.5, 7.1)).sub(drift.mul(0.3))).r.toVar();
    const fine: N = smoothstep(0.5, 0.12, pixel);
    const threads: N = smoothstep(pixel.mul(0.03).add(0.011), 0.001, a).mul(smoothstep(0.45, 0.68, b)).mul(0.7);
    const crests: N = smoothstep(0.2, 0.7, fold).pow(2).mul(b.add(0.2));

    const cell: N = xz.add(drift).div(0.3).toVar();
    const id: N = cell.floor().toVar();
    const r: N = hash22(id).toVar();
    const off: N = cell.fract().sub(r.mul(0.5).add(0.25)).length().mul(0.3).toVar();
    const spark: N = smoothstep(pixel.mul(0.8).add(0.012), 0.004, off).mul(G.time.mul(r.x.mul(1.6).add(0.5)).add(r.y.mul(90)).sin().max(0).pow(5)).mul(r.y.lessThan(stir.mul(0.55)).select(float(1), float(0))).mul(smoothstep(0.16, 0.05, pixel));
    const glow: N = threads.add(crests).mul(fine).mul(stir).add(spark.mul(2.6));
    light.assign(vec3(0.015, 0.6, 0.62).mul(glow).mul(smoothstep(0.7, 1, G.night)).mul(0.13));
  });
  return light;
};
