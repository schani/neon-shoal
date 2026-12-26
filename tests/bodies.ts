import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Avatar } from '../src/engine';
import { bodyData, type Levels, type Stream } from '../src/engine/actors/people/assets';

/** Bodies as the game has them once both files have arrived. */
export const info = JSON.parse(readFileSync('public/assets/people/cast/cast.json', 'utf8')) as {
  avatars: Avatar[]; gear: Record<string, Levels>; bones: string[]; parents: number[]; moved: number; scale: number; first: number; streams: Record<'soon' | 'later', Record<string, Stream>>;
};
await MeshoptDecoder.ready;
const read = (part: 'soon' | 'later') => bodyData(info.streams[part], new Uint8Array(gunzipSync(readFileSync(`public/assets/people/cast/${part}.bin`))).buffer);
const [soon, later] = [read('soon'), read('later')];
const join = <T extends Int16Array | Uint32Array>(a: T, b: T): T => {
  const all = new (a.constructor as new (n: number) => T)(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  return all;
};
export const position = join(soon.streams[0], later.streams[0]);
const rig = join(soon.streams[3], later.streams[3]);
/** Four bytes per corner. */
export const [bone, weight, flag] = [0, 1, 2].map((k) => new Uint8Array(rig.filter((_, i) => i % 3 === k).buffer)) as [Uint8Array, Uint8Array, Uint8Array];
export const index = join(soon.index, later.index);
