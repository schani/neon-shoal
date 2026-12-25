import type { AudioEngine, BedId, SoundEmitter, Walkers } from '../engine';

/** People on foot, and which rows are people. */
export interface Folk {
  readonly walkers: Pick<Walkers, 'high' | 'x' | 'y' | 'z' | 'speed' | 'talk' | 'open'>;
  present(row: number): boolean;
}

const TONGUES = ['tongue0', 'tongue1', 'tongue2', 'tongue3', 'tongue4'] as const satisfies readonly BedId[];
/** Directions the crowd is heard from. */
const SIDES = 4;
/** Conversations one can follow at a time, how near they are, and how far apart. */
const TALKS = 3;
const TALK_RANGE = 20;
const TALK_GAP = 4;
/** Beyond this nobody is heard one by one. */
const RANGE = 60;

interface Heap {
  n: number;
  x: number;
  y: number;
  z: number;
}

const heap = (): Heap => ({ n: 0, x: 0, y: 0, z: 0 });
const put = (h: Heap, w: number, x: number, y: number, z: number): void => {
  h.n += w;
  h.x += x * w;
  h.y += y * w;
  h.z += z * w;
};

const source = (id: string, bed: BedId, reach: number): SoundEmitter => ({ id, bed, x: 0, y: 0, z: 0, gain: 0, reach, rate: 1 });

/** The sound of people: a few conversations, a murmur from every side with people on it, shoes and umbrellas. */
export class Voices {
  readonly sources: SoundEmitter[];
  /** How loud the whole crowd is from here, 0..1. */
  loudness = 0;
  private readonly sides: SoundEmitter[];
  private readonly shoes = source('crowd:shoes', 'shoes', 5);
  private readonly brollies = source('crowd:brollies', 'rainCover', 3.5);
  private readonly talks: { source: SoundEmitter; row: number }[];
  private callIn = 4;
  private dishIn = 2;

  constructor(private readonly audio: AudioEngine) {
    this.sides = Array.from({ length: SIDES }, (_, k) => source(`crowd:side${k}`, 'murmur', 9));
    this.talks = TONGUES.map((t) => ({ source: source(`crowd:${t}`, t, 2.6), row: -1 }));
    this.sources = [...this.sides, this.shoes, this.brollies, ...this.talks.map((t) => t.source)];
  }

  /** Listen again, a few times a second. */
  survey({ walkers: w, present }: Folk, ear: { x: number; y: number; z: number }, rain: number): void {
    const sides = Array.from({ length: SIDES }, heap);
    const [shoes, brollies] = [heap(), heap()];
    const near: { row: number; d: number }[] = [];
    let all = 0;
    for (let i = 0; i < w.high; i++) {
      if (!present(i)) continue;
      const [x, y, z] = [w.x[i]!, w.y[i]! + 1.6, w.z[i]!];
      const [dx, dy, dz] = [x - ear.x, y - ear.y, z - ear.z];
      const d2 = dx * dx + dy * dy + dz * dz;
      const share = 1 / (1 + d2 / 150);
      all += share;
      if (d2 > RANGE * RANGE) continue;
      put(sides[Math.floor(((Math.atan2(dz, dx) / Math.PI + 1) * SIDES) / 2) % SIDES]!, share, x, y, z);
      if (w.speed[i]! > 0.4) put(shoes, 1 / (1 + d2 / 20), x, y - 1.6, z);
      if (w.open[i]! > 0.5) put(brollies, 1 / (1 + d2 / 12), x, y + 0.5, z);
      if (w.talk[i]! > 0 && d2 < TALK_RANGE * TALK_RANGE) near.push({ row: i, d: Math.sqrt(d2) });
    }
    this.loudness = Math.min(1, Math.log2(1 + all) / 7);
    sides.forEach((h, k) => this.aim(this.sides[k]!, h, 0.62 * Math.min(1, Math.sqrt(h.n / 14)) * (1 - 0.35 * rain)));
    this.aim(this.shoes, shoes, 0.42 * Math.min(1, Math.sqrt(shoes.n / 5)));
    this.aim(this.brollies, brollies, 0.4 * rain ** 0.7 * Math.min(1, Math.sqrt(brollies.n / 3)));
    this.converse(w, near.sort((a, b) => a.d - b.d), rain);
  }

  private aim(s: SoundEmitter, h: Heap, gain: number): void {
    s.gain = gain;
    if (h.n > 1e-3) Object.assign(s, { x: h.x / h.n, y: h.y / h.n, z: h.z / h.n });
  }

  /** Follow the nearest speaker of each tongue, and stay with them while they last. */
  private converse(w: Folk['walkers'], near: readonly { row: number }[], rain: number): void {
    const far = (row: number) => this.talks.every((t) => t.row < 0 || t.row === row || Math.hypot(w.x[t.row]! - w.x[row]!, w.z[t.row]! - w.z[row]!) > TALK_GAP);
    for (const t of this.talks) if (t.row >= 0 && !near.some((n) => n.row === t.row)) t.row = -1;
    this.talks.forEach((t, k) => {
      if (t.row < 0 && this.talks.filter((o) => o.row >= 0).length < TALKS) {
        t.row = near.find((n) => n.row % TONGUES.length === k && far(n.row))?.row ?? -1;
        t.source.rate = 0.94 + ((t.row * 7) % 13) * 0.01;
      }
      t.source.gain = t.row < 0 ? 0 : 0.7 * (1 - 0.3 * rain);
      if (t.row >= 0) Object.assign(t.source, { x: w.x[t.row]!, y: w.y[t.row]! + 1.6, z: w.z[t.row]! });
    });
  }

  /** Sellers shout and bowls clink while there is somebody to hear it. */
  happen(dt: number, stalls: readonly { x: number; y: number; z: number }[], ear: { x: number; y: number; z: number }, busy: number): void {
    if (!stalls.length) return;
    const some = (reach: number) => {
      const close = stalls.filter((s) => Math.hypot(s.x - ear.x, s.y - ear.y, s.z - ear.z) < reach);
      return close[Math.floor(Math.random() * close.length)];
    };
    if ((this.callIn -= dt * busy) < 0) {
      this.callIn = 3 + Math.random() * 8;
      const s = some(70);
      if (s) this.audio.playAt('call', s.x, s.y + 1.6, s.z, 0.5, 6, 0.93 + Math.random() * 0.14);
    }
    if ((this.dishIn -= dt * busy) < 0) {
      this.dishIn = 0.4 + Math.random() * 3;
      const s = some(26);
      if (s) this.audio.playAt('dish', s.x, s.y + 1, s.z, 0.24, 2.6);
    }
  }
}
