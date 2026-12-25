import { FLOOR_H, hash } from '../../../model';
import { type Aspect, type Building, type Choices, choose, zoneOf } from '../parts/common/variety';
import type { Act, EventRule, Feature, FeatureRule, Opening, Range, Rect, Rnd, Rules, Tenant, Use, Zone, ZoneRule } from './rules';
import type { Run } from './run';

/** Openings stay this far from the grid's corners, whichever way the outline turns there. */
const CORNER = 0.42;
/** No tower is higher. */
const TOP = 99;

export const lerp = ([a, b]: Range, t: number): number => a + (b - a) * t;
const count = ([a, b]: Range, t: number): number => Math.floor(a + (b + 1 - a) * t);

/** Clear wall between two piers. */
export interface Bay {
  u0: number;
  u1: number;
}

/** One storey of a façade as designed and lived in. Positions along the run, heights above its floor. */
export interface Row<K extends string> {
  level: number;
  zone: Zone;
  rule: ZoneRule<K>;
  bays: readonly Bay[];
  openings: Opening<K>[];
  /** What each wall of the run shows of this storey and of those just below it. */
  looks: string[][];
}

/** Where a feature goes, before it is known how high the building is. */
interface Sketch<K extends string> {
  rule: FeatureRule<K>;
  index: number;
  u0: number;
  u1: number;
  /** Lowest and highest storey, or how many below the roof. */
  from: number;
  to: number;
  z: number;
  r: Rnd;
}

const HABITS: Choices<Tenant['kind']> = [['family', 4], ['single', 3], ['old', 2.2], ['trade', 1.4], ['gone', 1.1]];
const ROOMS: Record<Aspect, Choices<Use>> = {
  front: [['living', 4], ['bed', 3], ['kitchen', 1.2], ['bath', 0.8], ['work', 0.6]],
  side: [['living', 2], ['bed', 3], ['kitchen', 2], ['bath', 2]],
  rear: [['bed', 2], ['kitchen', 4], ['bath', 3.4], ['living', 1]],
};

/** A whole façade of one building, from the ground to as high as anybody asks. Solved storey by storey, upwards, and kept. */
export class Facade<K extends string> {
  private readonly rows: (Row<K> | undefined)[] = [];
  private readonly tops = new Map<number, Row<K>>();
  private readonly divided = new Map<ZoneRule<K>, Map<number, Bay[]>>();
  private readonly sketches: Sketch<K>[];
  private readonly kinds: readonly K[];
  private readonly named: ReadonlyMap<string, EventRule<K>>;

  constructor(
    readonly rules: Rules<K>,
    readonly run: Run,
    private readonly house: Pick<Building, 'id' | 'from' | 'rnd'>,
    readonly aspect: Aspect,
  ) {
    this.kinds = Object.keys(rules.openings) as K[];
    this.named = new Map(rules.events.map((e) => [e.what, e]));
    this.sketches = this.sketch();
  }

  /** Stable 0..1 values: for a zone, and for one storey. */
  private zoneRnd(zone: number, salt: number): number {
    return hash(this.house.id, this.run.id, zone * 4096 + salt, 51);
  }
  private rnd(level: number, i: number, salt: number): number {
    return hash(this.house.id, this.run.id * 32 + level, i * 256 + salt, 52);
  }

  /** The zone of a storey; those that go on as the one below count as it. */
  private zoneAt(level: number, to: number): Zone {
    const zone = zoneOf({ from: this.house.from, to, rnd: this.house.rnd }, level);
    let { index } = zone;
    if (zone.kind === 'middle') while (index > 1 && this.house.rnd(312 + index) < (this.rules.steady ?? 0)) index--;
    return { ...zone, index };
  }

  /** The storey at `level` of a building that ends at `to`. */
  row(level: number, to: number): Row<K> {
    const zone = this.zoneAt(level, to);
    if (zone.kind === 'top') {
      const key = level * 32 + level - zone.from;
      let row = this.tops.get(key);
      if (!row) this.tops.set(key, (row = this.solve(level, zone, level > this.house.from ? this.row(level - 1, level > zone.from ? to : TOP) : null)));
      return row;
    }
    return (this.rows[level] ??= this.solve(level, this.zoneAt(level, TOP), level > this.house.from ? this.row(level - 1, TOP) : null));
  }

  /** How this zone is divided: its neighbours above and below do it another way. */
  private ruleOf(zone: Zone): ZoneRule<K> {
    const { zones } = this.rules;
    const plain = this.aspect === 'side' ? zones.side : this.aspect === 'rear' ? zones.rear : undefined;
    const all = plain ?? zones.middle;
    if (zone.kind === 'base' && zones.base && !plain) return choose(zones.base, this.house.rnd(301));
    if (zone.kind === 'top' && zones.top && !plain) return choose(zones.top, this.house.rnd(302));
    let rule = choose(all, this.house.rnd(303));
    for (let i = 1; i <= Math.min(zone.index, 8); i++) rule = choose(all, this.house.rnd(303 + i), rule);
    return rule;
  }

  private bays(zone: Zone, rule: ZoneRule<K>): Bay[] {
    let known = this.divided.get(rule);
    if (!known) this.divided.set(rule, (known = new Map()));
    let bays = known.get(zone.index);
    if (!bays) known.set(zone.index, (bays = this.divide(rule, (salt) => this.zoneRnd(zone.index, salt))));
    return bays;
  }

  private divide(rule: ZoneRule<K>, r: Rnd): Bay[] {
    const { run, rules } = this;
    const pitch = lerp(rule.bay, r(0));
    // However wide the corners, a window's width stays free between them.
    const corner = (salt: number) => Math.min(CORNER + lerp(rules.corner ?? [0.05, 0.6], r(salt)), Math.max(CORNER, run.width / 2 - 0.6));
    /** Middle and width of every pier. */
    const piers: [number, number][] = [];
    const stops: [number, number][] = [[corner(1) / 2, corner(1)]];
    // Between two cells of a building stands a pier, though rarely in the middle of it.
    if (!rule.across)
      run.walls.slice(1).forEach(({ u0 }, i) => {
        const wide = Math.max(0.34, Math.min(1.6, lerp(rule.pier, r(10 + i)) * (1 + 0.8 * r(14 + i))));
        stops.push([u0 + (r(18 + i) - 0.5) * (wide - 0.24), wide]);
      });
    stops.push([run.width - corner(2) / 2, corner(2)]);
    for (let s = 1; s < stops.length; s++) {
      const [[a, p], [b, q]] = [stops[s - 1]!, stops[s]!];
      const [lo, hi] = [a + p / 2, b - q / 2];
      const n = Math.max(1, Math.round((hi - lo) / pitch + (r(30 + s) - 0.5) * 0.6));
      const wide = Array.from({ length: n }, (_, i) => 1 + rule.uneven * (r(40 + s * 12 + i) - 0.5) * 1.3);
      const sum = wide.reduce((x, y) => x + y, 0);
      piers.push([a, p]);
      let u = lo;
      for (let i = 0; i + 1 < n; i++) piers.push([(u += ((hi - lo) * wide[i]!) / sum), lerp(rule.pier, r(90 + s * 12 + i))]);
    }
    piers.push(stops.at(-1)!);
    return piers.slice(1).flatMap(([b, q], i) => {
      const [a, p] = piers[i]!;
      const bay = { u0: a + p / 2, u1: b - q / 2 };
      return bay.u1 - bay.u0 > 0.45 ? [bay] : [];
    });
  }

  private solve(level: number, zone: Zone, below: Row<K> | null): Row<K> {
    const { run } = this;
    const rule = this.ruleOf(zone);
    const bays = this.bays(zone, rule);
    const { fill } = rule;
    const z = (salt: number) => this.zoneRnd(zone.index, 300 + salt);
    const same = below?.zone.index === zone.index && below.rule === rule ? below : null;
    const kinds: (K | null)[] = [];
    // One window above another is not yet a column.
    const order = rule.order === 'columns' && bays.length < 2 ? 'rows' : rule.order;
    const storey = choose(fill, this.rnd(level, 0, 0), ...(same && order === 'rows' ? [same.openings[0]?.built ?? null] : []));
    bays.forEach((_, i) => {
      const under = same?.openings.find((o) => o.bay === i)?.built ?? null;
      const usual = order === 'columns' ? choose(fill, z(i)) : order === 'rows' ? storey : choose(fill, this.rnd(level, i, 1), ...(same ? [under] : []), ...(i ? [kinds[i - 1]] : []));
      kinds.push(this.rnd(level, i, 2) < (rule.odd ?? 0) ? choose(fill, this.rnd(level, i, 3), usual) : usual);
    });
    // Now and then a storey has no window; two in a row belong to a shed.
    for (const s of run.walls) {
      if ((level + s.cell) % 4 === 0) continue;
      const here = bays.flatMap((b, i) => (b.u1 > s.u0 && b.u0 < s.u1 ? [i] : []));
      if (!here.length || here.some((i) => kinds[i])) continue;
      kinds[here[Math.floor(this.rnd(level, s.cell % 16, 4) * here.length)]!] = choose(fill, this.rnd(level, s.cell % 16, 6), null);
    }
    const tenants = this.tenants(level, zone, bays.length);
    const openings = bays.flatMap((b, i) => (kinds[i] ? this.cut(kinds[i]!, b, i, level, zone, tenants[i]!) : []));
    const row: Row<K> = { level, zone, rule, bays, openings, looks: [] };
    this.live(row, below);
    return row;
  }

  /** Flats of one to three bays; now and then somebody has taken in the next one. Those awake are spread over the wall. */
  private tenants(level: number, zone: Zone, bays: number): Tenant[] {
    const out: Tenant[] = [];
    const awake = this.zoneRnd(0, 330);
    let left = 0;
    for (let i = 0; i < bays; i++) {
      if (left-- > 0) {
        out.push(out[i - 1]!);
        continue;
      }
      const odd = this.rnd(level, i, 10) < 0.2;
      left = Math.floor((odd ? this.rnd(level, i, 11) : this.zoneRnd(zone.index, 400 + i)) * 3);
      const id = hash(this.house.id, this.run.id, level * 64 + i, 53) * 0xffffffff;
      const r: Rnd = (salt) => hash(id, salt, 54);
      out.push({ id, kind: choose(HABITS, r(0)), neglect: r(1), lit: ((awake + level * 0.7549 + i * 0.5698 + 0.2 * r(2)) % 1) ** 0.75, taste: r(3), r });
    }
    return out;
  }

  /** Openings of one kind in a bay. */
  private cut(kind: K, bay: Bay, i: number, level: number, zone: Zone, tenant: Tenant): Opening<K>[] {
    const o = this.rules.openings[kind];
    const n = this.kinds.indexOf(kind);
    // Drawn once for the building, then again a little for each zone.
    const usual = (range: Range, salt: number) => lerp(range, this.house.rnd(320 + n * 16 + salt) * 0.75 + this.zoneRnd(zone.index, 320 + n * 16 + salt) * 0.25);
    const miss = (nth: number, salt: number) => (this.rnd(level, i * 4 + nth, salt) - 0.5) * 0.05;
    const room = bay.u1 - bay.u0;
    const many = o.count ? count(o.count, this.house.rnd(320 + n * 16 + 7)) : 1;
    const gap = o.gap ? usual(o.gap, 5) : 0.18;
    const least = o.least ?? 0.45;
    const rule = this.ruleOf(zone);
    for (let k = many; k > 0; k--) {
      const clear = (room - (k - 1) * gap) / k;
      const wide = o.width === 'bay' ? clear : Math.min(clear, usual(o.width, 0));
      if (wide < least) continue;
      const slack = room - k * wide - (k - 1) * gap;
      const start = bay.u0 + slack * lerp(rule.align ?? [0.5, 0.5], rule.order === 'free' ? this.rnd(level, i, 24) : this.zoneRnd(zone.index, 340 + i));
      const uses: Choices<Use> = ROOMS[this.aspect];
      return Array.from({ length: k }, (_, nth): Opening<K> => {
        const x = start + nth * (wide + gap) + Math.min(slack, 0.05) * (miss(nth, 20) * 10);
        const rect = { x0: x, x1: x + wide, y0: Math.max(0.02, usual(o.sill, 1) + miss(nth, 21)), y1: usual(o.head, 2) + miss(nth, 22) };
        return {
          ...rect, kind, built: kind, bay: i, nth, tenant,
          use: o.use ?? choose(uses, this.zoneRnd(zone.index, 380 + i)),
          z: 0, reveal: usual(o.reveal, 3), acts: [], reach: o.reach ? usual(o.reach, 4) : 0,
          on: { l: false, r: false, u: false, d: false }, whole: rect,
          r: (salt) => this.rnd(level, i * 4 + nth, 60 + salt),
        };
      });
    }
    return o.instead ? this.cut(o.instead as K, bay, i, level, zone, tenant) : [];
  }

  /** Sixty years of tenants. Nobody did what the one below or next door had done, and few storeys were left alone. */
  private live(row: Row<K>, below: Row<K> | null): void {
    const { events, altered = 0.5, added } = this.rules;
    const { level, openings } = row;
    const share = 1 - Math.sqrt(1 - altered);
    const [over, beside] = added ?? [share * 1.1, 0];
    const under = openings.map((o) => below?.openings.filter((b) => b.x0 < o.x1 && b.x1 > o.x0).flatMap((b) => b.acts.map((a) => a.what)) ?? []);
    const alter = (e: EventRule<K>) => e.as === 'alter';
    const doing = (o: Opening<K>, i: number, some: (e: EventRule<K>) => boolean, salt: number, quiet = false): void => {
      const list = events.filter((e) => some(e) && (!e.on || e.on.includes(o.kind)) && !(quiet && e.reach));
      const weight = (e: EventRule<K>) => e.weight * (e.by?.[o.use] ?? 1) * (e.by?.[o.tenant.kind] ?? 1);
      const left = openings[i - 1]?.acts.map((a) => a.what) ?? [];
      // Machines do stand in rows.
      const again = (e: EventRule<K>) => !(added && e.size) && (under[i]!.includes(e.what) || left.includes(e.what));
      const choices = list.filter((e) => weight(e) > 0 && !again(e)).map((e) => [e, weight(e)] as const);
      if (!choices.length) return;
      const e = choose(choices, o.r(salt));
      const r: Rnd = (k) => o.r(100 + salt * 40 + k);
      o.acts.push({ what: e.what, at: null, reach: e.reach ?? 0, r });
      if (e.grow) this.resize(row, i, e.grow, r);
      if (e.becomes) o.kind = e.becomes;
    };
    openings.forEach((o, i) => {
      const gone = o.tenant.kind === 'gone';
      if (o.r(0) < share * (gone ? 1.5 : 1)) doing(o, i, alter, 1);
      if (o.r(2) < over * (gone ? 0.36 : 1)) doing(o, i, (e) => e.as === 'add' && !(added && e.size), 3);
      if (o.r(45) < beside) doing(o, i, (e) => e.as === 'add' && !!e.size, 46);
    });
    const hidden = this.features(level, TOP).filter((f) => f.rule.clears || f.rule.push || f.rule.opening);
    this.run.walls.forEach((s, n) => {
      // What is sure to show on this wall: not what pokes in from the next one, may be cut at a corner, or lies behind a feature.
      const within = (list: readonly Opening<K>[], pad: number) => list.filter((o) => Math.min(o.x1, s.u1 - pad) - Math.max(o.x0, s.u0 + pad) > Math.min(1, (o.x1 - o.x0) * 0.6));
      const seen = (list: readonly Opening<K>[]) => {
        const clear = list.filter((o) => !hidden.some((f) => f.x0 < o.x1 && f.x1 > o.x0));
        return [within(clear, 1), within(clear, 0.4), within(list, 0.4)].find((l) => l.length) ?? [];
      };
      const own = seen(openings);
      const past = below?.looks[n] ?? [];
      row.looks[n] = past;
      if (!own.length) return;
      // What was hung up may yet find no room.
      const lasting = (a: Act) => !a.reach && this.event(a)?.as === 'alter';
      const altered = () => own.some((o) => o.acts.some(lasting));
      const now = () => look(own.map((o) => ({ ...o, acts: o.acts.filter(lasting) })));
      const first = Math.floor(this.rnd(level, s.cell % 16, 5) * own.length);
      for (let k = 0; k < Math.max(6, own.length * 2) && (!altered() || past.includes(now())); k++) {
        const o = own[(first + k) % own.length]!;
        o.acts = o.acts.filter((a) => this.event(a)?.as !== 'alter');
        doing(o, openings.indexOf(o), alter, 4 + k, true);
      }
      row.looks[n] = [now(), ...past.slice(0, 2)];
    });
  }

  /** An opening for a part of the wall that has none, x measured from `u`. */
  other(row: Row<K>, at: Rect, u: number): Opening<K> | null {
    const bay = { u0: at.x0 + u + 0.12, u1: at.x1 + u - 0.12 };
    const kind = choose(row.rule.fill, this.rnd(row.level, 60, 7), null);
    const o = kind && this.cut(kind, bay, 60, row.level, row.zone, this.tenants(row.level, row.zone, 1)[0]!)[0];
    return o ? { ...o, x0: o.x0 - u, x1: o.x1 - u } : null;
  }

  event(a: Pick<Act, 'what'>): EventRule<K> | undefined {
    return this.named.get(a.what);
  }

  private resize(row: Row<K>, i: number, { sides, sill, head }: NonNullable<EventRule<K>['grow']>, r: Rnd): void {
    const o = row.openings[i]!;
    const [lo, hi] = [Math.max(row.bays[o.bay]!.u0, (row.openings[i - 1]?.x1 ?? -9) + 0.12), Math.min(row.bays[o.bay]!.u1, (row.openings[i + 1]?.x0 ?? 1e9) - 0.12)];
    if (sides) {
      const [a, b] = [o.x0 - lerp(sides, r(1)), o.x1 + lerp(sides, r(2))];
      if (Math.min(hi, b) - Math.max(lo, a) > 0.4) [o.x0, o.x1] = [Math.max(Math.min(lo, o.x0), a), Math.min(Math.max(hi, o.x1), b)];
    }
    if (sill) o.y0 = Math.max(0.02, o.y0 + lerp(sill, r(3)));
    if (head) o.y1 = Math.min(3, Math.max(o.y0 + 0.4, o.y1 + lerp(head, r(4))));
    o.whole = { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 };
  }

  private sketch(): Sketch<K>[] {
    const out: Sketch<K>[] = [];
    const { run, house, rules, aspect } = this;
    (rules.features ?? []).forEach((f, n) => {
      const t = (salt: number) => hash(house.id, run.id, n * 1024 + salt, 55);
      if ((f.on && !f.on.includes(aspect)) || t(0) >= f.chance) return;
      const place = (i: number, from: number, to: number) => {
        const s = (salt: number) => t(20 + i * 16 + salt);
        let [u0, u1] = [0, 0];
        const zone = zoneOf({ from: house.from, to: TOP, rnd: house.rnd }, f.from === 'roof' ? house.from + 3 : from);
        const bays = this.bays(zone, this.ruleOf(zone));
        if (f.width) {
          const wide = Math.min(lerp(f.width, s(0)), run.width - 2 * CORNER);
          // Narrow things run up the piers, beside a room if they can.
          const piers = [CORNER + wide / 2, ...bays.slice(1).map((b, k) => (bays[k]!.u1 + b.u0) / 2), run.width - CORNER - wide / 2];
          const m = wide < 0.6 ? piers[Math.floor(s(1) * piers.length)]! : CORNER + wide / 2 + (run.width - 2 * CORNER - wide) * s(1);
          [u0, u1] = [m - wide / 2, m + wide / 2];
        } else {
          const k = Math.min(bays.length, count(f.bays ?? [1, 1], s(0)));
          if (!k) return;
          const first = Math.floor(s(1) * (bays.length - k + 1));
          [u0, u1] = [bays[first]!.u0, bays[first + k - 1]!.u1];
        }
        if (f.from !== 'roof' && out.some((o) => o.rule.from !== 'roof' && o.from <= to && o.to >= from && o.u0 < u1 + 0.2 && o.u1 > u0 - 0.2)) return;
        out.push({ rule: f, index: n * 32 + i, u0, u1, from, to, z: f.push ? lerp(f.push, s(2)) : 0, r: (salt) => hash(house.id, run.id, (n * 32 + i) * 128 + salt, 56) });
      };
      const run_ = (i: number) => count(f.storeys, t(300 + i));
      if (f.from === 'roof') return place(0, 0, run_(0) - 1);
      if (f.from === 'ground') return place(0, house.from, house.from + run_(0) - 1);
      let level = house.from + 1 + Math.floor(t(1) * 3);
      for (let i = 0; level < house.from + 26; i++) {
        const tall = run_(i);
        place(i, level, level + tall - 1);
        if (!f.share) break;
        level += tall + Math.max(1, Math.round(tall * (1 / f.share - 1) * 2 * t(330 + i)));
      }
    });
    return out;
  }

  /** Features passing a storey of a building that ends at `to`, in metres of the run and above this storey's floor. */
  features(level: number, to: number): Feature<K>[] {
    return this.sketches.flatMap((s): Feature<K>[] => {
      const { rule, u0, u1 } = s;
      const hangs = rule.from === 'roof';
      const [from, end] = hangs ? [Math.max(this.house.from, to - s.to), to] : [s.from, Math.min(s.to, to)];
      // A shorter one is better than one that turns up in old walls when the building grows.
      if (level < from || level > end || end - from + 1 < Math.min(2, rule.storeys[0])) return [];
      const [low, high] = rule.inset ? [lerp(rule.inset, s.r(1)), lerp(rule.inset, s.r(2))] : [0, 0];
      const whole = { x0: u0, x1: u1, y0: (from - level) * FLOOR_H + low, y1: (end - level + 1) * FLOOR_H - high };
      return [{ ...whole, what: rule.what, rule, from, to: end, z: s.z, on: { l: false, r: false, u: level < end, d: level > from }, whole, r: s.r }];
    });
  }
}

/** What somebody across the street would notice: kinds, and sizes to a hand or two. */
const look = (list: readonly Opening<string>[]): string => list.map((o) => [o.kind, ...[o.x0, o.x1, o.y0, o.y1].map((v) => Math.round(v * 2.5)), ...o.acts.map((a) => a.what)].join()).join(';');

export const overlaps = (a: Rect, b: Rect, pad = 0): boolean => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
