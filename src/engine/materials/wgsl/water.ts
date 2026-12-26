import { wgsl } from 'three/tsl';
import { commonWgsl } from './common';

/** Standing water on the ground, shared by surfaces and decals. */
export const waterWgsl = wgsl(
  /* wgsl */ `
/** Rings of falling drops: slope of the water surface. */
fn rainRings(p: vec2f, time: f32, rain: f32) -> vec2f {
  var s = vec2f(0);
  for (var k = 0; k < 3; k++) {
    let fk = f32(k); let q = p * (3.1 + fk * 1.3) + fk * 17.3; let i = floor(q); let h = cHash2(i + fk * 7.0);
    let clock = time * (1.5 + h.x * 0.6) + h.y; let age = fract(clock); let on = step(cHash(i + floor(clock) * 1.7), rain * 0.85 + 0.05);
    let c = 0.5 + (cHash2(i + floor(clock) * 3.1) - 0.5) * 0.5; let v = fract(q) - c; let d = length(v); let x = (d - age * 0.42) * 46.0;
    s += on * v / max(d, 1e-3) * cos(x) * exp(-x * x * 0.03) * (1.0 - age) * (1.0 - age) * smoothstep(0.5, 0.38, d);
  }
  return s;
}

/** Shiver of a puddle at \`p\`, metres along the ground: slope of its surface, calm in the distance. */
fn puddleShiver(p: vec2f, dist: f32, time: f32, rain: f32) -> vec2f {
  return 0.004 * vec2f(sin(p.x * 9.0 + time * 1.9 + p.y * 4.0), cos(p.y * 8.0 - time * 1.6 + p.x * 5.0)) * (0.3 + rain) * smoothstep(55.0, 20.0, dist);
}

/** The same with the rings of falling drops. */
fn puddleSlope(p: vec2f, dist: f32, time: f32, rain: f32) -> vec2f {
  var s = puddleShiver(p, dist, time, rain);
  if (rain > 0.02 && dist < 20.0) { s += rainRings(p, time, rain) * 0.09 * smoothstep(20.0, 7.0, dist); }
  return s;
}

/** Colours of an oil film from its thickness and the viewing angle. */
fn oilFilm(t: f32, nv: f32) -> vec3f { return 0.5 + 0.5 * cos(6.2831853 * (t * 2.6 * mix(0.55, 1.0, nv) + vec3f(0.0, 0.33, 0.67))); }
`,
  [commonWgsl],
);
