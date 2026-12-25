/** Metres within which nobody has a double, and within which only a pair is dressed alike. */
const DOUBLE = 40;
const ALIKE = 26;
const PAIR = 2;
/** Closer together than this not even a pair is. */
const BESIDE = 12;
/** The same for those in view together. */
const VIEW = [56, 44] as const;
const BUCKETS = 4096;

/** People by a number they share; 0 for none. */
class Kin {
  readonly of: Int32Array;
  private readonly head = new Int16Array(BUCKETS).fill(-1);
  private readonly next: Int16Array;
  private readonly last: Int16Array;

  constructor(people: number) {
    this.of = new Int32Array(people);
    [this.next, this.last] = [new Int16Array(people).fill(-1), new Int16Array(people).fill(-1)];
  }

  set(who: number, key: number): void {
    const { of, head, next, last } = this;
    const old = of[who]!;
    if (old === key) return;
    if (old) {
      if (last[who]! >= 0) next[last[who]!] = next[who]!;
      else head[old % BUCKETS] = next[who]!;
      if (next[who]! >= 0) last[next[who]!] = last[who]!;
    }
    of[who] = key;
    if (!key) return;
    const first = head[key % BUCKETS]!;
    next[who] = first;
    last[who] = -1;
    if (first >= 0) last[first] = who;
    head[key % BUCKETS] = who;
  }

  /** The next of the same number after `who`, or -1. Start with the number alone. */
  after(key: number, who = -1): number {
    let j = who < 0 ? this.head[key % BUCKETS]! : this.next[who]!;
    while (j >= 0 && this.of[j] !== key) j = this.next[j]!;
    return j;
  }
}

/** Who stands near whom, so that nobody meets their double. */
export class Lookalikes {
  /** Face with what they wear; the outline of what they wear; what catches the eye, once in a street. */
  private readonly faces: Kin;
  private readonly shapes: Kin;
  private readonly marks: Kin;
  private readonly x: Float32Array;
  private readonly z: Float32Array;

  constructor(people: number) {
    [this.faces, this.shapes, this.marks] = [new Kin(people), new Kin(people), new Kin(people)];
    [this.x, this.z] = [new Float32Array(people).fill(Infinity), new Float32Array(people)];
  }

  get face(): Int32Array {
    return this.faces.of;
  }

  get shape(): Int32Array {
    return this.shapes.of;
  }

  get mark(): Int32Array {
    return this.marks.of;
  }

  /** Nobody is anywhere. */
  clear(): void {
    this.x.fill(Infinity);
  }

  put(who: number, x: number, z: number): void {
    this.x[who] = x;
    this.z[who] = z;
  }

  /** Notes what somebody looks like. */
  know(who: number, { face, shape, mark }: { face: number; shape: number; mark: number }): void {
    this.faces.set(who, face);
    this.shapes.set(who, shape);
    this.marks.set(who, mark);
  }

  /** How ill `who` fits in at a place: doubles count most, then what is seen once, then those dressed alike side by side or beyond a pair. `seen`: also among those in view, further away. */
  clash(who: number, x: number, z: number, seen?: Uint8Array): number {
    const { faces, shapes, marks } = this;
    // Whoever is not among the walkers counts as in view.
    const shown = (j: number): boolean => !!seen && !(seen[j]! < 2);
    const far = (j: number): number => (j === who ? Infinity : Math.hypot(this.x[j]! - x, this.z[j]! - z));
    const [face, shape, mark] = [faces.of[who]!, shapes.of[who]!, marks.of[who]!];
    let ill = 0;
    if (face) for (let j = faces.after(face); j >= 0; j = faces.after(face, j)) if (far(j) < (shown(j) ? VIEW[0] : DOUBLE)) ill += 8;
    if (mark) for (let j = marks.after(mark); j >= 0; j = marks.after(mark, j)) if (far(j) < (shown(j) ? VIEW[1] : ALIKE)) ill += 3;
    let alike = 1 - PAIR;
    if (shape)
      for (let j = shapes.after(shape); j >= 0; j = shapes.after(shape, j)) {
        const d = far(j);
        if (d < (shown(j) ? VIEW[1] : ALIKE)) alike += d < BESIDE ? PAIR : 1;
      }
    return ill + Math.max(0, alike);
  }
}
