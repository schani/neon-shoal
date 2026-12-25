import { cadenceOf, CAST, type Crowd, type Gait, G, paceOf, type Piece, Take } from '../../engine';
import { Rng } from '../../model';
import { type Act, clipFor } from './acting';
import { carriesBrolly, castFor, coatOf, dress, type Look } from './cast';
import { Pose } from './pavement';
import type { Tailor, Throng } from './throng';

/** Clothes that change with the weather are looked at this many people a frame. */
const PER_FRAME = 90;
/** Nobody changes clothes closer to the camera than this. */
const PRIVACY = 22;

interface Person {
  look: Look;
  seed: number;
  /** Runs when caught in the rain. */
  flees: boolean;
  /** Reads while walking. */
  reads: boolean;
  rainy: boolean;
  phone: boolean;
}

/** Bodies, clothes and manners of the crowd. Everyone keeps theirs for good; they only leave the streets for a while. */
export class Wardrobe implements Tailor {
  throng!: Throng;
  private readonly people: Person[] = [];
  private turn = 0;

  constructor(private readonly crowd: Crowd) {}

  enrol(i: number): void {
    const { crowd } = this;
    const p = (this.people[i] ??= this.create(i));
    p.rainy = raining();
    p.phone = p.reads;
    this.clothe(i, p);
    crowd.walkers.gaits[i]!.stand = this.clip(p, 'idle');
  }

  pose(i: number, pose: number): void {
    const p = this.people[i]!;
    const act: Act = pose === Pose.phone ? 'text' : pose === Pose.talk ? (p.seed > 0.5 ? 'talk' : 'listen') : 'idle';
    this.crowd.walkers.gaits[i]!.stand = this.clip(p, act);
    const phone = p.reads || act === 'text';
    if (phone === p.phone) return;
    p.phone = phone;
    this.clothe(i, p);
  }

  /** Umbrellas go up and hoods come off, a few at a time and out of sight. */
  update(eye: { x: number; z: number }): void {
    const { crowd, people } = this;
    const { walkers: w } = crowd;
    const rain = raining();
    for (let k = 0; k < PER_FRAME && w.high; k++) {
      const i = (this.turn = (this.turn + 1) % w.high);
      const p = people[i];
      if (!p || p.rainy === rain || (w.seen[i] === 2 && Math.hypot(w.x[i]! - eye.x, w.z[i]! - eye.z) < PRIVACY)) continue;
      p.rainy = rain;
      this.clothe(i, p);
    }
  }

  private create(i: number): Person {
    const { crowd } = this;
    const r = new Rng(i * 2654435 + 17);
    const seed = r.next();
    const look = castFor(crowd.avatars, 'walker', r.next());
    dress(crowd, CAST + i, crowd.avatars[look.avatar]!, look, seed, null);
    return { look, seed, flees: !look.rain.length && r.chance(0.65), reads: r.chance(0.07), rainy: false, phone: false };
  }

  private clip({ look, seed }: Person, act: Act): number {
    return clipFor(this.crowd.clips, this.crowd.avatars[look.avatar]!, act, seed);
  }

  private clothe(i: number, p: Person): void {
    const { crowd, throng } = this;
    const { look, seed, rainy, phone } = p;
    const { walkers: w, clips } = crowd;
    const body = crowd.avatars[look.avatar]!;
    const brolly = rainy && carriesBrolly(look);
    const wearing: Piece[] = [...look.wears, ...(rainy ? look.rain : []), ...(phone ? (['phone'] as const) : [])];
    crowd.wear(CAST + i, look.avatar, wearing);
    const walk = this.clip(p, rainy && p.flees ? 'jog' : 'walk');
    const take = brolly ? Take.left : p.reads ? Take.arms : Take.none;
    const gait: Gait = { avatar: look.avatar, size: look.size, girth: look.girth, seed, walk, stand: w.gaits[i]?.stand ?? 0, arms: this.clip(p, brolly ? 'brolly' : 'text'), take, coat: coatOf(wearing), screen: phone ? 1 : 0 };
    w.gaits[i] = gait;
    w.open[i] = brolly ? 1 : 0;
    throng.pace[i] = paceOf(clips[walk]!, body, look.size) * (0.94 + ((seed * 13) % 1) * 0.18);
    throng.cadence[i] = cadenceOf(clips[walk]!, body, look.size);
  }
}

const raining = (): boolean => G.rain.value > 0.2;
