export const BIRD_BONES = 7;

/**
 * Channels, vec4 each:
 * 0 x y z yaw · 1 wing phase, flap strength, folded, seed · 2 pitch, bank, scale, peck
 */
export const BIRD_POSE = /* wgsl */ `
fn nsBird(m0: vec4f, m1: vec4f, m2: vec4f, time: f32) -> f32 {
  let ph = m1.x * NS_TAU;
  let flap = m1.y;
  let fold = m1.z;
  let t = time + m1.w * 71.0;
  let size = m2.z;
  nsRoot = nsRy(m0.w) * mat3x3f(size, 0.0, 0.0, 0.0, size, 0.0, 0.0, 0.0, size);
  nsAt = m0.xyz + vec3f(0.0, size * (0.115 * fold - 0.022 * flap * sin(ph) * (1.0 - fold)), 0.0);
  let bodyR = nsRz(-m2.y) * nsRx(-m2.x - 0.3 * fold + 0.5 * m2.w * fold);
  nsPut(0, bodyR, vec3f(0.0), vec3f(0.0));

  // The head holds still while the body moves under it.
  let look = 0.9 * fold * (1.0 - m2.w) * round(1.4 * nsNoise(t * 0.7));
  let dab = m2.w * (0.75 + 0.25 * sin(t * 13.0));
  let headR = nsRy(look) * nsRx(-m2.x * 0.3 + 0.9 * dab * fold);
  let neck = bodyR * vec3f(0.0, 0.022, 0.085) + vec3f(0.0, 0.03 * fold * (1.0 - m2.w), -0.012 * fold);
  nsPut(1, headR, neck, vec3f(0.0, 0.022, 0.085));

  for (var i = 0; i < 2; i++) {
    let s = select(-1.0, 1.0, i == 0);
    // Up-stroke folds at the wrist, down-stroke reaches out.
    let up = sin(ph) * flap;
    let late = sin(ph - 0.9) * flap;
    let raise = mix(0.1 + 0.62 * up, 0.0, fold);
    let wrist = mix(-0.12 + 0.55 * late, 0.0, fold);
    let sweep = mix(0.12 + 0.18 * max(cos(ph), 0.0) * flap, 1.36, fold);
    let r1 = bodyR * nsRz(s * mix(raise, -0.35, fold)) * nsRy(s * sweep * mix(0.5, 1.0, fold));
    let r2 = r1 * nsRz(s * wrist) * nsRy(s * mix(0.25 + 0.35 * max(cos(ph), 0.0) * flap, 0.14, fold));
    let root = bodyR * vec3f(s * 0.03, 0.022, 0.035);
    let slim = mix(1.0, 0.62, fold);
    let q = mat3x3f(slim, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, slim);
    nsPut(2 + i * 2, r1 * q, root, vec3f(s * 0.03, 0.022, 0.035));
    nsPut(3 + i * 2, r2 * q, root + r1 * q * vec3f(s * 0.15, 0.0, 0.0), vec3f(s * 0.18, 0.022, 0.035));
  }
  nsPut(6, nsRx(mix(1.35, 0.0, fold)) * mat3x3f(1.0, 0.0, 0.0, 0.0, mix(0.4, 1.0, fold), 0.0, 0.0, 0.0, 1.0), bodyR * vec3f(0.0, -0.03, -0.01), vec3f(0.0, -0.03, -0.01));
  return 1.0;
}
`;
