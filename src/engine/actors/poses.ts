/** Shared WGSL: rotations, bone output and two-bone inverse kinematics. Bones land in `nsBone`, three rows each. */
export const POSE_LIB = /* wgsl */ `
const NS_TAU = 6.2831853;
var<private> nsBone: array<vec4f, 48>;
var<private> nsRoot: mat3x3f;
var<private> nsAt: vec3f;

fn nsRx(a: f32) -> mat3x3f { let c = cos(a); let s = sin(a); return mat3x3f(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
fn nsRy(a: f32) -> mat3x3f { let c = cos(a); let s = sin(a); return mat3x3f(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
fn nsRz(a: f32) -> mat3x3f { let c = cos(a); let s = sin(a); return mat3x3f(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }

/** Bone i turns by r about its rest joint j, which moves to p. */
fn nsPut(i: i32, r: mat3x3f, p: vec3f, j: vec3f) {
  let m = nsRoot * r;
  let t = nsAt + nsRoot * p - m * j;
  nsBone[i * 3] = vec4f(m[0].x, m[1].x, m[2].x, t.x);
  nsBone[i * 3 + 1] = vec4f(m[0].y, m[1].y, m[2].y, t.y);
  nsBone[i * 3 + 2] = vec4f(m[0].z, m[1].z, m[2].z, t.z);
}

struct NsLimb { upper: mat3x3f, lower: mat3x3f, knee: vec3f, foot: vec3f };

/** Hip a, wanted ankle c, joint bends towards pole. Both segments hang along -y at rest. */
fn nsReach(a: vec3f, c: vec3f, pole: vec3f, l1: f32, l2: f32) -> NsLimb {
  var d = c - a;
  let far = l1 + l2 - 0.002;
  let len = clamp(length(d), abs(l1 - l2) + 0.02, far);
  d = d / max(length(d), 1e-4);
  let k = clamp((l1 * l1 + len * len - l2 * l2) / (2.0 * len), -l1, l1);
  let h = sqrt(max(l1 * l1 - k * k, 0.0));
  let n = normalize(pole - d * dot(pole, d) + vec3f(0.0, 0.0, 1e-4));
  var o: NsLimb;
  o.foot = a + d * len;
  o.knee = a + d * k + n * h;
  let u = normalize(a - o.knee);
  let v = normalize(o.knee - o.foot);
  let x = normalize(cross(-d, n));
  o.upper = mat3x3f(x, u, cross(x, u));
  o.lower = mat3x3f(x, v, cross(x, v));
  return o;
}

/**
 * One foot over a gait cycle: (z, y, pitch) relative to a point under the hip.
 * On the ground it slides back exactly as fast as the body moves on, so it never skates.
 */
fn nsStep(phase: f32, stride: f32, stance: f32, lift: f32, toe: f32, ankle: f32) -> vec3f {
  let p = fract(phase);
  let half = 0.5 * stance * stride;
  if (p < stance) {
    let u = p / stance;
    let strike = -0.32 * (1.0 - smoothstep(0.0, 0.16, u));
    let off = 0.85 * pow(smoothstep(0.55, 1.0, u), 1.5);
    let a = strike + off;
    let z = mix(half, -half, u);
    return vec3f(z + toe * (1.0 - cos(off)) + ankle * sin(off), ankle * cos(off) + toe * sin(off) - 0.05 * strike, a);
  }
  let u = (p - stance) / (1.0 - stance);
  let m = -stride * (1.0 - stance);
  let back = -half + toe * (1.0 - cos(0.85)) + ankle * sin(0.85);
  let u2 = u * u;
  let u3 = u2 * u;
  let z = (2.0 * u3 - 3.0 * u2 + 1.0) * back + (u3 - 2.0 * u2 + u) * m * 0.4 + (3.0 * u2 - 2.0 * u3) * half + (u3 - u2) * m;
  let y0 = ankle * cos(0.85) + toe * sin(0.85);
  let y = mix(y0, ankle + 0.016, smoothstep(0.0, 1.0, u)) + lift * sin(3.14159 * sqrt(u)) * (1.0 - 0.4 * u);
  return vec3f(z, y, mix(0.85, -0.32, smoothstep(0.0, 0.75, u)));
}

fn nsNoise(t: f32) -> f32 { return sin(t) * 0.5 + sin(t * 1.73 + 1.3) * 0.32 + sin(t * 2.91 + 4.1) * 0.18; }
`;

/** Stride length in metres at a speed, for a person of scale 1. The CPU advances the gait phase by speed / stride. */
export const strideOf = (speed: number): number => Math.min(0.35 + 0.5 * speed, 0.6 + 0.25 * speed);

export const HUMAN_BONES = 16;
/** Joints of the rest pose in metres; meshes are modelled around these. +z forward, +x the person's left. */
export const HUMAN = {
  hips: 0,
  chest: 1,
  head: 2,
  armL: 3,
  foreL: 4,
  armR: 5,
  foreR: 6,
  thighL: 7,
  shinL: 8,
  footL: 9,
  thighR: 10,
  shinR: 11,
  footR: 12,
  hemL: 13,
  hemR: 14,
  prop: 15,
} as const;

/**
 * Channels, vec4 each:
 * 0 x y z yaw · 1 gait phase, speed, turn rate, seed · 2 look yaw, look pitch, scale, head scale
 * 3 sit, rail lean, talk, eat · 4 wave, slump, umbrella, phone · 5 carry, dangle legs, stoop, presence
 */
export const HUMAN_POSE = /* wgsl */ `
fn nsHuman(m0: vec4f, m1: vec4f, m2: vec4f, m3: vec4f, m4: vec4f, m5: vec4f, time: f32) -> f32 {
  let ph = m1.x;
  let v = m1.y;
  let seed = m1.w;
  let t = time + seed * 97.0;
  let grow = m5.w;
  let size = m2.z * grow;
  nsRoot = nsRy(m0.w) * mat3x3f(size * (2.0 - grow), 0.0, 0.0, 0.0, size, 0.0, 0.0, 0.0, size * (2.0 - grow));
  nsAt = m0.xyz;

  let walk = smoothstep(0.03, 0.45, v);
  let run = smoothstep(1.7, 2.6, v);
  let still = 1.0 - walk;
  let stance = mix(0.6, 0.4, run);
  let stride = min(0.35 + 0.5 * v, 0.6 + 0.25 * v);
  let sit = max(m3.x, m5.y);
  let dangle = m5.y;
  let stoop = m5.z;
  let slump = m4.y;
  let upright = 1.0 - sit;

  // Weight shifts from leg to leg while standing; hips sway and drop over the standing leg while walking.
  let shift = clamp(sin(t * 0.41 + 2.0 * sin(t * 0.17)) * 1.6, -1.0, 1.0) * still * upright;
  let mid = cos(NS_TAU * (ph - 0.3));
  let twice = cos(2.0 * NS_TAU * (ph - 0.29));
  let breath = sin(t * 1.7);
  var hip = vec3f(0.03 * mid * walk + 0.045 * shift, 0.785, 0.0);
  hip.y += walk * (-0.034 + 0.017 * twice - 0.03 * run) - 0.012 * abs(shift) - 0.02 * stoop - 0.03 * m3.y;
  hip.y = mix(hip.y, mix(0.56, 0.12, dangle), sit);
  hip.z = mix(0.0, -0.02, sit) - 0.05 * m3.y;
  let hipR = nsRy(-0.16 * cos(NS_TAU * ph) * walk) * nsRz(0.075 * mid * walk + 0.05 * shift) * nsRx(-0.1 * sit);

  let lean = 0.03 + 0.05 * walk + 0.16 * run + 0.42 * m3.y + 0.32 * stoop + 0.16 * slump + 0.1 * m4.w - 0.06 * m5.x + 0.12 * m3.w;
  let bank = clamp(m1.z * v * 0.06, -0.2, 0.2);
  let chestR = nsRy(0.15 * cos(NS_TAU * (ph - 0.04)) * walk + 0.05 * shift + 0.12 * m3.z * nsNoise(t * 0.9))
    * nsRz(-0.035 * mid * walk - 0.06 * shift - bank) * nsRx(lean + 0.012 * breath);
  let chest = hip + hipR * vec3f(0.0, 0.10, 0.0);
  let puff = 1.0 + 0.012 * breath;

  let nod = 0.035 * cos(2.0 * NS_TAU * (ph - 0.42)) * walk + 0.09 * m3.z * nsNoise(t * 2.1 + 7.0);
  let glance = still * 0.35 * nsNoise(t * 0.31 + 3.0) * (1.0 - m4.w);
  let headR = nsRy(m2.x + glance) * nsRz(0.06 * nsNoise(t * 0.5) * still + 0.12 * m4.x)
    * nsRx(m2.y + nod + 0.5 * slump + 0.38 * m4.w + 0.12 * stoop + 0.1 * m3.w + 0.02 * breath);
  let neck = chest + chestR * vec3f(0.0, 0.42, 0.01);
  let hs = m2.w;

  nsPut(0, hipR, hip, vec3f(0.0, 0.785, 0.0));
  nsPut(1, chestR * mat3x3f(puff, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, puff), chest, vec3f(0.0, 0.885, 0.0));
  nsPut(2, headR * mat3x3f(hs, 0.0, 0.0, 0.0, hs, 0.0, 0.0, 0.0, hs), neck, vec3f(0.0, 1.305, 0.01));

  // Legs.
  let ankle = 0.085;
  let lift = 0.07 + 0.09 * run;
  for (var i = 0; i < 2; i++) {
    let side = select(-1.0, 1.0, i == 0);
    let p = ph + select(0.5, 0.0, i == 0);
    let g = nsStep(p, stride, stance, lift, 0.12, ankle);
    let hj = hip + hipR * vec3f(side * 0.088, -0.01, 0.0);
    let rest = vec3f(side * 0.115, ankle, -0.03 * side * sign(seed - 0.5));
    var foot = mix(rest, vec3f(side * mix(0.075, 0.05, run), g.y, g.x), walk);
    var pitch = g.z * walk;
    let swing = 0.32 * sin(t * 1.3 + side * 1.1);
    foot = mix(foot, vec3f(side * 0.11, ankle, 0.40 + 0.04 * side * sin(seed * 40.0)), sit);
    foot = mix(foot, vec3f(side * 0.10, hip.y - 0.44, 0.36 + 0.14 * swing), dangle);
    pitch = mix(pitch, 0.5 + 0.2 * swing, dangle);
    let toeOut = side * (0.22 * still + 0.05);
    let l = nsReach(hj, foot, nsRy(toeOut) * vec3f(0.0, 0.0, 1.0), 0.36, 0.33);
    let b = 7 + i * 3;
    nsPut(b, l.upper, hj, vec3f(side * 0.088, 0.775, 0.0));
    nsPut(b + 1, l.lower, l.knee, vec3f(side * 0.088, 0.415, 0.0));
    nsPut(b + 2, nsRy(toeOut) * nsRx(pitch), l.foot, vec3f(side * 0.088, 0.085, 0.0));

    // Coat hem: follows the thigh, trails it, and flutters.
    let th = atan2(l.knee.z - hj.z, max(hj.y - l.knee.y, 0.02));
    let flap = 0.05 * sin(t * 3.1 + side) * (0.3 + v) - 0.10 * v * (1.0 - 0.4 * twice);
    nsPut(13 + i, hipR * nsRz(side * (0.03 + 0.02 * v)) * nsRx(-(th * 0.72 + flap * upright)), hip, vec3f(0.0, 0.785, 0.0));
  }

  // Arms: (forward, outward, inward twist, elbow), layered from locomotion up to gestures.
  let swingL = cos(NS_TAU * (ph + 0.5));
  let lagL = cos(NS_TAU * (ph + 0.42));
  let amp = mix(0.38, 0.75, run) * walk;
  var al = vec4f(0.03 + amp * swingL, 0.12 + 0.02 * breath, 0.25, 0.22 + 0.2 * walk * (0.5 + 0.5 * lagL) + 1.1 * run);
  var ar = vec4f(0.03 - amp * swingL, 0.12 + 0.02 * breath, 0.25, 0.22 + 0.2 * walk * (0.5 - 0.5 * lagL) + 1.1 * run);
  al = mix(al, vec4f(0.62, 0.10, 0.35, 0.75), sit);
  ar = mix(ar, vec4f(0.62, 0.10, 0.35, 0.75), sit);
  al = mix(al, vec4f(-0.05, 0.05, 0.1, 0.1), slump);
  ar = mix(ar, vec4f(-0.05, 0.05, 0.1, 0.1), slump);
  al = mix(al, vec4f(1.15, 0.22, 0.75, 0.75), m3.y);
  ar = mix(ar, vec4f(1.15, 0.22, 0.75, 0.75), m3.y);
  let gest = 0.5 + 0.5 * sin(t * 0.7);
  al = mix(al, vec4f(0.45 + 0.35 * nsNoise(t * 2.3), 0.2, 0.15 + 0.3 * nsNoise(t * 1.7), 1.45 + 0.45 * nsNoise(t * 2.9 + 2.0)), m3.z * smoothstep(0.25, 0.6, gest));
  ar = mix(ar, vec4f(0.45 + 0.35 * nsNoise(t * 2.1 + 9.0), 0.2, 0.15 + 0.3 * nsNoise(t * 1.9 + 5.0), 1.45 + 0.45 * nsNoise(t * 2.6 + 4.0)), m3.z * smoothstep(0.75, 0.4, gest));
  let bite = smoothstep(-0.2, 0.7, sin(t * 2.0)) * smoothstep(-0.9, -0.2, sin(t * 0.33));
  al = mix(al, vec4f(0.6, 0.08, 0.55, 1.5), m3.w);
  ar = mix(ar, vec4f(0.62 + 0.55 * bite, 0.12 + 0.1 * bite, 0.75, 1.55 + 0.65 * bite), m3.w);
  al = mix(al, vec4f(0.72, 0.06, 0.5, 1.6), m4.w);
  ar = mix(ar, vec4f(0.7, 0.30, 0.05, 1.85), m4.z);
  al = mix(al, vec4f(0.45, 0.1, 0.12, 1.2), m5.x);
  ar = mix(ar, vec4f(0.45, 0.1, 0.12, 1.2), m5.x);
  let hi = 0.32 * sin(t * 8.5);
  ar = mix(ar, vec4f(2.55, 0.35 + hi, -0.2, 0.55), m4.x * (1.0 - m5.x));

  var hand = vec3f(0.0);
  for (var i = 0; i < 2; i++) {
    let side = select(-1.0, 1.0, i == 0);
    let a = select(ar, al, i == 0);
    let sh = chest + chestR * vec3f(side * 0.205, 0.335 + 0.006 * breath, 0.0);
    let up = chestR * nsRx(-a.x) * nsRz(side * a.y) * nsRy(-side * a.z);
    let el = sh + up * vec3f(0.0, -0.245, 0.0);
    let lo = up * nsRx(-a.w);
    nsPut(3 + i * 2, up, sh, vec3f(side * 0.205, 1.22, 0.0));
    nsPut(4 + i * 2, lo, el, vec3f(side * 0.205, 0.975, 0.0));
    hand = el + lo * vec3f(0.0, -0.27, 0.0);
  }

  // Whatever is held: umbrella and cane stay plumb and lag behind, a box rides on the chest.
  let sway = nsRz(0.05 * sin(t * 1.1) - bank * 1.5 + 0.03 * mid * walk) * nsRx(0.10 * walk + 0.03 * nsNoise(t * 1.4) + 0.12 * v * 0.5);
  var propR = sway;
  var propP = hand;
  if (m5.x > 0.5) {
    propR = chestR;
    propP = chest + chestR * vec3f(0.0, 0.12, 0.33);
  } else if (m5.z > 0.5) {
    propR = nsRx(-0.35 * swingL * walk);
  }
  nsPut(15, propR, propP, vec3f(0.0));
  return 1.0;
}
`;
