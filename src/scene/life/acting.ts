import { type Avatar, type Clip, G, Hold, type Piece, Puppet } from '../../engine';
import type { Look } from './cast';
import { AMBLING, type Burden, DINING, fitting, hands, type Manner, MANNERS, plain, RIDING, SEATED, stanceOf, STROLLING, unlike } from './manners';
import { Pose } from './pavement';

export type Doing = 'walk' | 'idle' | 'sit' | 'dangle' | 'browse' | 'smoke' | 'talk' | 'phone' | 'serve' | 'guard' | 'fish' | 'ride' | 'leave' | 'fall';

/** Clips by sex; which of several depends on the seed. */
const BOOK = {
  walk: { m: ['walkM', 'walkM2', 'walkM3', 'strollM', 'coolM', 'slowM', 'coolM2', 'slowM2', 'fastM'], f: ['walkF', 'walkF2', 'walkF3', 'strollF', 'sureF', 'slowF', 'walkF4', 'coolF', 'slowF2', 'fastF'] },
  amble: { m: ['oldM', 'strollM2', 'slowM2'], f: ['strollF2', 'slowF2', 'coolF2'] },
  brisk: { m: ['fastM', 'walkM2', 'fastM2'], f: ['fastF', 'walkF', 'fastF2'] },
  jog: { m: ['jogM'], f: ['jogF'] },
  idle: { m: ['idleM', 'idleM2'], f: ['idleF', 'idleF2', 'waitF'] },
  talk: { m: ['talkM', 'talkM2', 'talkM3', 'talkM4', 'talkM5', 'talkM6', 'argueM'], f: ['talkF', 'talkF2', 'talkF3', 'talkF4', 'talkF5', 'talkF6', 'argueF'] },
  listen: { m: ['listenM', 'listenM3'], f: ['listenF', 'listenF2', 'listenF3'] },
  laugh: { m: ['laughM'], f: ['laughF'] },
  think: { m: ['thinkM'], f: ['thinkF'] },
  sit: { m: ['sitM', 'sitM2', 'sitM3', 'sitM4'], f: ['sitF', 'sitF2', 'sitF3'] },
  table: { m: ['tableM', 'tableM2'], f: ['tableF', 'tableF2'] },
  work: { m: ['workM'], f: ['workM'] },
  wave: { m: ['waveM'], f: ['waveF'] },
  crouch: { m: ['crouchM'], f: ['crouchF'] },
} as const;
export type Act = keyof typeof BOOK;

/** The clip somebody uses for an act, always the same one. */
export function clipFor(clips: readonly Clip[], body: Avatar, act: Act, seed: number): number {
  const names = BOOK[act][body.sex];
  const name = names[Math.floor(((seed * 7.31 + act.length * 0.37) % 1) * names.length)]!;
  return Math.max(0, clips.findIndex((c) => c.name === name));
}

/** What somebody does with their hands while they walk. */
export function strolling(look: Look, seed: number): Manner {
  if (look.stoop > 0.5 && !look.burden.hanging && seed < 0.6) return AMBLING;
  let left = (seed * 17.77) % 1;
  for (const [share, m] of STROLLING) if ((left -= share) < 0) return fitting([m], look.burden, false).length ? m : STROLLING[0]![1];
  return STROLLING[0]![1];
}

/** Height of the chair the seated clips were recorded on. */
const CHAIR = 0.46;
/** Seconds between two draws on a cigarette, and when in them the smoke comes out; poser.ts moves the hand. */
const DRAW = [11, 0.27] as const;
const SERVING: readonly Manner[] = [{ ...plain, act: 'work' }, { ...plain, right: Hold.pocket }, { ...plain, act: 'work' }, { ...plain, right: Hold.crossed, left: Hold.crossed }];
/** On duty: hands folded behind or before them. */
const GUARDING: readonly Manner[] = [Hold.behind, Hold.crossed].map((h) => ({ ...plain, right: h, left: h }));
const WAVING: Manner = { ...plain, act: 'wave' };
const DOING: Partial<Record<Doing, readonly Manner[]>> = {
  browse: MANNERS[Pose.queue]!, talk: MANNERS[Pose.talk]!, phone: MANNERS[Pose.phone]!, serve: SERVING, guard: GUARDING, dangle: SEATED, ride: [RIDING],
  smoke: MANNERS[Pose.wait]!.filter((m) => m.holds === 'smoke'), fish: [{ ...plain, act: 'crouch' }, { ...plain, right: Hold.pocket }],
};

/** What somebody is up to, for how they do it. */
interface Scene {
  doing: Doing;
  settled: boolean;
  brolly: boolean;
  seat: number;
  counter: boolean;
  hunch: number;
  /** Metres to the nearest in a stance. */
  alone: (stance: number) => number;
}

/** Chooses clips and hands for what somebody is up to. */
export class Performer {
  readonly puppet: Puppet;
  talking = 0;
  waving = false;
  /** Whether they breathe out smoke now. */
  exhales = false;
  /** What they have in hand for the moment. */
  holds: Piece | null = null;
  private readonly clip: Record<Act, number>;
  private readonly stroll: Manner;
  private readonly burden: Burden;
  private drawn = 0;
  /** What they do while they stay, and what that was chosen for. */
  private stays: Manner = plain;
  private readonly why = { slot: -1, doing: 'walk' as Doing, brolly: false };
  /** See stanceOf; 0 on the way. */
  stance = 0;
  /** Whether they sit, their bag put down. */
  sits = false;

  constructor(clips: readonly Clip[], look: Look, body: Avatar, private readonly seed: number) {
    this.clip = Object.fromEntries((Object.keys(BOOK) as Act[]).map((a) => [a, clipFor(clips, body, a, seed)])) as Record<Act, number>;
    if (look.stoop > 0.5) this.clip.walk = this.clip.amble;
    this.puppet = new Puppet(clips, look.avatar, body, look.size, seed, this.clip.idle);
    Object.assign(this.puppet, { girth: look.girth, breadth: look.breadth, stoop: look.stoop });
    this.burden = look.burden;
    this.stroll = strolling(look, seed);
  }

  /** Comfortable speed of a gait on these legs. */
  pace(act: 'walk' | 'brisk' | 'jog'): number {
    return this.puppet.paceOf(this.clip[act]);
  }

  /** Something else every half a minute. */
  private choose(s: Scene): Manner {
    const slot = Math.floor(G.time.value / 27 + this.seed * 91);
    const { why } = this;
    if (why.slot === slot && why.doing === s.doing && why.brolly === s.brolly) return this.stays;
    Object.assign(why, { slot, doing: s.doing, brolly: s.brolly });
    const list = s.doing === 'sit' ? (s.counter ? DINING : SEATED) : (DOING[s.doing] ?? MANNERS[Pose.wait]!);
    const fits = fitting(list, s.doing === 'sit' || s.doing === 'dangle' || s.doing === 'ride' ? { ...this.burden, hanging: false } : this.burden, s.brolly);
    return (this.stays = unlike(fits, slot, [], s.alone, s.brolly));
  }

  act(s: Scene): void {
    const { puppet: p, clip: c } = this;
    const moving = p.speed > 0.12 && !(s.settled && s.doing !== 'walk');
    const falls = s.doing === 'fall';
    let m = falls ? plain : moving ? this.stroll : this.waving ? WAVING : this.choose(s);
    let act: Act = m.act;
    if (falls) act = 'jog';
    else if (moving) act = p.speed > this.pace('brisk') * 1.25 ? 'jog' : p.speed > this.pace('walk') * 1.22 ? 'brisk' : 'walk';
    else if (this.talking > 0.5 && !s.brolly && act !== 'sit' && act !== 'table') {
      // Whoever speaks frees their hands.
      act = 'talk';
      if (m.right === m.left || m.right === Hold.pocket) m = plain;
      else m = { ...m, left: Hold.free };
    }
    if (act === 'jog') m = plain;
    this.stance = moving || falls ? 0 : stanceOf(m, s.brolly);
    this.sits = act === 'sit' || act === 'table';
    const arms = hands(m, this.sits ? { ...this.burden, hanging: false } : this.burden, s.brolly, c.talk);
    p.play(c[act]);
    p.hold(arms.right, arms.left, arms.clip);
    this.holds = arms.right === m.right ? m.holds : null;
    p.screen = this.holds === 'phone' ? (arms.right === Hold.ear ? 0.1 : 1) : 0;
    p.seated = this.sits ? 1 : 0;
    p.hunch = s.hunch * (1 - p.seated);
    p.y += p.seated * (s.seat - CHAIR * p.size);
    p.talk = this.talking;
    const draw = ((G.time.value + this.seed * 97) / DRAW[0] + ((this.seed * 733.9) % 1)) % 1;
    this.exhales = this.holds === 'smoke' && this.drawn < DRAW[1] && draw >= DRAW[1];
    this.drawn = draw;
  }
}
