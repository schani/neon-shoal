import { expect, it, vi } from 'vitest';
import { Footwork } from '../src/engine/actors/people/footwork';
import { Legs } from '../src/engine/actors/people/legs';
import { CHANNELS } from '../src/engine/actors/people/poser';
import { city, VIEWS } from './crowd';
import { assets, clips, info } from './posed';
import { standOf } from './strides';

vi.setConfig({ testTimeout: 240_000 });

const DT = 1 / 30;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const share = (v: number[], p: number): number => v.toSorted((a, b) => a - b)[Math.floor(v.length * p)]!;

/** What one sees of somebody: where they are and face, and which feet are off the ground. */
interface Moment {
  x: number;
  z: number;
  yaw: number;
  air: [boolean, boolean];
}

it('people in a crowded street neither tread on the spot nor lunge', () => {
  const at = VIEWS.yokocho;
  const { walkers: w, run } = city(0);
  run(6, at);
  const legs = new Legs(w, new Footwork(assets));
  const eye = { x: at[0], y: 3.3, z: at[1] };
  const row = new Float32Array(CHANNELS * 4);
  const seen = new Map<number, Moment[]>();
  const [low, wide, spin]: number[][] = [[], [], []];
  for (let frame = 0; frame < 10 / DT; frame++) {
    const time = 6 + frame * DT;
    run(DT / 2, at);
    legs.update(time, eye, 950);
    for (let i = 0; i < w.high; i++) {
      if (!legs.pinned[i] || Math.hypot(w.x[i]! - eye.x, w.z[i]! - eye.z) > 7) {
        seen.delete(i);
        continue;
      }
      if ((frame + i) % 3) continue;
      w.write(i, row, 0, clips, time);
      legs.write(i, row, 0);
      const [x, , z, yaw] = row as unknown as [number, number, number, number];
      const past = seen.get(i) ?? [];
      const last = past.at(-1);
      if (last) spin.push(Math.abs(wrap(yaw - last.yaw)) / DT / 3);
      const { soles, ankles: [l, r], pelvis } = standOf(row, time);
      const ground = w.ground(i, x, z);
      past.push({ x, z, yaw, air: soles.map((s) => Math.min(...s.map((p) => p[1])) - ground > 0.015) as [boolean, boolean] });
      seen.set(i, past);
      if (w.still[i]! > 0.05) continue;
      low.push((pelvis[1] - row[1]!) / info.avatars[row[7]!]!.bind[0]![1]! / row[4]!);
      wide.push(Math.abs((l![0] - r![0]) * Math.cos(yaw) - (l![2] - r![2]) * Math.sin(yaw)));
    }
  }
  // Three steps within two seconds that lead nowhere.
  let [windows, treads] = [0, 0];
  for (const past of seen.values())
    for (let k = 0; k + 20 < past.length; k += 5) {
      const part = past.slice(k, k + 20);
      const [a, b] = [part[0]!, part.at(-1)!];
      const steps = part.slice(1).reduce((n, m, j) => n + m.air.filter((up, f) => up && !part[j]!.air[f]).length, 0);
      windows++;
      if (steps > 2 && Math.hypot(b.x - a.x, b.z - a.z) < 0.45 && Math.abs(wrap(b.yaw - a.yaw)) < 0.6) treads++;
    }
  console.log(JSON.stringify({ people: seen.size, windows, treads, n: low.length, low: [0, 0.001, 0.01, 0.5].map((p) => share(low, p)), wide: [0.95, 0.99, 0.999, 0.99999].map((p) => share(wide, p)), spin: share(spin, 0.9999) }));
  expect(windows).toBeGreaterThan(100);
  expect(treads / windows).toBeLessThan(0.03);
  // Hips stay as high as in the recordings.
  expect(share(low, 0.001)).toBeGreaterThan(0.88);
  expect(share(wide, 0.999)).toBeLessThan(0.55);
  // 190 degrees a second.
  expect(Math.max(...spin)).toBeLessThan(3.35);
});
