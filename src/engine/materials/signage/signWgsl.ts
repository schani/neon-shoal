import { wgsl } from 'three/tsl';
import { commonWgsl } from '../wgsl/common';

/** Signs and bare tubes. Emission 1 is a white lit sign face at glow 0.42: 560 nits. */
export const signWgsl = wgsl(
  /* wgsl */ `
/** Steady for most seeds; the top of the range blinks, stutters or dies for a moment. */
fn signBeat(seed: f32, time: f32) -> f32 {
  let h = cH1(seed * 7.3);
  if (seed > 0.95) { return 0.15 + 0.85 * step(0.45, cH1(floor(time * 14.0) + h * 91.0)) * step(0.3, cH1(floor(time * 0.8) + h * 17.0)); }
  if (seed > 0.9) { return 0.12 + 0.88 * smoothstep(0.45, 0.5, abs(fract(time * (0.12 + 0.15 * h) + h) - 0.5) * 2.0); }
  return (0.75 + 0.35 * h) * (1.0 - 0.65 * step(0.985, cH1(floor(time * 11.0) + h * 53.0)) * step(0.85, h));
}

fn signFace(f: Frag, e: Env, art: texture_2d_array<f32>, artS: sampler, relief: texture_2d_array<f32>, reliefS: sampler) -> Surf {
  let layer = i32(floor(f.uv.x * 0.5)); let at = vec2f(f.uv.x - f32(layer) * 2.0, f.uv.y); var uv = at;
  let close = smoothstep(18.0, 9.0, f.dist); let nv = max(dot(f.V, f.N), 0.0);
  if (close > 0.0 && nv > 0.02) {
    // Letters and tubes stand off the board: walk along the view ray until it meets one of them.
    let slide = -vec2f(dot(f.V, f.T), dot(f.V, f.B)) / max(nv, 0.28) * 0.045 * close / max(f.scale, vec2f(1e-3));
    let lod = max(log2(max(length(f.dx), length(f.dy)) * 1024.0), 0.0);
    var gap0 = 1.0 - textureSampleLevel(relief, reliefS, at, layer, lod).z;
    for (var i = 1; i <= 12 && gap0 > 0.01; i++) {
      let t = f32(i) / 12.0; let gap = 1.0 - textureSampleLevel(relief, reliefS, at + slide * t, layer, lod).z - t;
      if (gap <= 0.0) { uv = at + slide * (t - (1.0 - gap0 / max(gap0 - gap, 1e-4)) / 12.0); break; }
      gap0 = gap;
    }
  }
  let s = textureSampleGrad(art, artS, uv, layer, f.dx, f.dy); let r = textureSampleGrad(relief, reliefS, uv, layer, f.dx, f.dy);
  let power = f.glow * f.glow * 32.0 * mix(0.6, 1.0, e.night) * signBeat(f.seed, e.time) * step(0.004, f.glow);
  let slope = (r.xy * 2.0 - 1.0) * smoothstep(40.0, 12.0, f.dist) * 1.4;
  var o: Surf;
  o.glow = s.rgb * s.a * s.a * 8.0 * power;
  o.albedo = s.rgb * mix(0.85, 0.6, e.wet * r.w) * (1.0 - 0.3 * f.wear * step(f.glow, 0.004));
  o.normal = normalize(f.N + f.T * slope.x + f.B * slope.y);
  o.metal = 0.0; o.rough = mix(max(r.w, 0.07), 0.12, e.wet * 0.55); o.ao = f.ao * mix(0.75, 1.0, r.z); o.f0 = vec3f(0.045); o.soft = 0.0;
  return o;
}

/** Glass tube or LED strip: the gas burns white in the middle and shows its colour where the glass turns away. */
fn neonTube(f: Frag, e: Env) -> Surf {
  let nv = max(dot(f.N, f.V), 0.0); let power = max(f.glow * f.glow * 32.0, 1.2) * mix(0.6, 1.0, e.night) * signBeat(f.seed, e.time);
  let c = f.tint / max(max(f.tint.r, f.tint.g), max(f.tint.b, 1e-3)); let core = mix(0.45, smoothstep(0.45, 0.95, nv), smoothstep(30.0, 8.0, f.dist));
  var o: Surf;
  o.glow = mix(c * c, mix(c, vec3f(1), 0.7), core) * power * (0.55 + 0.6 * core);
  o.albedo = f.tint * 0.2 + 0.02; o.metal = 0.0; o.normal = f.N; o.rough = 0.1; o.ao = f.ao; o.f0 = vec3f(0.045); o.soft = 0.0;
  return o;
}
`,
  [commonWgsl],
);
