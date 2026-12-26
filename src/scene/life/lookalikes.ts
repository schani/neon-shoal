/** How ill a double fits in. */
export const DOUBLED = 60;
/** Metres within which nobody has a double, and within which only a pair is dressed alike. */
const DOUBLE = 30;
const ALIKE = 20;
const PAIR = 2;
/** Closer together than this not even a pair is. */
const BESIDE = 12;
/** Nor do two of one body, whatever they wear, or in much the same colours. */
const TOGETHER = 7;
const SIBLINGS = 22;
/** Nor, if it can be helped, is the same head seen twice within these, and how ill it fits in there. */
const HEADS = [
  [20, 4],
  [40, 2],
] as const;
/** Metres within which two tan coats do not meet, nor two dark ones if it can be helped, and how ill one fits in there. */
const COATS = [
  [8, 30],
  [2.5, 5],
] as const;
/** Nor is the same bag seen twice within this. */
const BAGS = 60;
/** The same for those in view together. */
const VIEW = [70, 44] as const;
const BUCKETS = 4096;
/** Metres within which the old, the bald, those with a hat and those with their hood up are few, and how ill one more fits in for each who is there. */
const NEAR = [9, 9, 9, 5] as const;
const FEW = [3, 3, 2, 3] as const;
/** So many of each go unnoticed. */
const SPARE = [0, 0, 0, 2] as const;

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

/** Numbers for the face with its clothes, for the outline of the clothes, for what catches the eye, for the body, the bag and the coat; 0 for none. Whoever shares one looks the same. */
export interface Keys {
  face: number;
  shape: number;
  mark: number;
  body: number;
  /** Kind and colour of their bag. */
  bag: number;
  /** 1 for a tan coat, 2 for a dark one. */
  coat: number;
  /** Of what they wear above: 0 dark to 3 light, and 4 for each hue. */
  tone: number;
  /** 1 for somebody over sixty, for a bald head, for a hat, and for a hood. */
  few: readonly [number, number, number, number];
}

/** Colours one takes for the same at a glance. */
export const akin = (a: number, b: number): boolean => a === b || (a % 4 === 0 && b % 4 === 0) || (Math.floor(a / 4) === Math.floor(b / 4) && Math.abs(a - b) < 2);

/** Who stands near whom, so that nobody meets their double. */
export class Lookalikes {
  /** Face with what they wear; the outline of what they wear; what catches the eye, once in a street. */
  private readonly faces: Kin;
  private readonly shapes: Kin;
  private readonly marks: Kin;
  private readonly bodies: Kin;
  private readonly bags: Kin;
  private readonly coats: Kin;
  /** See Keys.few. */
  private readonly few: readonly Kin[];
  /** How they stand, and where, see `stands`. */
  private readonly stances: Kin;
  private readonly atX: Float32Array;
  private readonly atZ: Float32Array;
  readonly tone: Uint8Array;
  private readonly x: Float32Array;
  private readonly z: Float32Array;

  constructor(people: number) {
    [this.faces, this.shapes, this.marks, this.bodies, this.bags, this.coats, this.stances] = [new Kin(people), new Kin(people), new Kin(people), new Kin(people), new Kin(people), new Kin(people), new Kin(people)];
    this.few = FEW.map(() => new Kin(people));
    this.tone = new Uint8Array(people);
    [this.x, this.z] = [new Float32Array(people).fill(Infinity), new Float32Array(people)];
    [this.atX, this.atZ] = [new Float32Array(people), new Float32Array(people)];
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

  get body(): Int32Array {
    return this.bodies.of;
  }

  get bag(): Int32Array {
    return this.bags.of;
  }

  /** Nobody is anywhere, but for those from one number up to another. */
  clear(from: number, to: number): void {
    this.x.fill(Infinity, 0, from).fill(Infinity, to);
  }

  put(who: number, x: number, z: number): void {
    this.x[who] = x;
    this.z[who] = z;
  }

  /** Notes what somebody looks like. */
  know(who: number, { face, shape, mark, body, bag, coat, tone, few }: Keys): void {
    this.faces.set(who, face);
    this.shapes.set(who, shape);
    this.marks.set(who, mark);
    this.bodies.set(who, body);
    this.bags.set(who, bag);
    this.coats.set(who, coat);
    this.tone[who] = tone;
    this.few.forEach((kin, k) => kin.set(who, few[k]!));
  }

  /** Notes how somebody stands at a place, a number for each way; 0 when they walk or are gone. */
  stands(who: number, stance: number, x = 0, z = 0): void {
    this.stances.set(who, stance);
    this.atX[who] = x;
    this.atZ[who] = z;
  }

  /** Metres from a place to the nearest who stands in this way. */
  alone(who: number, stance: number, x: number, z: number): number {
    const { stances, atX, atZ } = this;
    let least = Infinity;
    for (let j = stances.after(stance); j >= 0; j = stances.after(stance, j)) if (j !== who) least = Math.min(least, (atX[j]! - x) ** 2 + (atZ[j]! - z) ** 2);
    return Math.sqrt(least);
  }

  /** How many near a place have the same bag. */
  sameBags(who: number, x: number, z: number): number {
    const { bags } = this;
    const bag = bags.of[who]!;
    let n = 0;
    for (let j = bag ? bags.after(bag) : -1; j >= 0; j = bags.after(bag, j)) if (j !== who && Math.hypot(this.x[j]! - x, this.z[j]! - z) < BAGS) n++;
    return n;
  }

  /** How ill `who` fits in at a place, no further than to `most`: doubles count most, then one body twice in a group, then what is seen once, then two tan coats, then those dressed alike side by side or beyond a pair, then many who are old or bald or wear a hat. `seen`: also among those in view, further away. */
  clash(who: number, x: number, z: number, seen?: Uint8Array, most = Infinity): number {
    const { faces, shapes, marks, bodies, coats, few, tone, x: xs, z: zs } = this;
    // Whoever is not among the walkers counts as in view.
    const shown = (j: number): boolean => !!seen && !(seen[j]! < 2);
    const near = (j: number, far: number): boolean => {
      const dx = xs[j]! - x;
      if (dx > far || dx < -far || j === who) return false;
      const dz = zs[j]! - z;
      return dx * dx + dz * dz < far * far;
    };
    const [face, shape, mark, body, coat] = [faces.of[who]!, shapes.of[who]!, marks.of[who]!, bodies.of[who]!, coats.of[who]!];
    let ill = 0;
    if (face) for (let j = faces.after(face); j >= 0 && ill < most; j = faces.after(face, j)) if (near(j, shown(j) ? VIEW[0] : DOUBLE)) ill += DOUBLED;
    if (mark) for (let j = marks.after(mark); j >= 0 && ill < most; j = marks.after(mark, j)) if (near(j, shown(j) ? VIEW[1] : ALIKE)) ill += 6;
    if (coat) for (let j = coats.after(coat); j >= 0 && ill < most; j = coats.after(coat, j)) if (near(j, COATS[coat - 1]![0])) ill += COATS[coat - 1]![1];
    let alike = 1 - PAIR;
    if (shape)
      for (let j = shapes.after(shape); j >= 0 && ill + 2 * alike < most; j = shapes.after(shape, j))
        if (near(j, shown(j) ? VIEW[1] : ALIKE)) alike += near(j, BESIDE) ? PAIR : 1;
    ill += 2 * Math.max(0, alike);
    for (let k = 0; k < FEW.length; k++) {
      const kin = few[k]!;
      let spare = SPARE[k]!;
      for (let j = kin.of[who] ? kin.after(1) : -1; j >= 0 && ill < most; j = kin.after(1, j)) if (near(j, NEAR[k]!) && spare-- <= 0) ill += FEW[k]!;
    }
    if (body)
      for (let j = bodies.after(body); j >= 0 && ill < most; j = bodies.after(body, j))
        if (near(j, SIBLINGS) && (akin(tone[who]!, tone[j]!) || (seen && near(j, TOGETHER)))) ill += near(j, TOGETHER) ? 6 : 2;
        else if (shown(j)) ill += HEADS.find(([far]) => near(j, far))?.[1] ?? 0;
    return ill;
  }
}
