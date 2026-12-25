/** Seconds that a new room stands there without anything drawn over it. */
const ADMIRE = 2.5;
/** Seconds that the outline of the next room outlasts the pointer's last move. */
const LINGER = 2.5;
/** Pixels that count as a move, and as looking for the next place. */
const STIR = 3;
const LEAVE = 24;

/** Knows whether the player looks for a place to build or at what has been built. */
export class Focus {
  /** Seconds since the pointer last moved or built. */
  rest = 0;
  private admire = 0;
  private hunting = false;
  private at = { x: -1e4, y: -1e4 };
  private from = this.at;

  /** The pointer is here, or nowhere. `turned`: the player moved the view under it. */
  update(dt: number, at: { x: number; y: number } | null, turned = false): void {
    this.admire = Math.max(0, this.admire - dt);
    this.rest += dt;
    if (!at) return;
    const { x, y } = at;
    if (turned || Math.hypot(x - this.from.x, y - this.from.y) > LEAVE) this.admire = 0;
    if (!turned && Math.hypot(x - this.at.x, y - this.at.y) <= STIR) return;
    this.at = { x, y };
    this.rest = 0;
    this.hunting = !this.admiring;
  }

  /** Something was built where the pointer is. */
  built(): void {
    this.admire = ADMIRE;
    this.rest = 0;
    this.hunting = false;
    this.from = this.at;
  }

  /** The player moved the pointer or the view this very frame. Views also move by themselves. */
  get moving(): boolean {
    return this.rest === 0;
  }

  /** Nothing may cover the last room. */
  get admiring(): boolean {
    return this.admire > 0;
  }

  /** The player looks for a place. */
  get seeking(): boolean {
    return this.hunting && this.rest < LINGER;
  }
}
