import { type Edit, type Fields, type Formation, type FormationKind, hash, LEVELS, roomHue, roomStyle, type Town } from '../model';
import { type Condition, type Resident, type Tier, TIERS } from './api';
import { CAST, type Character, type Need } from './residents';

export type WishEvent =
  | { type: 'moveIn'; id: string; again: boolean }
  | { type: 'restless'; id: string }
  | { type: 'settled'; id: string }
  | { type: 'tier'; tier: Tier };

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
  /** Town revision this member was last matched against. */
  seen: number;
  view: Resident;
}

const CARDS = 3;
/** Settled people forgive this much before they complain. */
const PATIENCE = 0.12;

/** Finds homes for people and keeps them content. Pure logic, no rendering. */
export class WishBook {
  private readonly members: Member[];
  private readonly byId: ReadonlyMap<string, Member>;
  private queue: Member[] = [];
  private formations: readonly Formation[] = [];
  private fields: Fields | null = null;
  private revision = 0;
  private readonly distances = new Map<FormationKind, Float32Array>();
  /** Rooms people could live in, refreshed with the town. */
  private rooms: number[] = [];
  private readonly recent = new Set<number>();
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
  ) {
    this.members = cast.map((who) => ({ who, state: 'waiting', home: -1, best: -1, fits: false, held: 0, seen: -1, view: this.present(who, 'waiting', null) }));
    this.byId = new Map(this.members.map((m) => [m.who.id, m]));
    this.queue = [...this.members];
    this.tierView = this.describeTier();
  }

  /** The town or its fields changed. */
  observe(formations: readonly Formation[], fields: Fields, edits: readonly Edit[]): void {
    this.formations = formations;
    this.fields = fields;
    this.revision++;
    this.distances.clear();
    this.rooms = [];
    const { rooms } = this.town;
    for (let i = 0; i < rooms.length; i++) if (rooms[i] && i % LEVELS) this.rooms.push(i);
    this.recent.clear();
    if (edits.length < 200) for (const e of edits) if (e.to) this.recent.add(e.cell * LEVELS + e.level);
  }

  /** Advance the story. Matching stops after `budget` milliseconds and resumes next frame. */
  update(dt: number, budget = 2): WishEvent[] {
    const events: WishEvent[] = [];
    if (!this.fields) return events;
    this.nextCard = Math.max(0, this.nextCard - dt);
    this.nextMove = Math.max(0, this.nextMove - dt);
    const start = performance.now();
    for (const m of this.members) {
      if (m.state === 'waiting') continue;
      if (m.seen !== this.revision) {
        if (performance.now() - start > budget) break;
        this.assess(m);
      }
      m.held += dt;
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

  character(id: string): Character | undefined {
    return this.byId.get(id)?.who;
  }

  /** Everyone with a roof over their head, for the street life. */
  settled(): { who: Character; home: number; happy: boolean }[] {
    return this.members.filter((m) => m.home >= 0).map((m) => ({ who: m.who, home: m.home, happy: m.state === 'home' }));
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
    this.tierIndex = Math.max(0, Math.min(TIERS.length - 1, Math.floor(Number(state?.tier) || 0)));
    const left = new Set(this.members);
    const take = (id: unknown): Member | undefined => {
      const m = this.byId.get(String(id));
      return m && left.delete(m) ? m : undefined;
    };
    for (const [id, home] of Object.entries(state?.homes ?? {})) {
      const m = take(id);
      if (!m) continue;
      m.home = typeof home === 'number' ? home : -1;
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

  /** Rate one need for a room: 1 is met, anything less is how close it comes. */
  rate(need: Need, part: number, slack = 0): number {
    const cell = Math.floor(part / LEVELS);
    const level = part % LEVELS;
    switch (need.kind) {
      case 'home':
        return 1;
      case 'field': {
        const v = this.fields![need.field][part]!;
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
    }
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
    if (m.state !== 'wishing' && m.home >= 0) {
      const lost = !this.town.rooms[m.home];
      const slack = m.state === 'home' ? PATIENCE : 0;
      const fits = !lost && needs.every((n) => this.rate(n, m.home, slack) >= 1);
      if (fits || !lost) this.show(m, m.home, slack);
      if (fits) {
        if (!m.fits) m.held = 0;
        m.fits = true;
        m.best = m.home;
        return;
      }
      if (lost) m.home = -1;
      if (m.state === 'home') {
        if (m.fits) m.held = 0;
        m.fits = false;
        m.best = -1;
        return;
      }
    }
    // Looking for a home: rate every free room.
    const taken = new Set<number>();
    for (const o of this.members) if (o !== m && o.home >= 0) taken.add(o.home);
    let best = -1;
    let top = 0;
    let found = false;
    for (const part of this.rooms) {
      if (taken.has(part)) continue;
      let sum = 0;
      let all = true;
      for (const n of needs) {
        const r = this.rate(n, part);
        sum += r;
        all &&= r >= 1;
      }
      const score = sum / needs.length + (this.recent.has(part) ? 0.02 : 0) + (part === m.best ? 0.01 : 0) + hash(part, 3) * 0.001 + (all ? 1 : 0);
      if (score > top) [top, best, found] = [score, part, all];
    }
    if (found !== m.fits) m.held = 0;
    m.fits = found;
    m.best = best;
    if (m.state === 'wishing' || m.home < 0) this.show(m, best);
  }

  private advance(m: Member, events: WishEvent[]): void {
    if (m.state === 'home') {
      if (m.fits || m.held < 1.2) return;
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
    if (!m.fits || m.best < 0 || this.nextMove > 0 || m.held < (m.state === 'restless' ? 4 : 0.45)) return;
    const again = m.state === 'restless';
    m.home = m.best;
    this.enter(m, 'home');
    m.fits = true;
    this.nextMove = 1.1;
    this.nextCard = Math.max(this.nextCard, 1.6);
    events.push({ type: 'moveIn', id: m.who.id, again });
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
    while (this.tierIndex + 1 < TIERS.length && content >= TIERS[this.tierIndex + 1]!.at) {
      this.tierIndex++;
      this.nextCard = 6;
      this.publish();
      events.push({ type: 'tier', tier: this.tierView });
    }
  }

  private describeTier(): Tier {
    const content = this.members.filter((m) => m.state === 'home').length;
    return { index: this.tierIndex, name: TIERS[this.tierIndex]!.name, next: TIERS[this.tierIndex + 1]?.at ?? null, content };
  }

  private enter(m: Member, state: Member['state']): void {
    m.state = state;
    m.held = 0;
    m.fits = state === 'home';
    m.best = state === 'home' ? m.home : -1;
    m.seen = -1;
    m.view = this.present(m.who, state, m.view);
    this.stale = true;
  }

  /** Refresh the bars from one room's ratings; -1 when there is no room at all. */
  private show(m: Member, part: number, slack = 0): void {
    const decks = part < 0 && this.town.rooms.some(Boolean) ? 0.5 : 0;
    const progress = m.who.needs.map((n) => (part < 0 ? (n.kind === 'home' ? decks : 0) : Math.round(this.rate(n, part, slack) * 100) / 100));
    if (progress.every((p, i) => p === m.view.conditions[i]!.progress)) return;
    m.view = { ...m.view, conditions: m.view.conditions.map((c, i) => ({ ...c, progress: progress[i]!, met: progress[i]! >= 1 })) };
    this.stale = true;
  }

  private present(who: Character, state: Resident['state'], old: Resident | null): Resident {
    const conditions: readonly Condition[] =
      old?.conditions ??
      who.needs.map((n) => ({ text: n.text, field: n.kind === 'field' ? n.field : null, formation: n.kind === 'near' ? n.formation : null, progress: 0, met: false }));
    const { id, name, trade, ask, thanks, complaint, color } = who;
    return { id, name, trade, ask, thanks, complaint, color, state, conditions };
  }

  private publish(): void {
    this.stale = false;
    this.residentsView = this.members.map((m) => m.view);
    this.wishesView = this.members.filter((m) => m.state === 'wishing').map((m) => m.view);
    const tier = this.describeTier();
    if (JSON.stringify(tier) !== JSON.stringify(this.tierView)) this.tierView = tier;
  }
}
