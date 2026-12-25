import { wgslFn } from 'three/tsl';

/** TSL's generated types reject many valid graphs; shader code uses this alias for node values. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type N = any;

/** Shader: a vec4 fit to be stored and blended for many frames: NaN and infinity become 0, the rest fits a half float. */
export const finite = wgslFn('fn finite(v: vec4f) -> vec4f { return select(clamp(v, vec4f(-6e4), vec4f(6e4)), vec4f(0), (bitcast<vec4u>(v) & vec4u(0x7f800000u)) == vec4u(0x7f800000u)); }') as N;
