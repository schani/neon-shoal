import { wrap } from './motion';
import { Step, type Strides } from './strides';
import type { Ways } from './ways';
import { damp, dist } from './world';

/** Somebody of the cast as far as their feet go. */
export interface Mover {
  /** Their row among Strides. */
  row: number;
  x: number;
  z: number;
  yaw: number;
  turn: number;
  speed: number;
  /** Where the way that they are on leads. */
  aimX: number;
  aimZ: number;
}

/** Metres left of a way when whoever walks on wants to know where. */
const SOON = 3;
/** This near to a place somebody is there. */
const THERE = 0.3;
/** Whoever stands turns when they face so much elsewhere, radians. */
const OFF = 0.35;

/** Takes the cast where they are bound for: on Strides like everybody else, or placed there while something carries them. */
export class Rounds {
  private readonly free: number[];
  private readonly spot = { x: 0, z: 0, yaw: 0 };

  constructor(
    private readonly strides: Strides,
    private readonly ways: Ways,
    first: number,
    count: number,
  ) {
    this.free = Array.from({ length: count }, (_, k) => first + count - 1 - k);
  }

  enter(p: Mover): void {
    p.row = this.free.pop()!;
  }

  leave(p: Mover): void {
    this.strides.drop(p.row);
    this.free.push(p.row);
  }

  /** Something carries them, they climb or fall; `street`: where others walk around them. */
  carry(p: Mover, street: boolean): void {
    if (street) this.strides.place(p.row, p.x, p.z, 0.29, 0.36);
    else this.strides.drop(p.row);
  }

  /** On their own feet, at a pace. */
  stand(p: Mover, pace: number): void {
    const { strides } = this;
    if (!this.stands(p)) {
      strides.put(p.row, p.x, p.z, p.yaw);
      [p.aimX, p.aimZ] = [p.x, p.z];
      strides.speed[p.row] = p.speed;
    }
    strides.pace[p.row] = pace;
  }

  /** How closely they are looked at, `away` metres from the camera; `street`: down where others walk. */
  regard(p: Mover, away: number, seen: boolean, inView: boolean, street: boolean): void {
    this.strides.regard(p.row, away, seen, inView, street);
  }

  /** Whether they want to know where to walk on to. */
  due(p: Mover): boolean {
    return this.rests(p) || this.strides.ahead(p.row) < SOON;
  }

  rests(p: Mover): boolean {
    return this.strides.rests(p.row);
  }

  /** Nobody lets them by, or there is no way. */
  stuck(p: Mover): boolean {
    return this.strides.stuck[p.row] === 1;
  }

  /** Whether they are on their own feet. */
  stands(p: Mover): boolean {
    const m = this.strides.mode[p.row];
    return m !== Step.none && m !== Step.other;
  }

  /** On to a place, unless they are on their way there; `on`: and further from there. `skirts`: around what stands on a roof; in a street they walk around everything. */
  go(p: Mover, x: number, z: number, face: number, on: boolean, skirts: ((x: number, z: number) => readonly [number, number]) | null): void {
    const { strides, ways } = this;
    const i = p.row;
    if (x === p.aimX && z === p.aimZ) return;
    if (!on && dist(x - strides.x[i]!, z - strides.z[i]!) < THERE) this.stop(p);
    else {
      const m = strides.mode[i];
      const walks = m === Step.walk || m === Step.wait;
      if (!walks || strides.ends[i]) ways.begin(i);
      const lay = (fine: boolean): boolean => (on ? ways.to(i, x, z, fine) : ways.finish(i, x, z, face, fine));
      if (!lay(!skirts)) lay(false);
      if (skirts) ways.skirt(i, skirts);
      if (!walks) strides.go(i);
    }
    [p.aimX, p.aimZ] = [x, z];
  }

  /** Whether they are on their way there, or were. */
  bound(p: Mover, x: number, z: number): boolean {
    return x === p.aimX && z === p.aimZ;
  }

  /** Whether they stand there; whoever did, still does while they step aside. */
  settled(p: Mover, x: number, z: number, did: boolean): boolean {
    return this.bound(p, x, z) && (this.rests(p) || (did && this.strides.mode[p.row] === Step.reach));
  }

  /** Somebody built where they walk. */
  mend(p: Mover): void {
    const m = this.strides.mode[p.row];
    if ((m === Step.walk || m === Step.wait) && !this.ways.mend(p.row)) this.stop(p);
  }

  /** Stays where they are. */
  stop(p: Mover): void {
    if (this.rests(p)) return;
    this.strides.halt(p.row);
    [p.aimX, p.aimZ] = [NaN, NaN];
  }

  /** Turns to face somewhere once they stand. */
  look(p: Mover, yaw: number): void {
    if (this.strides.mode[p.row] === Step.stand && p.speed < 0.05 && Math.abs(wrap(yaw - p.yaw)) > OFF) this.strides.look(p.row, yaw);
  }

  /** At the side of somebody else, so far to their right. */
  join(p: Mover, lead: Mover, right: number): void {
    const { strides } = this;
    if (strides.lead[p.row] === lead.row || !this.stands(lead)) return;
    strides.join(p.row, lead.row, right, 0.1);
    strides.beside[right > 0 ? 1 : 0][lead.row] = Math.abs(right);
  }

  part(p: Mover): void {
    const { strides } = this;
    const g = strides.lead[p.row]!;
    if (g < 0) return;
    strides.beside[0][g] = strides.beside[1][g] = 0;
    strides.lead[p.row] = -1;
    strides.halt(p.row);
  }

  /** Where they are by now, `part` of the way to the next tick. */
  read(p: Mover, part: number, dt: number): void {
    const { strides, spot } = this;
    strides.between(p.row, part, spot);
    p.turn += (wrap(spot.yaw - p.yaw) / dt - p.turn) * damp(dt, 12);
    [p.x, p.z, p.yaw, p.speed] = [spot.x, spot.z, spot.yaw, strides.speed[p.row]!];
  }
}
