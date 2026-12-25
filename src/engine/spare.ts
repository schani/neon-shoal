/** Milliseconds a frame may spend on taking in what was built. */
const SHARE = 2.5;

/** The time a frame has for work that may wait. Everybody who catches up with an edit draws on the same few milliseconds, first come, first served. */
export class Spare {
  private left = SHARE;

  /** A new frame begins. It pays for what the last one took too much. */
  refill(): void {
    this.left = Math.min(SHARE, Math.max(this.left, -SHARE) + SHARE);
  }

  /** Lets `work` have the milliseconds that are left, and at least `least`; does nothing if that is none. */
  run(work: (ms: number) => void, least = 0): void {
    const ms = Math.max(least, this.left);
    if (ms <= 0) return;
    const start = performance.now();
    work(ms);
    this.left -= performance.now() - start;
  }
}
