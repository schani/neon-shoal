import type { WebGPURenderer } from 'three/webgpu';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FrameClock } from '../src/engine/pipeline/frameClock';
import { Pace } from '../src/engine/pipeline/pace';
import { FEATURES, Governor, type Quality } from '../src/engine/pipeline/quality';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Seconds of play on a chip without timestamps that takes `ms` for a frame at full resolution. Frames wait while three are under way. */
async function play(quality: Quality, hz: number, ms: number, seconds: number): Promise<Governor> {
  const pace = new Pace();
  const governor = new Governor(FEATURES[quality], pace);
  let free = 0;
  const onSubmittedWorkDone = () => new Promise<void>((done) => setTimeout(done, free - performance.now()));
  const clock = new FrameClock({ hasFeature: () => false } as unknown as WebGPURenderer, { onSubmittedWorkDone } as unknown as GPUQueue);
  let under = 0;
  let last = performance.now();
  for (const end = last + seconds * 1000; performance.now() < end; await vi.advanceTimersByTimeAsync(1000 / hz)) {
    const now = performance.now();
    if (under > 2 || !pace.due(now)) continue;
    const dt = (now - last) / 1000;
    last = now;
    clock.begin();
    under++;
    free = Math.max(free, now) + ms * governor.scale ** 2;
    void clock.end().then((spent) => {
      under--;
      governor.update(spent, dt);
    });
  }
  return governor;
}

it.each([['performance', 60], ['high', 60], ['ultra', 60], ['high', 120]] as const)('lets a fast chip without timestamps draw %s at %d Hz at full resolution', async (quality, hz) => {
  const { scale, relief } = await play(quality, hz, 5, 40);
  expect(scale).toBe(FEATURES[quality].scales.at(-1));
  expect(relief).toBe(0);
});

it('spares a slow chip without timestamps', async () => {
  const { scale, relief } = await play('high', 60, 80, 20);
  expect(scale).toBe(FEATURES.high.scales[0]);
  expect(relief).toBeGreaterThan(0);
});
