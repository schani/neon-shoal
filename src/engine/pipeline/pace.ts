/** Gaps between beats that are looked at, and how many of them tell. */
const GAPS = 64;
/** Milliseconds of the fastest screen, and of a gap that says nothing because the page slept. */
const [SHORT, LONG] = [3.5, 200];
/** Looks at the gaps after which a slower beat is believed: a busy machine leaves beats out for a while. */
const SLOWER = 12;

/** The beat of the screen, and which of its beats get a new picture. */
export class Pace {
  /** Milliseconds from one beat to the next. */
  beat = 1000 / 60;
  /** Beats that each picture stays. */
  every = 1;
  /** Share of late pictures of the last half second or so. */
  late = 0;
  private readonly gaps: number[] = [];
  private asked = 0;
  private drawn = 0;
  private slower = 0;

  /** Whether the beat at `now` gets a picture. To be asked once per beat. */
  due(now: number): boolean {
    this.listen(now - this.asked);
    this.asked = now;
    const gap = (now - this.drawn) / this.beat;
    if (gap < this.every - 0.5) return false;
    if (gap * this.beat < LONG) this.late += ((gap > this.every + 0.5 ? 1 : 0) - this.late) * 0.05;
    this.drawn = now;
    return true;
  }

  private listen(gap: number): void {
    if (gap < SHORT || gap > LONG) return;
    this.gaps.push(gap);
    if (this.gaps.length < GAPS) return;
    const sorted = this.gaps.splice(0).sort((a, b) => a - b);
    const least = sorted[GAPS >> 3]!;
    const alike = sorted.filter((g) => Math.abs(g - least) < least * 0.35);
    const beat = alike.reduce((sum, g) => sum + g, 0) / alike.length;
    this.slower = beat > this.beat * 1.2 ? this.slower + 1 : 0;
    if (this.slower && this.slower < SLOWER) return;
    this.slower = 0;
    // The same screen, seen through an uneven clock.
    if (Math.abs(beat / this.beat - 1) > 0.02) this.beat = beat;
  }
}
