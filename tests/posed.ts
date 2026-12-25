import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { type Avatar, type Clip, type Piece } from '../src/engine';
import { type Levels, type Stream, unpack } from '../src/engine/actors/people/assets';
import { CHANNELS, holds, POSE_WGSL, restOf } from '../src/engine/actors/people/poser';
import { compile } from './wgsl';

type V3 = readonly [number, number, number];

const read = <T>(name: string): T => JSON.parse(readFileSync(`public/assets/people/${name}`, 'utf8')) as T;
const bytes = (name: string): Uint8Array<ArrayBuffer> => new Uint8Array(readFileSync(`public/assets/people/${name}`));
export const info = read<{ avatars: Avatar[]; gear: Record<string, Levels>; bones: string[]; parents: number[]; moved: number; scale: number; streams: Record<string, Stream> }>('bodies.json');
const acts = read<{ clips: Clip[]; reach: number; frames: number; rows: number }>('acts.json');
export const { clips } = acts;
await MeshoptDecoder.ready;
const stream = unpack(info.streams, bytes('bodies.bin').buffer);
const position = new Int16Array(stream('position').buffer);
const [bone, weight, flag] = [stream('bone'), stream('weight'), stream('flag')];
const index = new Uint32Array(stream('index').buffer);

const BONES = info.bones.length;
const motion = new Uint8Array(acts.frames * acts.rows * 8);
MeshoptDecoder.decodeVertexBuffer(motion, acts.frames * acts.rows, 8, bytes('acts.bin'));
const track = new Uint32Array(motion.buffer);
const rig = new Uint32Array(info.streams.position!.count * 3);
new Uint32Array(bone.buffer).forEach((v, i) => (rig[i * 3] = v));
export const rest = restOf({ avatars: info.avatars, parents: info.parents, scale: info.scale, index, vertices: { position, rig } } as never);
const row = (a: ArrayLike<number>) => (i: number): number[] => [a[i * 4]!, a[i * 4 + 1]!, a[i * 4 + 2]!, a[i * 4 + 3]!];
const people = new Float32Array(CHANNELS * 4);
const out: number[][] = [];
const frame = { count: 1, bones: BONES, moved: info.moved, frames: acts.frames, time: 0, reach: acts.reach, windX: 0, windZ: 0, now: 0, before: 1e4 };
const pose = compile(POSE_WGSL, 'pose', {
  F: frame, motion: (i: number) => [track[i * 2], track[i * 2 + 1]], clips: (i: number) => { const c = clips[i]!; return [c.first, c.count, c.leg, 0]; },
  rest: row(rest), people: row(people), out, who: () => 0,
});

export interface Stance {
  avatar: number;
  seed: number;
  right: number;
  left: number;
  /** Clips by name: what they walk or stand in, and what a hand follows. */
  act: string;
  clip?: string;
  speed?: number;
  size?: number;
  breadth?: number;
  open?: boolean;
  coat?: number;
  stoop?: number;
  hunch?: number;
  seated?: number;
  time?: number;
  /** Share of the clip done. */
  at?: number;
}

/** Bones and attachment points of somebody at the origin who looks along +z: three rows each. */
export function posed(s: Stance): number[][] {
  const clip = (name: string): number => clips.findIndex((c) => c.name === name);
  const a = clip(s.act);
  const f = (s.at ?? 0) * clips[a]!.count;
  people.set([
    0, 0, 0, 0, s.size ?? 1, 0, s.seed, s.avatar, a, f, a, f, 0, clip(s.clip ?? 'talkM'), 0, 1, holds(s.right, s.left), 0, 0, 0,
    s.speed ?? 0, 0, s.coat ?? 0, s.seated ?? 0, 1, 1, 0, s.open ? 1 : 0, s.stoop ?? 0, s.breadth ?? 1, s.hunch ?? 0, 1,
  ]);
  frame.time = s.time ?? 0;
  pose([0, 0, 0]);
  return out;
}

export const corner = (v: number): V3 => [(position[v * 4]! / 32767) * info.scale, (position[v * 4 + 1]! / 32767) * info.scale + 1, (position[v * 4 + 2]! / 32767) * info.scale];
/** A vertex where the bones carry it. */
export function skinned(rows: number[][], v: number): V3 {
  const [x, y, z] = corner(v);
  const p = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const w = weight[v * 4 + k]! / 255;
    if (w) for (let r = 0; r < 3; r++) {
      const m = rows[bone[v * 4 + k]! * 3 + r]!;
      p[r]! += w * (m[0]! * x + m[1]! * y + m[2]! * z + m[3]!);
    }
  }
  return p as unknown as V3;
}
/** Corners of a range's triangles, three by three. */
export const triangles = ([first, count]: readonly number[]): Uint32Array => index.subarray(first, first! + count!);
export const boneOf = (v: number): string => {
  let most = 0;
  for (let k = 1; k < 4; k++) if (weight[v * 4 + k]! > weight[v * 4 + most]!) most = k;
  return info.bones[bone[v * 4 + most]!] ?? 'socket';
};
export const regionOf = (v: number): number => flag[v * 4 + 1]!;
export const piece = (a: Avatar, p: Piece, level = 0): Uint32Array => triangles((p in a.wear ? a.wear[p as keyof Avatar['wear']] : info.gear[p]!)[level]!);

