import { wgsl } from 'three/tsl';
import { commonWgsl } from './common';

/** Shading of a leaf card, and whether this pixel belongs to it. */
export const leafWgsl = wgsl(
  /* wgsl */ `
fn leafLayer(seed: f32) -> i32 { let k = clamp(seed, 0.0, 0.9999) * 4.0; return i32(k) * 3 + i32(fract(k) * 3.0); }
/** \`dither\` is 0..1 noise that changes every frame, so edges resolve through temporal anti-aliasing. */
fn leafKeep(uv: vec2f, dx: vec2f, dy: vec2f, seed: f32, dither: f32, leaves: texture_2d_array<f32>, leavesS: sampler) -> bool {
  let a = textureSampleGrad(leaves, leavesS, uv, leafLayer(seed), dx, dy).a; let lod = clamp(log2(max(max(length(dx), length(dy)), 1e-6) * 1024.0), 0.0, 6.0);
  return clamp((a - 0.5) / mix(0.3, 0.9, lod / 6.0) + 0.5, 0.0, 1.0) > dither * 0.98 + 0.01;
}
fn leafFace(f: Frag, e: Env, leaves: texture_2d_array<f32>, leavesS: sampler, leafM: texture_2d_array<f32>) -> Surf {
  let layer = leafLayer(f.seed); let t = textureSampleGrad(leaves, leavesS, f.uv, layer, f.dx, f.dy).rgb; let m = textureSampleGrad(leafM, leavesS, f.uv, layer, f.dx, f.dy);
  let own = cHash2(vec2f(f.seed * 255.0, fract(f.part * 53.0) * 97.0)); let petal = m.b;
  // Every plant leans towards its own green and thirst; petals take the tint whole.
  let shift = exp(log(clamp((f.tint + 0.012) / vec3f(0.1, 0.165, 0.04), vec3f(0.25), vec3f(4.0))) * 0.5); let green = t * 0.62 * shift * (0.75 + 0.5 * own.x) * mix(vec3f(1.0), vec3f(1.35, 1.0, 0.7), own.y * own.y * 0.7);
  var o: Surf; o.albedo = clamp(mix(mix(green, vec3f(cLum(green)), 0.18), mix(f.tint, vec3f(1.0), 0.25) * t.g * 1.2, petal), vec3f(0.0), vec3f(0.85)); o.metal = 0.0;
  let film = (1.0 - exp(-e.wet * 4.0)) * f.open; o.albedo *= 1.0 - 0.2 * film;
  let n = m.xy * 2.0 - 1.0; let root = smoothstep(0.0, 0.35, f.uv.y);
  o.normal = normalize(f.N * 0.8 + vec3f(0.0, 0.28, 0.0) + f.T * n.x + f.B * n.y);
  o.rough = mix(mix(0.46, 0.7, petal), 0.2, film * (0.6 + 0.4 * m.a)); o.ao = f.ao * mix(0.55, 1.0, root) * (0.35 + 0.65 * m.a); o.f0 = vec3f(0.04); o.soft = 0.7;
  let pulse = 0.7 + 0.3 * sin(e.time * 0.9 + f.P.x * 0.6 + f.P.z * 0.8 + own.x * 6.0);
  o.glow = cGlow(f.tint, f.glow * f.glow * 32.0) * (0.12 + 0.5 * m.a * m.a + 1.2 * petal) * pulse * mix(0.25, 1.0, e.night) * step(0.004, f.glow);
  return o;
}
`,
  [commonWgsl],
);
