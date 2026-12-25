import { wgsl } from 'three/tsl';
import { commonWgsl } from './common';

/** Draws the leaf cards. Three species for each of cluster, grass, frond and blossom. */
export const LEAF_BAKE_WGSL = /* wgsl */ `
@group(0) @binding(0) var dst: texture_storage_2d_array<rgba8unorm, write>;
fn r1(x: f32) -> f32 { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
struct Ink { d: f32, tone: f32, accent: f32, lean: f32 }
/** Paint a shape over what is there; d < 0 is inside. */
fn over(a: Ink, d: f32, tone: f32, accent: f32, lean: f32) -> Ink {
  var o = a; if (d < 0.0) { o.tone = tone; o.accent = accent; o.lean = lean; } o.d = min(a.d, d); return o;
}
/** Leaf from a to b: signed distance, value with midrib and side veins. */
fn leafBlade(k: Ink, p: vec2f, a: vec2f, b: vec2f, w: f32, belly: f32, shade: f32, lean: f32) -> Ink {
  let ax = b - a; let l = length(ax); let u = ax / l; let v = p - a; let t = dot(v, u) / l; let s = dot(v, vec2f(-u.y, u.x));
  let c = clamp(t, 0.0, 1.0); let half = w * pow(max(sin(3.14159 * pow(c, belly)), 0.0), 0.8);
  var d = abs(s) - half; if (t < 0.0 || t > 1.0) { d = length(v - ax * c); }
  let rib = smoothstep(0.004, 0.001, abs(s)); let vein = 0.5 + 0.5 * sin((t * l + abs(s) * 0.7) * 170.0);
  return over(k, d, shade * (0.8 + 0.12 * vein + 0.2 * sign(s) * 0.5) + rib * 0.18, 0.0, lean);
}
fn flower(k: Ink, p: vec2f, c: vec2f, r: f32, spin: f32) -> Ink {
  let v = p - c; let a = atan2(v.y, v.x) + spin; let l = length(v); let petal = r * (0.62 + 0.38 * abs(cos(a * 2.5)));
  return over(k, l - petal, 0.62 + 0.38 * smoothstep(0.0, r, l), select(1.0, 0.6, l < r * 0.22), 0.5);
}
fn card(layer: i32, p: vec2f) -> Ink {
  var k = Ink(0.2, 0.4, 0.0, 0.5); let s = layer % 3; let q = p - vec2f(0.5, 0.0);
  if (layer < 3) {
    let n = array<i32, 3>(46, 60, 80)[s]; let len = array<f32, 3>(0.21, 0.27, 0.15)[s]; let wid = array<f32, 3>(0.062, 0.032, 0.036)[s];
    k = over(k, max(abs(q.x + sin(p.y * 7.0) * 0.02) - 0.009, p.y - 0.55), 0.2, 0.0, 0.5);
    for (var i = 0; i < n; i++) {
      let f = f32(i) + f32(s) * 91.0; let depth = f32(i) / f32(n); let an = r1(f) * 6.2831; let ra = sqrt(r1(f + 0.3)) * mix(0.4, 0.33, depth); let c = vec2f(0.5 + cos(an) * ra, 0.54 + sin(an) * ra * 1.02);
      let dir = normalize(c - vec2f(0.5, 0.24) + (vec2f(r1(f + 0.5), r1(f + 0.7)) - 0.5) * 0.4); let l = len * (0.7 + 0.5 * r1(f + 0.9));
      let a = clamp(c - dir * l * 0.5, vec2f(0.03), vec2f(0.97)); let b = clamp(c + dir * l * 0.5, vec2f(0.03), vec2f(0.97));
      k = leafBlade(k, p, a, b, wid * (0.8 + 0.4 * r1(f + 0.2)), 0.8, 0.32 + 0.62 * depth + 0.12 * (r1(f + 0.4) - 0.5), r1(f + 0.6));
    }
  } else if (layer < 6) {
    let n = array<i32, 3>(20, 15, 9)[s];
    for (var i = 0; i < n; i++) {
      let f = f32(i) + f32(s) * 57.0; let h = mix(0.45, 0.97, r1(f)); let x0 = 0.5 + (r1(f + 0.2) - 0.5) * array<f32, 3>(0.84, 0.7, 0.46)[s]; let bend = (r1(f + 0.4) - 0.5) * array<f32, 3>(0.42, 0.2, 0.34)[s] + (x0 - 0.5) * 0.3;
      let t = clamp(p.y / h, 0.0, 1.0); let xc = clamp(x0 + bend * t * t, 0.04, 0.96); let w = array<f32, 3>(0.011, 0.008, 0.036)[s] * pow(1.0 - t, 0.55) * (0.7 + 0.5 * r1(f + 0.7));
      let d = max((abs(p.x - xc) - w) * 0.9, p.y - h); let shade = 0.3 + 0.35 * t + 0.35 * r1(f + 0.6); k = over(k, d, shade + smoothstep(0.004, 0.0, abs(p.x - xc)) * 0.1, 0.0, r1(f + 0.8));
      if (s == 1 && i % 3 == 0) { let v = (p - vec2f(clamp(x0 + bend * 0.8, 0.05, 0.95), h - 0.09)) * vec2f(1.0, 0.24); k = over(k, length(v) - 0.02, 0.5, 0.5, 0.5); }
    }
  } else if (layer < 9) {
    if (s == 2) {
      let side = select(1.0, -1.0, q.x < 0.0); let t = clamp((p.y - 0.12) / 0.85, 0.0, 1.0); let half = 0.46 * pow(sin(3.14159 * pow(t, 0.62)), 0.75); var d = max(abs(q.x) - half, max(0.12 - p.y, p.y - 0.97));
      let v = (p.y - abs(q.x) * 0.55) * 8.0; let cut = smoothstep(0.12, 0.02, abs(fract(v) - 0.5) - 0.02) * smoothstep(0.1, 0.22, abs(q.x)); d = max(d, (cut - 0.5) * 0.03 * step(0.1, abs(q.x)));
      k = over(k, d, 0.62 + 0.12 * side + 0.16 * smoothstep(0.06, 0.0, abs(fract(v + 0.5) - 0.5)) - 0.1 * abs(q.x), 0.0, 0.5 + side * 0.2);
    } else {
      let n = array<i32, 2>(19, 27)[s];
      for (var i = 0; i < n; i++) {
        let t = (f32(i) + 0.5) / f32(n); let y = 0.1 + 0.82 * t; let l = array<f32, 2>(0.46, 0.34)[s] * pow(sin(3.14159 * pow(t * 0.94 + 0.03, 0.72)), 0.6);
        for (var m = -1; m <= 1; m += 2) { let sd = f32(m); let a = vec2f(0.5, y); let b = clamp(vec2f(0.5 + sd * l, y + l * array<f32, 2>(0.42, 0.22)[s] - l * l * 0.5), vec2f(0.02), vec2f(0.98)); k = leafBlade(k, p, a, b, array<f32, 2>(0.016, 0.013)[s], 0.6, 0.5 + 0.3 * r1(f32(i) + sd * 5.0) + sd * 0.08, 0.5 + sd * 0.3); }
      }
    }
    k = over(k, max(abs(q.x) - 0.011 * (1.15 - p.y), p.y - 0.95), 0.42, 0.0, 0.5);
  } else {
    let n = array<i32, 3>(34, 30, 22)[s];
    for (var v = 0; v < 3; v++) { let x = 0.5 + (f32(v) - 1.0) * 0.27 * p.y + sin(p.y * 9.0 + f32(v) * 2.1) * 0.05; k = over(k, max(abs(p.x - x) - 0.006, p.y - 0.95), 0.22, 0.0, 0.5); }
    for (var i = 0; i < n; i++) {
      let f = f32(i) + f32(s) * 33.0 + 7.0; let y = 0.06 + 0.88 * r1(f); let v = f32(i % 3); let x = 0.5 + (v - 1.0) * 0.27 * y + sin(y * 9.0 + v * 2.1) * 0.05; let sd = sign(r1(f + 0.3) - 0.5); let b = clamp(vec2f(x + sd * (0.09 + 0.09 * r1(f + 0.4)), y + (r1(f + 0.5) - 0.35) * 0.14), vec2f(0.03), vec2f(0.97));
      k = leafBlade(k, p, vec2f(x, y), b, array<f32, 3>(0.058, 0.032, 0.036)[s], 0.55, 0.36 + 0.5 * r1(f + 0.6), r1(f + 0.7));
    }
    let m = array<i32, 3>(7, 24, 40)[s];
    for (var i = 0; i < m; i++) {
      let f = f32(i) + f32(s) * 71.0 + 300.0; var c = vec2f(0.1 + 0.8 * r1(f), 0.12 + 0.8 * r1(f + 0.4)); var r = array<f32, 3>(0.026, 0.05, 0.026)[s] * (0.8 + 0.5 * r1(f + 0.2));
      if (s == 2) { let g = f32(i % 4); let t = r1(f + 0.4); c = vec2f(0.16 + g * 0.225 + (r1(f) - 0.5) * 0.09 * t, 0.2 + 0.62 * t + 0.03 * g); r *= 0.7 + 0.6 * t; }
      k = flower(k, p, c, r, f);
    }
  }
  return k;
}
@compute @workgroup_size(8, 8) fn leafCard(@builtin(global_invocation_id) id: vec3u) {
  let k = card(i32(id.z), (vec2f(id.xy) + 0.5) / 512.0);
  textureStore(dst, id.xy, id.z, vec4f(clamp(0.5 - k.d * 12.0, 0.0, 1.0), clamp(k.tone, 0.0, 1.0), k.accent, k.lean));
}
`;

/** Shading of a leaf card, and whether this pixel belongs to it. */
export const leafWgsl = wgsl(
  /* wgsl */ `
fn leafLayer(seed: f32) -> i32 { let k = clamp(seed, 0.0, 0.9999) * 4.0; return i32(k) * 3 + i32(fract(k) * 3.0); }
/** \`dither\` is 0..1 noise that changes every frame, so edges resolve through temporal anti-aliasing. */
fn leafKeep(uv: vec2f, dx: vec2f, dy: vec2f, seed: f32, dither: f32, leaves: texture_2d_array<f32>, leavesS: sampler) -> bool {
  let d = textureSampleGrad(leaves, leavesS, uv, leafLayer(seed), dx, dy).r; let px = max(length(dx), length(dy)); let lod = clamp(log2(px * 512.0), 0.0, 6.0);
  return clamp((d - mix(0.5, 0.3, lod / 6.0)) / clamp(px * 12.0, 0.02, 0.5) + 0.5, 0.0, 1.0) > dither * 0.98 + 0.01;
}
fn leafFace(f: Frag, e: Env, leaves: texture_2d_array<f32>, leavesS: sampler) -> Surf {
  let s = textureSampleGrad(leaves, leavesS, f.uv, leafLayer(f.seed), f.dx, f.dy); let own = cHash2(vec2f(f.seed * 255.0, fract(f.part * 53.0) * 97.0)); let k = i32(clamp(f.seed, 0.0, 0.9999) * 4.0);
  var c = f.tint * (0.42 + 0.95 * s.g) * (0.82 + 0.36 * own.x); c = mix(c, c * vec3f(1.25, 1.02, 0.6), (own.y - 0.35) * 0.5 * (1.0 - s.b));
  if (k == 3) { c = mix(mix(c, vec3f(0.1, 0.2, 0.07) * (0.5 + s.g), 0.7), mix(f.tint, vec3f(1.0), 0.3) * (0.5 + 0.7 * s.g), smoothstep(0.2, 0.5, s.b)); }
  let root = smoothstep(0.0, 0.45, f.uv.y); var o: Surf;
  o.albedo = clamp(c * (1.0 - 0.2 * e.wet), vec3f(0), vec3f(0.85)); o.metal = 0.0;
  o.normal = normalize(f.N * 0.75 + vec3f(0.0, 0.42, 0.0) + f.T * (s.a - 0.5) * 1.1 + f.B * (s.g - 0.5) * 0.25);
  o.rough = mix(0.55, 0.26, e.wet); o.ao = f.ao * mix(0.5, 1.0, root) * (0.7 + 0.3 * s.g); o.f0 = vec3f(0.04); o.soft = 0.7;
  let pulse = 0.7 + 0.3 * sin(e.time * 0.9 + f.P.x * 0.6 + f.P.z * 0.8 + own.x * 6.0);
  o.glow = cGlow(f.tint, f.glow * f.glow * 32.0) * (0.12 + 0.5 * s.g * s.g + 1.2 * s.b) * pulse * mix(0.25, 1.0, e.night) * step(0.004, f.glow);
  return o;
}
`,
  [commonWgsl],
);
