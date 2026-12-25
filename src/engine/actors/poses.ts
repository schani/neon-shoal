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

fn nsNoise(t: f32) -> f32 { return sin(t) * 0.5 + sin(t * 1.73 + 1.3) * 0.32 + sin(t * 2.91 + 4.1) * 0.18; }
`;
