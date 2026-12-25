import { GPUTimer, type WebGPURenderer } from 'three/webgpu';

/** GPU milliseconds of each frame, passes issued by anybody included. */
export class FrameClock {
  private readonly timer: GPUTimer | null;
  /** When the GPU was through with the last frame, as seen from here. */
  private through = 0;

  constructor(renderer: WebGPURenderer, private readonly queue: GPUQueue) {
    this.timer = renderer.hasFeature('timestamp-query') ? new GPUTimer(renderer) : null;
  }

  begin(): void {
    this.timer?.begin();
  }

  /** 0 where nothing is known. A GPU without timestamps is timed by how long it is at work after the last command. */
  async end(): Promise<number> {
    if (this.timer) return (await this.timer.end())?.delta ?? 0;
    const sent = performance.now();
    await this.queue.onSubmittedWorkDone();
    const from = Math.max(sent, this.through);
    this.through = performance.now();
    return this.through - from;
  }
}
