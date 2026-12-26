import { describe, expect, it } from 'vitest';
import type { Avatar } from '../src/engine';
import { bone, index, info, position, weight } from './bodies';

const place = (v: number): number[] => [0, 1, 2].map((k) => (position[v * 4 + k]! / 32767) * info.scale + (k === 1 ? 1 : 0));
const corners = ([start, count]: readonly number[]): number[] => [...new Set(index.subarray(start, start! + count!))];
const joint = (a: Avatar, name: string): readonly number[] => a.bind[info.bones.indexOf(name)]!;

/** What goes with the head: how far before the eyes it ends, how far behind the skull, metres. */
const WORN = { cap: [0.03, 0.125], beanie: [-0.06, 0.08], glasses: [0, 0.05], mask: [0, 0.07], phones: [-0.12, 0.03] } as const;

describe.each(info.avatars.map((a) => [a.name, a] as const))('%s', (_, a) => {
  const head = info.bones.indexOf('Head');
  const [eye, neck] = [joint(a, 'LEye'), joint(a, 'Neck')];
  const skull = corners(a.lods[0]!.solid).filter((v) => bone[v * 4] === head).map(place).filter((p) => p[1]! > neck[1]! + 0.05);

  // Nothing goes over a hat of their own, and guards wear no glasses.
  const wears = Object.entries(WORN).filter(([piece]) => !(a.hat && (piece === 'cap' || piece === 'beanie')) && !(a.role === 'guard' && piece === 'glasses'));

  it.each(wears)('wears a %s where it belongs', (piece, [least, most]) => {
    const on = corners(a.wear[piece as keyof typeof WORN][0]!);
    // It goes where the head goes, whatever that does.
    for (const v of on) expect([0, 1, 2, 3].reduce((s, k) => s + (bone[v * 4 + k] === head ? weight[v * 4 + k]! : 0), 0)).toBeGreaterThan(250);
    const at = on.map(place);
    const front = Math.max(...at.map((p) => p[2]!)) - eye[2]!;
    expect(front).toBeGreaterThan(least);
    expect(front).toBeLessThan(most);
    expect(Math.min(...at.map((p) => p[2]!))).toBeGreaterThan(Math.min(...skull.map((p) => p[2]!)) - 0.045);
    const far = at.filter((_, i) => i % 7 === 0).map((p) => Math.min(...skull.map((q) => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!))));
    expect(Math.max(...far)).toBeLessThan(piece === 'cap' || piece === 'beanie' ? 0.1 : 0.075);
  });
});
