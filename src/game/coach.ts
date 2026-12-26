/** What the hands have to learn, in the order it is of use. */
export const LESSONS = ['platform', 'room', 'street', 'higher', 'alley', 'look', 'remove'] as const;
export type Lesson = (typeof LESSONS)[number];

/** Seconds after which a lesson nobody follows goes away; only the first two clicks are worth waiting for. */
const PATIENCE: Record<Lesson, number> = { platform: Infinity, room: Infinity, street: 40, higher: 14, alley: 14, look: 14, remove: 14 };
const PAUSE = 2.5;

/** Shows one control at a time, when it is needed, and never one the player has already used. */
export class Coach {
  current: Lesson | null = null;
  private readonly left: Set<Lesson>;
  private wait = 0;
  /** Seconds that `current` has been up. */
  shown = 0;
  private on = false;

  constructor(known: Iterable<Lesson>) {
    this.left = new Set(LESSONS);
    for (const l of known) this.left.delete(l);
  }

  get known(): Lesson[] {
    return LESSONS.filter((l) => !this.left.has(l));
  }

  start(): void {
    this.on = true;
    this.wait = 1.4;
  }

  /** The player did it. True when that was news. */
  did(lesson: Lesson): boolean {
    if (!this.left.delete(lesson)) return false;
    if (this.current === lesson) this.rest();
    return true;
  }

  /** True when a lesson ran out unheeded. */
  update(dt: number): boolean {
    if (!this.on) return false;
    if (this.current) {
      this.shown += dt;
      if (this.shown < PATIENCE[this.current]) return false;
      return this.did(this.current);
    }
    this.wait -= dt;
    if (this.wait <= 0) this.current = LESSONS.find((l) => this.left.has(l)) ?? null;
    return false;
  }

  private rest(): void {
    this.current = null;
    this.shown = 0;
    this.wait = PAUSE;
  }
}
