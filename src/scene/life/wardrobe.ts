import { type Arms, cadenceOf, CAST, type Crowd, G, paceOf, type Piece, Take } from '../../engine';
import { Rng } from '../../model';
import { type Act, clipFor } from './acting';
import { apart, carriesBrolly, castFor, coatOf, coloursOf, dress, impression, type Look } from './cast';
import { Pose } from './pavement';
import type { Tailor, Throng } from './throng';

/** Clothes that change with the weather are looked at this many people a frame. */
const PER_FRAME = 90;
/** Candidates for each new face in the crowd. */
const TRIES = 4;
/** Nobody changes clothes closer to the camera than this. */
const PRIVACY = 22;

/** How somebody stands: the clip, what the arms do besides, and what is in the right hand. */
interface Manner {
  act: Act;
  take: number;
  holds: Piece | null;
}
const plain: Manner = { act: 'idle', take: Take.none, holds: null };
const pockets: Manner = { ...plain, take: Take.pockets };
const crossed: Manner = { ...plain, take: Take.crossed };
const texts: Manner = { ...plain, act: 'text', holds: 'phone' };
const calls: Manner = { ...plain, act: 'call', holds: 'phone' };
const drinks: Manner = { ...plain, act: 'drink', holds: 'cup' };
const smokes: Manner = { ...plain, act: 'drink', holds: 'smoke' };
const thinks: Manner = { ...plain, act: 'think' };
const hips: Manner = { ...plain, act: 'hips' };
const talks: Manner = { ...plain, act: 'talk' };
const listens: Manner = { ...plain, act: 'listen' };
/** What people do at each kind of place; those named twice are more common. */
const MANNERS: Record<number, readonly Manner[]> = {
  [Pose.wait]: [pockets, plain, crossed, smokes, pockets, drinks, plain, hips, thinks],
  [Pose.phone]: [texts, texts, calls],
  [Pose.talk]: [talks, listens, talks, { ...listens, take: Take.pockets }, listens, { ...listens, take: Take.crossed }, drinks],
  [Pose.queue]: [plain, pockets, texts, crossed, plain, pockets],
  [Pose.watch]: [pockets, smokes, plain, crossed, plain, drinks, pockets],
  [Pose.lean]: [texts, crossed, pockets, smokes, texts, plain, drinks],
};

interface Person {
  look: Look;
  seed: number;
  /** Runs when caught in the rain. */
  flees: boolean;
  /** Reads while walking. */
  reads: boolean;
  rainy: boolean;
  manner: Manner;
  leans: boolean;
  /** How often they have stopped somewhere. */
  stops: number;
}

/** Bodies, clothes and manners of the crowd. Everyone keeps theirs for good; they only leave the streets for a while. */
export class Wardrobe implements Tailor {
  throng!: Throng;
  private readonly people: Person[] = [];
  private turn = 0;
  /** What those with each face look like. */
  private readonly met: Float32Array[][] = [];

  constructor(private readonly crowd: Crowd) {}

  enrol(i: number): void {
    const p = (this.people[i] ??= this.create(i));
    p.rainy = raining();
    p.manner = p.reads ? texts : plain;
    p.leans = false;
    this.clothe(i, p);
  }

  pose(i: number, pose: number): void {
    const p = this.people[i]!;
    const turn = (p.seed * 61.7 + ++p.stops * 0.381966) % 1;
    const busy = p.look.wears.includes('bag') || p.look.wears.includes('box');
    // Neither a phone nor a chin fits into a hand that carries something.
    const list = MANNERS[pose]!.filter((m) => !busy || (!m.holds && m.act !== 'think' && m.act !== 'hips'));
    p.manner = list[Math.floor(turn * list.length)] ?? plain;
    p.leans = pose === Pose.lean;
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
    // Of a few who might have come, the one least like anybody before with the same face.
    let best: { seed: number; look: Look; colours: ReturnType<typeof coloursOf>; seen: Float32Array; gap: number } | null = null;
    for (let k = 0; k < TRIES; k++) {
      const seed = r.next();
      const look = castFor(crowd.avatars, 'walker', r.next());
      const avatar = crowd.avatars[look.avatar]!;
      const colours = coloursOf(avatar, look, seed, null);
      const seen = impression(avatar, look, colours);
      const gap = (this.met[look.avatar] ?? []).reduce((d, m) => Math.min(d, apart(m, seen)), Infinity);
      if (!best || gap > best.gap) best = { seed, look, colours, seen, gap };
    }
    const { seed, look, colours, seen } = best!;
    (this.met[look.avatar] ??= []).push(seen);
    dress(crowd, CAST + i, colours);
    return { look, seed, flees: !look.rain.length && r.chance(0.65), reads: r.chance(0.07) && !look.wears.some((w) => w === 'bag' || w === 'box'), rainy: false, manner: plain, leans: false, stops: 0 };
  }

  private clip({ look, seed }: Person, act: Act, turn = 0): number {
    return clipFor(this.crowd.clips, this.crowd.avatars[look.avatar]!, act, seed + turn * 0.0823);
  }

  private clothe(i: number, p: Person): void {
    const { crowd, throng } = this;
    const { look, seed, rainy, manner, leans } = p;
    const { walkers: w, clips } = crowd;
    const body = crowd.avatars[look.avatar]!;
    const brolly = rainy && carriesBrolly(look);
    const wearing: Piece[] = [...look.wears, ...(rainy ? look.rain : []), ...(manner.holds ? [manner.holds] : [])];
    crowd.wear(CAST + i, look.avatar, wearing);
    const walk = this.clip(p, rainy && p.flees ? 'jog' : 'walk');
    const carries = look.wears.includes('bag') || look.wears.includes('box');
    /** Hands in pockets, also beside an umbrella; crossing them takes both. */
    const arms = (take: number): Arms => {
      if (brolly) return { take: take === Take.pockets && !carries ? Take.leftPocket : Take.left, clip: this.clip(p, 'brolly') };
      return { take: carries ? Take.none : take, clip: this.clip(p, 'text') };
    };
    w.gaits[i] = {
      avatar: look.avatar, size: look.size, girth: look.girth, seed, walk,
      stand: this.clip(p, manner.act, p.stops),
      moving: arms(p.reads ? Take.arms : !p.flees && !manner.holds && (seed * 29) % 1 < 0.16 ? Take.pockets : Take.none),
      resting: arms(manner.take),
      carries, leans, coat: coatOf(wearing), screen: manner.holds === 'phone' ? 1 : 0,
    };
    w.open[i] = brolly ? 1 : 0;
    throng.pace[i] = paceOf(clips[walk]!, body, look.size) * (0.94 + ((seed * 13) % 1) * 0.18);
    throng.cadence[i] = cadenceOf(clips[walk]!, body, look.size);
  }
}

const raining = (): boolean => G.rain.value > 0.1;
