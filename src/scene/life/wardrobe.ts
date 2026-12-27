import { CAST, type Crowd, G, Hold, paceOf, type Piece } from '../../engine';
import { Rng, STYLE_COUNT, type StyleId } from '../../model';
import { type Act, clipFor, strolling } from './acting';
import { BARE, carriesBrolly, castFor, caught, type Colours, coloursOf, dress, exchanged, gearOf, kept, keysOf, lightened, type Look, misplaced, outfit } from './cast';
import type { Keys } from './lookalikes';
import { fitting, hands, HELD_UP, type Manner, MANNERS, PUSHING, stanceOf, unlike } from './manners';
import { indoors, Pose } from './pavement';
import type { Role, Tailor, Throng } from './throng';

/** Clothes that change with the weather are looked at this many people a frame, for so many milliseconds at most. */
const PER_FRAME = 90;
const BRIEF = 0.3;
/** Rain that changes by this much in a frame has jumped. */
const JUMP = 0.08;
/** Nobody changes clothes closer to the camera than this. */
const PRIVACY = 22;
/** Closed umbrellas put away close by, a frame. */
const QUICK = 3;
/** How fast umbrellas open and close, a second. */
const CLICK = 2.5;
/** Strangers there are in each district: by whether they wear a hat (see castFor), so many streets full of these, and of each. One in so many whom one meets is from another district. So many are remembered. */
const HABITS = 48;
const FULL = 5;
const EACH = 48;
const VISITS = 5;
const KNOWN = 9000;
/** At home in all districts. */
const EVERYWHERE = (1 << STYLE_COUNT) - 1;
/** What takes both arms. */
const LADEN: ReadonlySet<number> = new Set([Hold.load, Hold.bar, Hold.broom]);
/** What hides or shades a face. */
const HIDES: ReadonlySet<Piece> = new Set<Piece>(['mask', 'respirator', 'rebreather', 'visor', 'nightvision', 'goggles', 'cap', 'crate', 'guitar', 'phones']);
/** Share of people who push a cart. */
const CARTS = 0.012;
/** Metres from whoever pushes a trolley to its middle. */
const TROLLEY = 1;
/** How far shoes reach before somebody who stands, metres. */
const TOES = { m: 0.28, f: 0.2 } as const;
/** Colours and kinds tried for a bag before it is left at home. */
const SHOPS = 10;

/** Somebody who may step out. */
interface Stranger {
  look: Look;
  seed: number;
  colours: Colours;
  /** Runs when caught in the rain. */
  flees: boolean;
  /** What their hands do while they walk. */
  stroll: Manner;
  keys: Keys;
}

interface Person extends Omit<Stranger, 'keys'> {
  rainy: boolean;
  /** What they stand there for, or -1; where, and their turn among those around. */
  pose: number;
  turn: number;
  x: number;
  z: number;
  /** What they last did there. */
  did: Manner | null;
  /** Goes on with what was in hand at the last stop. */
  takes: Manner | null;
}

/** Bodies, clothes and manners of the crowd. */
export class Wardrobe implements Tailor {
  throng!: Throng;
  private readonly people: (Person | null)[] = [];
  /** Those who are out in dry weather and in rain, made when first met, and who was met last. */
  private readonly strangers = [new Map<number, Stranger>(), new Map<number, Stranger>()] as const;
  private guest!: Stranger;
  private turn = 0;
  /** Bodies the strangers were made of; once there are more, everybody out of sight below `stale` makes way for somebody new. */
  private known = 0;
  private stale = 0;
  private readonly rng = new Rng(41);
  /** Rain at the last look. */
  private fell = G.rain.value;

  constructor(
    private readonly crowd: Crowd,
    private readonly clock = (): number => performance.now(),
  ) {}

  meet(i: number, who: number, quarter: number): number {
    const visits = !(who % VISITS);
    const from = visits ? Math.floor(who / VISITS) % STYLE_COUNT : quarter;
    const k = ((i % (HABITS * FULL)) * EACH + (who % EACH)) * STYLE_COUNT + from;
    const strangers = this.strangers[raining() ? 1 : 0];
    if (strangers.size > KNOWN) strangers.clear();
    this.guest = strangers.get(k) ?? this.create(k);
    strangers.set(k, this.guest);
    this.throng.alike.know(i, this.guest.keys);
    return visits ? EVERYWHERE : 1 << from;
  }

  stay(i: number): void {
    this.remember(i, this.people[i]!);
  }

  enrol(i: number, x: number, z: number): void {
    const { keys: _, ...guest } = this.guest;
    const p = (this.people[i] = { ...guest, rainy: raining(), pose: -1, turn: 0, x, z, did: null, takes: null });
    const { alike } = this.throng;
    // The same bag is not seen twice: they have it in another colour, or another, or none, unless they would look like others without it.
    for (let k = 0; k < SHOPS && alike.sameBags(i, x, z); k++) {
      const r = new Rng(Math.floor(p.seed * 1e9) + k);
      if (k > 1) p.look = exchanged(p.look, r);
      p.colours = { ...p.colours, gear: gearOf(p.look, r) };
      this.remember(i, p);
    }
    if (alike.sameBags(i, x, z)) {
      const clash = (): number => alike.clash(i, x, z, this.crowd.walkers.seen) + 4 * alike.sameBags(i, x, z);
      const [ill, look] = [clash(), lightened(p.look)];
      this.remember(i, { ...p, look });
      if (clash() > ill) this.remember(i, p);
      else p.look = look;
    }
    dress(this.crowd, CAST + i, p.colours);
    this.clothe(i, p);
  }

  leave(i: number): void {
    this.people[i] = null;
    this.throng.alike.stands(i, 0);
  }

  stops(i: number): boolean {
    const { takes, stroll } = this.people[i]!;
    return !LADEN.has((takes ?? stroll).right);
  }

  toes(i: number): number {
    const { avatar, size } = this.people[i]!.look;
    return TOES[this.crowd.avatars[avatar]!.sex] * size;
  }

  plays(i: number, part: Role, dresses: boolean): boolean {
    const p = this.people[i]!;
    const { look, stroll, rainy } = p;
    const { role, name } = this.crowd.avatars[look.avatar]!;
    const { wears, rain, burden, stoop } = look;
    if (part === 'brolly' || part === 'hood') return !LADEN.has(stroll.right) && (!rainy ? !BARE.has(name) : part === 'hood' ? (burden.hooded || role === 'veiled') && !carriesBrolly(look) : rain.includes('canopy'));
    if (role === 'veiled' || role === 'hooded' || stoop > 0.2 || LADEN.has(stroll.right) || wears.some((w) => HIDES.has(w)) || (rainy && (burden.hooded || rain.includes('cover')))) return false;
    if (part === 'host' && (burden.hanging || (rainy && !carriesBrolly(look)))) return false;
    if (dresses && rainy) {
      p.look = { ...look, rain: [...rain.filter((w) => w === 'raincoat'), ...(part === 'host' ? (['umbrella', 'clearCanopy', 'beam'] as const) : [])] };
      this.clothe(i, p);
    }
    return true;
  }

  couple(a: number, b: number, right: boolean): boolean {
    const both = [a, b].map((i) => this.people[i]!);
    const busy = ({ look, stroll, rainy }: Person, side: boolean): boolean => (rainy && caught(look)) || (look.burden.hanging && (!side || carriesBrolly(look))) || (!side && rainy && carriesBrolly(look)) || look.wears.includes('crate') || [Hold.load, Hold.bar, Hold.behind].some((h) => h === stroll.right);
    if (both.some((p, k) => busy(p, right !== (k === 1)))) return false;
    both.forEach((p, k) => {
      const [hand, other] = [k ? Hold.led : Hold.lead, p.seed < 0.4 ? Hold.pocket : Hold.free];
      p.stroll = right !== (k === 1) ? { act: 'walk', right: hand, left: other, holds: null } : { act: 'walk', right: other, left: hand, holds: null };
      this.clothe([a, b][k]!, p);
    });
    return true;
  }

  pose(i: number, pose: number, turn: number, x: number, z: number): void {
    const p = this.people[i]!;
    // Whoever has picked something up takes it along.
    if (p.pose === Pose.work && pose < 0) p.takes = p.did;
    Object.assign(p, { pose, turn, x, z, rainy: p.rainy && !indoors(pose) });
    this.clothe(i, p);
  }

  /** People dress for the weather a few at a time and out of sight, and all at once when it jumps. When it is dry umbrellas are closed one by one, and whoever is near keeps their coat on. */
  update(eye: { x: number; z: number }, dt: number): void {
    const { walkers: w } = this.crowd;
    if (Math.abs(G.rain.value - this.fell) > JUMP) this.change();
    this.fell = G.rain.value;
    const rain = raining();
    const near = (i: number): boolean => w.seen[i]! > 1 && Math.hypot(w.x[i]! - eye.x, w.z[i]! - eye.z) < PRIVACY;
    let quick = QUICK;
    for (let k = 0; k < w.rows; k++) {
      const i = w.row(k);
      const open = w.open[i]!;
      if (open > 0 && open < 1) w.open[i] = Math.max(0, Math.min(1, open + (rain ? dt : -dt) * CLICK));
      else if (rain || !quick || !this.people[i]?.rainy || !near(i)) continue;
      else if (!open) {
        this.people[i]!.look = kept(this.people[i]!.look);
        quick -= this.suit(i, false);
      } else if (this.rng.chance(dt)) w.open[i] = 0.99;
    }
    const until = this.clock() + BRIEF;
    if (this.known !== this.crowd.known) {
      this.stale = this.known && w.high;
      this.known = this.crowd.known;
      for (const s of this.strangers) s.clear();
    }
    while (this.stale && this.clock() < until) if (this.throng.present(--this.stale) && w.seen[this.stale]! < 2) this.throng.replace(this.stale);
    for (let k = 0; k < PER_FRAME && w.rows && this.clock() < until; k++) {
      const i = w.row((this.turn = (this.turn + 1) % w.rows));
      if (!near(i)) this.suit(i, w.seen[i]! < 2);
    }
  }

  change(): void {
    const { walkers: w } = this.crowd;
    for (let k = 0; k < w.rows; k++) this.suit(w.row(k), true);
  }

  /** Dresses somebody for the weather. `alone`: nobody would notice if it were somebody else. Returns how many did change. */
  private suit(i: number, alone: boolean): number {
    const p = this.people[i];
    if (!p) return 0;
    const rain = raining() && !indoors(p.pose);
    // Hoods and bare arms that are part of the body go with their owner.
    if (alone && p.rainy !== rain && misplaced(this.crowd.avatars[p.look.avatar]!, p.look, rain, p.seed) && this.throng.present(i)) {
      this.throng.replace(i);
      return 1;
    }
    if (p.rainy === rain) return 0;
    p.rainy = rain;
    this.remember(i, p);
    this.clothe(i, p);
    return 1;
  }

  private create(k: number): Stranger {
    const { avatars } = this.crowd;
    const r = new Rng(k * 2654435 + 17);
    const [seed, look] = [r.next(), castFor(avatars.slice(0, this.crowd.known), 'walker', r.next(), raining(), ((Math.floor(k / EACH / STYLE_COUNT) % HABITS) + 0.5) / HABITS, (k % STYLE_COUNT) as StyleId)];
    const pushes = !look.wears.length && look.stoop < 0.5 && r.chance(CARTS * 3);
    const colours = coloursOf(avatars[look.avatar]!, look, seed, null);
    const stroll = pushes ? PUSHING : strolling(look, seed);
    return { look, seed, colours, flees: caught(look) && r.chance(0.85), stroll, keys: keysOf(avatars[look.avatar]!, look, colours, raining()) };
  }

  private remember(i: number, { look, colours, rainy }: Person): void {
    this.throng.alike.know(i, keysOf(this.crowd.avatars[look.avatar]!, look, colours, rainy));
  }

  /** What they are doing with themselves. */
  private manner(i: number, { look, seed, pose, turn, x, z, stroll, takes, rainy }: Person): Manner {
    const going = takes ?? stroll;
    // Whoever is held up on their way does something with their hands.
    if (pose < 0 && going.right === Hold.free && going.left === Hold.free) return HELD_UP[Math.floor(seed * 997) % HELD_UP.length]!;
    // Those on their way with their arms full stop as they are.
    if (pose < 0 || (LADEN.has(going.right) && i < this.crowd.walkers.low)) return going;
    // Nobody sweeps in a suit.
    const at = pose === Pose.work && this.crowd.avatars[look.avatar]!.role === 'suit' ? Pose.wait : pose;
    const brolly = rainy && carriesBrolly(look);
    // Nor in the rain.
    const fits = (of: number): Manner[] => fitting(MANNERS[of]!, look.burden, brolly).filter((m) => !(rainy && m.right === Hold.broom));
    const can = fits(at);
    return unlike(can, turn, can.length && (at === Pose.work || at === Pose.sill) ? [] : fits(Pose.wait), (stance) => this.throng.alike.alone(i, stance, x, z), brolly);
  }

  private clip({ look, seed }: Person, act: Act, turn = 0): number {
    return clipFor(this.crowd.clips, this.crowd.avatars[look.avatar]!, act, seed + turn * 0.0823);
  }

  private clothe(i: number, p: Person): void {
    const { crowd, throng } = this;
    const { look, seed, rainy, pose, turn, x, z } = p;
    const { walkers: w, clips } = crowd;
    const body = crowd.avatars[look.avatar]!;
    const brolly = rainy && carriesBrolly(look);
    const wet = rainy && caught(look);
    const speech = this.clip(p, 'talk', turn);
    const fits = (m: Manner): Manner => (fitting([m], look.burden, brolly).length ? m : fitting(MANNERS[Pose.queue]!, look.burden, brolly)[0]!);
    const manner = (p.did = fits(this.manner(i, p)));
    throng.alike.stands(i, pose < 0 ? 0 : stanceOf(manner, brolly), x, z);
    const covers = rainy && look.rain.includes('cover');
    const arms = (m: Manner): Gait['moving'] => {
      const a = hands(m, look.burden, brolly, speech);
      // A newspaper overhead; otherwise hands go into pockets, or one holds the collar shut.
      return covers ? { ...a, right: Hold.cover } : wet && m === going && !m.holds ? { ...a, right: (seed * 57) % 1 < 0.25 ? Hold.collar : a.right || Hold.pocket, left: a.left || Hold.pocket } : a;
    };
    const going = fits(p.takes ?? p.stroll);
    const held = pose < 0 ? going : manner;
    const holds = covers || hands(held, look.burden, brolly, 0).right !== held.right ? null : held.holds;
    const wearing = [...outfit(look, rainy), ...(holds ? [holds] : [])];
    crowd.wear(CAST + i, look.avatar, wearing);
    const act = wet && p.flees ? (seed < 0.3 ? 'jog' : 'brisk') : look.stoop > 0.5 ? 'amble' : 'walk';
    const walk = this.clip(p, act);
    w.gaits[i] = {
      avatar: look.avatar, size: look.size, girth: look.girth, breadth: look.breadth, stoop: look.stoop, seed, walk, speech,
      stand: this.clip(p, pose < 0 ? 'idle' : manner.act, turn),
      // What takes both hands is held on the way there too.
      moving: arms(act === 'jog' ? { ...going, right: Hold.free, left: Hold.free } : holds ? held : going),
      resting: arms(manner),
      leans: pose === Pose.lean, coat: wearing.includes('raincoat') ? 1 : 0, hunch: wet || covers || pose === Pose.sill ? 1 : rainy && !brolly ? 0.4 : 0,
      screen: holds === 'phone' ? (held.right === Hold.ear ? 0.1 : 1) : 0,
    };
    w.open[i] = brolly ? 1 : 0;
    const reads = (a: Gait['moving']): boolean => (a.right === Hold.phone || a.right === Hold.page || a.right === Hold.sticks) && !!holds;
    w.rapt[i] = (reads(w.gaits[i]!.moving) ? 1 : 0) + (reads(w.gaits[i]!.resting) ? 2 : 0);
    const pushes = going.right === Hold.bar;
    throng.pace[i] = paceOf(clips[walk]!, body, look.size) * (0.94 + ((seed * 13) % 1) * 0.18) * (pushes ? 0.8 : 1);
    throng.load[i] = pushes ? TROLLEY : 0;
  }
}

type Gait = Crowd['walkers']['gaits'][number];

const raining = (): boolean => G.rain.value > 0.1;
