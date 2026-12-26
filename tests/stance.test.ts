import { expect, it } from 'vitest';
import { info, posed } from './posed';

const at = (name: string): number => info.bones.indexOf(name);
/** A joint, and the way ahead turned with its bone, over two minutes of standing about. */
const STEP = 1 / 30;
const stand = (seed: number) => {
  const avatar = 0;
  const bone = (rows: number[][], b: number) => {
    const [x, y, z] = info.avatars[avatar]!.bind[b]!;
    const m = [0, 1, 2].map((r) => rows[b * 3 + r]!);
    return { p: m.map((r) => r[0]! * x! + r[1]! * y! + r[2]! * z! + r[3]!), yaw: Math.atan2(m[0]![2]!, m[2]![2]!) };
  };
  return Array.from({ length: 120 / STEP }, (_, i) => {
    const rows = posed({ avatar, seed, right: 0, left: 0, act: 'idleM', time: i * STEP });
    return { left: bone(rows, at('L_Foot')).p, right: bone(rows, at('R_Foot')).p, head: bone(rows, at('Head')).yaw, eye: bone(rows, at('LEye')).yaw };
  });
};
const apart = (a: number[], b: number[]): number => Math.hypot(...a.map((v, k) => v - b[k]!));

it.each([0.13, 0.48, 0.87])('shifts a foot now and then and stands on the other, seed %f', (seed) => {
  const all = stand(seed);
  const moves = { left: [] as number[], right: [] as number[] };
  for (let i = 1; i < all.length; i++) {
    const far = (['left', 'right'] as const).map((f) => {
      const d = apart(all[i]![f], all[i - 1]![f]);
      if (d > 0.002 && i - (moves[f].at(-1) ?? -99) > 30) moves[f].push(i);
      return d;
    });
    expect(Math.max(...far), 'no foot jumps').toBeLessThan(0.03);
    expect(Math.min(...far), 'one foot stays').toBeLessThan(0.002);
    expect(Math.abs(all[i]!.head - all[i - 1]!.head), 'nor does the head').toBeLessThan(0.12);
  }
  const steps = [...moves.left, ...moves.right].sort((a, b) => a - b).map((i) => i * STEP);
  expect(steps.length).toBeGreaterThan(4);
  steps.slice(1).forEach((t, k) => expect(t - steps[k]!).toBeGreaterThan(6));
});

it('looks with the eyes before the head turns', () => {
  const all = stand(0.48);
  let glances = 0;
  for (let i = 5; i < all.length - 40; i++) {
    const [was, is, then] = [all[i - 3]!, all[i]!, all[i + 30]!];
    if (Math.abs(is.eye - was.eye) < 0.25 || Math.abs(all[i - 1]!.eye - all[i - 4]!.eye) >= 0.25) continue;
    glances++;
    expect(Math.abs(is.head - was.head)).toBeLessThan(0.05);
    expect((then.head - is.head) * (is.eye - was.eye)).toBeGreaterThan(0);
  }
  expect(glances).toBeGreaterThan(5);
});
