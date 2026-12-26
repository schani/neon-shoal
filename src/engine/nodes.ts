import { cameraWorldMatrix, uniform, vec4, wgslFn } from 'three/tsl';

/** TSL's generated types reject many valid graphs; shader code uses this alias for node values. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;

export const u = (value: unknown, type?: string): N => (uniform as N)(value, type);

/** Shader: a direction in view space, turned into the world. */
export const toWorld = (v: N): N => (cameraWorldMatrix as N).mul(vec4(v, 0)).xyz;

/** Shader: a vec4 fit to be stored and blended for many frames: NaN and infinity become 0, the rest fits a half float. */
export const finite = wgslFn('fn finite(v: vec4f) -> vec4f { return select(clamp(v, vec4f(-6e4), vec4f(6e4)), vec4f(0), (bitcast<vec4u>(v) & vec4u(0x7f800000u)) == vec4u(0x7f800000u)); }') as N;
