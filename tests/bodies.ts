import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Avatar } from '../src/engine';
import { bodyData, type BodyFile, type Levels, type Range } from '../src/engine/actors/people/assets';

/** Bodies as the game has them once both files have arrived. */
export const info = JSON.parse(readFileSync('public/assets/people/cast/bodies.json', 'utf8')) as {
  avatars: Avatar[]; gear: Record<string, Levels>; bones: string[]; parents: number[]; moved: number; scale: number; first: number; files: Record<'early' | 'late', BodyFile>;
};
await MeshoptDecoder.ready;
const files = (['early', 'late'] as const).map((part) => bodyData(info.files[part], new Uint8Array(gunzipSync(readFileSync(`public/assets/people/cast/${part}.bin`))).buffer));
const corners = files.reduce((sum, f) => sum + f.streams[0].length / 4, 0);
const join = <T extends Int16Array | Uint32Array>(all: T, stream: 0 | 3): T => {
  const each = all.length / corners;
  for (const { streams, runs } of files) {
    let from = 0;
    for (const [first, n] of runs) all.set(streams[stream].subarray(from * each, (from += n) * each), first * each);
  }
  return all;
};
export const position = join(new Int16Array(corners * 4), 0);
const rig = join(new Uint32Array(corners * 3), 3);
/** Four bytes per corner. */
export const [bone, weight, flag] = [0, 1, 2].map((k) => new Uint8Array(rig.filter((_, i) => i % 3 === k).buffer)) as [Uint8Array, Uint8Array, Uint8Array];
const index = new Uint16Array(files.reduce((sum, f) => sum + f.index.length, 0));
files.reduce((at, f) => (index.set(f.index, at), at + f.index.length), 0);
/** Corners of a range's triangles, three by three. */
export const triangles = ([first, count, corner]: Range): Uint32Array => Uint32Array.from(index.slice(first, first + count), (v) => v + corner);
