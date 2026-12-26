import type { WebGPURenderer } from 'three/webgpu';

/** three.js's timer keeps the earliest beginning and the latest end of a frame's passes. This one is told of each. */
interface Timer {
  begin: bigint | null;
  finish: bigint | null;
}
interface TimedBackend {
  beginTimer(): Timer;
  endTimer(timer: Timer): Promise<unknown>;
}

/** Nanoseconds in which at least one of the passes ran. They overlap, and wait for the script that sends them. */
export function busy(passes: [from: bigint, to: bigint][]): number {
  let [sum, until] = [0n, 0n];
  for (const [from, to] of passes.sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (to <= until) continue;
    sum += to - (from > until ? from : until);
    until = to;
  }
  return Number(sum);
}

/** GPU milliseconds of each frame, passes issued by anybody included. */
export class FrameClock {
  private readonly backend: TimedBackend | null;
  private timer: Timer | null = null;
  private passes: [bigint, bigint][] = [];
  /** When the GPU was through with the last frame, as seen from here. */
  private through = 0;

  constructor(renderer: WebGPURenderer, private readonly queue: GPUQueue) {
    this.backend = renderer.hasFeature('timestamp-query') ? (renderer.backend as unknown as TimedBackend) : null;
  }

  begin(): void {
    if (!this.backend) return;
    const passes: [bigint, bigint][] = (this.passes = []);
    let from = 0n;
    // Empty to whoever asks, so every pass is written.
    this.timer = Object.defineProperties(this.backend.beginTimer(), {
      begin: { get: () => null, set: (v: bigint) => (from = v) },
      finish: { get: () => null, set: (v: bigint) => passes.push([from, v]) },
    });
  }

  /** 0 where nothing is known. A GPU without timestamps is timed by how long it is at work after the last command. */
  async end(): Promise<number> {
    if (this.backend) {
      const { passes } = this;
      await this.backend.endTimer(this.timer!);
      return busy(passes) / 1e6;
    }
    const sent = performance.now();
    await this.queue.onSubmittedWorkDone();
    const from = Math.max(sent, this.through);
    this.through = performance.now();
    return this.through - from;
  }
}
