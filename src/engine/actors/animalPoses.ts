/** Stride length per unit of body scale at `v` = speed / scale. */
export const pawStrideOf = (v: number): number => Math.min(0.16 + 0.34 * v, 0.3 + 0.2 * v);

export const PAW_BONES = 16;
/** Rest joints for a cat at scale 1; the dog wears the same skeleton larger. */
export const PAW = {
  hips: 0,
  chest: 1,
  head: 2,
  foreL: 3,
  wristL: 4,
  foreR: 5,
  wristR: 6,
  thighL: 7,
  hockL: 8,
  thighR: 9,
  hockR: 10,
  tail1: 11,
  tail2: 12,
  tail3: 13,
  earL: 14,
  earR: 15,
} as const;

/**
 * Channels, vec4 each:
 * 0 x y z yaw · 1 gait phase, speed, turn rate, seed · 2 look yaw, look pitch, scale, presence
 * 3 sit, lie, stretch, shake · 4 wag, airborne, climb rate, crouch
 */
export const PAW_POSE = /* wgsl */ `
fn nsBeast(m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f, m4: vec4f, time: f32) -> f32 {
  let ph = m1.x;
  let size = m2.z * m2.w;
  let v = m1.y / max(m2.z, 0.01);
  let seed = m1.w;
  let t = time + seed * 83.0;
  nsRoot = nsRy(m0.w) * mat3x3f(size, 0.0, 0.0, 0.0, size, 0.0, 0.0, 0.0, size);
  nsAt = m0.xyz;

  let sit = m3.x;
  let lie = m3.y;
  let reach = m3.z;
  let shake = m3.w;
  let wag = m4.x;
  let air = m4.y;
  let crouch = m4.w;
  let walk = smoothstep(0.02, 0.35, v) * (1.0 - air);
  let run = smoothstep(1.6, 3.0, v);
  let trot = smoothstep(0.7, 1.3, v);
  let breath = sin(t * mix(2.4, 1.1, lie));
  let bend = clamp(m1.z * 0.16, -0.45, 0.45);
  let stride = min(0.16 + 0.34 * v, 0.3 + 0.2 * v);
  let stance = mix(mix(0.62, 0.5, trot), 0.36, run);

  // The spine: hips lead, chest follows; at a run it coils and springs.
  let twice = cos(2.0 * NS_TAU * (ph - 0.05));
  let coil = run * cos(NS_TAU * (ph - 0.1));
  let roll = 0.05 * cos(NS_TAU * ph) * walk * (1.0 - trot);
  let ring = 0.55 * shake;
  var hip = vec3f(0.0, 0.225 + 0.008 * twice * walk * (1.0 + trot) + 0.02 * coil, -0.09);
  hip = mix(hip, vec3f(0.0, 0.082, -0.075), sit);
  hip = mix(hip, vec3f(0.0, 0.066, -0.08), lie);
  hip.y += 0.02 * reach - 0.05 * crouch;
  let up = 0.86 * sit - 0.32 * reach + 0.18 * coil + clamp(m4.z * 0.22, -0.7, 0.7) * air + 0.004 * breath;
  let curl = 0.75 * lie * sign(seed - 0.5);
  let hipR = nsRy(-bend * 0.6 - curl * 0.6) * nsRz(roll + ring * sin(t * 34.0 - 1.4)) * nsRx(-up);
  let chest = hip + hipR * vec3f(0.0, 0.0, 0.10);
  let chestR = nsRy(bend * 0.6 + curl * 0.6) * nsRz(-roll + ring * sin(t * 34.0)) * nsRx(-0.55 * sit + 0.42 * reach + 0.16 * coil + 0.1 * crouch - clamp(m4.z * 0.2, -0.6, 0.6) * air);
  let fat = 1.0 + 0.022 * breath + 0.1 * lie;
  nsPut(0, hipR * mat3x3f(fat, 0.0, 0.0, 0.0, fat, 0.0, 0.0, 0.0, 1.0), hip, vec3f(0.0, 0.225, -0.09));
  nsPut(1, chestR * mat3x3f(fat, 0.0, 0.0, 0.0, fat, 0.0, 0.0, 0.0, 1.0), chest, vec3f(0.0, 0.225, 0.01));

  let calm = (1.0 - walk) * (1.0 - lie);
  let glance = 0.4 * nsNoise(t * 0.37) * calm;
  let headR = nsRy(m2.x + glance + curl * 1.1 + 0.4 * bend) * nsRz(0.10 * nsNoise(t * 0.53 + 2.0) * calm + 0.8 * ring * sin(t * 34.0 + 1.4) + 0.3 * lie * sign(seed - 0.5))
    * nsRx(m2.y + 0.04 * twice * walk + 0.28 * lie + 0.1 * crouch);
  let neck = chest + chestR * vec3f(0.0, 0.055 - 0.035 * lie, 0.135) + vec3f(0.0, 0.012 * twice * walk, 0.0);
  nsPut(2, headR, neck, vec3f(0.0, 0.28, 0.145));

  // Legs: a four-beat walk that closes into a diagonal trot, then a bound.
  let tuck = 1.0 - 0.45 * lie;
  for (var i = 0; i < 4; i++) {
    let left = (i & 1) == 0;
    let front = i < 2;
    let side = select(-1.0, 1.0, left);
    var off = select(0.0, 0.5, !left);
    if (front) { off += mix(0.25, 0.5, trot); }
    off = mix(off, select(0.0, 0.42, front) + select(0.0, 0.1, left), run);
    let g = nsPaw(ph + off, stride, stance, 0.035 + 0.045 * trot);
    let low = 0.014;
    var joint = select(hip + hipR * vec3f(side * 0.045, -0.012, -0.045), chest + chestR * vec3f(side * 0.045, -0.022, 0.095), front);
    let ground = select(-0.15, 0.115, front);
    var paw = vec3f(side * mix(0.05, 0.036, trot), low + g.y * walk, ground + g.x * walk);
    if (front) {
      paw = mix(paw, vec3f(side * 0.036, low, joint.z + 0.012), sit);
      paw = mix(paw, vec3f(side * 0.045, low, 0.30), reach);
      paw = mix(paw, vec3f(side * 0.04, 0.028, joint.z + 0.05), lie);
      paw = mix(paw, joint + chestR * vec3f(0.0, -0.12, 0.13), air);
    } else {
      paw = mix(paw, vec3f(side * 0.07, low, hip.z + 0.09), sit);
      paw = mix(paw, vec3f(side * 0.06, 0.028, hip.z + 0.07), lie);
      paw = mix(paw, joint + hipR * vec3f(0.0, -0.13, -0.13), air);
    }
    let pole = vec3f(0.0, 0.0, select(1.0, -1.0, front));
    let l = nsReach(joint, paw, pole, select(0.115, 0.105, front), select(0.108, 0.10, front));
    let b = 3 + i * 2;
    let rest = vec3f(side * 0.045, select(0.213, 0.203, front), select(-0.135, 0.105, front));
    let slim = mat3x3f(tuck, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, tuck);
    nsPut(b, l.upper * slim, joint, rest);
    nsPut(b + 1, l.lower * slim, l.knee, vec3f(rest.x, rest.y - select(0.115, 0.105, front), rest.z));
  }

  // Tail: three links, each later than the one before.
  let beat = t * mix(1.3, 17.0, wag);
  let wide = mix(0.35, 0.65, wag) * (1.0 - 0.85 * lie) + 0.1 * walk;
  let lift1 = mix(0.35 + 0.35 * walk, -0.72, sit) + 0.9 * reach + 0.5 * wag - 0.35 * run;
  let side = sign(seed - 0.5);
  let wrapT = max(sit * (1.0 - wag), lie);
  let t1 = nsRy(-0.6 * wide * sin(beat) * (1.0 - wrapT) + side * wrapT * 0.7 + bend) * nsRx(mix(lift1, -0.05, wrapT));
  let t2 = t1 * nsRy(-wide * sin(beat - 0.7) * (1.0 - wrapT) + side * wrapT * 1.1) * nsRx(mix(0.35 + 0.2 * nsNoise(t * 0.6), 0.0, wrapT));
  let t3 = t2 * nsRy(-wide * sin(beat - 1.5) * (1.0 - wrapT) + side * wrapT * (1.0 + 0.25 * sin(t * 1.7))) * nsRx(mix(-0.75 + 0.3 * nsNoise(t * 0.8 + 3.0), 0.15 * max(sin(t * 0.9), 0.0), wrapT));
  let tail = hip + hipR * vec3f(0.0, 0.022, -0.10);
  let p2 = tail + t1 * vec3f(0.0, 0.0, -0.095);
  let p3 = p2 + t2 * vec3f(0.0, 0.0, -0.095);
  nsPut(11, t1, tail, vec3f(0.0, 0.247, -0.19));
  nsPut(12, t2, p2, vec3f(0.0, 0.247, -0.285));
  nsPut(13, t3, p3, vec3f(0.0, 0.247, -0.38));

  // Ears swivel now and then, and fold back at speed.
  for (var i = 0; i < 2; i++) {
    let s = select(-1.0, 1.0, i == 0);
    let flick = smoothstep(0.93, 0.99, sin(t * 0.7 + s * 2.0 + seed * 9.0)) * sin(t * 30.0) * 0.35;
    let at = vec3f(s * 0.034, 0.052, 0.018);
    nsPut(14 + i, headR * nsRy(s * 0.25 * nsNoise(t * 0.45 + s)) * nsRx(-0.7 * run - 0.4 * crouch) * nsRz(flick), neck + headR * at, vec3f(0.0, 0.28, 0.145) + at);
  }
  return 1.0;
}

fn nsPaw(phase: f32, stride: f32, stance: f32, lift: f32) -> vec2f {
  let p = fract(phase);
  let half = 0.5 * stance * stride;
  if (p < stance) { return vec2f(mix(half, -half, p / stance), 0.0); }
  let u = (p - stance) / (1.0 - stance);
  let e = u * u * (3.0 - 2.0 * u);
  return vec2f(mix(-half, half, e), lift * sin(3.14159 * sqrt(u)));
}
`;

export const BIRD_BONES = 7;
export const BIRD = { body: 0, head: 1, innerL: 2, outerL: 3, innerR: 4, outerR: 5, legs: 6 } as const;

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
