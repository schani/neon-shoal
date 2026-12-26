import type { Walkers } from '../../engine';
import type { Rng } from '../../model';
import { type Cart } from './carts';
import type { Pavement, Post } from './pavement';
import { Pose } from './pavement';
import type { Sight } from './sight';
import { closeBy, type Gaffer, MIDDLE, place, SPAN, type Stand } from './tableau';
import { BODY, type Looker, type Role } from './throng';
import { dist, type World } from './world';

/** A small scene plays between so many metres before a player who appears, by day further off. */
const SCENE = [5.6, 8.6] as const;
const BY_DAY = [6.5, 9] as const;
/** Metres from the player at which it is over: nearer than the first to either of them, or further than the second. */
const PRIVATE = 1.7;
const OVER = 20;
/** Metres between the two in it: under one umbrella, and in dry weather. */
const SHARED = 0.66;
const TALK = 0.8;
/** People tried for a part. */
const TRIED = 40;
/** Metres about each of them where no cart may pass. */
const KEPT = 1.15;
/** The picture opens with nobody standing in the middle of it up to so many metres; after dark nobody nearer than the second is there at all, nor does their umbrella. */
const VISTA = 14;
const FRAMED = 5.2;
/** What the player looks along is open then: so far, and so wide to each side. */
const AISLE = 6.5;
const OPEN = 1.3;
/** Metres from the player that nobody is, more before their eyes, and that nobody stands before them; and within which people have their backs to them, by day and after dark. */
const CLEAR = 1.4;
const LENS = 1.1;
const QUIET = 3.5;
const BACKS = [8, 14] as const;
/** So many at most are this near before the player; and the share of those further on who are left out: by day, in the rain and on a dry night. */
const FEW = 2;
const NEAR = 3.6;
const CALM = 13;
const LEFT_OUT = [1, 0.3, 0.75] as const;
/** Stations of a way that do not cross the picture. */
const CROSSING = 5;
/** Those who look straight at the player do so from no nearer. */
const SHY = 12;
/** Half as wide as somebody. */
const BULK = 0.3;
/** Where nobody has a place yet. */
const NOWHERE: Post = { x: Infinity, z: Infinity, yaw: 0, pose: Pose.host, cell: -1, next: -1, mates: [] };

/** What a scene asks of the crowd. */
export interface Troupe {
  readonly street: Pavement | null;
  readonly walkers: Walkers;
  /** Whether a row is a person, and whether they stand. */
  present(i: number): boolean;
  stands(i: number): boolean;
  /** The place somebody has, or -1, and whom they walk with. */
  readonly post: Int32Array;
  readonly lead: Int32Array;
  readonly taken: Uint8Array;
  still(x: number, z: number, reach?: number): number;
  spawn(s: number, x: number, z: number): number;
  remove(i: number): void;
  /** Somebody is at a place, and has been for a while. */
  settle(i: number, post: number): boolean;
  /** Somebody goes another way, by and by towards (dx, dz), and is under way already. */
  send(i: number, dx: number, dz: number): void;
  stroll(i: number): void;
  /** Where somebody will be, so many stations on. */
  soon(i: number, stations: number): { x: number; z: number };
  plays(i: number, part: Role): boolean;
}

/** What the player sees when a picture opens: a small scene where a lamp lights it, a few who frame it, and nobody too close. After that everybody lives their own life. */
export class Staging {
  /** Places of the scene: of who is looked at, and of whom they are with; and of those who frame it. */
  private marks: readonly [number, number] = [-1, -1];
  private close: readonly number[] = [-1, -1, -1];
  private host = -1;
  private plays = false;
  private away = false;

  constructor(
    private readonly troupe: Troupe,
    private readonly sight: Sight,
    private readonly rng: Rng,
    private readonly lamp: Gaffer,
  ) {}

  /** Another pavement: a scene goes on where there is still room for it. */
  carry(old: Pavement | null, street: Pavement, world: World): void {
    const mark = (p: number): number => {
      const at = this.troupe.taken[p] ? old?.posts[p] : undefined;
      const cell = at ? street.at(world.town, at.x, at.z) : -1;
      return street.posts.push(at && cell >= 0 && street.free(cell, at.x, at.z, 0) ? { ...at, cell, mates: [] } : { ...NOWHERE }) - 1;
    };
    this.marks = [mark(this.marks[0]), mark(this.marks[1])];
    this.close = this.close.map(mark);
    if (this.marks.every((p) => street.posts[p]!.cell >= 0)) for (const p of this.marks) street.posts[p]!.mates = this.marks;
    this.plays &&= street.posts[this.marks[0]]!.cell >= 0;
  }

  /** All its places. */
  get places(): readonly number[] {
    return [...this.marks, ...this.close];
  }

  /** Whether somebody stands there for the picture. */
  poses(i: number): boolean {
    const p = this.troupe.post[i]!;
    return p >= 0 && (this.marks.includes(p) || this.close.includes(p));
  }

  /** Whether a place is kept for whoever stands there for the picture. */
  kept(x: number, z: number): boolean {
    const { taken, street } = this.troupe;
    return this.places.some((p) => taken[p] === 1 && dist(street!.posts[p]!.x - x, street!.posts[p]!.z - z) < KEPT);
  }

  /** Who is looked at in the scene before the player, or -1. */
  get star(): number {
    const { host, marks, plays, away, troupe } = this;
    return plays && !away && host >= 0 && troupe.stands(host) && troupe.post[host] === marks[0] ? host : -1;
  }

  /** The scene is over once the player is among those who play it, or gone. */
  watch(player: Looker | null): void {
    const { street, taken, walkers: w } = this.troupe;
    const at = player && this.plays ? street!.posts[this.marks[0]]! : null;
    const [ox, oz] = at ? [at.x - player!.x, at.z - player!.z] : [0, 0];
    this.away = !at || ox * player!.dx + oz * player!.dz < 0.6 * dist(ox, oz);
    if (!this.plays) return;
    const near = (p: number): boolean => dist(street!.posts[p]!.x - player!.x, street!.posts[p]!.z - player!.z) < PRIVATE;
    if (player && dist(ox, oz) < OVER && !this.places.some((p) => taken[p] && near(p))) return;
    this.plays = false;
    for (let i = 0; i < w.high; i++) if (this.troupe.present(i) && this.poses(i)) this.troupe.stroll(i);
  }

  /** The picture opens. */
  open(player: Looker, world: World, day: boolean, rain: number, carts: readonly Cart[]): void {
    const { troupe, marks } = this;
    const { walkers: w, street } = troupe;
    this.plays = false;
    for (let i = 0; i < w.high; i++) if (troupe.present(i) && this.poses(i)) troupe.remove(i);
    const open = (reach: number) => (x: number, z: number): boolean => !troupe.still(x, z, reach) && !carts.some((c) => c.passes?.(x, z));
    const dark = !day || rain > 0.1;
    const mark = place(street!, world.town, player, day ? BY_DAY : SCENE, rain > 0.1 ? SHARED : TALK, this.lamp, (x, z) => open(1.1)(x, z) && this.sight.clear(x, z));
    if (mark) {
      const host = this.find('host', { ...mark.host, cell: mark.cell });
      const guest = host < 0 ? -1 : this.find('guest', { ...mark.guest, cell: mark.cell });
      this.host = host;
      this.plays = host >= 0;
      if (host >= 0) {
        marks.forEach((p, k) => Object.assign(street!.posts[p]!, k ? mark.guest : mark.host, { cell: mark.cell, pose: k ? Pose.guest : Pose.host, mates: guest < 0 ? [] : marks }));
        [host, guest].forEach((i, k) => i >= 0 && this.stage(i, marks[k]!));
      }
    }
    this.watch(player);
    if (dark && this.plays && mark) {
      const places = closeBy(street!, world.town, player, mark, rain > 0.1, () => this.rng.next(), open(BODY));
      places.forEach(({ covered, ...at }, k) => {
        const i = this.find(covered ? 'brolly' : 'hood', at);
        if (i < 0) return;
        Object.assign(street!.posts[this.close[k]!]!, at, { pose: Pose.wait });
        this.stage(i, this.close[k]!);
      });
    }
    this.part(player, day, dark, rain);
  }

  /** Whoever comes into the picture must not look like them. */
  private stage(i: number, p: number): void {
    if (this.troupe.settle(i, p)) this.troupe.walkers.seen[i] = 2;
  }

  /** Somebody new who would do for a part. */
  private find(part: Role, { cell, x, z }: Pick<Stand, 'cell' | 'x' | 'z'>): number {
    const { troupe } = this;
    for (let k = 0; k < TRIED; k++) {
      const i = troupe.spawn(cell, x, z);
      if (i < 0 || troupe.plays(i, part)) return i;
      troupe.remove(i);
    }
    return -1;
  }

  /** Nobody stands where the player does, or right before their eyes, and whoever is near has their back to them. */
  private part(player: Looker, day: boolean, dark: boolean, rain: number): void {
    const { troupe, marks } = this;
    const { walkers: w, street, post, lead } = troupe;
    const { dx, dz } = player;
    const scene = this.star < 0 ? null : street!.posts[marks[0]]!;
    const [on, across] = scene ? [(scene.x - player.x) * dx + (scene.z - player.z) * dz, (scene.x - player.x) * dz - (scene.z - player.z) * dx] : [1, 0];
    /** So near the middle of the picture, or the way to the faces of the scene, that nothing may be there. */
    const within = (ox: number, oz: number, half: number): boolean => {
      const [far, off] = [ox * dx + oz * dz, ox * dz - oz * dx];
      if (far < 0) return false;
      const to = scene ? off - (across / on) * far : 0;
      return dark ? far < FRAMED && (Math.abs(off) < half + far * MIDDLE || (!!scene && Math.abs(to) < half + 0.25)) : far < AISLE && Math.abs(off) < OPEN;
    };
    const half = (i: number): number => (w.open[i]! > 0.5 ? SPAN : BULK);
    const backs = BACKS[dark ? 1 : 0];
    let few = 0;
    for (let i = 0; i < w.high; i++) {
      const [ox, oz] = [w.x[i]! - player.x, w.z[i]! - player.z];
      const d = dist(ox, oz) + 1e-3;
      if (!troupe.present(i) || d > VISTA || this.poses(i)) continue;
      const along = (ox * dx + oz * dz) / d;
      const stands = troupe.stands(i);
      const thins = 0.75 - (d / CALM) * 0.65;
      const gone =
        (stands && along > 0 && (d < QUIET || !this.welcome(street!.posts[post[i]!], player, dark))) ||
        d < CLEAR + LENS * Math.max(0, along) + (half(i) > BULK ? 0.5 : 0) ||
        within(ox, oz, half(i)) ||
        // Few up close, and more the further one looks.
        (along > 0.5 && d < CALM && (d < NEAR ? ++few > FEW : this.rng.chance(thins * LEFT_OUT[!dark ? 0 : rain > 0.1 ? 1 : 2]!))) ||
        this.places.some((p) => troupe.taken[p] && dist(w.x[i]! - street!.posts[p]!.x, w.z[i]! - street!.posts[p]!.z) < (p === marks[0] ? 2 : BODY));
      if (gone) {
        troupe.remove(i);
        continue;
      }
      if (stands || lead[i]! >= 0 || d > backs || along < (dark ? -0.6 : 0.3)) continue;
      troupe.send(i, dx, dz);
      for (let k = 1; k <= CROSSING; k++) {
        const at = troupe.soon(i, k);
        if (!within(at.x - player.x, at.z - player.z, dark ? 0.1 : BULK)) continue;
        troupe.remove(i);
        break;
      }
    }
    // Whoever walks with somebody has turned round with them.
    for (let i = 0; i < w.high; i++) if (troupe.present(i) && lead[i]! >= 0 && dist(w.x[i]! - player.x, w.z[i]! - player.z) < VISTA && within(w.x[i]! - player.x, w.z[i]! - player.z, half(i))) troupe.remove(i);
  }

  /** Whether somebody may stand there without being in the picture's way or staring into it. */
  welcome(at: Post | undefined, player: Looker, dark: boolean): boolean {
    if (!at) return true;
    const [ox, oz] = [at.x - player.x, at.z - player.z];
    const d = dist(ox, oz);
    const stares = -(Math.sin(at.yaw) * ox + Math.cos(at.yaw) * oz) / d;
    if (dark && stares < -0.2) return d > 2.2 && !this.central(ox, oz, player);
    return d > 4 && !this.central(ox, oz, player) && (d > SHY || stares < 0.85);
  }

  /** So many metres from the player, in the middle of the picture. */
  central(ox: number, oz: number, { dx, dz }: Looker): boolean {
    const on = ox * dx + oz * dz;
    return on > 0 && on < VISTA && Math.abs(ox * dz - oz * dx) < Math.max(OPEN, on * MIDDLE);
  }
}
