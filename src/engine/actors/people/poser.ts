import { StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { G } from '../../globals';
import { gpuDevice } from '../../materials/bake';
import type { N } from '../../nodes';
import type { PeopleAssets } from './assets';

/** vec4 channels per person, see POSE_WGSL. */
export const CHANNELS = 12;
/**
 * Attachment points after the bones: umbrella, right palm, left palm, screen in hand, head, back, a bag that hangs from a hand, two drops falling
 * from the rim of the umbrella, the ground underfoot, a stick through both hands, what both hands hold in front, a bowl on the left palm.
 */
const SOCKETS = 13;
export const HEAD = 5;
/** Bone of the left eye; the right one looks the same way. */
export const EYE = 43;
export const Socket = { umbrella: 0, right: 1, left: 2, phone: 3, head: 4, back: 5, bag: 6, drip: 7, drop: 8, ground: 9, tool: 10, front: 11, bowl: 12 } as const;

/** What a hand does instead of following the body's clip: `clip` follows a second one, the others reach for a place and close round something. */
export const Hold = {
  free: 0, clip: 1, pocket: 2, crossed: 3, handle: 4, umbrella: 5, phone: 6, ear: 7, smoke: 8, cup: 9, bowl: 10, sticks: 11, load: 12, bar: 13, broom: 14,
  cover: 15, page: 16, camera: 17, strap: 18, behind: 19, rail: 20, collar: 21, sling: 22, lead: 23, led: 24, bars: 25,
} as const;
/** Two holds in one number, as the shader reads them. */
export const holds = (right: number, left: number): number => right + left * 32;

/** How far above the grip of an umbrella its rim is; see tools/assets/people/wardrobe.mjs. */
const RIM = 0.61;
/** From the ball of a foot to the tip of the shoe. */
export const TOES = 0.06;

export const POSE_WGSL = /* wgsl */ `
struct Frame { count: u32, bones: u32, moved: u32, frames: u32, time: f32, reach: f32, windX: f32, windZ: f32, now: u32, before: u32 }
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var<storage, read> motion: array<vec2u>;
/** first frame, frames, leg length of the recorded body, spare */
@group(0) @binding(2) var<storage, read> clips: array<vec4f>;
/** Per avatar and bone: offset from the parent and its number, joint at rest and, for the first few, a measure of the body (see restOf), rotation at rest. */
@group(0) @binding(3) var<storage, read> rest: array<vec4f>;
/**
 * 0 x y z yaw · 1 size, girth, seed, avatar · 2 clip A, frame, clip B, frame · 3 share of B, clip C, frame, share of what the right hand does
 * 4 what the hands do (Hold), look yaw, look pitch, talk · 5 speed, turn, wears a raincoat, seated or, below 0, leaning on a wall · 6 presence, soaked, light of a screen in hand, umbrella open
 * 7 stoop of age, breadth, drawn in against the rain, share of what the left hand does
 * 8 ball of the left foot, how far it is turned · 9 the same of the right one · 10 ground under the left one, which leg bears the weight, from 1 the right to 3 the left, or 0: no foot is pinned, how much lower the body is than recorded, ground under the right one · 11 how far the heel of each is lifted beyond the recording
 */
@group(0) @binding(4) var<storage, read> people: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> out: array<vec4f>;
/** Slots to pose. The top bit marks somebody who was not posed last frame. */
@group(0) @binding(6) var<storage, read> who: array<u32>;

const SPINE2 = 3; const NECK = 4; const HEAD = ${HEAD};
const ARM_L = 7u; const HAND_L = 9; const ARM_R = 11u; const HAND_R = 13; const THIGH_L = 14; const THIGH_R = 18; const FINGERS_L = 22u; const FINGERS_R = 32u;
const JAW = 42; const EYE_L = ${EYE}; const LID_L = 45; const HEM = 47;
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
fn either(second: bool, a: Cut, b: Cut) -> Cut { if (second) { return b; } return a; }
fn joint(c: Cut, bone: u32) -> vec4f { return qmix(load(bone + 1u, c.a), load(bone + 1u, c.b), c.t); }
fn root(c: Cut) -> vec3f { return mix(load(0u, c.a).xyz, load(0u, c.b).xyz, c.t) * F.reach; }

const POCKET = 2; const CROSSED = 3; const HANDLE = 4; const UMBRELLA = 5; const PHONE = 6; const EAR = 7; const SMOKE = 8; const CUP = 9; const BOWL = 10; const STICKS = 11; const LOAD = 12; const BAR = 13; const BROOM = 14;
const COVER = 15; const PAGE = 16; const CAMERA = 17; const STRAP = 18; const BEHIND = 19; const RAIL = 20; const COLLAR = 21; const SLING = 22; const LEAD = 23; const LED = 24; const BARS = 25;
/** How far each hold closes the fingers, how far it bends the back, and how far it bows the head. */
const CLOSED = array<f32, 26>(0.0, 0.0, 0.2, 0.42, 1.05, 1.1, 0.5, 0.5, 0.3, 0.62, 0.35, 0.7, 0.25, 1.0, 1.1, 0.05, 0.8, 0.6, 1.0, 0.5, 0.25, 0.9, 1.0, 0.8, 0.8, 1.05);
const BENT = array<f32, 26>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.05, 0.0, 0.0, 0.0, 0.1, 0.08, -0.05, 0.2, 0.26, 0.06, 0.02, 0.04, 0.0, 0.0, 0.5, 0.1, 0.0, 0.0, 0.0, 0.24);
const BOWED = array<f32, 26>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.34, 0.0, 0.0, 0.0, 0.2, 0.0, 0.0, 0.0, 0.3, 0.1, 0.22, 0.0, 0.0, 0.0, 0.0, 0.12, 0.0, 0.0, 0.0, 0.0);

var<private> Q: array<vec4f, 64>;
var<private> P: array<vec3f, 64>;
var<private> fresh: bool;
/** Whether a person lets the shaft of an umbrella rest on the shoulder. */
fn slung() -> f32 { return step(0.74, own.w); }
/** Turn of the chest and of the head from their rest; the crown, the mouth, between the eyes; where both hands hold something, and the top of the umbrella. */
var<private> chest: vec4f; var<private> face: vec4f; var<private> crown: vec3f; var<private> mouth: vec3f; var<private> eyes: vec3f; var<private> front: vec3f; var<private> over: vec3f;
/** How far out the clothes lie at the hips, at the waist and, from the neck, on the chest. */
var<private> hipped: f32; var<private> waisted: f32; var<private> chested: f32;
/** Both hands do the same. */
var<private> joined: bool;
/** Two sets of four random numbers for a person, and their own clock. */
var<private> own: vec4f; var<private> build: vec4f; var<private> clock: f32;

/** grown: stretch along the axes at rest. */
fn emit(at: u32, q: vec4f, p: vec3f, place: vec4f, size: f32, grown: vec3f) {
  let world = qmul(turn(vec3f(0, 1, 0), place.w), q); let t = qrot(turn(vec3f(0, 1, 0), place.w), p * size) + place.xyz; let s = grown * size;
  let x = qrot(world, vec3f(s.x, 0, 0)); let y = qrot(world, vec3f(0, s.y, 0)); let z = qrot(world, vec3f(0, 0, s.z));
  var rows = array<vec4f, 3>(vec4f(x.x, y.x, z.x, t.x), vec4f(x.y, y.y, z.y, t.y), vec4f(x.z, y.z, z.z, t.z));
  for (var i = 0u; i < 3u; i++) { out[F.now + at + i] = rows[i]; if (fresh) { out[F.before + at + i] = rows[i]; } }
}
/** The rotation that has these axes. */
fn axes(m: mat3x3f) -> vec4f {
  let tr = m[0].x + m[1].y + m[2].z;
  if (tr > 0.0) { let s = sqrt(tr + 1.0) * 2.0; return vec4f((m[1].z - m[2].y) / s, (m[2].x - m[0].z) / s, (m[0].y - m[1].x) / s, 0.25 * s); }
  if (m[0].x > m[1].y && m[0].x > m[2].z) { let s = sqrt(1.0 + m[0].x - m[1].y - m[2].z) * 2.0; return vec4f(0.25 * s, (m[1].x + m[0].y) / s, (m[2].x + m[0].z) / s, (m[1].z - m[2].y) / s); }
  if (m[1].y > m[2].z) { let s = sqrt(1.0 + m[1].y - m[0].x - m[2].z) * 2.0; return vec4f((m[1].x + m[0].y) / s, 0.25 * s, (m[2].y + m[1].z) / s, (m[2].x - m[0].z) / s); }
  let s = sqrt(1.0 + m[2].z - m[0].x - m[1].y) * 2.0; return vec4f((m[2].x + m[0].z) / s, (m[2].y + m[1].z) / s, 0.25 * s, (m[0].y - m[1].x) / s);
}
/** Rotation whose y runs along up, with z as near to front as that allows. */
fn frameOf(up: vec3f, front: vec3f) -> vec4f { let x = normalize(cross(up, front)); return axes(mat3x3f(x, up, cross(x, up))); }
/** The shortest way from one direction to another. */
fn arc(a: vec3f, b: vec3f) -> vec4f { let u = normalize(a); let v = normalize(b); return normalize(vec4f(cross(u, v), 1.00001 + dot(u, v))); }

/** Bends a limb of two bones so that it ends at a point; its joint points towards the pole. */
fn limb(a: u32, to: vec3f, pole: vec3f) {
  let la = distance(P[a], P[a + 1u]); let lb = distance(P[a + 1u], P[a + 2u]); let way = to - P[a];
  let d = clamp(length(way), abs(la - lb) + 0.01, la + lb - 0.003); let dir = normalize(way); let along = (la * la + d * d - lb * lb) / (2.0 * d);
  let mid = P[a] + dir * along + normalize(pole - dir * dot(pole, dir)) * sqrt(max(la * la - along * along, 0.0)); let end = P[a] + dir * d;
  let first = arc(P[a + 1u] - P[a], mid - P[a]); let second = qmul(arc(qrot(first, P[a + 2u] - P[a + 1u]), end - mid), first);
  Q[a] = normalize(qmul(first, Q[a])); Q[a + 1u] = normalize(qmul(second, Q[a + 1u])); P[a + 1u] = mid; P[a + 2u] = end;
}
/** Brings a hand somewhere: the wrist, then which way fingers and palm point. The forearm takes half of the twist. */
fn hand(arm: u32, to: vec3f, fingers: vec3f, palm: vec3f, pole: vec3f, share: f32) {
  let h = arm + 2u; let f = arm + 1u; let was = P[h]; let old = Q[h]; let carried = qmul(qinv(Q[f]), old);
  let x = normalize(fingers); let y = normalize(palm - x * dot(palm, x));
  limb(arm, mix(was, to, share), pole);
  let want = qmix(old, axes(mat3x3f(x, y, cross(x, y))), share); let along = normalize(P[h] - P[f]); let more = qmul(want, qinv(qmul(Q[f], carried)));
  Q[f] = normalize(qmul(qmix(vec4f(0, 0, 0, 1), normalize(vec4f(along * dot(more.xyz, along), more.w + 1e-5)), 0.5), Q[f]));
  let by = qmul(want, qinv(old)); Q[h] = want; let first = select(FINGERS_R, FINGERS_L, arm == ARM_L);
  for (var i = first; i < first + 10u; i++) { P[i] = P[h] + qrot(by, P[i] - was); Q[i] = qmul(by, Q[i]); }
}
/** The hollow of a hand to a place, then fingers and palm. */
fn palm(arm: u32, at: vec3f, fingers: vec3f, side: vec3f, pole: vec3f, share: f32) {
  let x = normalize(fingers); let y = normalize(side - x * dot(side, x)); hand(arm, at - x * 0.085 - y * 0.03, x, y, pole, share);
}
/** A hand closed round a stick, thumb towards 'axis'. s: 1 left, -1 right. */
fn grip(arm: u32, s: f32, at: vec3f, axis: vec3f, towards: vec3f, pole: vec3f, share: f32) {
  let a = normalize(axis); let x = normalize(towards - a * dot(towards, a)); palm(arm, at, x, cross(-s * a, x), pole, share);
}
/** What is held over a head tips less than the head. */
fn level() -> vec4f { return qmix(face, vec4f(0, 0, 0, 1), 0.7); }
/** From the base of the neck, turned with the chest. */
fn upon(v: vec3f) -> vec3f { return P[NECK] + qrot(chest, v); }
/** 0, and 1 for a while once per period: up by 'rise', down at 'until', shares of the period. */
fn once(period: f32, rise: f32, until: f32) -> f32 { let f = fract(clock / period + own.w); return smoothstep(0.0, rise, f) * (1.0 - smoothstep(until, until + rise, f)); }

fn dice(k: f32, n: f32) -> f32 { return fract(sin(k * 12.9898 + n * 78.233 + own.x * 37.7) * 43758.5); }
/** Something done every 'mean' seconds, half as long or half as long again: how often so far, and seconds since the last time. */
fn beat(mean: f32) -> vec2f {
  let c = clock / mean; let k = floor(c); let at = k + 0.5 * dice(k, mean); let last = k - 1.0;
  return select(vec2f(last, (c - last - 0.5 * dice(last, mean)) * mean), vec2f(k, (c - at) * mean), c >= at);
}
/** For a few seconds people keep to what they look at (x), or look away from it: how far to the left and up. */
fn away(k: f32) -> vec3f {
  let off = vec3f(0.3, select(-1.0, 1.0, dice(k, 2.0) > 0.5) * (0.3 + 0.45 * dice(k, 3.0)), 0.22 * dice(k, 4.0) - 0.17);
  return select(off, vec3f(1, 0.1 * dice(k, 3.0) - 0.05, 0), dice(k, 1.0) < 0.6);
}
fn aim(to: vec2f, b: vec2f, freely: f32, late: f32, takes: f32) -> vec2f { let a = mix(vec3f(1, 0, 0), mix(away(b.x - 1.0), away(b.x), smoothstep(0.0, takes, b.y - late)), freely); return to * a.x + a.yz; }
/** The leg that carries most of somebody: 1 the left, -1 the right. They take turns. */
fn stands(k: f32) -> f32 { return select(-1.0, 1.0, fract(k * 0.5) < 0.25) * (0.7 + 0.3 * dice(k, 5.0)); }
/** Where a foot is put down: aside, ahead, and how far it turns out. */
fn place(k: f32, n: f32) -> vec3f { return vec3f(0.06 * dice(k, n) - 0.045, 0.13 * dice(k, n + 1.0) - 0.04, 0.12 + 0.42 * dice(k, n + 2.0)); }
/** The same on the way there, lifted (w): a foot moves once the other one carries. s: 1 left, -1 right. */
fn shuffle(b: vec2f, s: f32) -> vec4f {
  let free = stands(b.x) * s < 0.0; let k = select(b.x - 1.0, b.x, free); let u = select(1.0, smoothstep(0.7, 1.15, b.y), free);
  return vec4f(mix(place(k - 2.0, 20.0 + 10.0 * s), place(k, 20.0 + 10.0 * s), u), 0.12 * u * (1.0 - u));
}

/** Does what a hand is there to do. s: 1 left, -1 right. */
fn hold(arm: u32, s: f32, kind: i32, w: f32) {
  let shoulder = P[arm];
  switch (kind) {
    // In up to the knuckles.
    case POCKET: { hand(arm, P[0] + vec3f(s * (hipped + 0.034), 0.075, 0.03), vec3f(-0.4 * s, -0.9, 0.12), vec3f(-s, 0, -0.1), vec3f(0.12 * s, -0.1, -1), w); }
    // The arm swings as before, past the hip.
    case HANDLE: { let at = P[arm + 2u]; hand(arm, vec3f(P[0].x + s * max(s * (at.x - P[0].x), hipped + 0.065), at.yz), vec3f(0.08 * s, -1, 0.1), vec3f(-s, 0, 0.15), vec3f(0.4 * s, 0, -1), w); }
    case UMBRELLA: {
      let at = P[NECK] + vec3f(s * (0.213 + 0.03 * own.x), -0.29 + 0.11 * own.y - 0.05 * slung(), 0.18 + 0.05 * own.z);
      grip(arm, s, at, over - at, at - shoulder + vec3f(-0.16 * s, 0.29, 0.02), vec3f(0.2 * s, -1, -0.3), w);
    }
    // Past the knees of somebody who squats.
    case PHONE: { palm(arm, upon(vec3f(s * (0.036 + select(0.05, 0.0, joined) * own.x), -0.17 - 0.08 * own.y, 0.31) + (1.0 - smoothstep(0.4, 0.8, P[0].y)) * vec3f(0, 0.02, 0.06)), vec3f(-0.5 * s, 0.72, 0.42), vec3f(-0.15 * s, 0.5, -0.85), vec3f(0.3 * s, -1, -0.15), w); }
    case EAR: { palm(arm, P[HEAD] + qrot(face, vec3f(0.098 * s, 0.035, 0.045)), qrot(face, vec3f(-0.05 * s, 0.86, -0.5)), qrot(face, vec3f(-s, 0, 0.15)), vec3f(0.45 * s, -1, 0.2), w); }
    case SMOKE: {
      let k = once(11.0, 0.07, 0.2); let low = select(shoulder + vec3f(0.07 * s, -0.47, 0.1), upon(vec3f(0.24 * s, -0.17, 0.2)), own.y > 0.45);
      let x = normalize(mix(vec3f(-0.25 * s, select(-0.9, 1.1, own.y > 0.45), 0.6), vec3f(-0.62 * s, 0.74, -0.05), k)); let y = mix(vec3f(-s, 0.05, 0.15), vec3f(0, 0.1, -1), k);
      palm(arm, mix(low, mouth - x * 0.045 - vec3f(0, 0.002, -0.022), k) + vec3f(0.05 * s, 0, 0.05) * sin(k * 3.1416), x, y, vec3f(0.2 * s, -1, -0.3), w);
    }
    case CUP: {
      let k = once(14.0, 0.08, 0.16); let up = normalize(mix(vec3f(0, 1, 0), vec3f(0, 0.8, -0.6), k));
      grip(arm, s, mix(upon(vec3f(0.07 * s, -0.3, 0.25)), mouth - up * 0.075 + vec3f(0, 0.004, 0.02), k), up, vec3f(-0.6 * s, 0, 0.75), vec3f(0.25 * s, -1, -0.2), w);
    }
    case BOWL: { palm(arm, upon(vec3f(0.05 * s, -0.2, 0.24)), vec3f(-0.6 * s, 0.05, 0.8), vec3f(0, 1, 0), vec3f(0.25 * s, -1, -0.1), w); }
    case STICKS: {
      let k = once(3.4, 0.16, 0.42); let x = normalize(mix(vec3f(-0.72 * s, -0.55, 0.05), vec3f(-0.72 * s, 0.05, -0.6), k)); let side = normalize(vec3f(-0.3 * s, -0.7, -0.55)); let y = normalize(side - x * dot(side, x));
      let tip = mix(upon(vec3f(-0.05 * s, -0.115, 0.245)), mouth + vec3f(0, 0, 0.012), k); palm(arm, tip - x * 0.165 - y * 0.03 + cross(x, y) * 0.028, x, side, vec3f(0.4 * s, -1, -0.1), w);
    }
    case LOAD: { palm(arm, front + vec3f(0.2 * s, -0.02, 0.01), vec3f(-0.12 * s, -0.3, 0.95), vec3f(-s, 0.3, 0), vec3f(0.3 * s, -0.7, -0.7), w); }
    case BAR: { palm(arm, vec3f(0.19 * s, 0.955, 0.42), vec3f(-0.15 * s, -0.25, 0.95), vec3f(0, -0.95, -0.3), vec3f(0.6 * s, -0.8, -0.4), w); }
    case BROOM: {
      let sweep = sin(clock * 3.6); let low = vec3f(0.13 + 0.1 * sweep, 0.84, 0.36); let high = upon(vec3f(-0.03 + 0.03 * sweep, -0.27, chested + 0.11)); let stick = normalize(high - low);
      if (s > 0.0) { grip(arm, s, low, stick, vec3f(-0.8, 0, 0.6), vec3f(0.7, -0.5, -0.4), w); } else { grip(arm, s, low + stick * min(distance(high, low), 0.5), stick, vec3f(0.8, 0, 0.6), vec3f(-0.8, -0.7, -0.2), w); }
    }
    case COVER: { palm(arm, P[HEAD] + qrot(level(), vec3f(0.13 * s, 0.235, 0.07)), vec3f(-0.35 * s, -0.05, 0.9), vec3f(-0.5 * s, 0.85, 0), vec3f(s, -0.35, 0.25), w); }
    case PAGE: { palm(arm, front + qrot(turn(vec3f(1, 0, 0), -0.4), vec3f(0.27 * s, 0.02, 0.04)), vec3f(-0.35 * s, 0.6, 0.55), vec3f(-s, 0, 0.2), vec3f(0.25 * s, -1, -0.1), w); }
    case CAMERA: { palm(arm, eyes + qrot(face, vec3f(0.066 * s, -0.02, 0.1)), vec3f(-0.3 * s, 0.75, 0.45), vec3f(-0.95 * s, 0, -0.2), vec3f(0.35 * s, -1, 0), w); }
    case STRAP: { palm(arm, upon(vec3f(0.135 * s, -0.19, chested + 0.01)), vec3f(-0.4 * s, 0.9, 0.05), vec3f(0, 0.05, -1), vec3f(0.2 * s, -1, -0.25), w); }
    case SLING: { palm(arm, upon(vec3f(0.02, -0.2, chested + 0.03)), vec3f(-0.75 * s, 0.6, 0.05), vec3f(0, 0.05, -1), vec3f(0.3 * s, -1, -0.15), w); }
    case BEHIND: { hand(arm, P[0] + vec3f(s * 0.07, 0.02 + 0.03 * s, -0.19), vec3f(-0.85 * s, -0.5, -0.05), vec3f(0, 0.1, -1), vec3f(0.9 * s, 0.1, -0.7), w); }
    case RAIL: { palm(arm, vec3f(s * (0.1 + 0.06 * own.x), 1.07, 0.4 + 0.03 * s), vec3f(-0.8 * s, 0, 0.6), vec3f(0, -1, 0), vec3f(s, -0.4, -0.2), w); }
    case COLLAR: { palm(arm, upon(vec3f(0.02 * s, -0.12, chested + 0.01)), vec3f(-0.6 * s, 0.75, -0.1), vec3f(0, 0.1, -1), vec3f(0.3 * s, -1, 0.1), w); }
    // The grips of a handlebar, from its saddle.
    case BARS: { grip(arm, s, P[0] + vec3f(0.29 * s, 0.13, 0.49), vec3f(-s, 0.05, 0.1), vec3f(0, -0.35, 0.95), vec3f(0.7 * s, -1, -0.3), w); }
    // Hand in hand, the other half a step behind or ahead.
    case LEAD: { palm(arm, vec3f(0.3 * s, 0.8, -0.09), vec3f(0.25 * s, -1, -0.1), vec3f(0, 0, -1), vec3f(0.3 * s, 0, -1), w); }
    case LED: { palm(arm, vec3f(0.28 * s, 0.8, 0.09), vec3f(0.25 * s, -1, 0.1), vec3f(0, 0, 1), vec3f(0.3 * s, 0, -1), w); }
    default: {}
  }
}

/** Sets a foot down where it was before the hips moved, or elsewhere. */
fn foot(thigh: u32, hips: vec3f, undo: vec4f, by: vec3f, turned: vec4f) {
  let f = thigh + 2u; let ankle = hips + qrot(undo, P[f] - P[0]); let toe = qrot(undo, P[f + 1u] - P[f]); let way = qmul(turned, undo);
  limb(thigh, ankle + by, vec3f(select(-0.12, 0.12, thigh == 14u), 0, 1));
  Q[f] = normalize(qmul(way, Q[f])); Q[f + 1u] = normalize(qmul(way, Q[f + 1u])); P[f + 1u] = P[f] + qrot(turned, toe);
}

/** How a foot pinned to a place (w: its turn) is held. The heel of one far behind comes off the ground before the leg is straight. */
fn held(thigh: u32, at: vec4f, lift: f32, undo: vec4f) -> vec4f {
  let way = qmul(turn(vec3f(0, 1, 0), at.w), undo); let toe = qrot(way, P[thigh + 3u] - P[thigh + 2u]); let to = at.xyz - toe - P[thigh]; let d = length(to);
  let side = normalize(cross(vec3f(0, 1, 0), toe)); let gain = dot(to / d, cross(side, toe)); let over = d - 0.965 * (distance(P[thigh], P[thigh + 1u]) + distance(P[thigh + 1u], P[thigh + 2u]));
  return qmul(turn(side, min(max(over, 0.0) / max(gain, 0.03), max(1.05 - asin(-toe.y / length(toe)), 0.0)) * smoothstep(0.0, -0.15, to.z) + lift), way);
}
/** How far the hip has to come down for the leg to get there, never quite straight. */
fn short(thigh: u32, to: vec3f) -> f32 {
  let l = distance(P[thigh], P[thigh + 1u]) + distance(P[thigh + 1u], P[thigh + 2u]); let way = P[thigh] - to; let s = length(way) / l; let near = s - 0.965;
  let r = l * select(s, 0.9975 - 0.0325 * exp(-near / 0.0325), near > 0.0); return way.y - sqrt(max(r * r - dot(way.xz, way.xz), 0.04));
}
/** How far the hip may rise until the leg is as straight as in somebody who stands. */
fn rise(thigh: u32, to: vec3f) -> f32 {
  let l = 0.99 * (distance(P[thigh], P[thigh + 1u]) + distance(P[thigh + 1u], P[thigh + 2u])); let way = P[thigh] - to;
  return sqrt(max(l * l - dot(way.xz, way.xz), 0.0)) - way.y;
}
/** Bends a leg to a pinned foot, or as near to it as it gets on the ground; the knee goes on pointing as recorded. */
fn pin(thigh: u32, at: vec4f, way: vec4f) {
  let f = thigh + 2u; let toe = qrot(way, P[f + 1u] - P[f]); let l = 0.9975 * (distance(P[thigh], P[thigh + 1u]) + distance(P[thigh + 1u], P[f]));
  var to = at.xyz - toe - P[thigh]; to = vec3f(to.xz * min(1.0, sqrt(max(l * l - to.y * to.y, 0.01)) / max(length(to.xz), 0.01)), to.y).xzy;
  limb(thigh, P[thigh] + to, qrot(qmul(turn(vec3f(0, 1, 0), at.w * 0.5), Q[thigh]), vec3f(0, 1, 0)));
  Q[f] = normalize(qmul(way, Q[f])); Q[f + 1u] = normalize(qmul(way, Q[f + 1u])); P[f + 1u] = P[f] + toe;
}
/** Toes bend where they would go into the ground. */
fn tread(thigh: u32, body: u32, ground: f32) {
  let b = thigh + 3u; let ball = rest[body + b * 3u + 1u].xyz; let ahead = normalize((ball - rest[body + b * 3u - 2u].xyz) * vec3f(1, 0, 1));
  let tip = qrot(qmul(Q[b], qinv(rest[body + b * 3u + 2u])), ahead * ${TOES.toFixed(3)} - vec3f(0, ball.y, 0)); let l = length(tip); let to = ground - P[b].y;
  if (tip.y < to) { Q[b] = normalize(qmul(turn(normalize(cross(tip, vec3f(0, 1, 0))), min(asin(clamp(to / l, -1.0, 1.0)) - asin(tip.y / l), 1.0)), Q[b])); }
}

@compute @workgroup_size(8) fn pose(@builtin(global_invocation_id) id: vec3u) {
 if (id.x >= F.count) { return; }
  let slot = who[id.x] & 0xffffu; fresh = (who[id.x] >> 31u) == 1u;
  let at = slot * ${CHANNELS}u;
  let m0 = people[at]; let m1 = people[at + 1u]; let m2 = people[at + 2u]; let m3 = people[at + 3u]; let m4 = people[at + 4u]; let m5 = people[at + 5u]; let m6 = people[at + 6u]; let m7 = people[at + 7u]; let m8 = people[at + 8u]; let m9 = people[at + 9u]; let m10 = people[at + 10u]; let m11 = people[at + 11u]; let pinned = m10.y > 0.5;
  let size = m1.x; let seed = m1.z; let body = u32(m1.w) * F.bones * 3u; let t = F.time + seed * 97.0;
  let a = cut(m2.x, m2.y); let b = cut(m2.z, m2.w); let c = cut(m3.y, m3.z);
  let right = i32(m4.x) % 32; let left = i32(m4.x) / 32;
  clock = t; own = fract(seed * vec4f(57.31, 131.7, 311.3, 733.9)); build = fract(seed * vec4f(97.13, 173.3, 419.9, 911.1));
  let wide = m7.y; let stout = smoothstep(0.004, 0.018, m1.y);
  let bend = 0.34 * m7.x + 0.2 * m7.z + BENT[right] * m3.w + BENT[left] * m7.w * step(BENT[right], 0.0); let bow = max(BOWED[right] * m3.w, BOWED[left] * m7.w) + 0.16 * m7.z;

  // A raincoat adds to it.
  let coated = m5.z; let broad = wide + 0.1 * stout; joined = right == left;
  hipped = mix(rest[body + 1u].w, rest[body + 10u].w, coated) * broad; waisted = (rest[body + 4u].w + 0.02 * coated) * broad; chested = (rest[body + 7u].w + 0.016 * coated) * mix(1.0, wide, 0.7) + 0.2 * stout * rest[body + 7u].w;
  // The pelvis rides as high as this body's legs carry it.
  let leg = length(rest[body + 45u].xyz) + length(rest[body + 48u].xyz);
  P[0] = mix(root(a) * (leg / clips[u32(m2.x)].z), root(b) * (leg / clips[u32(m2.z)].z), m3.x) - vec3f(0, m10.z, 0);
  let hips = P[0];
  // Nobody stands on both legs alike: the weight goes from one to the other. Some lean on a wall.
  let still = smoothstep(0.85, 0.98, hips.y / leg) * smoothstep(0.3, 0.04, m5.x) * (1.0 - max(m5.w, 0.0));
  let lean = max(-m5.w, 0.0) * still; let shift = beat(13.0); let shifted = smoothstep(0.0, 1.4, shift.y);
  let weight = (select(mix(stands(shift.x - 1.0), stands(shift.x), shifted), m10.y - 2.0, pinned) + 0.12 * noise(t * 0.4)) * still;
  let tilt = weight * (0.07 + 0.045 * own.y) * (1.0 - lean);
  let left_foot = shuffle(shift, 1.0); let right_foot = shuffle(shift, -1.0);
  // Eyes go first, then the head, then a little of the chest; not up from what they read.
  let glances = beat(4.0); let freely = (1.0 - smoothstep(0.08, 0.25, bow)) * mix(0.4, 1.0, smoothstep(0.3, 0.04, m5.x)) * select(1.0, 0.45, right == UMBRELLA || left == UMBRELLA);
  let sees = aim(m4.yz, glances, freely, 0.0, 0.07); let faces = aim(m4.yz, glances, freely, 0.2, 0.55); let turns = aim(m4.yz, glances, freely, 0.38, 1.0);
  let railed = m3.w * f32(right == RAIL) * still;
  P[0] += vec3f(weight * 0.055, -0.006 * still - 0.014 * abs(weight) - 0.045 * lean, -0.17 * lean - 0.1 * railed + mix(right_foot.y, left_foot.y, 0.5 + 0.5 * weight) * select(0.6, 0.0, pinned) * still * (1.0 - lean));
  var upright = vec4f(0, 0, 0, 1); var astray = 0.0;
  for (var i = 0u; i < F.moved; i++) {
    var q = joint(a, i);
    if (m3.x > 0.001) { q = qmix(q, joint(b, i), m3.x); }
    let arm_l = (i >= ARM_L - 1u && i < ARM_R - 1u) || (i >= FINGERS_L && i < FINGERS_R); let arm_r = (i >= ARM_R - 1u && i < u32(THIGH_L)) || i >= FINGERS_R;
    let kind = select(0, select(right, left, arm_l), arm_l || arm_r); let share = select(m3.w, m7.w, arm_l);
    if (kind == 1 && share > 0.001) { q = qmix(q, joint(c, i), share); }
    if (i == 0u) { upright = normalize(qmul(turn(vec3f(0, 0, 1), -m5.y), q)); Q[0] = normalize(qmul(qmul(turn(vec3f(0, 0, 1), tilt), turn(vec3f(1, 0, 0), -0.06 * lean)), upright)); continue; }
    var r = rest[body + i * 3u]; let up = u32(r.w);
    // Fingers close from flat, the thumb less; those of a free hand hang half closed, the little one most, and apart.
    if (i >= FINGERS_L) {
      let k = (i - FINGERS_L) % 10u; let flat = qmul(qinv(rest[body + up * 3u + 2u]), rest[body + i * 3u + 2u]);
      let apart = select(0.0, select(0.13, -0.13, arm_l) * (0.7 + 0.6 * own.z) * (f32(k / 2u) - 2.35), k >= 2u && k % 2u == 0u);
      q = qmix(q, qmul(flat, qmul(turn(vec3f(0, 1, 0), apart), turn(vec3f(0, 0, 1), select(0.3 + 0.05 * f32(k / 2u) + 0.15 * f32(k % 2u) + 0.15 * own.w, 0.2, k < 2u)))), select(0.8, 0.35, kind == 1));
      if (kind > 1) { q = qmix(q, qmul(flat, turn(vec3f(0, 0, 1), CLOSED[kind] * select(1.0, 0.35, k < 2u))), share); }
    }
    // Broad people have their arms and legs further apart.
    if (i == 6u || i == 10u || i == ARM_L || i == ARM_R) { r = vec4f(r.xyz * wide, r.w); } else if (i == u32(THIGH_L) || i == u32(THIGH_R)) { r = vec4f(r.xyz * mix(1.0, wide, 0.6), r.w); }
    Q[i] = normalize(qmul(Q[up], q)); P[i] = P[up] + qrot(Q[up], r.xyz);
    if (i == 1u || i == 2u) { Q[i] = normalize(qmul(turn(vec3f(0, 0, 1), -0.8 * tilt), Q[i])); }
    // Whoever leans forward already stoops no further.
    if (i >= 1u && i <= 3u) { Q[i] = normalize(qmul(turn(vec3f(1, 0, 0), bend / 3.0 * smoothstep(0.65, 0.25, qrot(Q[i], vec3f(1, 0, 0)).z)), Q[i])); }
    // Arms that hang do so close to the body, whatever the build of whoever was recorded.
    if (i == ARM_L || i == ARM_R || i == ARM_L + 1u || i == ARM_R + 1u) {
      let s = select(-1.0, 1.0, arm_l); let upper = select(i - 1u, i, i == ARM_L || i == ARM_R);
      if (upper == i) { let d = normalize(qrot(Q[i], rest[body + (i + 1u) * 3u].xyz)); astray = s * 0.7 * max(atan2(s * d.x, -d.y) - 0.14, 0.0) * smoothstep(0.6, 0.9, -d.y); }
      Q[i] = normalize(qmul(turn(vec3f(0, 0, 1), select(astray, -astray, upper == i)), Q[i]));
    }
    // Idle arms never hang alike: one elbow is bent more, and its hand further ahead.
    if (arm_l || arm_r) { if (i == ARM_L || i == ARM_R || i == ARM_L + 1u || i == ARM_R + 1u) {
      let more = mix(dice(shift.x - 1.0, 9.0), dice(shift.x, 9.0), smoothstep(0.4, 1.6, shift.y)); let bent = (0.04 + 0.36 * select(1.0 - more, more, arm_l)) * still * (1.0 - select(0.0, share, kind > 0));
      if (i == ARM_L || i == ARM_R) { Q[i] = normalize(qmul(turn(vec3f(1, 0, 0), 0.3 * bent), Q[i])); }
      else { Q[i] = normalize(qmul(qmul(turn(vec3f(0, 1, 0), select(0.6, -0.6, arm_l) * bent), turn(vec3f(1, 0, 0), -bent)), Q[i])); }
    } }
    // Shoulders go up in the rain.
    if (i == 6u || i == 10u) { Q[i] = normalize(qmul(turn(vec3f(0, 0, 1), select(-0.2, 0.2, i == 6u) * m7.z), Q[i])); }
    // The glance is shared out from the chest to the head, and the eyes do the rest; who has a phone at the ear hardly turns.
    if (i == 3u || i == 4u || i == 5u) {
      let k = select(select(0.44, 0.25, i == 4u), 0.15, i == 3u); let to = select(faces, turns, i == 3u);
      let look = qmul(turn(vec3f(0, 1, 0), to.x * k * select(1.0, 0.3, right == EAR || left == EAR)), turn(vec3f(1, 0, 0), bow * select(1.25 * k, k, i == 3u) - to.y * k - select(0.4, 0.0, i == 3u) * bend)); Q[i] = normalize(qmul(look, Q[i]));
      if (i == 5u && right < UMBRELLA && left < UMBRELLA) { Q[i] = normalize(qmul(turn(vec3f(0, 0, 1), 0.16 * freely * mix(dice(glances.x - 1.0, 8.0) - 0.5, dice(glances.x, 8.0) - 0.5, smoothstep(0.25, 1.1, glances.y))), Q[i])); }
    }
    // Nobody looks over their own back.
    if (i == 5u) {
      let ahead = qrot(qmul(Q[5], qinv(rest[body + 17u])), vec3f(0, 0, 1)); let front = qrot(qmul(Q[3], qinv(rest[body + 11u])), vec3f(0, 0, 1));
      let yaw = atan2(ahead.x * front.z - ahead.z * front.x, dot(ahead.xz, front.xz)); Q[5] = normalize(qmul(turn(vec3f(0, 1, 0), clamp(yaw, -1.15, 1.15) - yaw), Q[5]));
    }
  }

  if (pinned) {
    let undo = qmul(upright, qinv(Q[0])); let l = held(14u, m8, m11.x, undo); let r = held(18u, m9, m11.y, undo);
    let to = m8.xyz - qrot(l, P[17] - P[16]); let other = m9.xyz - qrot(r, P[21] - P[20]);
    // Kerbs take the hips down, long steps hardly.
    let down = clamp(max(short(14u, to), short(18u, other)), 0.0, 0.03 - min(min(m10.x, m10.w), 0.0)) - still * clamp(min(rise(14u, to), rise(18u, other)), 0.0, 0.05);
    for (var i = 0u; i < F.moved; i++) { P[i] = P[i] - vec3f(0, down, 0); }
    pin(14u, m8, l); pin(18u, m9, r); tread(14u, body, m10.x); tread(18u, body, m10.w);
  } else if (still > 0.001) {
    let undo = qmul(upright, qinv(Q[0])); let kicked = lean * step(0.6, own.x);
    foot(14u, hips, undo, left_foot.xwy * still + vec3f(0, 0, 0.1 * lean), turn(vec3f(0, 1, 0), left_foot.z * still));
    foot(18u, hips, undo, right_foot.xwy * vec3f(-1, 1, 1) * still + vec3f(0, 0, 0.05 * lean) + vec3f(0, 0.27, -0.2) * kicked, qmul(turn(vec3f(0, 1, 0), -right_foot.z * still), turn(vec3f(1, 0, 0), 1.0 * kicked)));
  }

  face = qmul(Q[HEAD], qinv(rest[body + HEAD * 3u + 2u])); chest = qmul(Q[SPINE2], qinv(rest[body + SPINE2 * 3u + 2u]));
  let skull = mix(vec3f(0.945, 0.955, 0.96), vec3f(1.055, 1.05, 1.045), build.xyz); crown = P[HEAD] + qrot(face, vec3f(0, 0.16, 0.03) * skull);
  eyes = P[HEAD] + qrot(face, ((rest[body + u32(EYE_L) * 3u + 1u].xyz + rest[body + u32(EYE_L + 1) * 3u + 1u].xyz) * 0.5 - rest[body + HEAD * 3u + 1u].xyz) * skull); mouth = eyes + qrot(face, vec3f(0, -0.068, 0.016));
  // An umbrella is held upright over the head, its shaft beside the ear, or rests on the shoulder; and a little into the wind.
  let gust = vec2f(F.windX * cos(m0.w) - F.windZ * sin(m0.w), F.windX * sin(m0.w) + F.windZ * cos(m0.w));
  over = crown + vec3f((0.225 + 0.035 * own.z) * select(1.0, -1.0, right == UMBRELLA) + 0.012 * noise(t * 0.8), 0.42 - 0.04 * slung(), mix(0.05 + 0.12 * own.w, -0.2, slung()) + 0.012 * noise(t * 0.7 + 9.0)) - vec3f(gust.x, 0, gust.y) * 0.012;
  front = P[0] + vec3f(0, 0.15 + 0.05 * own.x, 0.31); if (right == PAGE) { front = upon(vec3f(0, -0.2, 0.35)); } if (right == CAMERA) { front = eyes + qrot(face, vec3f(0, 0, 0.1)); }
  if (right == CROSSED) {
    // One hand lies under the other arm, the other on top of it.
    let s = select(-1.0, 1.0, own.y > 0.5); let under = select(ARM_R, ARM_L, s > 0.0); let top = select(ARM_L, ARM_R, s > 0.0);
    palm(under, upon(vec3f(-0.13 * s, -0.27, chested)), vec3f(-0.95 * s, 0.05, -0.25), vec3f(0, 0.1, -1), vec3f(s, -1, 0.35), m3.w);
    palm(top, mix(P[under], P[under + 1u], 0.58) + qrot(chest, vec3f(0.015 * s, 0.01, 0.06)), vec3f(0.55 * s, 0.75, -0.4), vec3f(0.5 * s, 0, -0.85), vec3f(-s, -1, 0.4), m3.w);
  } else {
    if (left > 1 && m7.w > 0.001) { hold(ARM_L, 1.0, left, m7.w); }
    if (right > 1 && m3.w > 0.001) { hold(ARM_R, -1.0, right, m3.w); }
  }

  // Face: turn from the pose at rest, carried by the head.
  let blink = max(max(smoothstep(0.985, 0.994, sin(t * 1.7 + 0.6 * noise(t * 0.31))), smoothstep(0.99, 0.996, sin(t * 0.73 + 2.0))), smoothstep(0.0, 0.05, glances.y) * smoothstep(0.24, 0.1, glances.y) * step(0.5, dice(glances.x, 7.0)) * freely);
  // Once the head is there they rest on somebody's face, and move a little between their eyes and mouth.
  let flick = floor(t * 1.3); let sight = vec2f(clamp(sees.x - 0.15 * turns.x - 0.69 * faces.x, -0.5, 0.5) + 0.05 * noise(flick * 7.7), clamp(sees.y - 0.15 * turns.y - 0.69 * faces.y, -0.35, 0.35) + 0.035 * noise(flick * 3.1) - 0.9 * bow);
  let chat = m4.w * max(0.0, 0.5 + 0.5 * noise(t * 7.0)) * smoothstep(-0.5, 0.2, noise(t * 1.1));
  for (var i = JAW; i < HEM; i++) {
    let r = rest[body + u32(i) * 3u + 1u].xyz; let rq = rest[body + u32(i) * 3u + 2u]; let head = rest[body + HEAD * 3u + 1u].xyz;
    var by = vec4f(0, 0, 0, 1); var p = r;
    if (i == JAW) { by = turn(vec3f(1, 0, 0), 0.004 + 0.085 * chat); }
    else if (i < LID_L) { by = qmul(turn(vec3f(0, 1, 0), sight.x), turn(vec3f(1, 0, 0), -sight.y)); }
    else { let eye = rest[body + u32(i - 2) * 3u + 1u].xyz; by = turn(vec3f(1, 0, 0), 0.62 * max(blink, 0.17 + 0.15 * fract(seed * 7.3) + clamp(-sight.y, -0.15, 0.4))); p = eye + qrot(by, r - eye); }
    Q[i] = qmul(face, qmul(by, rq)); P[i] = P[HEAD] + qrot(face, (p - head) * skull);
  }

  // Hem: pushed out by the thighs a moment late, dragged by the walk, stirred by the wind.
  if (m5.z > 0.25) {
    let late = either(m3.x > 0.5, cut(m2.x, m2.y - 2.0), cut(m2.z, m2.w - 2.0));
    let legs = array<vec3f, 2>(qrot(qmul(Q[0], joint(late, 14u)), vec3f(1, 0, 0)), qrot(qmul(Q[0], joint(late, 18u)), vec3f(1, 0, 0)));
    let now = array<vec3f, 2>(qrot(Q[THIGH_L], vec3f(1, 0, 0)), qrot(Q[THIGH_R], vec3f(1, 0, 0)));
    let stir = 0.035 * (noise(t * 1.9) + noise(t * 4.3) * 0.5) * (1.0 + length(vec2f(F.windX, F.windZ)) * 0.3);
    let fl = vec2f(atan2(now[0].z, -now[0].y), atan2(now[1].z, -now[1].y)); let ll = vec2f(atan2(legs[0].z, -legs[0].y), atan2(legs[1].z, -legs[1].y));
    let ahead = max(max(fl.x, fl.y), 0.6 * max(ll.x, ll.y)); let behind = min(min(fl.x, fl.y), min(ll.x, ll.y));
    let drag = 0.05 * m5.x;
    let level = qmul(turn(vec3f(0, 0, 1), -m5.y * 0.5), vec4f(0, 0, 0, 1));
    let angles = vec4f(max(ahead * 1.08 + 0.02 * m5.x, -0.02 - drag * 0.5) + stir, min(behind * 0.9, 0.5 * max(m5.w, 0.0)) - drag + stir * 1.4, max(0.0, atan2(now[0].x, -now[0].y) * 0.8 - 0.06) + stir * 0.6, max(0.0, atan2(-now[1].x, -now[1].y) * 0.8 - 0.06) - stir * 0.6);
    for (var i = 0; i < 4; i++) {
      let k = HEM + i; var q = turn(vec3f(1, 0, 0), -angles[i]);
      if (i >= 2) { q = qmul(turn(vec3f(1, 0, 0), -0.8 * clamp(max(fl[i - 2], ll[i - 2] * 0.6), -0.5, 1.0)), turn(vec3f(0, 0, 1), select(-1.0, 1.0, i == 2) * angles[i])); }
      // It turns about a line in the cloth, or it would be lifted.
      let spread = vec3f(broad, 1, mix(1.0, wide, 0.7) + 0.1 * stout); let inside = array<vec3f, 4>(vec3f(0, 0, -0.06), vec3f(0, 0, 0.04), vec3f(-0.08, 0, 0), vec3f(0.08, 0, 0))[i] * spread;
      Q[k] = qmul(level, q); P[k] = P[0] + qrot(qmul(Q[0], qinv(rest[body + 2u])), (rest[body + u32(k) * 3u + 1u].xyz - rest[body + 1u].xyz) * spread - inside) + qrot(Q[k], inside);
    }
  } else { for (var i = HEM; i < HEM + 4; i++) { Q[i] = Q[0]; P[i] = P[0]; } }

  let first = slot * (F.bones + ${SOCKETS}u) * 3u;
  for (var i = 0u; i < F.bones; i++) {
    var grown = select(vec3f(1), skull, i == u32(HEAD) || (i >= u32(JAW) && i < u32(HEM))); if (i == u32(JAW)) { grown *= vec3f(0.95 + 0.1 * build.w, 0.96 + 0.09 * own.y, 1); }
    // Trunk, then limbs; a belly grows forwards from the spine.
    if (i < u32(NECK) || i == 6u || i == 10u || i >= u32(HEM)) { let low = i == 0u || i >= u32(HEM); let belly = stout * select(0.0, 1.0, i <= 2u || low); grown = vec3f(wide + 0.1 * belly, 1, mix(1.0, wide, 0.7) + select(0.26, 0.1, low) * belly); }
    else if (i >= u32(THIGH_L) && i < FINGERS_L && i != 16u && i != 17u && i != 20u && i != 21u) { let thick = mix(1.0, wide, 0.7) + 0.05 * stout; grown = vec3f(thick, 1, thick); }
    else if (i == ARM_L || i == ARM_L + 1u || i == ARM_R || i == ARM_R + 1u) { grown = vec3f(1, 1, wide + 0.06 * stout); }
    let q = qmul(Q[i], qinv(rest[body + i * 3u + 2u])); emit(first + i * 3u, q, P[i] - qrot(q, rest[body + i * 3u + 1u].xyz * grown), m0, size, grown);
  }

  // Things in hand keep upright by themselves rather than following every turn of the wrist.
  let sockets = first + F.bones * 3u;
  let palmR = P[HAND_R] + qrot(Q[HAND_R], vec3f(0.085, 0.03, 0.0)); let palmL = P[HAND_L] + qrot(Q[HAND_L], vec3f(0.085, 0.03, 0.0));
  let brolly = select(palmL, palmR, right == UMBRELLA); let shaft = normalize(over - brolly); let round = own.x * TAU; let spread = 0.86 + 0.32 * build.z; let canopy = frameOf(shaft, vec3f(sin(round), 0, cos(round))); let hub = brolly + shaft * 0.07;
  emit(sockets, canopy, hub, m0, size, vec3f(spread, 1, spread));
  emit(sockets + 3u, Q[HAND_R], palmR, m0, size, vec3f(1));
  emit(sockets + 6u, Q[HAND_L], palmL, m0, size, vec3f(1));
  // The screen leans back less than it would to face the eyes.
  let hand_p = select(select(palmR, palmL, left == PHONE || left == EAR), (palmR + palmL) * 0.5, joined); let gaze = normalize((crown - vec3f(0, 0.08, 0) - hand_p) * vec3f(1, 0.45, 1) + vec3f(0, 0, 1e-3)); let tall = normalize(cross(gaze, normalize(cross(vec3f(0, 1, 0), gaze))));
  if (right == EAR || left == EAR) { emit(sockets + 9u, qmul(face, frameOf(normalize(vec3f(0, 0.9, -0.42)), vec3f(select(1.0, -1.0, left == EAR), 0, 0))), hand_p, m0, size, vec3f(1)); }
  else { emit(sockets + 9u, frameOf(tall, gaze), hand_p + gaze * 0.015 + tall * select(0.0, 0.03, joined), m0, size, vec3f(1)); }
  emit(sockets + 12u, level(), P[HEAD], m0, size, skull);
  // What is worn on the back is made to begin 11 cm behind the spine; it sinks in a little.
  emit(sockets + 15u, chest, P[SPINE2] + qrot(chest, vec3f(0, 0, 0.125 - rest[body + 13u].w * mix(1.0, wide, 0.7))), m0, size, vec3f(1));
  let hung = select(vec4f(palmR, P[ARM_R].z), vec4f(palmL, P[ARM_L].z), left == HANDLE && right != HANDLE); let lag = clamp((hung.z - hung.w) * 0.7, -0.35, 0.35) + 0.03 * noise(t * 0.9);
  emit(sockets + 18u, qmul(turn(vec3f(0, 1, 0), 0.25 * (own.w - 0.5)), turn(vec3f(1, 0, 0), lag)), hung.xyz, m0, size, vec3f(1));
  // Drops let go of the rim now here, now there, and stay behind.
  for (var i = 0u; i < 2u; i++) {
    let turns = t / 0.74 + f32(i) * 0.43 + own.y; let fallen = fract(turns) * 0.74; let which = floor(fract(sin(floor(turns) * 91.7 + f32(i)) * 4375.85) * 8.0) * TAU / 8.0;
    let at = hub + qrot(canopy, vec3f(0, ${RIM.toFixed(3)}, 0)) - vec3f(0, 4.9 * fallen * fallen, m5.x * fallen);
    emit(sockets + 21u + i * 3u, qmul(canopy, turn(vec3f(0, 1, 0), which)), at, m0, size, vec3f(spread, 1, spread) * step(0.98, m6.w) * step(0.05, at.y));
  }
  emit(sockets + 27u, vec4f(0, 0, 0, 1), vec3f(0), m0, size, vec3f(1));
  emit(sockets + 30u, frameOf(normalize(palmR - palmL + vec3f(0, 1e-4, 0)), vec3f(0, 0, 1)), palmL, m0, size, vec3f(1));
  if (right == PAGE) { emit(sockets + 33u, turn(vec3f(1, 0, 0), -0.4), front, m0, size, vec3f(1)); } else if (right == CAMERA) { emit(sockets + 33u, face, front, m0, size, vec3f(1)); } else { emit(sockets + 33u, turn(vec3f(1, 0, 0), 0.03 * noise(t)), front, m0, size, vec3f(1)); }
  emit(sockets + 36u, vec4f(0, 0, 0, 1), palmL, m0, size, vec3f(1));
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
    this.bind = device.createComputePipelineAsync({ label: 'people.pose', layout: 'auto', compute: { module: device.createShaderModule({ label: 'pose', code: POSE_WGSL }), entryPoint: 'pose' } }).then((pipeline) => {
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
export function restOf({ avatars, parents }: Pick<PeopleAssets, 'avatars' | 'parents'>): Float32Array {
  const out = new Float32Array(avatars.length * parents.length * 12);
  avatars.forEach(({ bind, girth }, a) => {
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
      out.set([b[0]!, b[1]!, b[2]!, girth[i] ?? 0, b[3]!, b[4]!, b[5]!, b[6]!], k + 4);
    });
  });
  return out;
}
