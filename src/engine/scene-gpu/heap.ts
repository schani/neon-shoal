/** Hands out ranges of a growing line of slots; freed neighbours join. */
export class Heap {
  /** Slots in use are all below this. */
  high = 0;
  /** Slots handed out. */
  used = 0;
  /** Gaps below `high`, by start. */
  private readonly gaps: { start: number; size: number }[] = [];

  /** Start of a free range. */
  claim(size: number): number {
    if (!size) return 0;
    this.used += size;
    let best = -1;
    for (let i = 0; i < this.gaps.length; i++) {
      const s = this.gaps[i]!.size;
      if (s >= size && (best < 0 || s < this.gaps[best]!.size)) best = i;
    }
    if (best < 0) {
      const start = this.high;
      this.high += size;
      return start;
    }
    const gap = this.gaps[best]!;
    const { start } = gap;
    gap.start += size;
    gap.size -= size;
    if (!gap.size) this.gaps.splice(best, 1);
    return start;
  }

  release(start: number, size: number): void {
    if (!size) return;
    this.used -= size;
    let i = 0;
    let j = this.gaps.length;
    while (i < j) {
      const m = (i + j) >> 1;
      if (this.gaps[m]!.start < start) i = m + 1;
      else j = m;
    }
    this.gaps.splice(i, 0, { start, size });
    this.join(i);
    if (i > 0) this.join(i - 1);
    const last = this.gaps.at(-1)!;
    if (last.start + last.size === this.high) {
      this.high = last.start;
      this.gaps.pop();
    }
  }

  private join(i: number): void {
    const [a, b] = [this.gaps[i]!, this.gaps[i + 1]];
    if (!b || a.start + a.size !== b.start) return;
    a.size += b.size;
    this.gaps.splice(i + 1, 1);
  }
}
