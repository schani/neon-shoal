import { wgsl } from 'three/tsl';

/** Skin, cloth and hair under one light, be it the sun or a lamp. */
export const bodyWgsl = wgsl(/* wgsl */ `
/** The cosine, fading into the shade over w on both sides of the edge and left alone everywhere else. */
fn bodyEdge(nl: f32, w: vec3f) -> vec3f {
  let t = clamp(vec3f(nl) + w, vec3f(0), 2.0 * w);
  return select(t * t / (4.0 * w), vec3f(nl), vec3f(nl) >= w);
}
/** Red travels furthest under the skin, a centimetre on a face, so the edge of the light warms; cloth blurs it by its down. */
fn bodyReach(flesh: vec3f, soft: f32) -> vec3f { return max(flesh * vec3f(0.11, 0.09, 0.08), vec3f(soft * 0.5 + 0.01)); }
/** How woolly a surface is; what is softer still is no wool but thin enough for light to pass. */
fn bodyDown(soft: f32) -> f32 { return max(soft - 0.1, 0.0) * (1.0 - smoothstep(0.55, 0.7, soft)); }

fn bodyBell(width: f32, x: f32) -> f32 { return exp(-0.5 * x * x / (width * width)) / (2.5066 * width); }
/**
 * What a strand sends on, cosine included: off its scales; out again after a bounce inside, in its own colour and further down;
 * and straight through, for \`thin\` hair (after Marschner; Karis' fit). t: along the strand; clean: how much the scales reflect.
 */
fn bodyHair(l: vec3f, v: vec3f, t: vec3f, tint: vec3f, clean: f32, thin: f32) -> vec3f {
  let sl = clamp(dot(t, l), -1.0, 1.0); let sv = clamp(dot(t, v), -1.0, 1.0); let sum = sl + sv;
  let across = max(cos(0.5 * abs(asin(sv) - asin(sl))), 0.1); let lp = l - sl * t; let vp = v - sv * t;
  let turn = dot(lp, vp) * inverseSqrt(dot(lp, lp) * dot(vp, vp) + 1e-4); let half = sqrt(clamp(0.5 + 0.5 * turn, 0.0, 1.0));
  let fresnel = 0.046 + 0.954 * pow(1.0 - sqrt(clamp(0.5 + 0.5 * dot(v, l), 0.0, 1.0)), 5.0);
  let first = bodyBell(max(0.3 * half, 0.17), sum + 0.14 * half * sqrt(1.0 - sv * sv)) * 0.5 * half * fresnel;
  let second = bodyBell(0.5, sum - 0.14) * exp(17.0 * turn - 16.78) * 0.06; let third = bodyBell(0.25, sum - 0.035) * exp(-3.65 * turn - 3.98) * thin;
  // Even off its scales light comes back warmer: most of it has been inside a strand beside.
  let own = mix(vec3f(1), tint / max(max(tint.r, tint.g), 1e-3), 0.4);
  let o = (own * first + pow(tint, vec3f(0.8 / across)) * second) * clean + pow(tint, vec3f(0.4 / across)) * third;
  // Strands shade each other: no lock outshines the skin beside it.
  return o / (1.0 + o / (0.03 + 0.25 * tint + 0.12 * thin));
}
`);
