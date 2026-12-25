import { dot, exp2, float, Fn, log2, max, vec3 } from 'three/tsl';
import type { N } from '../nodes';

/**
 * First-order spherical harmonics, one vec4 per colour channel:
 * w = mean radiance over the sphere, xyz = mean of radiance × direction.
 */

/** Irradiance / π on a surface facing `n`. Never negative, unlike the linear reconstruction (Hazel, "Reconstructing diffuse lighting from SH data"). */
const channel: N = Fn(([sh, n]: N[]) => {
  const mean: N = sh.w.max(1e-6).toConst();
  const len: N = sh.xyz.length().max(1e-7).toConst();
  const focus: N = len.div(mean).min(0.98).toConst();
  const q: N = dot(sh.xyz.div(len), n).mul(0.5).add(0.5).max(1e-4);
  const p: N = focus.mul(2).add(1).toConst();
  const a: N = float(1).sub(focus).div(focus.add(1)).toConst();
  return mean.mul(a.add(float(1).sub(a).mul(p.add(1)).mul(exp2(log2(q).mul(p)))));
}, { sh: 'vec4', n: 'vec3', return: 'float' });

export const shIrradiance = (r: N, g: N, b: N, n: N): N => max(vec3(channel(r, n), channel(g, n), channel(b, n)), 0);
