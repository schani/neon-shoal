import type { Anchor, View, Walkers } from '../../engine';
import { hash, LEVELS, levelTop, roomStyle, type Town } from '../../model';
import type { Lookalikes } from './lookalikes';
import { wrap } from './motion';
import { Pose } from './pavement';
import type { Sight } from './sight';
import type { Tailor } from './throng';
import { damp, dist, facing } from './world';

/** Rows of the walkers that are theirs, after everybody in the streets. */
export const ALOFT = 700;
/** What share of the places of each kind is taken at the busiest hour: in a hamlet, and in a city. */
const TAKEN = { roof: [1, 0.5], balcony: [1, 0.7], window: [0.8, 0.45] } as const;
/** Rain sends most of them inside. */
const WET = { roof: 0.2, balcony: 0.45, window: 0.7 } as const;
/** Most on one roof. */
const PARTY = 7;
/** Friends stand this far apart. */
const TALK = [0.7, 1.7] as const;
/** Strangers looked at before one of them steps out. */
const TRIES = 12;
/** Places looked at per frame. */
const ROUND = 16;
/** Metres in one frame that make a cut, and within which nobody is drawn who stands behind a building. */
const LEAP = 8;
const NEAR = 55;
/** Behind the glass that somebody leans out of. */
const BACK = 0.06;

type Kind = keyof typeof TAKEN;

interface Place {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: number;
  quarter: number;
  /** Taken when the share is above this; friends share theirs. */
  turn: number;
  /** Whom they talk to: numbers of places. */
  mates: readonly number[];
}

/**
 * People above the streets: on roofs, on balconies, at windows. Each keeps to a place, so they cost no more than somebody far away who stands still.
 * They come and go while nobody looks.
 */
export class Aloft {
  private places: Place[] = [];
  /** Row of whoever is at a place, or -1, and the place of each row. */
  private row = new Int16Array(0);
  private readonly at = new Int32Array(ALOFT).fill(-1);
  private readonly first: number;
  private readonly clear = new Uint8Array(ALOFT).fill(1);
  private turn = 0;
  private frame = 0;
  private met = 0;
  private homely = 0;
  private readonly was = { x: Infinity, y: 0, z: 0 };

  constructor(
    private readonly town: Town,
    private readonly walkers: Walkers,
    private readonly sight: Sight,
    private readonly tailor: Tailor,
    private readonly alike: Lookalikes,
  ) {
    this.first = walkers.x.length - ALOFT;
    walkers.low = this.first;
  }

  /** How many there are now. */
  get count(): number {
    return this.at.reduce((n, p) => n + (p < 0 ? 0 : 1), 0);
  }

  /** The town changed; `homely` is 1 in a hamlet and 0 in a city. Whoever still has their place stays. */
  rebuild(outlooks: readonly Anchor[], homely: number, fresh: boolean): void {
    const known = new Map(this.places.map((p, i) => [p.id, this.row[i]!]));
    this.homely = homely;
    this.places = this.choose(outlooks);
    this.row = new Int16Array(this.places.length).fill(-1);
    this.at.fill(-1);
    this.places.forEach((p, i) => {
      const r = fresh ? -1 : (known.get(p.id) ?? -1);
      if (r < 0) return;
      this.row[i] = r;
      this.at[r] = i;
    });
    for (let r = 0; r < ALOFT; r++) if (this.at[r]! < 0) this.empty(r);
    if (fresh) this.was.x = Infinity;
  }

  /** Who could be where, doing what. */
  private choose(anchors: readonly Anchor[]): Place[] {
    const { town } = this;
    const out: Place[] = [];
    const floors = new Map<string, Anchor[]>();
    const put = (a: Anchor, kind: Kind, turn: number, pose: number, yaw = facing(a.dx, a.dz)): number =>
      out.push({ id: `${kind}:${Math.round(a.x * 10)}:${Math.round(a.y * 10)}:${Math.round(a.z * 10)}`, kind, x: a.x, y: a.y, z: a.z, yaw, pose, quarter: roomStyle(town.rooms[a.part]!), turn, mates: [] }) - 1;
    for (const a of anchors) {
      if (a.kind !== 'window') {
        const key = `${a.part}:${Math.round(a.y)}`;
        floors.set(key, [...(floors.get(key) ?? []), a]);
        continue;
      }
      const r = hash(Math.round(a.x * 20), Math.round(a.z * 20), Math.round(a.y * 10));
      put({ ...a, x: a.x - a.dx * BACK, z: a.z - a.dz * BACK }, 'window', r, r * 7919 % 1 < 0.6 && a.size > 0.7 ? Pose.watch : Pose.phone);
    }
    for (const list of floors.values()) {
      const [{ part, y }] = list as [Anchor];
      const kind = y > levelTop(part % LEVELS) - 1 ? 'roof' : 'balcony';
      const turn = hash(part, Math.round(y * 10), 3);
      const most = kind === 'roof' ? 1 + Math.floor(hash(part, 5) ** 1.3 * PARTY) : list.length;
      const left = [...list].sort((a, b) => hash(Math.round(a.x * 20), Math.round(a.z * 20), 7) - hash(Math.round(b.x * 20), Math.round(b.z * 20), 7));
      for (let n = 0; n < most && left.length; ) {
        const a = left.shift()!;
        const r = hash(Math.round(a.x * 20), Math.round(a.z * 20), 11);
        const friend = r < 0.55 && n + 1 < most ? left.findIndex((b) => dist(b.x - a.x, b.z - a.z) > TALK[0] && dist(b.x - a.x, b.z - a.z) < TALK[1]) : -1;
        if (friend >= 0) {
          const [b] = left.splice(friend, 1) as [Anchor];
          const yaw = facing(b.x - a.x, b.z - a.z);
          const [i, j] = [put(a, kind, turn, Pose.talk, yaw), put(b, kind, turn, Pose.talk, wrap(yaw + Math.PI))];
          out[i]!.mates = [j];
          out[j]!.mates = [i];
          n += 2;
          continue;
        }
        // Not with the nose to a wall.
        const beyond = town.grid.cellAt(a.x + a.dx * (a.size + 0.8), a.z + a.dz * (a.size + 0.8));
        const walled = kind === 'roof' && town.has(beyond, part % LEVELS);
        put(a, kind, Math.min(1, turn + n * 0.04), a.kind === 'rail' && !walled ? Pose.watch : r < 0.7 ? Pose.wait : r < 0.9 ? Pose.phone : Pose.work, facing(a.dx, a.dz) + (walled ? Math.PI : 0) + (r - 0.75) * (a.kind === 'rail' ? 0 : 2));
        n++;
      }
    }
    // Rows go to those most likely to be there.
    const order = out.map((_, i) => i).sort((a, b) => out[a]!.turn - out[b]!.turn);
    const now = new Int32Array(out.length);
    order.forEach((o, i) => (now[o] = i));
    return order.map((o) => ({ ...out[o]!, mates: out[o]!.mates.map((m) => now[m]!) }));
  }

  private share(kind: Kind, busy: number, rain: number): number {
    const [hamlet, city] = TAKEN[kind];
    return (city + (hamlet - city) * this.homely) * busy * (1 - (1 - WET[kind]) * Math.min(1, rain * 2));
  }

  private empty(r: number): void {
    const i = this.at[r]!;
    if (i >= 0) this.row[i] = -1;
    this.at[r] = -1;
    this.walkers.seen[this.first + r] = 0;
    this.alike.put(this.first + r, Infinity, 0);
  }

  /** Somebody steps out. */
  private fill(i: number): void {
    const { alike, tailor, walkers: w } = this;
    const r = this.at.indexOf(-1);
    if (r < 0) return;
    const { x, y, z, yaw, pose, quarter } = this.places[i]!;
    const who = this.first + r;
    let [best, least] = [0, Infinity];
    for (let k = 0; k < TRIES && least; k++) {
      tailor.meet(who, ++this.met, quarter);
      const ill = alike.clash(who, x, z, undefined, least);
      if (ill < least) [best, least] = [this.met, ill];
    }
    if (best !== this.met) tailor.meet(who, best, quarter);
    tailor.enrol(who, x, z);
    tailor.pose(who, pose, i);
    alike.put(who, x, z);
    [this.row[i], this.at[r], this.clear[r]] = [r, i, 1];
    [w.x[who], w.y[who], w.z[who], w.yaw[who]] = [x, y, z, yaw];
    w.still[who] = 1;
    w.speed[who] = w.step[who] = w.glance[who] = w.nod[who] = w.talk[who] = w.clasp[who] = w.seen[who] = 0;
  }

  /** `busy`: share of people who are out at this hour. */
  update(dt: number, time: number, eye: { x: number; y: number; z: number }, view: View, busy: number, rain: number): void {
    const { places, row, at, first, walkers: w, was, sight } = this;
    const cut = dist(eye.x - was.x, eye.z - was.z) + Math.abs(eye.y - was.y) > LEAP;
    Object.assign(was, { x: eye.x, y: eye.y, z: eye.z });
    const shares = { roof: this.share('roof', busy, rain), balcony: this.share('balcony', busy, rain), window: this.share('window', busy, rain) };
    for (let k = cut ? places.length : Math.min(ROUND, places.length); k > 0; k--) {
      const i = (this.turn = (this.turn + 1) % places.length);
      const p = places[i]!;
      const out = p.turn < shares[p.kind];
      if (out === row[i]! >= 0 || (!cut && view.sees(p.x, p.y + 1, p.z, 1.5))) continue;
      if (out) this.fill(i);
      else this.empty(row[i]!);
    }
    const ease = damp(dt * 4, 3);
    this.frame++;
    for (let r = 0; r < ALOFT; r++) {
      const i = at[r]!;
      if (i < 0) continue;
      const who = first + r;
      const [x, y, z] = [w.x[who]!, w.y[who]!, w.z[who]!];
      const due = (this.frame + r) % 4 === 0;
      if (due || cut) this.clear[r] = dist(x - eye.x, z - eye.z) > NEAR || sight.clear(x, z, y + 2) ? 1 : 0;
      w.seen[who] = this.clear[r] && view.sees(x, y + 1, z, 1.5) ? 2 : 0;
      if (due && w.seen[who]) this.act(who, i, time, ease);
    }
  }

  /** Looks about, or talks. */
  private act(who: number, i: number, time: number, ease: number): void {
    const { walkers: w, row, places } = this;
    const { mates, x, z, yaw } = places[i]!;
    const mate = mates.find((m) => row[m]! >= 0);
    let [glance, nod, talk] = [0, 0, 0];
    if (mate === undefined) {
      const pick = (Math.sin(Math.floor(time * 0.17 + who * 0.618) * 127.1 + who * 311.7) * 43758.5) % 1;
      [glance, nod] = [pick * 0.8, -0.1 - Math.abs((pick * 97) % 1) * 0.3];
    } else {
      // By turns.
      talk = (Math.floor(time / 4.3 + Math.min(i, mate) * 0.37) & 1) === (i < mate ? 1 : 0) ? 1 : 0;
      glance = wrap(facing(places[mate]!.x - x, places[mate]!.z - z) - yaw);
    }
    w.glance[who]! += (glance - w.glance[who]!) * ease;
    w.nod[who]! += (nod - w.nod[who]!) * ease;
    w.talk[who]! += (talk - w.talk[who]!) * ease;
  }
}
