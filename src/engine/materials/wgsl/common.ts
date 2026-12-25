import { wgsl } from 'three/tsl';
import { DUSK } from '../../globals';

/** Hashes, box-filtered lines and the surface record shared by the surface shaders. */
export const commonWgsl = wgsl(/* wgsl */ `
fn cHash(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn cHash2(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
fn cH1(x: f32) -> f32 { return fract(sin(x * 91.3458) * 47453.5453); }
fn cLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
/** Coverage of a bar of width w centred on 0, box-filtered over one pixel. */
fn cBar(x: f32, w: f32, px: f32) -> f32 { return clamp((w * 0.5 - abs(x)) / max(px, 1e-5) + 0.5, 0.0, 1.0) * min(1.0, w / max(px, 1e-5)); }
/** Radiance that keeps its hue: the brightest channel leads, the others stay well below. */
fn cGlow(tint: vec3f, power: f32) -> vec3f { let m = max(max(tint.r, tint.g), max(tint.b, 1e-3)); let c = tint / m; return mix(c, c * c, 0.35) * power / (1.0 + power * 0.045); }
/** How brightly a lamp or sign burns at this hour. day: what is left while the photocells keep it off, or while the sun drowns it. */
fn cBurn(night: f32, day: f32) -> f32 { return mix(day, mix(0.6, 1.25, night), smoothstep(${DUSK.map((v) => v.toFixed(2)).join(', ')}, night)); }
/** Value noise with its slope in yz. */
fn noiseSlope(p: vec2f) -> vec3f {
  let i = floor(p); let f = p - i; let u = f * f * (3.0 - 2.0 * f); let du = 6.0 * f * (1.0 - f);
  let a = cHash(i); let b = cHash(i + vec2f(1, 0)); let c = cHash(i + vec2f(0, 1)); let d = cHash(i + 1.0); let k = a - b - c + d;
  return vec3f(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2f(b - a, c - a) + k * u.yx));
}
struct Surf {
  albedo: vec3f, metal: f32,
  normal: vec3f, rough: f32,
  glow: vec3f, ao: f32,
  f0: vec3f, /** 0..1 light let through or wrapped around. */ soft: f32,
}
struct Env { night: f32, wet: f32, rain: f32, lit: f32, time: f32, flash: f32 }
/** Everything a surface knows about its pixel. Lengths in metres. */
struct Frag {
  P: vec3f, V: vec3f, N: vec3f, T: vec3f, B: vec3f, px: vec3f, py: vec3f,
  uv: vec2f, dx: vec2f, dy: vec2f, /** metres per uv unit */ scale: vec2f,
  dist: f32, tint: vec3f, glow: f32, id: i32, seed: f32, wear: f32, ao: f32, part: f32, restless: f32, /** 1 where the normal turns across the face */ curved: f32, /** 1 under the sky, 0 under a roof */ open: f32,
}
`);
