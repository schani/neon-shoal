import { type Edit, type FieldKind, type Fields, type Formation, type FormationKind, hash, LEVELS, roomHue, roomStyle, type StyleId, STYLES, type Town } from '../model';
import { type Condition, type Resident, type Tier, TIERS } from './api';
import { CAST, type Character, type Need } from './residents';

export type WishEvent =
  | { type: 'moveIn'; id: string }
  | { type: 'restless'; id: string }
  | { type: 'settled'; id: string }
  | { type: 'tier'; tier: Tier };

/** How someone would take a change to the city. */
interface Reaction {
  id: string;
  happy: boolean;
}

/** A place for one more room. */
interface Site {
  cell: number;
  level: number;
  short: number;
  /** Any when empty. */
  styles: readonly StyleId[];
}

/** What a save keeps about the people. */
export interface WishState {
  tier: number;
  /** Who asks next, front first. */
  queue: string[];
  /** Room of everyone who has moved in, -1 when it no longer exists. */
  homes: Record<string, number>;
  /** Who is on a card right now. */
  wishing: string[];
}

interface Member {
  who: Character;
  state: Resident['state'];
  /** cell * LEVELS + level, -1 without a home. */
  home: number;
  /** Best candidate so far, -1 when there is none. */
  best: number;
  fits: boolean;
  /** Seconds the current verdict has held. */
  held: number;
  /** Seconds since the card was dealt. */
  asked: number;
  /** The last room that stood by then. */
  before: number;
  /** Town revision this member was last matched against. */
  seen: number;
  view: Resident;
}

const CARDS = 3;
/** Settled people forgive this much before they complain. */
const PATIENCE = 0.12;
/** Seconds in a home before anything but its loss is worth a complaint: towns change while they are built. */
const GOODWILL = 90;
/** Seconds a card stays on the table at least, so that nobody moves in unread. */
const READING = 3.5;
/** Where nobody lives and nothing stands. */
const NOWHERE = -1;

/** What a room lacks where a field is too low, and has where it is too high. */
const SHORT: Record<FieldKind, string> = { glow: 'too dark', hush: 'too loud', green: 'too little green', signal: 'too weak a signal', view: 'too little of a view' };
const OVER: Record<FieldKind, string> = { glow: 'too much neon', hush: 'too quiet', green: 'too green', signal: 'too strong a signal', view: 'too open' };

/** Why nobody could live in a room, null where somebody could. */
export type Unfit = (town: Town, cell: number, level: number) => string | null;

/** The storey on the platform is the ground floor, and counts as the first. */
export const floorName = (level: number): string => {
  const tail = level % 10 === 1 && level !== 11 ? 'st' : level % 10 === 2 && level !== 12 ? 'nd' : level % 10 === 3 && level !== 13 ? 'rd' : 'th';
  return level === 0 ? 'platform' : level === 1 ? 'ground floor' : `${level}${tail} floor`;
};

const social = (n: Need): boolean => n.kind === 'folk' || n.kind === 'person';

/** Finds homes for people and keeps them content. Pure logic, no rendering. */
export class WishBook {
  private readonly members: Member[];
  private readonly byId: ReadonlyMap<string, Member>;
  private queue: Member[] = [];
  private formations: readonly Formation[] = [];
  /** Asked for when somebody needs them. */
  private ask: (() => Fields) | null = null;
  private known: Fields | null = null;
  /** The town has changed since the last update. */
  private news = false;
  private revision = 0;
  private readonly distances = new Map<FormationKind, Float32Array>();
  /** Platforms of the longest street beside each cell. */
  private streets: Uint16Array | null = null;
  /** Company around every cell, for one need of one person. */
  private readonly company = new Map<Need, Float32Array>();
  /** Rooms people could live in, refreshed with the town. */
  private rooms: number[] = [];
  private readonly recent = new Set<number>();
  /** The room built last, NOWHERE when something else was done since. */
  private latest = NOWHERE;
  /** What is wrong with rooms looked at so far. */
  private readonly verdicts = new Map<number, string | null>();
  /** Rooms in the whole city, platforms included. */
  private size = 0;
  private tierIndex = 0;
  private nextCard = 0;
  private nextMove = 0;
  private residentsView: readonly Resident[] = [];
  private wishesView: readonly Resident[] = [];
  private tierView: Tier;
  private stale = true;

  constructor(
    private readonly town: Town,
    cast: readonly Character[] = CAST,
    private readonly judge: Unfit = () => null,
  ) {
    this.members = cast.map((who) => ({ who, state: 'waiting', home: -1, best: -1, fits: false, held: 0, asked: 0, before: NOWHERE, seen: -1, view: this.present(who, 'waiting', null) }));
    this.byId = new Map(this.members.map((m) => [m.who.id, m]));
    this.queue = [...this.members];
    this.tierView = this.describeTier();
  }

  /** The town or its fields changed. */
  observe(formations: readonly Formation[], fields: () => Fields, edits: readonly Edit[]): void {
    this.formations = formations;
    this.ask = fields;
    this.known = null;
    this.news = true;
    this.revision++;
    this.distances.clear();
    this.company.clear();
    this.streets = null;
    this.rooms = [];
    const { rooms } = this.town;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] && i % LEVELS) this.rooms.push(i);
    this.size = this.town.roomCount();
    this.recent.clear();
    this.verdicts.clear();
    if (edits.length < 200) for (const e of edits) if (e.to) this.recent.add(e.cell * LEVELS + e.level);
    this.latest = [...this.recent].findLast((part) => part % LEVELS > 0) ?? NOWHERE;
  }

  /** Advance the story. Matching stops after `budget` milliseconds and resumes next frame; after an edit it waits a frame, to keep the edit's own short. */
  update(dt: number, budget = 2): WishEvent[] {
    const events: WishEvent[] = [];
    if (!this.ask) return events;
    const { news } = this;
    this.news = false;
    this.nextCard = Math.max(0, this.nextCard - dt);
    this.nextMove = Math.max(0, this.nextMove - dt);
    const start = performance.now();
    for (const m of this.members) {
      if (m.state === 'waiting') continue;
      if (m.seen !== this.revision) {
        if (news || performance.now() - start >= budget) break;
        this.assess(m);
      }
      m.held += dt;
      m.asked += dt;
      this.advance(m, events);
    }
    this.deal();
    this.climb(events);
    if (this.stale) this.publish();
    return events;
  }

  get residents(): readonly Resident[] {
    return this.residentsView;
  }
  get wishes(): readonly Resident[] {
    return this.wishesView;
  }
  get tier(): Tier {
    return this.tierView;
  }

  /** Where to look for this person: their home, or the room that comes closest. */
  spot(id: string): { cell: number; level: number } | null {
    const m = this.byId.get(id);
    const part = m ? (m.state === 'home' || m.state === 'restless' ? (m.home >= 0 ? m.home : m.best) : m.best) : -1;
    return part < 0 ? null : { cell: Math.floor(part / LEVELS), level: part % LEVELS };
  }

  /**
   * Where one more room would come closest to what somebody asks for, the best place first. `short` says how many floors
   * are still missing there, `styles` what it has to be built as. Empty when a room that stands comes closer.
   */
  sites(id: string, most = 3): Site[] {
    const m = this.byId.get(id);
    if (!m || !this.ask) return [];
    const { needs } = m.who;
    const { town } = this;
    const score = (part: number, stands: boolean): number => needs.reduce((sum, n) => sum + (!stands && (n.kind === 'style' || n.kind === 'roof') ? 1 : this.rate(n, part, 0, m)), 0);
    const least = m.best < 0 ? 0 : score(m.best, true);
    const out: { cell: number; level: number; score: number }[] = [];
    for (let cell = 0; cell < town.grid.cellCount; cell++) {
      const level = town.top(cell) + 1;
      if (level < 1 || level >= LEVELS) continue;
      const at = score(cell * LEVELS + level, false) + hash(cell, 5) * 0.001;
      if (at > least + 0.01) out.push({ cell, level, score: at });
    }
    const styles = needs.flatMap((n) => (n.kind === 'style' ? n.styles : []));
    const floors = Math.max(1, ...needs.map((n) => (n.kind === 'floor' ? (n.min ?? 1) : 1)));
    return out.sort((a, b) => b.score - a.score).slice(0, most).map(({ cell, level }) => ({ cell, level, short: Math.max(0, floors - level), styles }));
  }

  character(id: string): Character | undefined {
    return this.byId.get(id)?.who;
  }

  /** Everyone with a roof over their head, for the street life. */
  settled(): { who: Character; home: number; happy: boolean }[] {
    return this.members.filter((m) => m.home >= 0 && this.town.rooms[m.home]).map((m) => ({ who: m.who, home: m.home, happy: m.state === 'home' }));
  }

  /** Send a card to the back of the queue. */
  skip(id: string): void {
    const m = this.byId.get(id);
    if (m?.state !== 'wishing') return;
    this.enter(m, 'waiting');
    this.queue.push(m);
    this.nextCard = Math.min(this.nextCard, 0.35);
    this.publish();
  }

  save(): WishState {
    const homes: Record<string, number> = {};
    for (const m of this.members) if (m.state === 'home' || m.state === 'restless') homes[m.who.id] = m.home;
    return {
      tier: this.tierIndex,
      queue: this.queue.map((m) => m.who.id),
      homes,
      wishing: this.members.filter((m) => m.state === 'wishing').map((m) => m.who.id),
    };
  }

  /** Restore a save, or start over when there is none. Unknown and malformed entries are ignored. */
  load(state: Partial<WishState> | null): void {
    for (const m of this.members) {
      this.enter(m, 'waiting');
      m.home = -1;
    }
    this.company.clear();
    this.tierIndex = Math.max(0, Math.min(TIERS.length - 1, Math.floor(Number(state?.tier) || 0)));
    const left = new Set(this.members);
    const take = (id: unknown): Member | undefined => {
      const m = this.byId.get(String(id));
      return m && left.delete(m) ? m : undefined;
    };
    for (const [id, home] of Object.entries(state?.homes ?? {})) {
      const m = take(id);
      if (!m) continue;
      m.home = Number.isInteger(home) && home >= 0 && home < this.town.rooms.length ? home : NOWHERE;
      this.enter(m, 'home');
    }
    for (const id of Array.isArray(state?.wishing) ? state.wishing.slice(0, CARDS) : []) {
      const m = take(id);
      if (m) this.enter(m, 'wishing');
    }
    const queue: Member[] = [];
    for (const id of Array.isArray(state?.queue) ? state.queue : []) {
      const m = take(id);
      if (m) queue.push(m);
    }
    this.queue = [...queue, ...this.members.filter((m) => left.has(m))];
    this.nextCard = 1.2;
    this.publish();
  }

  /** One condition rated for every room, 0 where nobody could live, and the free room that does best at it. */
  survey(id: string, index: number): { values: Float32Array; best: number } | null {
    const m = this.byId.get(id);
    const need = m?.who.needs[index];
    if (!m || !need || !this.ask) return null;
    const values = new Float32Array(this.town.rooms.length);
    const barred = this.barred(m);
    let best = NOWHERE;
    let top = 0;
    for (const part of this.rooms) {
      const v = (values[part] = this.rate(need, part, 0, m));
      const score = v + (part === m.best ? 0.01 : 0);
      if (score <= top || barred(part) || this.unfit(part)) continue;
      top = score;
      best = part;
    }
    return { values, best };
  }

  /** Who a different city would please or upset, compared with now. */
  foresee(town: Town, formations: readonly Formation[], fields: Fields): Reaction[] {
    const out: Reaction[] = [];
    const other = new WishBook(town, [], this.judge);
    other.observe(formations, () => fields, []);
    const all = (m: Member, part: number, slack: number) => m.who.needs.every((n) => (social(n) ? this : other).rate(n, part, slack, m) >= 1);
    for (const m of this.members) {
      if (m.state === 'home' && m.fits && (!town.rooms[m.home] || !all(m, m.home, PATIENCE))) out.push({ id: m.who.id, happy: false });
      else if (m.state === 'restless' && m.home >= 0 && town.rooms[m.home] && all(m, m.home, 0)) out.push({ id: m.who.id, happy: true });
      else if (m.state === 'wishing' && !m.fits) {
        const barred = this.barred(m);
        if (other.rooms.some((part) => !barred(part) && all(m, part, 0) && !other.unfit(part))) out.push({ id: m.who.id, happy: true });
      }
    }
    return out;
  }

  /** Rate one need of someone for a room: 1 is met, anything less is how close it comes. */
  rate(need: Need, part: number, slack = 0, asking: Member | null = null): number {
    const cell = Math.floor(part / LEVELS);
    const level = part % LEVELS;
    switch (need.kind) {
      case 'home':
        return 1;
      case 'field': {
        const v = (this.known ??= this.ask!())[need.field][part]!;
        if (need.min !== undefined && v < need.min * (1 - slack)) return Math.max(0, v / need.min) * 0.97;
        if (need.max !== undefined && v > need.max + 10 * slack * 0.6) return Math.max(0, (10 - v) / (10 - need.max)) * 0.97;
        return 1;
      }
      case 'near': {
        const d = this.distance(need.formation)[cell]!;
        return d <= need.within * (1 + slack) ? 1 : d === Infinity ? 0 : 0.35 + 0.6 * (need.within / d);
      }
      case 'floor':
        if (need.min !== undefined && level < need.min) return (level / need.min) * 0.97;
        if (need.max !== undefined && level > need.max) return (need.max / level) * 0.97;
        return 1;
      case 'style': {
        const room = this.town.rooms[part]!;
        if (!room || !need.styles.includes(roomStyle(room))) return 0;
        return !need.hues || need.hues.includes(roomHue(room)) ? 1 : 0.6;
      }
      case 'roof':
        return level === LEVELS - 1 || !this.town.rooms[part + 1] ? 1 : 0.5;
      case 'street':
        return Math.min(1, (this.streets ??= streets(this.town))[cell]! / need.min);
      case 'folk': {
        const n = this.around(need, asking)[cell]!;
        if (need.min !== undefined && n < need.min) return (n / need.min) * 0.97;
        if (need.max !== undefined && n > need.max) return ((need.max + 1) / (n + 1)) * 0.97;
        return 1;
      }
      case 'person': {
        const d = this.around(need, asking)[cell]!;
        return d >= need.beyond * (1 - slack) ? 1 : (d / need.beyond) * 0.97;
      }
    }
  }

  /** folk: homes of others within reach of every cell. person: metres to that person's home, Infinity without one. */
  private around(need: Need & { kind: 'folk' | 'person' }, asking: Member | null): Float32Array {
    let out = this.company.get(need);
    if (out) return out;
    const { centers, cellCount } = this.town.grid;
    out = new Float32Array(cellCount).fill(need.kind === 'folk' ? 0 : Infinity);
    for (const o of this.members) {
      if (o === asking || o.home < 0 || (need.kind === 'person' && o.who.id !== need.who)) continue;
      const h = Math.floor(o.home / LEVELS) * 2;
      for (let c = 0; c < cellCount; c++) {
        const d = Math.hypot(centers[c * 2]! - centers[h]!, centers[c * 2 + 1]! - centers[h + 1]!);
        if (need.kind === 'person') out[c] = d;
        else if (d <= need.within) out[c]!++;
      }
    }
    this.company.set(need, out);
    return out;
  }

  /** Rooms someone may not move into: those of others and, for the restless, those that would crowd a contented neighbour out. Two people could chase each other for ever. */
  private barred(m: Member): (part: number) => boolean {
    const others = this.members.filter((o) => o !== m && o.home >= 0);
    const taken = new Set(others.map((o) => o.home));
    const shy: { home: number; within: number }[] = [];
    for (const { state, home, who } of m.state === 'restless' ? others : [])
      for (const n of state === 'home' ? who.needs : [])
        if (n.kind === 'folk' && n.max !== undefined && others.filter((o) => o.home !== home && this.apart(o.home, home) <= n.within).length >= n.max) shy.push({ home, within: n.within });
    return (part) => taken.has(part) || shy.some((s) => this.apart(part, s.home) <= s.within);
  }

  /** Metres between the cells of two rooms. */
  private apart(a: number, b: number): number {
    const { centers } = this.town.grid;
    const [p, q] = [Math.floor(a / LEVELS) * 2, Math.floor(b / LEVELS) * 2];
    return Math.hypot(centers[p]! - centers[q]!, centers[p + 1]! - centers[q + 1]!);
  }

  /** Somebody moved: rooms are taken or free again, and neighbourhoods differ. */
  private stir(): void {
    this.company.clear();
    for (const m of this.members) if (m.state !== 'home' || m.who.needs.some(social)) m.seen = -1;
  }

  /** Metres from every cell to the edge of the nearest formation of a kind. */
  private distance(kind: FormationKind): Float32Array {
    let out = this.distances.get(kind);
    if (!out) {
      const { centers, cellCount } = this.town.grid;
      out = new Float32Array(cellCount).fill(Infinity);
      for (const f of this.formations) {
        if (f.kind !== kind) continue;
        for (let c = 0; c < cellCount; c++) out[c] = Math.min(out[c]!, Math.max(0, Math.hypot(centers[c * 2]! - f.x, centers[c * 2 + 1]! - f.z) - f.radius));
      }
      this.distances.set(kind, out);
    }
    return out;
  }

  private assess(m: Member): void {
    m.seen = this.revision;
    const { needs } = m.who;
    if (m.state === 'home' || m.home >= 0) {
      const lost = !this.town.rooms[m.home];
      const slack = m.state === 'home' ? PATIENCE : 0;
      const fits = !lost && needs.every((n) => this.rate(n, m.home, slack, m) >= 1);
      if (fits || !lost) this.show(m, m.home, slack);
      if (fits) {
        if (!m.fits) m.held = 0;
        m.fits = true;
        m.best = m.home;
        return;
      }
      if (lost && m.home !== NOWHERE) {
        m.home = NOWHERE;
        this.stir();
      }
      if (m.state === 'home') {
        if (m.fits) m.held = 0;
        m.fits = false;
        m.best = -1;
        return;
      }
    }
    // Looking for a home: rate every free room.
    const barred = this.barred(m);
    let best = -1;
    let top = 0;
    let found = false;
    for (const part of this.rooms) {
      if (barred(part)) continue;
      let sum = 0;
      let all = true;
      for (const n of needs) {
        const r = this.rate(n, part, 0, m);
        sum += r;
        all &&= r >= 1;
      }
      const score = sum / needs.length + (this.recent.has(part) ? 0.02 : 0) + (part === m.best ? 0.01 : 0) + hash(part, 3) * 0.001 + (all ? 1 : 0);
      if (score > top && !this.unfit(part)) [top, best, found] = [score, part, all];
    }
    if (found !== m.fits) m.held = 0;
    m.fits = found;
    m.best = best;
    if (m.state === 'wishing' || m.home < 0) this.show(m, best);
    if (m.state === 'wishing') this.remark(m, found || this.latest === m.before ? NOWHERE : this.latest);
  }

  /** What is wrong with a room that nobody could live in. */
  private unfit(part: number): string | null {
    let why = this.verdicts.get(part);
    if (why === undefined) this.verdicts.set(part, (why = this.judge(this.town, Math.floor(part / LEVELS), part % LEVELS)));
    return why;
  }

  /** Say why a room does not do for somebody. */
  private remark(m: Member, part: number): void {
    let note: Resident['note'] = null;
    if (part !== NOWHERE) {
      const failed = m.who.needs.filter((n) => this.rate(n, part, 0, m) < 1);
      const why = this.unfit(part);
      const owner = this.members.find((o) => o !== m && o.home === part);
      if (why) note = { text: why, close: !failed.length };
      else if (failed.length) note = { text: this.lack(failed[0]!, part, m), close: failed.length === 1 && this.rate(failed[0]!, part, 0, m) >= 0.3 };
      else if (owner) note = { text: `${owner.who.name.split(' ')[0]} lives there`, close: true };
    }
    if (note?.text === m.view.note?.text && note?.close === m.view.note?.close) return;
    m.view = { ...m.view, note };
    this.stale = true;
  }

  /** What a room has that breaks a need, in a few words. */
  private lack(need: Need, part: number, m: Member): string {
    const [cell, level] = [Math.floor(part / LEVELS), part % LEVELS];
    switch (need.kind) {
      case 'home':
        return '';
      case 'field':
        return need.min !== undefined && this.known![need.field][part]! < need.min ? SHORT[need.field] : OVER[need.field];
      case 'near':
        return this.distance(need.formation)[cell] === Infinity ? 'nothing of the kind near it' : `${Math.round(this.distance(need.formation)[cell]!)} m away, ${need.within} at most`;
      case 'floor':
        return `on the ${floorName(level)}`;
      case 'style':
        return need.styles.includes(roomStyle(this.town.rooms[part]!)) ? 'another colour' : `in the ${STYLES[roomStyle(this.town.rooms[part]!)]!.name} style`;
      case 'roof':
        return 'has a room on top';
      case 'street':
        return `only ${this.streets![cell]} platforms in its street`;
      case 'folk':
        return need.min !== undefined && this.around(need, m)[cell]! < need.min ? 'too few neighbours' : 'too many neighbours';
      case 'person':
        return `too close to ${this.byId.get(need.who)!.who.name.split(' ')[0]}`;
    }
  }

  private advance(m: Member, events: WishEvent[]): void {
    if (m.state === 'home') {
      if (m.fits || m.held < 1.2 || (m.home !== NOWHERE && m.asked < GOODWILL)) return;
      this.enter(m, 'restless');
      events.push({ type: 'restless', id: m.who.id });
      return;
    }
    if (m.state === 'restless' && m.fits && m.best === m.home) {
      this.enter(m, 'home');
      m.fits = true;
      events.push({ type: 'settled', id: m.who.id });
      return;
    }
    // A moment's pause, so a stroke or an undo passing through does not count. Restless people try to stay first.
    if (!m.fits || m.best < 0 || m.seen !== this.revision || this.nextMove > 0) return;
    if (m.state === 'restless' ? m.held < 4 : m.held < 0.45 || m.asked < READING) return;
    m.home = m.best;
    this.enter(m, 'home');
    m.fits = true;
    this.stir();
    this.nextMove = 1.4;
    this.nextCard = Math.max(this.nextCard, 1.6);
    events.push({ type: 'moveIn', id: m.who.id });
  }

  /** Put new cards on the table. The first people come one by one. */
  private deal(): void {
    if (this.nextCard > 0) return;
    const wishing = this.members.filter((m) => m.state === 'wishing').length;
    const settled = this.members.filter((m) => m.state === 'home' || m.state === 'restless').length;
    if (wishing >= Math.min(CARDS, 1 + settled)) return;
    const i = this.queue.findIndex((m) => m.who.wave <= this.tierIndex);
    if (i < 0) return;
    this.enter(this.queue.splice(i, 1)[0]!, 'wishing');
    this.nextCard = 0.7;
  }

  /** A tier, once reached, is kept. */
  private climb(events: WishEvent[]): void {
    const { content } = this.describeTier();
    if (content !== this.tierView.content) this.stale = true;
    for (let next = TIERS[this.tierIndex + 1]; next && content >= next.at && this.size >= next.rooms; next = TIERS[this.tierIndex + 1]) {
      this.tierIndex++;
      this.nextCard = 6;
      this.publish();
      events.push({ type: 'tier', tier: this.tierView });
    }
  }

  private describeTier(): Tier {
    const content = this.members.filter((m) => m.state === 'home').length;
    return { index: this.tierIndex, name: TIERS[this.tierIndex]!.name, next: TIERS[this.tierIndex + 1]?.at ?? null, nextRooms: TIERS[this.tierIndex + 1]?.rooms ?? null, content };
  }

  private enter(m: Member, state: Member['state']): void {
    m.state = state;
    m.before = this.latest;
    m.held = m.asked = 0;
    m.fits = state === 'home';
    m.best = state === 'home' ? m.home : -1;
    m.seen = -1;
    m.view = this.present(m.who, state, m.view);
    this.stale = true;
  }

  /** Refresh the bars from one room's ratings; -1 when there is no room at all. */
  private show(m: Member, part: number, slack = 0): void {
    const decks = part < 0 && this.town.rooms.some(Boolean) ? 0.5 : 0;
    const progress = m.who.needs.map((n) => (part < 0 ? (n.kind === 'home' ? decks : 0) : Math.round(this.rate(n, part, slack, m) * 100) / 100));
    if (progress.every((p, i) => p === m.view.conditions[i]!.progress)) return;
    m.view = { ...m.view, conditions: m.view.conditions.map((c, i) => ({ ...c, progress: progress[i]!, met: progress[i]! >= 1 })) };
    this.stale = true;
  }

  private present(who: Character, state: Resident['state'], old: Resident | null): Resident {
    const conditions: readonly Condition[] =
      old?.conditions ??
      who.needs.map((n) => ({
        text: n.text,
        field: n.kind === 'field' ? n.field : null,
        formation: n.kind === 'near' ? n.formation : null,
        progress: 0,
        met: false,
        how: n.kind === 'floor' ? 'The ground floor, on the platform, is the first' : null,
      }));
    const { id, name, trade, ask, thanks, complaint, color } = who;
    return { id, name, trade, ask, thanks, complaint, color, state, conditions, note: null };
  }

  private publish(): void {
    this.stale = false;
    this.residentsView = this.members.map((m) => m.view);
    this.wishesView = this.members.filter((m) => m.state === 'wishing').map((m) => m.view);
    const tier = this.describeTier();
    if (JSON.stringify(tier) !== JSON.stringify(this.tierView)) this.tierView = tier;
  }
}

/** How many open platforms, all in one piece, begin at the foot of each cell's walls. */
function streets({ grid, rooms }: Town): Uint16Array {
  const { cellCount, neighbors } = grid;
  const out = new Uint16Array(cellCount);
  const left = Uint8Array.from(out, (_, c) => Number(rooms[c * LEVELS]! > 0 && !rooms[c * LEVELS + 1]));
  const piece = new Int32Array(cellCount);
  for (let start = 0; start < cellCount; start++) {
    if (!left[start]) continue;
    let size = 1;
    piece[0] = start;
    left[start] = 0;
    for (let i = 0; i < size; i++)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[piece[i]! * 4 + k]!;
        if (n < 0 || !left[n]) continue;
        left[n] = 0;
        piece[size++] = n;
      }
    for (let i = 0; i < size; i++)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[piece[i]! * 4 + k]!;
        if (n >= 0 && out[n]! < size) out[n] = size;
      }
  }
  return out;
}
