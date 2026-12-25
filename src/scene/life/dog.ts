import { type Beasts, Fur, G, linear, pawStrideOf } from '../../engine';
import { groundAt, Rng, slide } from '../../model';
import { type Point, Spring, wrap } from './motion';
import { damp, facing, type World } from './world';

const SIZE = 1.85;
/** Metres between remembered footsteps of the player. */
const CRUMB = 0.7;

/** The robo-dog: trots along behind the walking player, sits when they stop, and shakes off the rain. */
export class Dog {
  out = false;
  private readonly at: Point = { x: 0, y: 0, z: 0 };
  private readonly trail: Point[] = [];
  private readonly rng = new Rng(12);
  private yaw = 0;
  private speed = 0;
  private turn = 0;
  private phase = 0;
  private presence = 0;
  private sit = 0;
  private shake = 0;
  private wag = 0;
  private idle = 0;
  private damped = 0;
  private shaking = 0;
  private climb = 0;
  private air = 0;
  private look = 0;
  private readonly nod = new Spring();

  constructor(
    private readonly beasts: Beasts,
    private readonly world: World,
  ) {
    const { rig, dog } = beasts;
    rig.paint(dog, Fur.base, linear(0xe8e4da));
    rig.paint(dog, Fur.light, linear(0xff7a3c));
    rig.paint(dog, Fur.mark, linear(0x35393f));
    rig.paint(dog, Fur.nose, linear(0x0c0e11));
    const glow = linear(0x4ff0ff);
    rig.paint(dog, Fur.eye, glow);
    rig.paint(dog, Fur.collar, [glow[0] * 0.8, glow[1] * 0.8, glow[2] * 0.8]);
  }

  /** Where it is, once it is really there. */
  position(): Point | null {
    return this.out && this.presence > 0.5 ? this.at : null;
  }

  update(dt: number, player: Point | null): void {
    const { at, trail, world, rng } = this;
    const { town } = world;
    if (!player) {
      this.presence = Math.max(0, this.presence - dt * 3);
      this.out = this.presence > 0;
      trail.length = 0;
      if (this.out) this.write();
      return;
    }
    const ground = groundAt(town, player.x, player.z, player.y, 0.7);
    if (ground !== null && Math.abs(ground - player.y) < 0.4) {
      const last = trail.at(-1);
      if (!last || Math.hypot(last.x - player.x, last.z - player.z) > CRUMB || Math.abs(last.y - ground) > 0.5) trail.push({ x: player.x, y: ground, z: player.z });
      if (trail.length > 60) trail.shift();
    }
    if (!trail.length) return;
    const gap = Math.hypot(player.x - at.x, player.z - at.z);
    if (this.presence <= 0 || gap > 26 || (Math.abs(player.y - at.y) > 1.5 && gap < 4)) {
      // Catch up out of sight: reappear a few steps back on their trail.
      if (this.presence > 0) {
        this.presence = Math.max(0, this.presence - dt * 4);
        if (this.presence > 0) return this.write();
      }
      const back = trail[Math.max(0, trail.length - 5)]!;
      if (Math.abs(back.y - player.y) > 1.5) return;
      Object.assign(at, back);
      if (trail.length < 3) {
        const a = rng.next() * 6.28;
        const s = slide(town, at.x, at.z, at.y, 0.3, Math.sin(a) * 2.2, Math.cos(a) * 2.2, 0.8);
        if (groundAt(town, s.x, s.z, at.y, 0.1) === at.y) [at.x, at.z] = [s.x, s.z];
      }
      this.yaw = facing(player.x - at.x, player.z - at.z);
      this.speed = 0;
      this.presence = 0.02;
    }
    this.out = true;
    this.presence = Math.min(1, this.presence + dt * 3);

    // Aim for the freshest footprint in plain sight, else the oldest not yet passed.
    while (trail.length > 1 && Math.hypot(trail[0]!.x - at.x, trail[0]!.z - at.z) < 0.9) trail.shift();
    const straight = gap < 7 && Math.abs(player.y - at.y) < 0.5 && !slide(town, at.x, at.z, at.y, 0.28, (player.x - at.x) * 0.8, (player.z - at.z) * 0.8, 0.8).hit;
    const goal = straight ? player : trail[0]!;
    const dx = goal.x - at.x;
    const dz = goal.z - at.z;
    const left = Math.hypot(dx, dz);
    const far = straight ? gap - 1.7 : left + 1;
    let want = far < 0.15 ? 0 : Math.min(6.2, 0.9 + far * 1.5);
    this.idle = want === 0 ? this.idle + dt : 0;

    // Rain soaks it; it shakes once things are quiet.
    this.damped = Math.min(1, this.damped + G.rain.value * dt * 0.09);
    if (this.shaking <= 0 && this.damped > 0.85 && this.idle > 0.8) {
      this.shaking = 1.5;
      this.damped = 0;
    }
    if (this.shaking > 0) {
      this.shaking -= dt;
      want = 0;
    }
    this.shake += ((this.shaking > 0.25 ? 1 : 0) - this.shake) * damp(dt, 10);

    const toPlayer = wrap(facing(player.x - at.x, player.z - at.z) - this.yaw);
    const off = want > 0 ? wrap(facing(dx, dz) - this.yaw) : Math.abs(toPlayer) > 0.5 ? toPlayer * 0.7 : 0;
    if (Math.abs(off) > 1) want *= 0.35;
    if (this.sit > 0.4) want = Math.min(want, 0.02);
    this.turn += (Math.max(-6, Math.min(6, off * 5)) - this.turn) * damp(dt, 10);
    this.yaw = wrap(this.yaw + this.turn * dt);
    this.speed += (want - this.speed) * damp(dt, want > this.speed ? 3.5 : 6);
    const go = this.speed * dt;
    if (go > 1e-5) {
      const s = slide(town, at.x, at.z, at.y, 0.28, Math.sin(this.yaw) * go, Math.cos(this.yaw) * go, 0.8);
      const y = groundAt(town, s.x, s.z, at.y, 0.6);
      if (y !== null || this.air > 0.3) [at.x, at.z] = [s.x, s.z];
      else this.speed = 0;
    }
    // Drops off ledges with its paws out.
    const floor = groundAt(town, at.x, at.z, at.y, 0.6) ?? at.y;
    if (at.y > floor + 0.02) {
      this.climb -= 16 * dt;
      at.y = Math.max(floor, at.y + this.climb * dt);
    } else {
      this.climb = 0;
      at.y = floor;
    }
    this.air += ((this.climb < -1 ? 1 : 0) - this.air) * damp(dt, 12);

    const gait = Math.max(this.speed, Math.min(0.5, Math.abs(this.turn) * 0.13)) / SIZE;
    this.phase = (this.phase + (gait * dt) / pawStrideOf(gait)) % 1;
    const settle = this.idle > 2.2 && this.shaking <= 0 && Math.abs(this.turn) < 0.4;
    this.sit += ((settle ? 1 : 0) - this.sit) * damp(dt, settle ? 3.5 : 7);
    this.wag += ((gap < 3.2 ? 0.85 : 0.3) - this.wag) * damp(dt, 2);
    this.look += (Math.max(-1.1, Math.min(1.1, toPlayer)) * (gap < 6 ? 1 : 0) - this.look) * damp(dt, 5);
    this.nod.update(want === 0 && gap < 3 ? -0.42 : -this.speed * 0.02, dt, 9, 0.5);
    this.write();
  }

  private write(): void {
    const { rig, dog } = this.beasts;
    const y = this.at.y + this.world.ground.relief(this.at.x, this.at.y, this.at.z);
    const grow = this.presence * this.presence * (3 - 2 * this.presence);
    rig.set(dog, 0, this.at.x, y, this.at.z, this.yaw);
    rig.set(dog, 1, this.phase, Math.max(this.speed, Math.min(0.5, Math.abs(this.turn) * 0.13 * (1 - this.sit))), this.turn, 0.62);
    rig.set(dog, 2, this.look, this.nod.value, SIZE, grow);
    rig.set(dog, 3, this.sit, 0, 0, this.shake);
    this.beasts.spray(this.at.x, y + 0.42, this.at.z, this.shake);
    rig.set(dog, 4, this.wag, this.air, this.climb * 0.3, 0);
  }
}
