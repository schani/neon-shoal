/** Periodic noises for everything that varies over whole façades. One texture, each channel spread about evenly over 0..1. */
export const NOISE_BAKE_WGSL = /* wgsl */ `
@group(0) @binding(0) var dst: texture_storage_2d<rgba8unorm, write>;
fn h1(n: u32) -> u32 { var x = n * 747796405u + 2891336453u; x = ((x >> ((x >> 28u) + 4u)) ^ x) * 277803737u; return (x >> 22u) ^ x; }
fn rnd(p: vec2i, s: u32) -> f32 { return f32(h1(u32(p.x) + h1(u32(p.y) + h1(s))) & 0xffffffu) / 16777215.0; }
fn wrap(p: vec2i, m: vec2i) -> vec2i { return ((p % m) + m) % m; }
fn grad(p: vec2i, m: vec2i, s: u32, f: vec2f) -> f32 { let a = rnd(wrap(p, m), s) * 6.2831853; return dot(vec2f(cos(a), sin(a)), f); }
fn gn(p: vec2f, m: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let f = fract(p); let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(grad(i, m, s, f), grad(i + vec2i(1, 0), m, s, f - vec2f(1, 0)), u.x),
             mix(grad(i + vec2i(0, 1), m, s, f - vec2f(0, 1)), grad(i + vec2i(1, 1), m, s, f - vec2f(1, 1)), u.x), u.y);
}
/** Fractal noise around 0, \`f\` cells across the tile at the first octave. */
fn fbm(p: vec2f, f: vec2i, oct: i32, s: u32) -> f32 {
  var a = 0.5; var r = 0.0; var m = f;
  for (var i = 0; i < oct; i++) { r += a * gn(p * vec2f(m), m, s + u32(i)); a *= 0.5; m *= 2; }
  return r;
}
fn even(x: f32, spread: f32) -> f32 { return smoothstep(-spread, spread, x); }

@compute @workgroup_size(8, 8) fn noise(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec2f(id.xy) + 0.5) / vec2f(textureDimensions(dst));
  let warp = vec2f(fbm(p, vec2i(4), 4, 31u), fbm(p, vec2i(4), 4, 37u)) * 0.12;
  let clouds = even(fbm(p + warp, vec2i(3), 6, 2u), 0.36);
  // Runs of water: thin, broken, never quite straight.
  let sway = vec2f(fbm(p, vec2i(6, 3), 3, 8u) * 0.03, 0.0);
  let runs = even(fbm(p + sway, vec2i(56, 2), 4, 4u) * 0.75 + fbm(p + sway * 0.5, vec2i(14, 1), 3, 5u) * 0.55, 0.36);
  // Ragged islands with fine teeth, for flaking and patches.
  let ridge = 0.32 - abs(gn(p * 18.0 + warp * 40.0, vec2i(18), 9u));
  let flakes = even(fbm(p + warp * 0.6, vec2i(5), 7, 12u) + ridge * 0.16 + fbm(p, vec2i(60), 3, 15u) * 0.3, 0.36);
  let grit = even(fbm(p, vec2i(24), 5, 20u), 0.36);
  textureStore(dst, id.xy, vec4f(clouds, runs, flakes, grit));
}`;
