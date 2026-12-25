import { DECK_Y, footprint, levelTop, LEVELS, type Town, walls } from '../model';
import type { CityScene } from '../scene';
import type { WishBook } from './wishes';

type Offer = { text: string; act: () => void };
interface Stop {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const REACH = 2.4;

/** What a visitor can do on foot: talk, ride lifts, sit down. */
export class Stroll {
  offer: Offer | null = null;
  speech: { name: string; text: string; color: number } | null = null;
  private speaking: { id: string; x: number; z: number; left: number } | null = null;
  private seat: { x: number; z: number } | null = null;
  private readonly said = new Map<string, number>();

  constructor(
    private readonly scene: CityScene,
    private readonly town: Town,
    private readonly book: WishBook,
    /** Close the curtain, run, open it again. */
    private readonly curtain: (then: () => void) => void,
  ) {}

  update(dt: number): void {
    const { walk } = this.scene;
    if (this.speaking) {
      const s = this.speaking;
      s.left -= dt;
      if (s.left <= 0 || Math.hypot(walk.position.x - s.x, walk.position.z - s.z) > 6) this.hush();
    }
    if (!walk.sitting && !walk.riding) this.leaveSeat();
    this.offer = walk.riding || walk.body.swimming || this.scene.travelling ? null : this.look();
  }

  act(): void {
    this.offer?.act();
  }

  hush(): void {
    this.speaking = this.speech = null;
  }

  /** The visit is over. */
  leave(): void {
    this.hush();
    this.leaveSeat();
  }

  private sit(seat: Stop): void {
    this.seat = seat;
    this.scene.life.holdSeat(seat.x, seat.z, true);
    this.scene.walk.sit(seat.x, seat.y, seat.z, seat.yaw);
  }

  private leaveSeat(): void {
    if (this.seat) this.scene.life.holdSeat(this.seat.x, this.seat.z, false);
    this.seat = null;
  }

  private look(): Offer | null {
    const { walk, life } = this.scene;
    const { x, y, z } = walk.position;
    if (walk.sitting) return { text: 'Stand up', act: () => walk.stand() };
    const actor = life.nearestActor(x, y, z, REACH);
    if (actor) return { text: this.speaking?.id === actor.id ? 'Go on' : `Talk to ${actor.name}`, act: () => this.talk(actor.id, actor.color) };
    const seat = this.scene.nearest('seat', x, y, z, 1.7);
    if (seat) return { text: 'Sit down', act: () => this.sit(seat) };
    return this.lift();
  }

  private talk(id: string, color: number): void {
    const who = this.book.character(id);
    if (!who) return;
    const happy = this.book.residents.find((r) => r.id === id)?.state === 'home';
    const lines = [happy ? who.thanks : who.complaint, ...who.chat];
    const n = this.said.get(id) ?? 0;
    this.said.set(id, n + 1);
    const text = lines[n % lines.length]!;
    const { x, z } = this.scene.walk.position;
    this.speaking = { id, x, z, left: 3 + text.length * 0.055 };
    this.speech = { name: who.name, text, color };
    this.scene.sound.cue('open');
  }

  /** Facing a building: up to its next roof. On a roof: back to the street. */
  private lift(): Offer | null {
    const { walk } = this.scene;
    const { x, y, z } = walk.position;
    if (!walk.body.grounded) return null;
    const cell = this.town.grid.cellAt(x, z);
    if (cell < 0) return null;
    const level = this.levelAt(y);
    const door = this.doorFacing(cell, level + 1);
    if (door >= 0) {
      const top = this.nextRoof(door, level + 1);
      if (top > 0) return { text: 'Ride the lift up', act: () => this.rideUp(cell, door, level, top) };
    }
    if (level > 0) {
      const next = this.nextRoof(cell, level + 1);
      if (next > 0) return { text: 'Ride the lift up', act: () => this.rideUp(cell, cell, level, next) };
      const out = this.streetFrom(cell);
      if (out) return { text: 'Ride the lift down', act: () => this.rideDown(cell, level, out) };
    }
    return null;
  }

  private levelAt(y: number): number {
    let l = 0;
    while (l < LEVELS - 1 && levelTop(l + 1) <= y + 0.5) l++;
    return y < DECK_Y - 0.5 ? -1 : l;
  }

  /** Building whose door we stand at, or whose wall we face where doors are not drawn. -1 when there is none. */
  private doorFacing(cell: number, level: number): number {
    const { walk } = this.scene;
    const { x, y, z } = walk.position;
    if (this.scene.hasDoors) {
      const door = this.scene.nearest('door', x, y, z, 2.3);
      return door && this.town.has(door.cell, level) ? door.cell : -1;
    }
    for (let k = 0; k < 4; k++) {
      const n = this.town.neighbor(cell, k);
      if (!this.town.has(n, level)) continue;
      for (const w of walls(this.town, n, level)) {
        if (w.outCell !== cell) continue;
        const d = (x - w.lx) * w.nx + (z - w.lz) * w.nz;
        const along = (x - w.lx) * w.rx + (z - w.lz) * w.rz;
        const facing = Math.sin(walk.yaw) * w.nx + Math.cos(walk.yaw) * w.nz;
        if (d < 1.7 && along > 0 && along < w.width && facing > 0.55) return n;
      }
    }
    return -1;
  }

  private nextRoof(cell: number, from: number): number {
    for (let l = from; l < LEVELS; l++) if (this.town.has(cell, l) && !this.town.has(cell, l + 1)) return l;
    return -1;
  }

  /** Open deck beside the building a roof belongs to, nearest door first. */
  private streetFrom(cell: number): { street: number; door: number } | null {
    const seen = new Set([cell]);
    const queue = [cell];
    for (const c of queue) {
      if (seen.size > 80) break;
      for (let k = 0; k < 4; k++) {
        const n = this.town.neighbor(c, k);
        if (n < 0 || seen.has(n)) continue;
        if (this.town.has(n, 0) && !this.town.has(n, 1) && this.town.has(c, 1)) return { street: n, door: c };
        seen.add(n);
        if (this.town.top(n) > 0) queue.push(n);
      }
    }
    return null;
  }

  private centre(cell: number, level: number): { x: number; z: number } {
    const f = footprint(this.town, cell, level);
    return { x: (f[0]! + f[2]! + f[4]! + f[6]!) / 4, z: (f[1]! + f[3]! + f[5]! + f[7]!) / 4 };
  }

  /** A glass lift on the outside wall when the shaft is clear, a dark one inside when it is not. */
  private rideUp(street: number, door: number, level: number, top: number): void {
    const { walk } = this.scene;
    const { x, z } = walk.position;
    const at = this.centre(door, top);
    const outward = Math.atan2(at.x - x, at.z - z);
    const y = levelTop(top);
    this.ride([{ x, y: y + 0.4, z, yaw: outward }, { ...at, y, yaw: outward }], y - levelTop(level), this.clear(street, level, top));
  }

  private rideDown(cell: number, level: number, out: { street: number; door: number }): void {
    const to = this.centre(out.street, 0);
    const from = this.centre(out.door, 1);
    const yaw = Math.atan2(from.x - to.x, from.z - to.z);
    const x = to.x * 0.75 + from.x * 0.25;
    const z = to.z * 0.75 + from.z * 0.25;
    const y = levelTop(level);
    const direct = out.door === cell && this.clear(out.street, 0, level);
    this.ride([{ x, y: y + 0.4, z, yaw }, { x, y: DECK_Y, z, yaw }], y - DECK_Y, direct);
  }

  private clear(cell: number, from: number, to: number): boolean {
    for (let l = from + 1; l <= Math.min(LEVELS - 1, to + 1); l++) if (this.town.has(cell, l)) return false;
    return true;
  }

  private ride(stops: readonly Stop[], height: number, open: boolean): void {
    const { walk, sound } = this.scene;
    this.hush();
    sound.cue('open');
    const end = stops.at(-1)!;
    if (open && !this.scene.stillCamera) walk.glide(stops, Math.min(6, 1.6 + Math.abs(height) * 0.07), () => sound.cue('close'));
    else
      this.curtain(() => {
        walk.place(end.x, end.y, end.z, end.yaw);
        sound.cue('close');
      });
  }
}
