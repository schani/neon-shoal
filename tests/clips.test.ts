import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, it } from 'vitest';
import type { Avatar, Clip } from '../src/engine';
import { type Act, clipFor } from '../src/scene/life/acting';

const STAYING: readonly Act[] = ['idle', 'talk', 'listen', 'laugh', 'think', 'sit', 'table', 'work', 'wave', 'crouch'];

it('whoever stands or sits stays where they are', async () => {
  await MeshoptDecoder.ready;
  const track = JSON.parse(readFileSync('public/assets/people/acts.json', 'utf8')) as { frames: number; rows: number; reach: number; clips: Clip[] };
  const bytes = new Uint8Array(track.frames * track.rows * 8);
  MeshoptDecoder.decodeVertexBuffer(bytes, track.frames * track.rows, 8, new Uint8Array(readFileSync('public/assets/people/acts.bin')));
  const pelvis = new Int16Array(bytes.buffer);
  const used = new Set((['m', 'f'] as const).flatMap((sex) => STAYING.flatMap((act) => Array.from({ length: 200 }, (_, i) => clipFor(track.clips, { sex } as Avatar, act, i / 200)))));
  const wanders = [...used].map((i) => track.clips[i]!).filter(({ first, count }) =>
    Array.from({ length: count }, (_, f) => Math.hypot(pelvis[(first + f) * 4]!, pelvis[(first + f) * 4 + 2]!) * (track.reach / 32767)).some((d) => d > 0.3));
  expect(wanders.map((c) => c.name)).toEqual([]);
});
