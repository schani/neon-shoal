import * as TSL from 'three/tsl';
import type { N } from '../nodes';

const T: Record<string, N> = TSL as N;

/** TSL without its generated types, which reject many valid graphs. */
export const {
  abs, acos, atan, atomicAdd, atomicLoad, atomicStore, bitcast, bool, cameraPosition, clamp, context, cos, cross, diffuseColor, dot, exp, exp2, float, floatBitsToUint, floor, Fn, fract, globalId, If, instancedArray, instanceIndex, int, ivec2,
  length, log2, Loop, luminance, mat3, mat4, max, min, mix, modelWorldMatrix, mrt, normalize, normalWorld, output, outputStruct, positionGeometry, positionLocal, positionPrevious, positionWorld, pow, property, reflect, roughness, screenCoordinate, screenUV,
  sin, sqrt, step, storage, texture, texture3D, textureStore, uint, uniform, uniformArray, unpackHalf2x16, uv, uvec2, uvec3, vec2, vec3, vec4, Break, Discard, Return,
} = T;

/** Like the built-in, but also defined for descending edges. */
export const smoothstep = (from: N, to: N, x: N): N => {
  const a: N = float(from);
  const t: N = float(x).sub(a).div(float(to).sub(a)).clamp(0, 1).toVar();
  return t.mul(t).mul(t.mul(-2).add(3));
};
