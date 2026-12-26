import { type Anchor, Going, type View, type Walkers } from '../../engine';
import { blocked, hash, LEVELS, levelTop, roomStyle, type Town } from '../../model';
import type { Lookalikes } from './lookalikes';
import { smooth } from '../rig/smooth';
import { wrap } from './motion';
import { Pose } from './pavement';
import type { Sight } from './sight';
import type { Tailor } from './throng';
import { damp, dist, facing } from './world';

/** Rows of the walkers that are theirs, after everybody in the streets. */
const ALOFT = 560;
/** What share of the roofs, and of the other places, is taken at the busiest hour: in a hamlet, and in a city. */
const TAKEN = { roof: [0.3, 0.2], balcony: [0.8, 1], window: [0.5, 1], hall: [0.6, 1] } as const;
/** Rain sends most of them inside. */
const WET = { roof: 0.2, balcony: 0.7, window: 1, hall: 1 } as const;
/** Rain that people dress for. */
const WETS = 0.1;
/** Fewest and most on a roof where there is anybody. */
const PARTY = [1, 3] as const;
/** Friends stand this far apart. */
const TALK = [0.7, 1.7] as const;
/** Strangers looked at before one of them steps out. */
const TRIES = 12;
/** Places looked at per frame, and for how many milliseconds after a cut, until everybody is out. */
const ROUND = 48;
const BRIEF = 4;
/** And at once while the town changes. */
const STRIDE = 300;
/** Nobody appears closer to the camera than this, and in a new house only after so many seconds. */
const PRIVACY = 16;
const WAIT = 1.5;
/** Metres they come up from below a roof, and out of a wall. */
const DOWN = 1.9;
const INDOORS = { balcony: 1.5, window: 0.8, hall: 0 } as const;
/** Metres from anybody in a hall to the street before it, at most. */
const GLASS = 4;
/** Metres in one frame that make a cut. */
const LEAP = 8;
/** Metres around somebody in view, and around those who will be in a moment: with too few rows for everybody, those come first whom no building hides. */
const BODY = 1.5;
const SOON = 14;
/** Frames between looks past the buildings, close by and further away than so many metres. */
const LOOKS = [4, 16, 60] as const;
/** Half as wide as somebody. */
const HALF = 0.27;
const SIDES = [[HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF]] as const;
/** Whoever leans out of a window stands at least this far behind the glass. */
const BACK = 0.04;

type Kind = keyof typeof TAKEN;

interface Place {
  id: string;
  kind: Kind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Where one sees them, past the walls: before the glass of a hall. */
  openX: number;
  openZ: number;
  pose: number;
  /** How far the wall below a window stands out. */
  wall: number;
  quarter: number;
  /** Taken when the share is above this; friends share theirs. */
  turn: number;
  /** Whom they talk to: numbers of places. */
  mates: readonly number[];
}

/**
 * People above the streets: on roofs, on balconies, at windows. Each keeps to a place, so they cost no more than somebody far away who stands still.
 * They come and go while nobody looks, or up the stairs and through the door.
 */
export class Aloft {
  private places: Place[] = [];
  /** Row of whoever is at a place, or -1, and the place of each row. */
  private row = new Int16Array(0);
  private readonly at = new Int32Array(ALOFT).fill(-1);
  private readonly first: number;
  private readonly clear = new Uint8Array(ALOFT).fill(1);
  /** Dressed for other weather; on their way in. */
  private readonly stale = new Uint8Array(ALOFT);
  private readonly going = new Uint8Array(ALOFT);
  /** 0 to 1: how far out they are. Below 0 they wait. */
  private readonly out = new Float32Array(ALOFT);
  /** Metres from their place to the glass, so that no foot comes through the wall. */
  private readonly back = new Float32Array(ALOFT);
  private wet = false;
  /** Rows nobody has, and whether there are fewer rows than people who should be out. */
  private free = ALOFT;
  private short = false;
  private turn = 0;
  /** Places not looked at since the last cut. */
  private rest = 0;
  private frame = 0;
  private met = 0;
  private homely = 0;
  private readonly was = { x: Infinity, y: 0, z: 0, leapt: false };

  constructor(
    private readonly town: Town,
    private readonly walkers: Walkers,
    private readonly sight: Sight,
    private readonly tailor: Tailor,
    private readonly alike: Lookalikes,
    private readonly clock = (): number => performance.now(),
  ) {
    this.first = walkers.x.length - ALOFT;
    walkers.low = this.first;
  }

  /** How many there are now. */
  get count(): number {
    return this.at.reduce((n, p) => n + (p < 0 ? 0 : 1), 0);
  }

  /** The town changed; `homely` is 1 in a hamlet and 0 in a city. Whoever still has their place stays. In small steps. */
  *rebuild(outlooks: readonly Anchor[], homely: number, fresh: boolean): Generator<void, void> {
    const places = yield* this.choose(outlooks);
    const known = new Map(this.places.map((p, i) => [p.id, this.row[i]!]));
    this.homely = homely;
    this.places = places;
    [this.turn, this.rest] = [0, this.rest && places.length];
    this.row = new Int16Array(this.places.length).fill(-1);
    this.at.fill(-1);
    this.free = ALOFT;
    this.places.forEach((p, i) => {
      const r = fresh ? -1 : (known.get(p.id) ?? -1);
      if (r < 0) return;
      this.row[i] = r;
      this.at[r] = i;
      this.free--;
    });
    for (let r = 0; r < ALOFT; r++) if (this.at[r]! < 0) this.clean(r);
    if (fresh) Object.assign(this.was, { x: Infinity, leapt: false });
  }

  /** Who could be where, doing what. */
  private *choose(anchors: readonly Anchor[]): Generator<void, Place[]> {
    const { town } = this;
    const out: Place[] = [];
    const floors = new Map<string, Anchor[]>();
    const put = (a: Anchor, kind: Kind, turn: number, pose: number, yaw = facing(a.dx, a.dz)): number =>
      out.push({ id: `${kind}:${Math.round(a.x * 10)}:${Math.round(a.y * 10)}:${Math.round(a.z * 10)}`, kind, x: a.x, y: a.y, z: a.z, yaw, openX: a.x + (kind === 'hall' ? a.dx * GLASS : 0), openZ: a.z + (kind === 'hall' ? a.dz * GLASS : 0), pose, wall: a.size, quarter: roomStyle(town.rooms[a.part]!), turn, mates: [] }) - 1;
    let done = 0;
    for (const a of anchors) {
      if (++done % STRIDE === 0) yield;
      if (a.kind === 'hall') {
        const talks = Math.abs(a.size) < 2 && a.size !== 0;
        const i = put(a, 'hall', hash(a.part, talks ? 9 : Math.round(a.x * 20), Math.round(a.y * 10)), talks ? Pose.chat : Pose.hall, facing(a.dx, a.dz) + a.size);
        if (a.size < 0) [out[i]!.mates, out[i - 1]!.mates] = [[i - 1], [i]];
        continue;
      }
      if (a.kind !== 'window') {
        if (this.walled(a)) continue;
        const key = `${a.part}:${Math.round(a.y)}`;
        floors.set(key, [...(floors.get(key) ?? []), a]);
        continue;
      }
      const r = hash(Math.round(a.x * 20), Math.round(a.z * 20), Math.round(a.y * 10));
      put(a, 'window', r, Pose.sill);
    }
    for (const list of floors.values()) {
      if ((done += list.length) % STRIDE < list.length) yield;
      const [{ part, y }] = list as [Anchor];
      const kind = y > levelTop(part % LEVELS) - 1 ? 'roof' : 'balcony';
      const turn = hash(part, Math.round(y * 10), 3);
      const most = kind === 'roof' ? PARTY[0] + Math.floor(hash(part, 5) * (PARTY[1] - PARTY[0] + 1)) : list.length;
      const left = list.map((a) => [hash(Math.round(a.x * 20), Math.round(a.z * 20), 7), a] as const).sort(([a], [b]) => a - b).map(([, a]) => a);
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
        put(a, kind, Math.min(1, turn + n * 0.04), a.kind === 'rail' && !walled ? Pose.watch : r < 0.6 ? Pose.wait : r < 0.85 ? Pose.phone : Pose.work, facing(a.dx, a.dz) + (walled ? Math.PI : 0) + (r - 0.75) * (a.kind === 'rail' ? 0 : 2));
        n++;
      }
    }
    yield;
    // Rows go to those most likely to be there.
    const order = out.map((_, i) => i).sort((a, b) => out[a]!.turn - out[b]!.turn);
    const now = new Int32Array(out.length);
    order.forEach((o, i) => (now[o] = i));
    return order.map((o) => ({ ...out[o]!, mates: out[o]!.mates.map((m) => now[m]!) }));
  }

  /** What is drawn of a room says nothing about the house next door. */
  private walled({ part, x, y, z }: Anchor): boolean {
    const { town } = this;
    return SIDES.some(([dx, dz]) => town.grid.cellAt(x + dx, z + dz) !== Math.floor(part / LEVELS) && blocked(town, x + dx, z + dz, y));
  }

  private share(kind: Kind, busy: number, rain: number): number {
    const [hamlet, city] = TAKEN[kind];
    return (city + (hamlet - city) * this.homely) * busy * (1 - (1 - WET[kind]) * Math.min(1, rain * 2));
  }

  /** Somebody goes in. */
  private empty(r: number): void {
    this.row[this.at[r]!] = -1;
    this.at[r] = -1;
    this.free++;
    this.clean(r);
  }

  private clean(r: number): void {
    this.walkers.seen[this.first + r] = 0;
    this.alike.put(this.first + r, Infinity, 0);
    this.tailor.leave(this.first + r);
  }

  /** Somebody steps out, this far at first. */
  private fill(i: number, out: number): void {
    const { alike, tailor, walkers: w } = this;
    if (!this.free) return;
    const r = this.at.indexOf(-1);
    this.free--;
    const { kind, x, z, yaw, pose, quarter, wall } = this.places[i]!;
    const who = this.first + r;
    let [best, least] = [0, Infinity];
    for (let k = 0; k < TRIES && least; k++) {
      tailor.meet(who, ++this.met, quarter);
      const ill = alike.clash(who, x, z, undefined, least);
      if (ill < least) [best, least] = [this.met, ill];
    }
    if (best !== this.met) tailor.meet(who, best, quarter);
    tailor.enrol(who, x, z);
    tailor.pose(who, pose, i, x, z);
    alike.put(who, x, z);
    [this.row[i], this.at[r], this.clear[r], this.stale[r], this.going[r]] = [r, i, 1, 0, 0];
    this.out[r] = out;
    this.back[r] = kind === 'window' ? Math.max(BACK, tailor.toes(who) - wall) : 0;
    this.place(r);
    w.yaw[who] = yaw;
    w.going[who] = Going.stand;
    w.speed[who] = w.glance[who] = w.nod[who] = w.talk[who] = w.clasp[who] = w.seen[who] = 0;
  }

  /** Up from below, or out of the wall. */
  private place(r: number): void {
    const { walkers: w, first, places, at, out } = this;
    const { kind, x, y, z, yaw } = places[at[r]!]!;
    const left = 1 - smooth(0, 1, out[r]!);
    const back = kind === 'roof' ? 0 : this.back[r]! + INDOORS[kind] * left;
    [w.x[first + r], w.y[first + r], w.z[first + r]] = [x - Math.sin(yaw) * back, y - (kind === 'roof' ? DOWN * left : 0), z - Math.cos(yaw) * back];
  }

  /** `busy`: share of people who are out at this hour. */
  update(dt: number, time: number, eye: { x: number; y: number; z: number }, view: View, busy: number, rain: number): void {
    const { places, row, at, first, walkers: w, was, sight } = this;
    const leapt = dist(eye.x - was.x, eye.z - was.z) + Math.abs(eye.y - was.y) > LEAP;
    // Several in a row are a fast flight.
    const cut = leapt && !was.leapt;
    // Nobody sees another town fill up.
    const until = was.x === Infinity ? Infinity : this.clock() + BRIEF;
    Object.assign(was, { x: eye.x, y: eye.y, z: eye.z, leapt });
    if (rain > WETS !== this.wet) {
      this.wet = !this.wet;
      this.stale.fill(1);
    }
    const shares = { roof: this.share('roof', busy, rain), balcony: this.share('balcony', busy, rain), window: this.share('window', busy, rain), hall: this.share('hall', busy, rain) };
    if (cut) [this.turn, this.rest] = [0, places.length];
    if (!this.turn) this.short = places.reduce((n, p) => n + (p.turn < shares[p.kind] ? 1 : 0), 0) > ALOFT;
    const near = (p: Place): boolean => !this.short || (view.sees(p.x, p.y + 1, p.z, SOON) && sight.clear(p.openX, p.openZ, p.y + 2));
    if (cut) for (let r = 0; r < ALOFT; r++) if (at[r]! >= 0 && !near(places[at[r]!]!)) this.empty(r);
    for (let k = this.rest || Math.min(ROUND, places.length); k > 0 && (!this.rest || this.clock() < until); k--) {
      const i = this.turn;
      this.turn = (i + 1) % places.length;
      const p = places[i]!;
      const out = p.turn < shares[p.kind] && near(p);
      const r = row[i]!;
      if (this.rest || !view.sees(p.x, p.y + 1, p.z, BODY)) {
        this.rest = Math.max(0, this.rest - 1);
        if (r >= 0 && (!out || this.stale[r])) this.empty(r);
        if (out && row[i]! < 0) this.fill(i, 1);
      } else if (r >= 0) this.going[r] = out ? 0 : 1;
      else if (out && dist(p.x - eye.x, p.z - eye.z) > PRIVACY) this.fill(i, -WAIT);
    }
    const ease = damp(dt * 4, 3);
    this.frame++;
    for (let r = 0; r < ALOFT; r++) {
      const i = at[r]!;
      if (i < 0) continue;
      const who = first + r;
      if (this.out[r]! < 1 || this.going[r]) {
        this.out[r] = Math.min(1, this.out[r]! + (this.going[r] ? -dt : dt));
        if (this.going[r] && this.out[r]! <= 0) {
          this.empty(r);
          continue;
        }
        this.place(r);
      }
      const [x, y, z] = [w.x[who]!, w.y[who]!, w.z[who]!];
      const shown = view.sees(x, y + 1, z, BODY);
      const due = (this.frame + r) % LOOKS[0] === 0;
      if (cut || (shown && (this.frame + r) % (dist(x - eye.x, z - eye.z) > LOOKS[2] ? LOOKS[1] : LOOKS[0]) === 0)) this.clear[r] = sight.clear(places[i]!.openX, places[i]!.openZ, places[i]!.y + 2) ? 1 : 0;
      w.seen[who] = this.clear[r] && shown && this.out[r]! > 0 ? 2 : 0;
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
