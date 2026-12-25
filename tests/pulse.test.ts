import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ask, patience } from '../src/engine/pulse';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('says nothing about a chip that answers', async () => {
  const tell = vi.fn();
  expect(await ask(Promise.resolve(7), tell)).toBe(7);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(tell).not.toHaveBeenCalled();
});

it('reports silence, and takes it back when the answer comes late', async () => {
  const tell = vi.fn();
  let answer = (_: number): void => {};
  const work = ask(new Promise<number>((r) => (answer = r)), tell);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(tell.mock.calls).toEqual([[true]]);
  answer(3);
  expect(await work).toBe(3);
  expect(tell.mock.calls).toEqual([[true], [false]]);
});

it('passes a failure on', async () => {
  const tell = vi.fn();
  await expect(ask(Promise.reject(new Error('no')), tell)).rejects.toThrow('no');
  expect(tell).not.toHaveBeenCalled();
});

it('waits anew after each sign of life', async () => {
  const tell = vi.fn();
  const { heard, stop } = patience(10, tell);
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(8000);
    heard();
  }
  expect(tell).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(11_000);
  heard();
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(tell.mock.calls).toEqual([[true], [false]]);
});
