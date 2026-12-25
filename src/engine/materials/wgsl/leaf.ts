import { wgsl } from 'three/tsl';
import { commonWgsl } from './common';

/** Shading of a leaf card, and whether this pixel belongs to it. */
export const leafWgsl = wgsl(
  /* wgsl */ `
fn leafLayer(seed: f32) -> i32 { let k = clamp(seed, 0.0, 0.9999) * 4.0; return i32(k) * 3 + i32(fract(k) * 3.0); }
/** \`dither\` is 0..1 noise that changes every frame, so edges resolve through temporal anti-aliasing. */
fn leafKeep(uv: vec2f, dx: vec2f, dy: vec2f, seed: f32, dither: f32, leaves: texture_2d_array<f32>, leavesS: sampler) -> bool {
  if (any(uv < vec2f(0.002)) || any(uv > vec2f(0.998))) { return false; }
  let a = textureSampleGrad(leaves, leavesS, uv, leafLayer(seed), dx, dy).a; let across = vec2f(length(dx), length(dy)); let lod = log2(max(max(min(across.x, across.y), max(across.x, across.y) * 0.25) * 1024.0, 1.0));
  return clamp((a - mix(0.5, 0.4, min(lod / 4.0, 1.0))) / mix(0.3, 0.9, min(lod / 3.0, 1.0)) + 0.5, 0.0, 1.0) > dither * 0.98 + 0.01;
}
fn leafFace(f: Frag, e: Env, leaves: texture_2d_array<f32>, leavesS: sampler, relief: texture_2d_array<f32>) -> Surf {
  let layer = leafLayer(f.seed); let scan = textureSampleGrad(leaves, leavesS, f.uv, layer, f.dx, f.dy).rgb; let s = textureSampleGrad(relief, leavesS, f.uv, layer, f.dx, f.dy); let own = cHash2(vec2f(f.seed * 255.0, fract(f.part * 53.0) * 97.0));
  // The tint bends the scan's own green a little; petals take it whole.
  let bend_ = pow(clamp((f.tint + 0.02) / vec3f(0.18, 0.35, 0.097), vec3f(0.3), vec3f(3.0)), vec3f(0.5)); // Cards of a coat on a wall run into one another, plants stand apart.
  let apart = select(1.0, 0.25, layer == 2); var c = scan * bend_ * (0.84 + 0.32 * (own.x - 0.5) * apart); c = mix(c, c * vec3f(1.2, 0.96, 0.72), own.y * own.y * 0.4 * apart);
  // Over metres it runs from dry and yellow to deep and cold.
  let ripe = sin(f.P.x * 0.21 + 1.9 * sin(f.P.z * 0.17 + f.P.y * 0.09)) * sin(f.P.z * 0.19 - f.P.y * 0.23 + 1.3); c = mix(c, c * select(vec3f(0.5, 0.62, 0.66), vec3f(1.45, 1.02, 0.62), ripe > 0.0), smoothstep(0.1, 0.75, abs(ripe)) * (0.55 + 0.45 * mix(0.5, own.x, apart)));
  let petal = smoothstep(0.3, 0.7, s.a); c = mix(c, mix(f.tint, vec3f(cLum(f.tint)), 0.12) * (0.35 + 1.5 * cLum(scan)), petal);
  let n = vec2f(s.x, s.y) * 2.0 - 1.0; var o: Surf;
  o.albedo = clamp(c * mix(1.0, 0.82, e.wet), vec3f(0), vec3f(0.85)); o.metal = 0.0; o.normal = normalize(f.N * sqrt(max(1.0 - dot(n, n), 0.12)) + f.T * n.x * 0.9 + f.B * n.y * 0.9 + vec3f(0.0, 0.15, 0.0));
  o.rough = mix(mix(0.95, 0.35, smoothstep(0.08, 0.2, s.a) * (1.0 - petal)), 0.2, e.wet * (0.6 + 0.4 * f.open)); o.ao = f.ao * mix(0.35, 1.0, s.z * s.z); o.f0 = vec3f(0.04); o.soft = 0.7;
  let pulse = 0.7 + 0.3 * sin(e.time * 0.9 + f.P.x * 0.6 + f.P.z * 0.8 + own.x * 6.0);
  o.glow = cGlow(f.tint, f.glow * f.glow * 32.0) * (0.2 + petal) * pulse * mix(0.25, 1.0, e.night) * step(0.004, f.glow);
  return o;
}
`,
  [commonWgsl],
);
