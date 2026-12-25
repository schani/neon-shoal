import { expect, test, vi } from 'vitest';
import { Spare } from '../src/engine/spare';

test('catching up shares a few milliseconds, and pays back what it took too much', () => {
  let now = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const spare = new Spare();
  const asked: number[] = [];
  const take = (ms: number, least?: number) => spare.run((left) => { asked.push(left); now += ms; }, least);
  take(1);
  take(1);
  take(4);
  // Nothing is left for the fourth, but for whoever cannot wait.
  take(1);
  take(0, 24);
  expect(asked).toEqual([2.5, 1.5, 0.5, 24]);
  spare.refill();
  take(1);
  expect(asked).toHaveLength(4);
  spare.refill();
  take(1);
  expect(asked.at(-1)).toBe(2.5);
  vi.restoreAllMocks();
});
