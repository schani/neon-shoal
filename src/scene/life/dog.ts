import { type Beast, type Beasts, type Breed, G, type Posture, type View } from '../../engine';
import { DECK_Y, Rng } from '../../model';
import { Bearing, type Manner } from './bearing';
import type { Footing } from './footing';
import { type Point, wrap } from './motion';
import { Roamer } from './roamer';
import { damp, facing } from './world';

const BREED: Breed = 'shepherd';
/** Metres it keeps from the player, sets out after them, and gives them up for lost. */
const [HEEL, LOST, GONE] = [1.7, 2.7, 24];
/** Metres around the player where it turns up again, unseen. */
const RETURN = [3.5, 11] as const;

/** The dog: trots along behind the walking player, sits when they stop, and shakes off the rain. */
export class Dog implements Beast {
  out = false;
  readonly roam: Roamer;
  readonly pose: Posture;
  closed = 0;
  private readonly bearing = new Bearing(0.62, false);
  private readonly rng = new Rng(12);
  private readonly aim = { x: 0, z: 0, timer: 0 };
  /** Seconds the player has stood still, and without a way to them. */
  private idle = 0;
  private lost = 0;
  private wet = 0;
  private shaking = 0;
  private shake = 0;

  constructor(private readonly beasts: Beasts, private readonly footing: Footing, number: number) {
    beasts.cast(number, BREED, { gear: 'collar', light: [1, 0.36, 0.06, 5] });
    this.roam = new Roamer(beasts.rigs[BREED], footing, 1, 0);
    this.pose = this.roam.stride.pose;
  }

  /** Where it is. */
  position(): Point | null {
    return this.out ? this.pose : null;
  }

  /** The ground changed. */
  settle(): void {
    const { roam, footing } = this;
    if (this.out && footing.passable(roam.x, roam.z, roam.girth)) roam.stride.land();
    else this.out = false;
  }

  update(dt: number, player: Point | null, view: View): void {
    const { roam, footing, aim, pose: p } = this;
    const heeled = player && Math.abs(player.y - DECK_Y) < 0.6 ? player : null;
    let gap = heeled ? Math.hypot(heeled.x - p.x, heeled.z - p.z) : 0;
    if (heeled && (!this.out || gap > GONE || this.lost > 3) && !(this.out && this.seen(view))) {
      this.out = this.join(heeled, view) || this.out;
      gap = Math.hypot(heeled.x - p.x, heeled.z - p.z);
    }
    if (!this.out) return this.beasts.spray(0, 0, 0, 0);

    // After the player, looking for the way anew now and then.
    aim.timer -= dt;
    if (heeled && gap > (roam.going ? HEEL : LOST)) {
      if (aim.timer <= 0 || (!roam.going && aim.timer < 0.3)) {
        aim.timer = 0.4;
        if (!roam.going || Math.hypot(heeled.x - aim.x, heeled.z - aim.z) > 0.6) {
          this.lost = roam.head(heeled.x, heeled.z, HEEL * 0.8) ? 0 : this.lost + 0.4;
          Object.assign(aim, { x: heeled.x, z: heeled.z });
        }
      }
    } else if (roam.going) roam.halt();
    this.idle = roam.going ? 0 : this.idle + dt;

    // Rain soaks it; it shakes once things are quiet.
    this.wet = Math.min(1, this.wet + G.rain.value * dt * 0.09);
    if (this.shaking <= 0 && this.wet > 0.85 && this.idle > 0.8) [this.shaking, this.wet] = [1.5, 0];
    this.shaking -= dt;
    this.shake += ((this.shaking > 0.25 ? 1 : 0) - this.shake) * damp(dt, 10);

    const towards = heeled ? wrap(facing(heeled.x - p.x, heeled.z - p.z) - p.yaw) : 0;
    const rests = this.idle > 2 && this.shaking <= 0 && footing.fits(roam.rig, 1, p.x, p.z, p.yaw, roam);
    roam.stride.hold = !rests ? 'stand' : !heeled || this.idle > 25 ? 'lie' : 'sit';
    roam.update(dt, Math.min(5.4, 0.8 + Math.max(0, gap - HEEL) * 1.3), heeled && gap < 6 && this.idle < 2.5 && this.idle > 0.3 && Math.abs(towards) > 0.9 ? facing(heeled.x - p.x, heeled.z - p.z) : null);
    const manner: Partial<Manner> = { wag: gap < 3.2 && heeled ? 0.8 : 0.25, lift: heeled ? 0.5 : 0.1, shake: this.shake, breath: roam.speed > 1.5 ? 2.2 : 0.5 };
    if (heeled && gap < 7 && Math.abs(towards) < 1.9) {
      manner.look = Math.max(-1.2, Math.min(1.2, towards)) * (roam.going ? 0.4 : 1);
      manner.nod = roam.going ? 0 : Math.min(0.55, Math.atan2(1, Math.max(gap, 0.9)) * 0.6);
    }
    this.bearing.update(dt, roam.stride, manner);
    this.closed = this.bearing.closed;
    this.beasts.spray(p.x, p.fore + 0.42, p.z, this.shake);
  }

  private seen(view: View): boolean {
    const { x, z } = this.pose;
    return view.sees(x, DECK_Y + 0.4, z, 0.7);
  }

  /** Turns up near the player where they do not look. */
  private join(player: Point, view: View): boolean {
    const { rng, footing, roam } = this;
    for (let i = 0; i < 6; i++) {
      const [a, d] = [rng.range(0, Math.PI * 2), rng.range(...RETURN)];
      const [x, z] = [player.x + Math.sin(a) * d, player.z + Math.cos(a) * d];
      const yaw = facing(player.x - x, player.z - z);
      if (view.sees(x, DECK_Y + 0.4, z, 0.7) || !footing.fits(roam.rig, 1, x, z, yaw, roam) || !footing.way(x, z, player.x, player.z, roam.girth, HEEL)) continue;
      roam.place(x, z, yaw, 'stand');
      this.bearing.set({});
      this.idle = this.lost = 0;
      return true;
    }
    return false;
  }
}
