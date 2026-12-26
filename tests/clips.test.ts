import { readFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { expect, it } from 'vitest';
import type { Avatar, Clip } from '../src/engine';
import { type Act, clipFor } from '../src/scene/life/acting';
import { Hold } from '../src/engine/actors/people/poser';
import { info, posed } from './posed';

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

it('age, rain and a phone together bend nobody double', () => {
  const chest = info.bones.indexOf('Spine2');
  // Degrees from upright.
  const bent = (s: Partial<Parameters<typeof posed>[0]>): number => {
    const [x, y, z] = posed({ avatar: 0, seed: 0.4, right: Hold.phone, left: Hold.free, act: 'idleM', ...s }).slice(chest * 3, chest * 3 + 3).map((r) => r[1]!) as [number, number, number];
    return (Math.atan2(Math.hypot(x, z), y) * 180) / Math.PI;
  };
  expect(bent({ stoop: 1 })).toBeGreaterThan(bent({}) + 10);
  for (const act of ['listenF2', 'listenF3', 'argueM', 'laughF', 'oldM']) for (let at = 0; at < 1; at += 0.1) expect(bent({ act, at, stoop: 1, hunch: 1 })).toBeLessThan(65);
});
