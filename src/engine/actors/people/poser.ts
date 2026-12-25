import { StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { G } from '../../globals';
import { gpuDevice } from '../../materials/bake';
import type { N } from '../../nodes';
import type { PeopleAssets } from './assets';

/** vec4 channels per person, see POSE_WGSL. */
export const CHANNELS = 7;
/** Attachment points after the bones: umbrella, right palm, left palm, screen in hand, head, back. */
export const SOCKETS = 6;
export const Socket = { umbrella: 0, right: 1, left: 2, phone: 3, head: 4, back: 5 } as const;

/** Arms and more taken over by a second clip. */
export const Take = { none: 0, right: 1, left: 2, arms: 3, torso: 4 } as const;

const POSE_WGSL = /* wgsl */ `
struct Frame { count: u32, bones: u32, moved: u32, frames: u32, time: f32, reach: f32, windX: f32, windZ: f32, now: u32, before: u32 }
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> motion: array<vec2u>;
/** first frame, frames, leg length of the recorded body, spare */
@group(0) @binding(2) var<storage, read> clips: array<vec4f>;
/** Per avatar and bone: offset from the parent, joint at rest, rotation at rest. */
@group(0) @binding(3) var<storage, read> rest: array<vec4f>;
/**
 * 0 x y z yaw · 1 size, spare, seed, avatar · 2 clip A, frame, clip B, frame · 3 share of B, clip C, frame, share of C
 * 4 bones C takes, look yaw, look pitch, talk · 5 speed, turn, wears a coat (1 hides the clothes under it, 0.5 does not), seated · 6 presence, soaked, light of a screen in hand, umbrella open
 */
@group(0) @binding(4) var<storage, read> people: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> out: array<vec4f>;
/** Slots to pose. The top bit marks somebody who was not posed last frame. */
@group(0) @binding(6) var<storage, read> who: array<u32>;

const PELVIS = 0; const SPINE2 = 3; const NECK = 4; const HEAD = 5;
const HAND_L = 9; const HAND_R = 13; const THIGH_L = 14; const THIGH_R = 18;
const JAW = 42; const EYE_L = 43; const LID_L = 45; const HEM = 47;
const TAU = 6.2831853;

fn qmul(a: vec4f, b: vec4f) -> vec4f { return vec4f(a.w * b.xyz + b.w * a.xyz + cross(a.xyz, b.xyz), a.w * b.w - dot(a.xyz, b.xyz)); }
fn qrot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn qinv(q: vec4f) -> vec4f { return vec4f(-q.xyz, q.w); }
fn qmix(a: vec4f, b: vec4f, t: f32) -> vec4f { let s = select(b, -b, dot(a, b) < 0.0); return normalize(mix(a, s, t)); }
fn turn(axis: vec3f, a: f32) -> vec4f { return vec4f(axis * sin(a * 0.5), cos(a * 0.5)); }
fn noise(x: f32) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.0) * 127.1) * 43758.5), u) * 2.0 - 1.0; }

fn load(row: u32, frame: u32) -> vec4f { let w = motion[row * F.frames + frame]; return vec4f(unpack2x16snorm(w.x), unpack2x16snorm(w.y)); }
struct Cut { a: u32, b: u32, t: f32 }
/** The two frames around a time, wrapping round. */
fn cut(clip: f32, frame: f32) -> Cut {
  let c = clips[u32(clip)]; let f = frame - floor(frame / c.y) * c.y; let i = min(floor(f), c.y - 1.0);
  return Cut(u32(c.x + i), u32(c.x + select(i + 1.0, 0.0, i + 1.0 >= c.y)), f - i);
}
fn joint(c: Cut, bone: u32) -> vec4f { return qmix(load(bone + 1u, c.a), load(bone + 1u, c.b), c.t); }
fn root(c: Cut) -> vec3f { return mix(load(0u, c.a).xyz, load(0u, c.b).xyz, c.t) * F.reach; }

/** Whether a clip that takes over some bones has this one. */
fn takes(kind: f32, b: u32) -> bool {
  let right = (b >= 10u && b <= 13u) || (b >= 32u && b <= 41u);
  let left = (b >= 6u && b <= 9u) || (b >= 22u && b <= 31u);
  if (kind < 1.5) { return right; } if (kind < 2.5) { return left; } if (kind < 3.5) { return right || left; }
  return right || left || (b >= 1u && b <= 5u);
}

var<private> Q: array<vec4f, 64>;
var<private> P: array<vec3f, 64>;
var<private> fresh: bool;

fn emit(at: u32, q: vec4f, p: vec3f, place: vec4f, size: f32) {
  let world = qmul(turn(vec3f(0, 1, 0), place.w), q); let t = qrot(turn(vec3f(0, 1, 0), place.w), p * size) + place.xyz;
  let x = qrot(world, vec3f(size, 0, 0)); let y = qrot(world, vec3f(0, size, 0)); let z = qrot(world, vec3f(0, 0, size));
  var rows = array<vec4f, 3>(vec4f(x.x, y.x, z.x, t.x), vec4f(x.y, y.y, z.y, t.y), vec4f(x.z, y.z, z.z, t.z));
  for (var i = 0u; i < 3u; i++) { out[F.now + at + i] = rows[i]; if (fresh) { out[F.before + at + i] = rows[i]; } }
}
/** Rotation whose y runs along up, with z as near to front as that allows. */
fn frameOf(up: vec3f, front: vec3f) -> vec4f {
  let x = normalize(cross(up, front)); let z = cross(x, up); let m = mat3x3f(x, up, z); let tr = m[0].x + m[1].y + m[2].z;
  if (tr > 0.0) { let s = sqrt(tr + 1.0) * 2.0; return vec4f((m[1].z - m[2].y) / s, (m[2].x - m[0].z) / s, (m[0].y - m[1].x) / s, 0.25 * s); }
  if (m[0].x > m[1].y && m[0].x > m[2].z) { let s = sqrt(1.0 + m[0].x - m[1].y - m[2].z) * 2.0; return vec4f(0.25 * s, (m[1].x + m[0].y) / s, (m[2].x + m[0].z) / s, (m[1].z - m[2].y) / s); }
  if (m[1].y > m[2].z) { let s = sqrt(1.0 + m[1].y - m[0].x - m[2].z) * 2.0; return vec4f((m[1].x + m[0].y) / s, 0.25 * s, (m[2].y + m[1].z) / s, (m[2].x - m[0].z) / s); }
  let s = sqrt(1.0 + m[2].z - m[0].x - m[1].y) * 2.0; return vec4f((m[2].x + m[0].z) / s, (m[2].y + m[1].z) / s, 0.25 * s, (m[0].y - m[1].x) / s);
}

@compute @workgroup_size(8) fn pose(@builtin(global_invocation_id) id: vec3u) {
 if (id.x >= F.count) { return; }
  let slot = who[id.x] & 0xffffu; fresh = (who[id.x] >> 31u) == 1u;
  let at = slot * ${CHANNELS}u;
  let m0 = people[at]; let m1 = people[at + 1u]; let m2 = people[at + 2u]; let m3 = people[at + 3u]; let m4 = people[at + 4u]; let m5 = people[at + 5u];
  let size = m1.x; let seed = m1.z; let body = u32(m1.w) * F.bones * 3u; let t = F.time + seed * 97.0;
  let a = cut(m2.x, m2.y); let b = cut(m2.z, m2.w); let c = cut(m3.y, m3.z);

  // The pelvis rides as high as this body's legs carry it.
  let leg = length(rest[body + 45u].xyz) + length(rest[body + 48u].xyz);
  P[0] = mix(root(a) * (leg / clips[u32(m2.x)].z), root(b) * (leg / clips[u32(m2.z)].z), m3.x);
  for (var i = 0u; i < F.moved; i++) {
    var q = joint(a, i);
    if (m3.x > 0.001) { q = qmix(q, joint(b, i), m3.x); }
    if (m3.w > 0.001 && takes(m4.x, i)) { q = qmix(q, joint(c, i), m3.w); }
    if (i == 0u) { Q[0] = normalize(qmul(turn(vec3f(0, 0, 1), -m5.y), q)); continue; }
    let r = rest[body + i * 3u]; let up = u32(r.w);
    Q[i] = normalize(qmul(Q[up], q)); P[i] = P[up] + qrot(Q[up], r.xyz);
    // The glance is shared out from the chest to the head.
    if (i == 3u || i == 4u || i == 5u) {
      let k = select(select(0.55, 0.3, i == 4u), 0.15, i == 3u);
      let look = qmul(turn(vec3f(0, 1, 0), m4.y * k), turn(vec3f(1, 0, 0), -m4.z * k)); Q[i] = normalize(qmul(look, Q[i]));
    }
  }

  // Face: turn from the pose at rest, carried by the head.
  let carried = qmul(Q[HEAD], qinv(rest[body + HEAD * 3u + 2u]));
  let blink = max(smoothstep(0.985, 0.994, sin(t * 1.7 + 0.6 * noise(t * 0.31))), smoothstep(0.99, 0.996, sin(t * 0.73 + 2.0)));
  let chat = m4.w * max(0.0, 0.5 + 0.5 * noise(t * 7.0)) * smoothstep(-0.5, 0.2, noise(t * 1.1));
  for (var i = JAW; i < HEM; i++) {
    let r = rest[body + u32(i) * 3u + 1u].xyz; let rq = rest[body + u32(i) * 3u + 2u]; let head = rest[body + HEAD * 3u + 1u].xyz;
    var own = vec4f(0, 0, 0, 1); var p = r;
    if (i == JAW) { own = turn(vec3f(1, 0, 0), 0.004 + 0.085 * chat); }
    else if (i < LID_L) { own = qmul(turn(vec3f(0, 1, 0), clamp(m4.y * 0.5, -0.4, 0.4) + 0.12 * noise(floor(t * 1.3) * 7.7)), turn(vec3f(1, 0, 0), 0.05 * noise(floor(t * 1.3) * 3.1) - m4.z * 0.3)); }
    else { let eye = rest[body + u32(i - 2) * 3u + 1u].xyz; own = turn(vec3f(1, 0, 0), 0.62 * max(blink, 0.12 + 0.14 * fract(seed * 7.3))); p = eye + qrot(own, r - eye); }
    Q[i] = qmul(carried, qmul(own, rq)); P[i] = P[HEAD] + qrot(carried, p - head);
  }

  // Hem: pushed out by the thighs a moment late, dragged by the walk, stirred by the wind.
  if (m5.z > 0.25) {
    let late = cut(m2.x, m2.y - 2.0);
    let legs = array<vec3f, 2>(qrot(qmul(Q[0], joint(late, 14u)), vec3f(1, 0, 0)), qrot(qmul(Q[0], joint(late, 18u)), vec3f(1, 0, 0)));
    let now = array<vec3f, 2>(qrot(Q[THIGH_L], vec3f(1, 0, 0)), qrot(Q[THIGH_R], vec3f(1, 0, 0)));
    let stir = 0.035 * (noise(t * 1.9) + noise(t * 4.3) * 0.5) * (1.0 + length(vec2f(F.windX, F.windZ)) * 0.3);
    let fl = vec2f(atan2(now[0].z, -now[0].y), atan2(now[1].z, -now[1].y)); let ll = vec2f(atan2(legs[0].z, -legs[0].y), atan2(legs[1].z, -legs[1].y));
    let ahead = max(max(fl.x, fl.y), 0.6 * max(ll.x, ll.y)); let behind = min(min(fl.x, fl.y), min(ll.x, ll.y));
    let drag = 0.05 * m5.x;
    let level = qmul(turn(vec3f(0, 0, 1), -m5.y * 0.5), vec4f(0, 0, 0, 1));
    let angles = vec4f(max(ahead * 0.96, -0.02 - drag * 0.5) + stir, min(behind * 0.9, mix(0.0, 0.5, m5.w)) - drag + stir * 1.4, max(0.0, atan2(now[0].x, -now[0].y) * 0.8 - 0.06) + stir * 0.6, max(0.0, atan2(-now[1].x, -now[1].y) * 0.8 - 0.06) - stir * 0.6);
    for (var i = 0; i < 4; i++) {
      let k = HEM + i; var q = turn(vec3f(1, 0, 0), -angles[i]);
      if (i >= 2) { q = qmul(turn(vec3f(1, 0, 0), -(angles.x + angles.y) * 0.4), turn(vec3f(0, 0, 1), select(-1.0, 1.0, i == 2) * angles[i])); }
      Q[k] = qmul(level, q); P[k] = P[0] + qrot(qmul(Q[0], qinv(rest[body + 2u])), rest[body + u32(k) * 3u + 1u].xyz - rest[body + 1u].xyz);
    }
  } else { for (var i = HEM; i < HEM + 4; i++) { Q[i] = Q[0]; P[i] = P[0]; } }

  let first = slot * (F.bones + ${SOCKETS}u) * 3u;
  for (var i = 0u; i < F.bones; i++) {
    let q = qmul(Q[i], qinv(rest[body + i * 3u + 2u])); emit(first + i * 3u, q, P[i] - qrot(q, rest[body + i * 3u + 1u].xyz), m0, size);
  }

  // Things in hand keep upright by themselves rather than following every turn of the wrist.
  let sockets = first + F.bones * 3u;
  let palmR = P[HAND_R] + qrot(Q[HAND_R], vec3f(0.085, 0.03, 0.0)); let palmL = P[HAND_L] + qrot(Q[HAND_L], vec3f(0.085, 0.03, 0.0));
  let crown = P[HEAD] + qrot(carried, vec3f(0, 0.16, 0.03));
  let over = crown + vec3f(0.0, 0.42, 0.06);
  let shaft = normalize(over - palmL + vec3f(0.02 * noise(t * 0.8), 0, 0.02 * noise(t * 0.7 + 9.0)));
  emit(sockets, frameOf(shaft, vec3f(0, 0, 1)), palmL + shaft * 0.07, m0, size);
  emit(sockets + 3u, Q[HAND_R], palmR, m0, size);
  emit(sockets + 6u, Q[HAND_L], palmL, m0, size);
  let gaze = normalize(crown - vec3f(0, 0.08, 0) - palmR + vec3f(0, 0, 1e-3));
  emit(sockets + 9u, frameOf(normalize(cross(gaze, normalize(cross(vec3f(0, 1, 0), gaze)))), gaze), palmR + gaze * 0.015, m0, size);
  emit(sockets + 12u, carried, P[HEAD], m0, size);
  emit(sockets + 15u, qmul(Q[SPINE2], qinv(rest[body + SPINE2 * 3u + 2u])), P[SPINE2], m0, size);
}`;

const own = (renderer: WebGPURenderer, attribute: StorageInstancedBufferAttribute): GPUBuffer => {
  const backend = renderer.backend as unknown as { createStorageAttribute(a: unknown): void; get(a: unknown): { buffer: GPUBuffer } };
  backend.createStorageAttribute(attribute);
  return backend.get(attribute).buffer;
};

/** Turns a few channels per person into bone matrices on the GPU. Whoever is drawn as a mesh holds a slot. */
export class Poser {
  /** Three matrix rows per bone, then per socket, for every slot: this frame's and the last one's, taking turns. */
  readonly bones: StorageInstancedBufferAttribute;
  readonly people: StorageInstancedBufferAttribute;
  readonly motion: Float32Array;
  readonly rows: number;
  readonly boneCount: number;
  /** Where this frame's and last frame's matrices start. */
  readonly now: N = uniform(0, 'uint');
  readonly before: N = uniform(0, 'uint');
  private readonly frame: GPUBuffer;
  private readonly list: GPUBuffer;
  private readonly bind: Promise<void>;
  private run: { pipeline: GPUComputePipeline; group: GPUBindGroup } | null = null;

  constructor(
    private readonly renderer: WebGPURenderer,
    assets: PeopleAssets,
    readonly capacity: number,
  ) {
    const device = gpuDevice(renderer);
    this.boneCount = assets.parents.length;
    this.rows = (this.boneCount + SOCKETS) * 3;
    this.before.value = capacity * this.rows;
    this.motion = new Float32Array(capacity * CHANNELS * 4);
    this.people = new StorageInstancedBufferAttribute(this.motion, 4);
    this.bones = new StorageInstancedBufferAttribute(new Float32Array(capacity * this.rows * 8), 4);
    const upload = (data: Uint32Array | Float32Array): GPUBuffer => {
      const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data as Float32Array<ArrayBuffer>);
      return b;
    };
    const buffers = [upload(assets.motion), upload(new Float32Array(assets.clips.flatMap((c) => [c.first, c.count, c.leg, 0]))), upload(restOf(assets))];
    this.list = upload(new Uint32Array(capacity));
    this.frame = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(this.frame, 0, new Uint32Array([0, this.boneCount, assets.moved, assets.frames]));
    device.queue.writeBuffer(this.frame, 20, new Float32Array([assets.reach]));
    this.bind = device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ label: 'pose', code: POSE_WGSL }), entryPoint: 'pose' } }).then((pipeline) => {
      const entries = [this.frame, ...buffers, own(renderer, this.people), own(renderer, this.bones), this.list].map((buffer, binding) => ({ binding, resource: { buffer } }));
      this.run = { pipeline, group: device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }) };
    });
  }

  get ready(): Promise<void> {
    return this.bind;
  }

  /** The bone matrices, for shaders of our own. */
  get buffer(): GPUBuffer {
    return own(this.renderer, this.bones);
  }

  /** Pose `count` slots named in `who`; `high` is one past the last slot in use. */
  update(who: Uint32Array, count: number, high: number): void {
    if (!count || !this.run) return;
    const device = gpuDevice(this.renderer);
    [this.now.value, this.before.value] = [this.before.value, this.now.value];
    device.queue.writeBuffer(this.frame, 0, new Uint32Array([count]));
    device.queue.writeBuffer(this.frame, 16, new Float32Array([G.time.value]));
    device.queue.writeBuffer(this.frame, 24, new Float32Array([G.wind.value.x, G.wind.value.y]));
    device.queue.writeBuffer(this.frame, 32, new Uint32Array([this.now.value, this.before.value]));
    device.queue.writeBuffer(this.list, 0, who as Uint32Array<ArrayBuffer>, 0, count);
    device.queue.writeBuffer(own(this.renderer, this.people), 0, this.motion as Float32Array<ArrayBuffer>, 0, high * CHANNELS * 4);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(this.run.pipeline);
    pass.setBindGroup(0, this.run.group);
    pass.dispatchWorkgroups(Math.ceil(count / 8));
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
}

/** Skeletons at rest, as the shader reads them. */
function restOf({ avatars, parents }: PeopleAssets): Float32Array {
  const out = new Float32Array(avatars.length * parents.length * 12);
  avatars.forEach(({ bind }, a) =>
    bind.forEach((b, i) => {
      const k = (a * parents.length + i) * 12;
      const up = parents[i]!;
      if (up >= 0) {
        // Offset from the parent, in its frame.
        const [px, py, pz, qx, qy, qz, qw] = bind[up] as [number, number, number, number, number, number, number];
        const [x, y, z] = [b[0]! - px, b[1]! - py, b[2]! - pz];
        const [tx, ty, tz] = [2 * (-qy * z + qz * y), 2 * (-qz * x + qx * z), 2 * (-qx * y + qy * x)];
        out.set([x + qw * tx - qy * tz + qz * ty, y + qw * ty - qz * tx + qx * tz, z + qw * tz - qx * ty + qy * tx, up], k);
      }
      out.set([b[0]!, b[1]!, b[2]!, 0, b[3]!, b[4]!, b[5]!, b[6]!], k + 4);
    }),
  );
  return out;
}
