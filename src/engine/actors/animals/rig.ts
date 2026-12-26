/** Bones and the bone each hangs from, as tools/assets/animals/models.mjs numbers them. */
export const Bone = {
  pelvis: 0, loin: 1, chest: 2, neck: 3, head: 4,
  /** Of a leg: left fore, right fore, left hind, right hind; four bones each, from the shoulder or hip down. */
  legs: [5, 9, 13, 17],
  tail: 21, ears: 25,
} as const;
export const BONES = 27;
/** Floats of a bone: three rows of a matrix. */
export const ROOM = 12;

type Point = readonly [number, number, number];

/** Where the joints of a model are, metres, standing at the origin and looking along +z; left is +x. */
export interface Joints {
  /** Pelvis, loin, chest, neck, head, nose. */
  spine: readonly Point[];
  /** Shoulder, elbow, wrist, knuckles, toes: left, right. */
  fore: readonly (readonly Point[])[];
  /** Hip, knee, hock, toes, their tip. */
  hind: readonly (readonly Point[])[];
  tail: readonly Point[];
  ears: readonly (readonly Point[])[];
}

/** How an animal holds itself. Angles in radians, up and left positive. */
export class Posture {
  /** Between the paws, on the ground, and where it is headed. */
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  size = 1;
  /** Places of the four paws in the world, at the sole. */
  readonly paws = new Float64Array(12);
  /** Per paw: how far it is folded, 0 flat on the ground to 1 hanging, and how far a leg lies on the ground up to the wrist or hock. */
  readonly fold = new Float64Array(4);
  readonly flat = new Float64Array(4);
  /** Height of the ground under the fore and the hind paws. */
  fore = 0;
  rear = 0;
  /** Height of shoulders and hips, 1 standing, and how far shoulders and hips go sideways and forward of where they stand. */
  front = 1;
  back = 1;
  sway = 0;
  lean = 0;
  roll = 0;
  /** The spine bends to the left, and the back rounds. */
  bend = 0;
  arch = 0;
  /** Head against the body, and the neck: lower below 0. */
  look = 0;
  nod = 0;
  tilt = 0;
  neck = 0;
  /** Tail: raised, bent more with every joint, to the side, and lying around the feet. */
  lift = 0;
  curl = 0;
  swing = 0;
  wrap = 0;
  /** Ears turned back 0..1, and each on its own. */
  ears = 0;
  twitch = 0;
  /** Of a breath, -1..1. */
  breath = 0;
}

const { hypot, sin, cos, min, max, sqrt } = Math;
const clamp = (v: number, a: number, b: number): number => min(b, max(a, v));

type V = Float64Array;
const vec = (p: Point = [0, 0, 0]): V => Float64Array.from(p);
const set = (o: V, x: number, y: number, z: number): V => {
  o[0] = x;
  o[1] = y;
  o[2] = z;
  return o;
};
const less = (o: V, a: V, b: V): V => set(o, a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const cross = (o: V, a: V, b: V): V => set(o, a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!);
const dot = (a: V, b: V): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (o: V): number => {
  const l = hypot(o[0]!, o[1]!, o[2]!) || 1;
  set(o, o[0]! / l, o[1]! / l, o[2]! / l);
  return l;
};
/** o = a + b * s */
const onward = (o: V, a: V, b: V, s: number): V => set(o, a[0]! + b[0]! * s, a[1]! + b[1]! * s, a[2]! + b[2]! * s);

/** Three axes, one after the other: to the left, up, ahead. */
type Basis = Float64Array;
const basis = (): Basis => new Float64Array(9);
const turn = (o: Basis, yaw: number, pitch: number, roll: number): Basis => {
  const [sy, cy, sp, cp, sr, cr] = [sin(yaw), cos(yaw), sin(pitch), cos(pitch), sin(roll), cos(roll)];
  // Ahead, then left and up around it.
  const [ux, uy, uz] = [-sy * sp, cp, -cy * sp];
  o[0] = cy * cr + ux * sr;
  o[1] = uy * sr;
  o[2] = -sy * cr + uz * sr;
  o[3] = ux * cr - cy * sr;
  o[4] = uy * cr;
  o[5] = uz * cr + sy * sr;
  o[6] = sy * cp;
  o[7] = sp;
  o[8] = cy * cp;
  return o;
};
const apply = (o: V, b: Basis, p: V): V => set(o, b[0]! * p[0]! + b[3]! * p[1]! + b[6]! * p[2]!, b[1]! * p[0]! + b[4]! * p[1]! + b[7]! * p[2]!, b[2]! * p[0]! + b[5]! * p[1]! + b[8]! * p[2]!);

/** A leg at rest. */
interface Leg {
  bone: number;
  hind: boolean;
  /** Joints, and between them lengths and frames: along, across, and the third. */
  at: V[];
  long: number[];
  frame: Basis[];
  /** Height of the knuckles over the sole. */
  sole: number;
}

const [A, B, C, D, E, F] = Array.from({ length: 6 }, () => vec()) as [V, V, V, V, V, V];
const [SIDE, DOWN] = [vec(), vec()];

/** Axes along a bone and across it, `side` telling which way across. */
const lay = (o: Basis, along: V, side: V): Basis => {
  const d = dot(along, side);
  set(F, side[0]! - along[0]! * d, side[1]! - along[1]! * d, side[2]! - along[2]! * d);
  unit(F);
  cross(E, along, F);
  o.set(along);
  o.set(F, 3);
  o.set(E, 6);
  return o;
};

/** One model's skeleton. Turns postures into bone matrices. */
export class Rig {
  private readonly spine: V[];
  private readonly legs: Leg[];
  private readonly tail: V[];
  private readonly ears: V[];
  /** Middle between the shoulders and between the hips. */
  private readonly shoulders: V;
  private readonly hips: V;
  /** Where each paw stands at rest: x and z, sole down. */
  readonly homes: readonly (readonly [number, number])[];
  /** Height of shoulders and hips over the ground. */
  readonly tall: readonly [number, number];
  /** How far ahead shoulders and hips are, and metres between them. */
  readonly ahead: readonly [number, number];
  readonly long: number;
  /** Metres of thigh, shin and foot, or what is before them, of a fore and a hind leg. */
  readonly limbs: readonly (readonly number[])[];
  /** Posed joints: of the spine, as `Joints.spine` lists them, of each leg and of the tail. */
  readonly joints = Array.from({ length: 6 + 20 + 5 }, () => vec());
  private readonly body = [basis(), basis(), basis(), basis(), basis()] as const;
  private readonly pose3 = basis();

  constructor(readonly model: Joints) {
    this.spine = model.spine.map(vec);
    this.tail = model.tail.map(vec);
    this.ears = model.ears.map(([root]) => vec(root));
    this.legs = [...model.fore, ...model.hind].map((chain, i) => {
      const at = chain.map(vec);
      const long = at.slice(1).map((b, k) => hypot(...less(A, b, at[k]!)));
      const frame = at.slice(1).map((b, k) => {
        unit(less(A, b, at[k]!));
        return lay(basis(), A, set(B, 1, 0, 0));
      });
      return { bone: Bone.legs[i]!, hind: i > 1, at, long, frame, sole: at[3]![1]! };
    });
    const middle = (a: V, b: V): V => set(vec(), (a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2);
    this.shoulders = middle(this.legs[0]!.at[0]!, this.legs[1]!.at[0]!);
    this.hips = middle(this.legs[2]!.at[0]!, this.legs[3]!.at[0]!);
    this.homes = this.legs.map(({ at }) => [at[3]![0]!, at[3]![2]!] as const);
    this.tall = [this.shoulders[1]!, this.hips[1]!];
    this.ahead = [this.shoulders[2]!, this.hips[2]!];
    this.long = this.shoulders[2]! - this.hips[2]!;
    this.limbs = [this.legs[0]!.long, this.legs[2]!.long];
  }

  /** Longest way from shoulder or hip to the knuckles of a paw that a leg can make. */
  reach(leg: number): number {
    const { long } = this.legs[leg]!;
    return (long[0]! + long[1]! + long[2]!) * 0.985;
  }

  /** Matrices of all bones into `out` from `from` on. */
  solve(p: Posture, out: Float32Array, from: number): void {
    const { size } = p;
    const { spine, shoulders, hips, body, joints } = this;
    const [pelvis, loin, chest, neck, head] = body;
    // Everything up to the matrices is in the model's own metres, seen from the place of the animal.
    const high = this.within(p, 0, shoulders[1]! * p.front + (p.fore - p.y) / size, shoulders);
    const low = this.within(p, 2, hips[1]! * p.back + (p.rear - p.y) / size, hips);
    let pitch = this.incline(high - low, p.arch);
    const [pw, cw] = [p.yaw - p.bend * 0.5, p.yaw + p.bend * 0.5];
    turn(pelvis, pw, pitch + p.arch, p.roll);
    turn(loin, p.yaw, pitch, p.roll * 0.6);
    turn(chest, cw, pitch - p.arch * 0.5, p.roll * 0.4);
    // From the shoulders back along the spine.
    const [N, K, L, P] = [joints[3]!, joints[2]!, joints[1]!, joints[0]!];
    const [sy, cy] = [sin(p.yaw), cos(p.yaw)];
    const S = set(vec5, p.sway * cy + (shoulders[2]! + p.lean) * sy, high, -p.sway * sy + (shoulders[2]! + p.lean) * cy);
    const put = (o: V, base: V, b: Basis, to: V, by: V): V => onward(o, base, apply(A, b, less(B, to, by)), 1);
    put(K, S, chest, spine[2]!, shoulders);
    put(N, S, chest, spine[3]!, shoulders);
    put(L, K, loin, spine[1]!, spine[2]!);
    put(P, L, pelvis, spine[0]!, spine[1]!);
    pitch -= p.arch * 0.5;

    const headed = clamp(p.look, -1.5, 1.5);
    turn(neck, cw + headed * 0.5, pitch * 0.35 + p.neck, p.roll * 0.2);
    turn(head, cw + headed, p.nod, p.tilt);
    const H = put(joints[4]!, N, neck, spine[4]!, spine[3]!);
    put(joints[5]!, H, head, spine[5]!, spine[4]!);

    this.write(out, from, Bone.pelvis, pelvis, P, spine[0]!, p);
    this.write(out, from, Bone.loin, loin, L, spine[1]!, p);
    this.write(out, from, Bone.chest, chest, K, spine[2]!, p, 1 + 0.018 * p.breath);
    this.write(out, from, Bone.neck, neck, N, spine[3]!, p);
    this.write(out, from, Bone.head, head, H, spine[4]!, p);

    for (let i = 0; i < 4; i++) this.leg(p, i, i > 1 ? pelvis : chest, i > 1 ? put(vec6, P, pelvis, this.legs[i]!.at[0]!, spine[0]!) : put(vec6, S, chest, this.legs[i]!.at[0]!, shoulders), out, from);
    put(joints[26]!, P, pelvis, this.tail[0]!, spine[0]!);
    this.trail(p, out, from);
    for (const [i, s] of [[0, 1], [1, -1]] as const) {
      const b = this.pose3;
      // Around the root, back and a little down.
      turn(b, -s * p.ears * 0.5 + s * p.twitch * (i ? 0.2 : 1) * 0.5, -p.ears * 0.7, s * p.ears * 0.35);
      const [r0, r1, r2] = [vec1, vec2, vec3];
      for (const [k, r] of [[0, r0], [1, r1], [2, r2]] as const) apply(r, head, set(A, b[k * 3]!, b[k * 3 + 1]!, b[k * 3 + 2]!));
      const at = put(vec4, H, head, this.ears[i]!, spine[4]!);
      b.set(r0);
      b.set(r1, 3);
      b.set(r2, 6);
      this.write(out, from, Bone.ears + i, b, at, this.ears[i]!, p);
    }
  }

  /** Hips seen from the shoulders with the spine at an angle: how far back and how far down. */
  private hang(pitch: number, arch: number): readonly [back: number, down: number] {
    const { spine, shoulders, hips } = this;
    let [back, down] = [0, 0];
    for (const [a, b, t] of [[shoulders, spine[2]!, pitch - arch * 0.5], [spine[2]!, spine[1]!, pitch], [spine[1]!, hips, pitch + arch]] as const) {
      const [z, y] = [a[2]! - b[2]!, a[1]! - b[1]!];
      back += z * cos(t) - y * sin(t);
      down += z * sin(t) + y * cos(t);
    }
    return [back, down];
  }

  /** Angle of the spine that puts the shoulders so much higher than the hips. */
  private incline(high: number, arch: number): number {
    let pitch = 0;
    for (let k = 0; k < 4; k++) {
      const [back, down] = this.hang(pitch, arch);
      pitch = clamp(pitch + clamp((high - down) / max(back, 0.3 * this.long), -0.5, 0.5), -1.2, 1.35);
    }
    return pitch;
  }

  /** How far the hips are behind the shoulders in a posture, on level ground. */
  behind(front: number, back: number, arch: number): number {
    return this.hang(this.incline(this.tall[0] * front - this.tall[1] * back, arch), arch)[0];
  }

  /** As high as the legs of a pair let shoulders or hips be. */
  private within(p: Posture, first: number, high: number, middle: V): number {
    const [sy, cy] = [sin(p.yaw), cos(p.yaw)];
    for (const i of [first, first + 1]) {
      const { at, sole } = this.legs[i]!;
      const [side, ahead] = [at[0]![0]! + p.sway, middle[2]! + p.lean];
      const x = (p.paws[i * 3]! - p.x) / p.size - side * cy - ahead * sy;
      const z = (p.paws[i * 3 + 2]! - p.z) / p.size + side * sy - ahead * cy;
      // The shoulder blade gives a little.
      const far = max(0, hypot(x, z) - (first ? 0 : 0.1 * this.legs[i]!.long[0]!));
      high = min(high, (p.paws[i * 3 + 1]! - p.y) / p.size + sole + sqrt(max(0, this.reach(i) ** 2 - far * far)));
    }
    return high;
  }

  private leg(p: Posture, i: number, girdle: Basis, top: V, out: Float32Array, from: number): void {
    const { at, long, frame, hind, bone, sole } = this.legs[i]!;
    const { size } = p;
    const [l0, l1, l2] = [long[0]!, long[1]!, long[2]!];
    const toes = set(this.joints[6 + i * 5 + 3]!, (p.paws[i * 3]! - p.x) / size, (p.paws[i * 3 + 1]! - p.y) / size + sole, (p.paws[i * 3 + 2]! - p.z) / size);
    const [sy, cy] = [sin(p.yaw), cos(p.yaw)];
    set(SIDE, girdle[0]!, 0, girdle[2]!);
    unit(SIDE);
    const ahead = (v: V): number => v[0]! * sy + v[2]! * cy;
    // Shoulder blades slide along the ribs with the leg.
    const slide = hind ? 0 : clamp((ahead(toes) - ahead(top)) * 0.22, -0.12 * l0, 0.35 * l0);
    set(top, top[0]! + sy * slide, top[1]! - Math.abs(slide) * 0.15, top[2]! + cy * slide);
    // From the knuckles up to the wrist or hock: as at rest on the ground, forward over it as the leg goes back, folded under in the air, flat when it lies.
    const [r1, r2] = [at[2]!, at[3]!];
    const standing = Math.atan2(r1[2]! - r2[2]!, r1[1]! - r2[1]!);
    const behind = clamp((ahead(top) - ahead(toes) - (at[0]![2]! - r2[2]!)) / (l0 + l1 + l2), -0.4, 0.6);
    const { fold, flat } = { fold: p.fold[i]!, flat: p.flat[i]! };
    let a = standing + behind * (hind ? 0.9 : 0.7);
    a += fold * (hind ? 0.5 : 1.5);
    a += (-Math.PI / 2 + 0.06 - a) * flat;
    const wrist = this.joints[6 + i * 5 + 2]!;
    set(wrist, toes[0]! + sin(a) * sy * l2, toes[1]! + cos(a) * l2, toes[2]! + sin(a) * cy * l2);
    // Out of reach: the foot straightens towards the shoulder.
    const most = (l0 + l1) * 0.995;
    less(DOWN, wrist, top);
    let d = hypot(DOWN[0]!, DOWN[1]!, DOWN[2]!);
    if (d > most) {
      less(C, top, toes);
      const whole = unit(C);
      // Where a ball of `most` around the shoulder meets one of l2 around the knuckles, on the side it is on.
      const h = clamp((whole * whole + l2 * l2 - most * most) / (2 * whole), -l2, l2);
      less(D, wrist, toes);
      const off = dot(D, C);
      set(D, D[0]! - C[0]! * off, D[1]! - C[1]! * off, D[2]! - C[2]! * off);
      unit(D);
      const r = sqrt(max(0, l2 * l2 - h * h));
      set(wrist, toes[0]! + C[0]! * h + D[0]! * r, toes[1]! + C[1]! * h + D[1]! * r, toes[2]! + C[2]! * h + D[2]! * r);
      less(DOWN, wrist, top);
      d = hypot(DOWN[0]!, DOWN[1]!, DOWN[2]!);
    }
    d = clamp(d, Math.abs(l0 - l1) + 1e-4, most);
    unit(DOWN);
    // Elbows point back, knees forward and out of the belly's way.
    const s = hind ? 1 : -1;
    const wide = (i % 2 ? -1 : 1) * (hind ? 0.12 + 0.5 * flat : 0.08 + 0.25 * flat);
    set(C, sy * s + SIDE[0]! * wide, hind ? 0.25 * flat : -0.1, cy * s + SIDE[2]! * wide);
    const off = dot(C, DOWN);
    set(C, C[0]! - DOWN[0]! * off, C[1]! - DOWN[1]! * off, C[2]! - DOWN[2]! * off);
    unit(C);
    const h = (d * d + l0 * l0 - l1 * l1) / (2 * d);
    const r = sqrt(max(0, l0 * l0 - h * h));
    const knee = this.joints[6 + i * 5 + 1]!;
    set(knee, top[0]! + DOWN[0]! * h + C[0]! * r, top[1]! + DOWN[1]! * h + C[1]! * r, top[2]! + DOWN[2]! * h + C[2]! * r);
    this.joints[6 + i * 5]!.set(top);
    // Toes stay on the ground, and hang in the air.
    const tip = this.joints[6 + i * 5 + 4]!;
    const droop = fold * (hind ? 0.7 : 1.1);
    const rest = Math.atan2(at[4]![1]! - r2[1]!, at[4]![2]! - r2[2]!);
    const t = rest * (1 - fold) - droop;
    set(tip, toes[0]! + cos(t) * sy * long[3]!, toes[1]! + sin(t) * long[3]!, toes[2]! + cos(t) * cy * long[3]!);
    for (let k = 0; k < 4; k++) {
      const a0 = this.joints[6 + i * 5 + k]!;
      unit(less(C, this.joints[6 + i * 5 + k + 1]!, a0));
      this.span(out, from, bone + k, lay(this.pose3, C, SIDE), frame[k]!, a0, at[k]!, p);
    }
  }

  private trail(p: Posture, out: Float32Array, from: number): void {
    const { tail, joints } = this;
    const floor = (p.rear - p.y) / p.size;
    let heading = 0;
    for (let k = 0; k < 4; k++) {
      const [a, b] = [tail[k]!, tail[k + 1]!];
      const l = hypot(...less(A, b, a));
      const rest = Math.atan2(b[1]! - a[1]!, a[2]! - b[2]!);
      const up = clamp(rest + p.lift * (0.6 + 0.4 * k) + p.curl * k, -1.5, 2.6) * (1 - p.wrap);
      heading += p.swing * (0.35 + 0.25 * k) * (1 - p.wrap) + p.wrap * (k ? 0.75 : 0.5) * (p.swing < 0 ? -1 : 1);
      const yaw = p.yaw - p.bend * 0.5 + Math.PI + heading;
      const from0 = joints[26 + k]!;
      const to = joints[27 + k]!;
      let down = sin(up) * l;
      const thick = 0.155 * this.tall[0];
      down = max(down, clamp(floor + thick - from0[1]!, -l, l));
      if (p.wrap > 0) down += (clamp(floor + thick - from0[1]!, -l, l) - down) * p.wrap;
      const flat = sqrt(max(0, l * l - down * down)) * (cos(up) < 0 ? -1 : 1);
      set(to, from0[0]! + sin(yaw) * flat, from0[1]! + down, from0[2]! + cos(yaw) * flat);
      unit(less(C, to, from0));
      set(D, cos(yaw), 0, -sin(yaw));
      const posed = lay(this.pose3, C, D);
      unit(less(A, b, a));
      const still = lay(body3, A, set(B, -1, 0, 0));
      this.span(out, from, Bone.tail + k, posed, still, from0, a, p);
    }
  }

  /** The matrix that takes a bone from its rest to where it is: frames of three axes each. */
  private span(out: Float32Array, from: number, bone: number, now: Basis, was: Basis, at: V, rest: V, p: Posture): void {
    const m = scratch;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[c * 3 + r] = now[r]! * was[c]! + now[3 + r]! * was[3 + c]! + now[6 + r]! * was[6 + c]!;
    this.write(out, from, bone, m, at, rest, p);
  }

  private write(out: Float32Array, from: number, bone: number, b: Basis, at: V, rest: V, p: Posture, wide = 1): void {
    const o = from + bone * ROOM;
    const { size } = p;
    for (let r = 0; r < 3; r++) {
      const [x, y, z] = [b[r]! * wide, b[3 + r]! * wide, b[6 + r]!];
      out[o + r * 4] = x * size;
      out[o + r * 4 + 1] = y * size;
      out[o + r * 4 + 2] = z * size;
      out[o + r * 4 + 3] = (at[r]! - x * rest[0]! - y * rest[1]! - z * rest[2]!) * size + (r === 0 ? p.x : r === 1 ? p.y : p.z);
    }
  }
}

const [vec1, vec2, vec3, vec4, vec5, vec6] = Array.from({ length: 6 }, () => vec()) as [V, V, V, V, V, V];
const [body3, scratch] = [basis(), basis()];
