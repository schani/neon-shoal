import { type Avatar, type Clip, G, Puppet, Take } from '../../engine';

export type Doing = 'walk' | 'idle' | 'sit' | 'dangle' | 'browse' | 'smoke' | 'talk' | 'phone' | 'serve' | 'fish' | 'leave' | 'fall';

/** Clips by sex; several mean one is picked for life. */
const BOOK = {
  walk: { m: ['walkM', 'walkM2', 'strollM', 'coolM', 'slowM', 'walkM'], f: ['walkF', 'walkF2', 'strollF', 'sureF', 'slowF', 'walkF'] },
  brisk: { m: ['fastM', 'walkM2'], f: ['fastF', 'walkF'] },
  jog: { m: ['jogM'], f: ['jogF'] },
  idle: { m: ['idleM', 'idleM2', 'waitM'], f: ['idleF', 'idleF2', 'waitF'] },
  talk: { m: ['talkM', 'talkM2'], f: ['talkF', 'talkF2'] },
  listen: { m: ['listenM'], f: ['listenF'] },
  text: { m: ['textM'], f: ['textF'] },
  call: { m: ['callM'], f: ['callF'] },
  sit: { m: ['sitM', 'sitM2'], f: ['sitF'] },
  table: { m: ['tableM'], f: ['tableF'] },
  work: { m: ['workM'], f: ['workM'] },
  brolly: { m: ['brollyM'], f: ['brollyF'] },
  wave: { m: ['waveM'], f: ['waveF'] },
  crouch: { m: ['crouchM'], f: ['crouchM'] },
} as const;
export type Act = keyof typeof BOOK;

/** The clip somebody uses for an act, always the same one. */
export function clipFor(clips: readonly Clip[], body: Avatar, act: Act, seed: number): number {
  const names = BOOK[act][body.sex];
  const name = names[Math.floor(((seed * 7.31 + act.length * 0.37) % 1) * names.length)]!;
  return Math.max(0, clips.findIndex((c) => c.name === name));
}

/** Height of the chair the seated clips were recorded on. */
const CHAIR = 0.46;

/** Chooses clips for what somebody is up to. */
export class Performer {
  readonly puppet: Puppet;
  talking = 0;
  waving = false;
  /** Cigarettes are held as a telephone is. */
  private drag = false;
  /** Whether they breathe out smoke now. */
  exhales = false;
  private readonly clip: Record<Act, number>;

  constructor(clips: readonly Clip[], avatar: number, body: Avatar, size: number, private readonly seed: number) {
    this.clip = Object.fromEntries((Object.keys(BOOK) as Act[]).map((a) => [a, clipFor(clips, body, a, seed)])) as Record<Act, number>;
    this.puppet = new Puppet(clips, avatar, body, size, seed, this.clip.idle);
  }

  /** Comfortable speed of a gait on these legs. */
  pace(act: 'walk' | 'brisk' | 'jog'): number {
    return this.puppet.paceOf(this.clip[act]);
  }

  act(s: { doing: Doing; settled: boolean; brolly: boolean; seat: number; counter: boolean }): void {
    const { puppet: p, clip: c } = this;
    const moving = p.speed > 0.12 && !(s.settled && s.doing !== 'walk');
    let act: Act;
    let taken = 0;
    let arms: Act = 'brolly';
    const drags = s.doing === 'smoke' && s.settled && Math.sin(G.time.value * 0.55 + this.seed * 40) > 0.6;
    this.exhales = this.drag && !drags;
    this.drag = drags;
    if (s.doing === 'fall') act = 'jog';
    else if (moving) act = p.speed > this.pace('brisk') * 1.25 ? 'jog' : p.speed > this.pace('walk') * 1.22 ? 'brisk' : 'walk';
    else if (this.waving) act = 'wave';
    else if (!s.settled) act = 'idle';
    else if (s.doing === 'sit') act = s.counter ? 'table' : 'sit';
    else if (s.doing === 'dangle') act = 'sit';
    else if (s.doing === 'serve') act = this.talking > 0.5 ? 'talk' : Math.sin(G.time.value * 0.33 + this.seed * 40) > 0.25 ? 'work' : 'idle';
    else if (s.doing === 'fish') act = this.seed > 0.5 ? 'crouch' : 'idle';
    else if (drags) act = 'call';
    else if (s.doing === 'phone') act = this.seed > 0.3 ? 'text' : 'call';
    else act = this.talking > 0.5 ? 'talk' : s.doing === 'talk' ? 'listen' : 'idle';
    if (s.brolly) taken = Take.left;
    else if (s.doing === 'phone' && moving) [taken, arms] = [Take.arms, 'text'];
    p.play(c[act]);
    p.screen = act === 'text' || (taken && arms === 'text') ? 1 : act === 'call' && !drags ? 0.1 : 0;
    p.hold(taken || Take.left, c[arms], taken ? 1 : 0);
    p.seated = act === 'sit' || act === 'table' ? 1 : 0;
    p.y += p.seated * (s.seat - CHAIR * p.size);
    p.talk = this.talking;
  }
}
