/** Turns channel-coded artwork into the sign atlas: rounded tube profiles, the halo they throw on the board, and mips that keep thin tubes bright. */
export const SIGN_BAKE_WGSL = /* wgsl */ `
struct Slot { x: u32, y: u32, w: u32, h: u32 }
@group(0) @binding(0) var<uniform> slot: Slot;
@group(0) @binding(1) var art: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> a: array<f32>;
@group(0) @binding(3) var<storage, read_write> b: array<f32>;
@group(0) @binding(4) var dst: texture_storage_2d<rgba8unorm, write>;
const Q = 4u; const N = 1024u;

/** Quarter-size coverage of all tubes. */
@compute @workgroup_size(8, 8) fn gather(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2u(slot.x, slot.y) / Q + id.xy; if (id.x >= slot.w / Q || id.y >= slot.h / Q) { return; }
  var s = 0.0;
  for (var i = 0u; i < 16u; i++) { let t = textureLoad(art, p * Q + vec2u(i & 3u, i >> 2u), 0); s += max(t.r, t.g); }
  a[p.y * N + p.x] = s / 16.0;
}
fn reach(d: f32) -> f32 { return 0.115 * exp(-d * d * 0.09) + 0.028 * exp(-d * 0.13); }
@compute @workgroup_size(8, 8) fn blurX(@builtin(global_invocation_id) id: vec3u) {
  let w = i32(slot.w / Q); if (i32(id.x) >= w || id.y >= slot.h / Q) { return; }
  let o = vec2u(slot.x, slot.y) / Q; var s = 0.0;
  for (var k = -30; k <= 30; k++) { let x = i32(id.x) + k; if (x >= 0 && x < w) { s += a[(o.y + id.y) * N + o.x + u32(x)] * reach(abs(f32(k))); } }
  b[(o.y + id.y) * N + o.x + id.x] = s;
}
@compute @workgroup_size(8, 8) fn blurY(@builtin(global_invocation_id) id: vec3u) {
  let h = i32(slot.h / Q); if (id.x >= slot.w / Q || i32(id.y) >= h) { return; }
  let o = vec2u(slot.x, slot.y) / Q; var s = 0.0;
  for (var k = -30; k <= 30; k++) { let y = i32(id.y) + k; if (y >= 0 && y < h) { s += b[(o.y + u32(y)) * N + o.x + id.x] * reach(abs(f32(k))); } }
  a[(o.y + id.y) * N + o.x + id.x] = 1.0 - exp(-s * 2.6);
}
@compute @workgroup_size(8, 8) fn compose(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= slot.w || id.y >= slot.h) { return; }
  let p = vec2u(slot.x, slot.y) + id.xy; let t = textureLoad(art, p, 0);
  // Rounder towards the middle of the stroke.
  var soft = vec2f(0);
  for (var i = 0; i < 12; i++) { let q = f32(i) * 0.5236; let r = select(2.5, 5.0, i % 2 == 0); let c = clamp(vec2i(id.xy) + vec2i(round(vec2f(cos(q), sin(q)) * r)), vec2i(0), vec2i(i32(slot.w) - 1, i32(slot.h) - 1)); soft += textureLoad(art, vec2u(slot.x, slot.y) + vec2u(c), 0).rg / 12.0; }
  let f = (vec2f(id.xy) + 0.5) / f32(Q) - 0.5; let lo = vec2i(floor(f)); let k = fract(f); let hi = vec2i(i32(slot.w / Q) - 1, i32(slot.h / Q) - 1);
  var g = 0.0;
  for (var i = 0; i < 4; i++) { let c = vec2i(i & 1, i >> 1u); let q = vec2u(clamp(lo + c, vec2i(0), hi)) + vec2u(slot.x, slot.y) / Q; g += a[q.y * N + q.x] * mix(1.0 - k.x, k.x, f32(c.x)) * mix(1.0 - k.y, k.y, f32(c.y)); }
  textureStore(dst, p, vec4f(t.rg * (0.62 + 0.38 * smoothstep(vec2f(0.35), vec2f(0.95), soft)), t.b, clamp(g, 0.0, 1.0)));
}
`;

export const SIGN_MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn signMip(@builtin(global_invocation_id) id: vec3u) {
  var s = vec4f(0); var m = vec4f(0);
  for (var i = 0u; i < 4u; i++) { let t = textureLoad(src, id.xy * 2u + vec2u(i & 1u, i >> 1u), 0); s += t * 0.25; m = max(m, t); }
  textureStore(dst, id.xy, vec4f(mix(s.rg, m.rg, 0.22), s.ba));
}
`;
