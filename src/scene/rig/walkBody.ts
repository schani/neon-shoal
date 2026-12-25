import { edgeNormal, footprint, FLOOR_H, groundAt, LEVELS, levelBase, levelTop, slide, type Town } from '../../model';
import { approach } from './smooth';

export interface WalkInput {
  /** -1..1 */
  forward: number;
  strafe: number;
  run: boolean;
  /** Held state: a longer press jumps higher. */
  jump: boolean;
}

export type WalkEvent = { type: 'step' } | { type: 'jump' } | { type: 'land'; speed: number } | { type: 'splash'; x: number; z: number };

const RADIUS = 0.36;
const HEIGHT = 1.8;
const STEP_UP = 0.5;
const WALK = 2.5;
const RUN = 5.6;
const GRAVITY = 19;
const JUMP_SPEED = 6.6;
const COYOTE = 0.12;
const BUFFER = 0.14;
const TICK = 1 / 120;
/** Drops deeper than this stop a walking (not running) player. */
const LEDGE = 1.3;
/** and this is how close they get to the edge. */
const EDGE = 0.3;

/** A person as physics sees them: a moving disc on decks and roofs. No camera, no input devices. */
export class WalkBody {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  grounded = false;
  /** In the sea; stays there until recover(). */
  swimming = false;
  /** Last place well away from any edge, to come back to after a swim. */
  readonly safe = { x: 0, y: 0, z: 0 };
  private sinceGround = 0;
  private sinceJumpPress = Infinity;
  private jumpHeld = false;
  private jumping = false;
  private stride = 0;
  private left = 0;

  constructor(private readonly town: Town) {}

  place(x: number, y: number, z: number): void {
    Object.assign(this, { x, y, z, vx: 0, vy: 0, vz: 0, grounded: true, swimming: false, jumping: false, sinceGround: 0, stride: 0 });
    Object.assign(this.safe, { x, y, z });
  }

  /** There is ground here, and no wall too near to stand. */
  fits(x: number, y: number, z: number): boolean {
    const to = slide(this.town, x, z, y, RADIUS, 0, 0, HEIGHT);
    return this.support(x, z, y) >= y - LEDGE && Math.hypot(to.x - x, to.z - z) < 0.03;
  }

  /** Back to the last safe spot. */
  recover(): void {
    const { x, y, z } = this.safe;
    this.place(x, y, z);
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  /** Metres walked since the last footfall as a 0..1 phase, for head-bob. */
  get phase(): number {
    return this.stride;
  }

  /** Advance by `dt` in fixed ticks. `yaw` 0 looks along -z. */
  update(dt: number, input: WalkInput, yaw: number, events: WalkEvent[] = []): WalkEvent[] {
    if (input.jump && !this.jumpHeld) this.sinceJumpPress = 0;
    this.jumpHeld = input.jump;
    this.left = Math.min(this.left + dt, 0.1);
    while (this.left >= TICK && !this.swimming) {
      this.left -= TICK;
      this.tick(TICK, input, yaw, events);
    }
    return events;
  }

  /** Height of the surface under (x, z) reachable from `y`, or -Infinity over open sea. */
  private support(x: number, z: number, y: number): number {
    return groundAt(this.town, x, z, y, STEP_UP) ?? -Infinity;
  }

  private tick(dt: number, input: WalkInput, yaw: number, events: WalkEvent[]): void {
    this.accelerate(dt, input, yaw);
    this.sinceJumpPress += dt;
    this.sinceGround = this.grounded ? 0 : this.sinceGround + dt;
    if (this.sinceJumpPress < BUFFER && this.sinceGround < COYOTE && !this.jumping) {
      this.vy = JUMP_SPEED;
      this.grounded = false;
      this.jumping = true;
      this.sinceJumpPress = Infinity;
      events.push({ type: 'jump' });
    }

    this.move(dt, this.grounded && !input.run);

    const floor = this.support(this.x, this.z, this.y);
    if (this.grounded) {
      if (floor < this.y - STEP_UP) this.grounded = false;
      else this.y = floor;
    }
    if (!this.grounded) {
      const cut = this.jumping && this.vy > 0 && !input.jump ? 2.6 : this.vy < 0 ? 1.25 : 1;
      this.vy = Math.max(-38, this.vy - GRAVITY * cut * dt);
      this.y += this.vy * dt;
      if (this.vy > 0 && this.ceiling() < this.y + HEIGHT) this.vy = 0;
      const ground = this.support(this.x, this.z, this.y - this.vy * dt);
      if (this.vy <= 0 && this.y <= ground) {
        this.y = ground;
        events.push({ type: 'land', speed: -this.vy });
        this.vy = 0;
        this.grounded = true;
        this.jumping = false;
      } else if (this.y < -0.4) {
        events.push({ type: 'splash', x: this.x, z: this.z });
        Object.assign(this, { swimming: true, vx: 0, vy: 0, vz: 0 });
        return;
      }
    }

    if (this.grounded) {
      this.stride += (this.speed * dt) / (input.run ? 1.3 : 0.76);
      if (this.stride >= 1) {
        this.stride -= 1;
        if (this.speed > 0.6) events.push({ type: 'step' });
      }
      if (this.clear()) Object.assign(this.safe, { x: this.x, y: this.y, z: this.z });
    }
  }

  private accelerate(dt: number, input: WalkInput, yaw: number): void {
    let f = input.forward;
    let s = input.strafe;
    const l = Math.hypot(f, s);
    if (l > 1) {
      f /= l;
      s /= l;
    }
    const top = input.run ? RUN : WALK;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const wx = (-sin * f + cos * s) * top;
    const wz = (-cos * f - sin * s) * top;
    const speeding = wx * this.vx + wz * this.vz > 0 && l > 0.01;
    const rate = (this.grounded ? (speeding ? 9 : 13) : 9) * dt;
    const dx = wx - this.vx;
    const dz = wz - this.vz;
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) return;
    const k = approach(0, d, rate) / d;
    this.vx += dx * k;
    this.vz += dz * k;
  }

  /** Underside of whatever hangs over our head. */
  private ceiling(): number {
    const c = this.town.grid.cellAt(this.x, this.z);
    if (c < 0) return Infinity;
    for (let l = 1; l < LEVELS; l++) if (levelBase(l) > this.y + 1 && this.town.has(c, l)) return levelBase(l);
    return Infinity;
  }

  /** Slide along walls and keep a walking player on the ledge. Speed into a barrier is lost, the rest survives. */
  private move(dt: number, guarded: boolean): void {
    const speed = this.speed;
    const { x, z } = this;
    const to = slide(this.town, x, z, this.y, RADIUS, this.vx * dt, this.vz * dt, HEIGHT);
    let bumped = to.hit;
    if (guarded) for (let pass = 0; pass < 2; pass++) bumped = this.holdBack(to) || bumped;
    // Over the corner where two decks meet, past the edges of both.
    if (guarded && this.support(to.x, to.z, this.y) < this.y - LEDGE) {
      Object.assign(to, { x, z });
      bumped = true;
    }
    this.x = to.x;
    this.z = to.z;
    if (!bumped) return;
    const left = Math.hypot(to.x - x, to.z - z) / dt;
    const k = left > speed ? speed / left / dt : 1 / dt;
    this.vx = (to.x - x) * k;
    this.vz = (to.z - z) * k;
  }

  /** Push a point back from edges of the surface we stand on that have a drop behind them. */
  private holdBack(p: { x: number; z: number }): boolean {
    const { grid } = this.town;
    const cell = grid.cellAt(this.x, this.z);
    if (cell < 0) return false;
    const level = Math.round((this.y - levelTop(0)) / FLOOR_H);
    const f = footprint(this.town, cell, level);
    let held = false;
    for (let k = 0; k < 4; k++) {
      const n = this.town.neighbor(cell, k);
      if (n >= 0 && (this.town.has(n, level) || levelTop(this.town.below(n, level)) > this.y - LEDGE)) continue;
      const out = edgeNormal(grid, cell, k);
      const over = (p.x - f[k * 2]!) * out.x + (p.z - f[k * 2 + 1]!) * out.z + EDGE;
      if (over <= 0) continue;
      p.x -= out.x * over;
      p.z -= out.z * over;
      held = true;
    }
    return held;
  }

  private clear(): boolean {
    for (const [dx, dz] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]] as const) if (this.support(this.x + dx, this.z + dz, this.y) < this.y - LEDGE) return false;
    return true;
  }
}
