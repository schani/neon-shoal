import { wgsl } from 'three/tsl';
import { DECALS } from '../../geometry/meshWriter';
import { commonWgsl } from './common';

const is = (kind: (typeof DECALS)[number]): string => String(DECALS.indexOf(kind));

/** Marks laid over a surface. Returns the mark as a surface of its own; softness carries its opacity. */
export const decalWgsl = wgsl(
  /* wgsl */ `
fn dNoise(p: vec2f) -> f32 { let i = floor(p); let f = fract(p); let u = f * f * (3.0 - 2.0 * f); return mix(mix(cHash(i), cHash(i + vec2f(1, 0)), u.x), mix(cHash(i + vec2f(0, 1)), cHash(i + vec2f(1, 1)), u.x), u.y); }
fn dFbm(p: vec2f) -> f32 { return dNoise(p) * 0.5 + dNoise(p * 2.1 + 7.0) * 0.27 + dNoise(p * 4.3 + 3.0) * 0.15 + dNoise(p * 9.1) * 0.08; }
fn decalFace(f: Frag, e: Env) -> Surf {
  var o: Surf; let m = f.uv * f.scale + f.seed * 57.0; let edge = min(min(f.uv.x, 1.0 - f.uv.x) * f.scale.x, min(f.uv.y, 1.0 - f.uv.y) * f.scale.y);
  o.normal = f.N; o.rough = 0.85; o.f0 = vec3f(0.04); o.ao = 1.0; o.albedo = vec3f(0.03); var a = 0.0;
  let up = f.uv.y; let n = dFbm(m * 6.0);
  switch (f.id) {
    case ${is('leak')}, ${is('rust')}: { let s = dFbm(vec2f(m.x * 14.0, m.y * 0.7)); a = smoothstep(0.35, 0.75, s + up * 0.35 - 0.1) * smoothstep(0.0, 0.7, up) * smoothstep(0.0, 0.12, min(f.uv.x, 1.0 - f.uv.x) * f.scale.x) * 0.7; if (f.id == ${is('rust')}) { o.albedo = vec3f(0.16, 0.055, 0.02); } }
    case ${is('line')}, ${is('crossing')}, ${is('arrow')}, ${is('stop')}: { a = smoothstep(0.0, 0.01, edge) * smoothstep(0.35, 0.5, dFbm(m * 9.0) + 0.12); if (f.id == ${is('crossing')}) { a *= step(0.5, fract(f.uv.x * f.scale.x / 0.9)); } o.albedo = f.tint * 0.6; }
    case ${is('poster')}, ${is('flyers')}, ${is('stickers')}: { a = smoothstep(0.0, 0.004, edge); o.albedo = f.tint * (0.3 + 0.4 * n); }
    case ${is('moss')}: { a = smoothstep(0.45, 0.6, n) * smoothstep(0.0, 0.2, edge); o.albedo = vec3f(0.05, 0.08, 0.02); }
    case ${is('puddle')}: { a = smoothstep(0.0, 0.08, edge * 0.8 - n * 0.25 + 0.02) * e.wet; o.albedo = vec3f(0.01); o.rough = 0.04; o.f0 = vec3f(0.02); }
    default: { a = smoothstep(0.0, 0.3, edge) * smoothstep(0.3, 0.7, n) * 0.6; }
  }
  o.rough = mix(o.rough, 0.3, e.wet * step(0.5, f.N.y)); o.soft = clamp(a * f.glow, 0.0, 1.0);
  return o;
}
`,
  [commonWgsl],
);
