/** Squares of eight metres, from the middle to the edge of the map. */
const HALF = 24;
const SIDE = HALF * 2;
const CELL = 8;
/** Metres within which nobody has a double, and within which only a pair is dressed alike. */
const DOUBLE = 40;
const ALIKE = 26;
const PAIR = 2;
/** The same for those in view together. */
const VIEW = [72, 44] as const;

/** Who stands near whom, so that nobody meets their double. */
export class Lookalikes {
  /** Per person: face with what they wear; the outline of what they wear. 0 for nobody. */
  readonly face: Int32Array;
  readonly shape: Int32Array;
  private readonly x: Float32Array;
  private readonly z: Float32Array;
  private readonly next: Int16Array;
  /** The square somebody is in, or -1. */
  private readonly at: Int16Array;
  private readonly head = new Int16Array(SIDE * SIDE).fill(-1);

  constructor(people: number) {
    [this.face, this.shape] = [new Int32Array(people), new Int32Array(people)];
    [this.x, this.z] = [new Float32Array(people), new Float32Array(people)];
    this.next = new Int16Array(people);
    this.at = new Int16Array(people).fill(-1);
  }

  clear(): void {
    this.head.fill(-1);
    this.at.fill(-1);
  }

  put(who: number, x: number, z: number): void {
    const { head, next, at } = this;
    const old = at[who]!;
    if (old >= 0) {
      if (head[old] === who) head[old] = next[who]!;
      else for (let j = head[old]!; j >= 0; j = next[j]!) if (next[j] === who) next[j] = next[who]!;
    }
    const to = square(z) * SIDE + square(x);
    this.x[who] = x;
    this.z[who] = z;
    at[who] = to;
    next[who] = head[to]!;
    head[to] = who;
  }

  /** How ill `who` fits in at a place: doubles count most, then those dressed alike beyond a pair. `seen`: also among those in view, further away. */
  clash(who: number, x: number, z: number, seen?: Uint8Array): number {
    const { face, shape } = this;
    let doubles = 0;
    let alike = 0;
    const reach = Math.ceil((seen ? VIEW[0] : DOUBLE) / CELL);
    const [cx, cz] = [square(x), square(z)];
    for (let b = Math.max(0, cz - reach); b <= Math.min(SIDE - 1, cz + reach); b++)
      for (let a = Math.max(0, cx - reach); a <= Math.min(SIDE - 1, cx + reach); a++)
        for (let j = this.head[b * SIDE + a]!; j >= 0; j = this.next[j]!) {
          if (j === who || (face[j] !== face[who] && shape[j] !== shape[who])) continue;
          const d = Math.hypot(this.x[j]! - x, this.z[j]! - z);
          const shown = seen && !(seen[j]! < 2);
          if (face[j] === face[who] && d < (shown ? VIEW[0] : DOUBLE)) doubles++;
          if (shape[j] === shape[who] && d < (shown ? VIEW[1] : ALIKE)) alike++;
        }
    return doubles * 8 + Math.max(0, alike + 1 - PAIR);
  }
}

const square = (v: number): number => Math.max(0, Math.min(SIDE - 1, Math.floor(v / CELL) + HALF));
