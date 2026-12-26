import { decodeTown, FORMATION_KINDS, type FormationKind, HUE_COUNT, STYLE_COUNT, type StyleId } from '../model';
import { QUALITIES, type QualityId, type SaveSlot, type Settings, type WeatherId, WEATHERS } from './api';
import { type Lesson, LESSONS } from './coach';
import type { WishState } from './wishes';

const VERSION = 1;
const PREFIX = 'neon-shoal:';
/** Cities put aside by themselves. */
const ASIDE = 3;

/** Everything needed to come back to a city. */
export interface CitySave {
  v: number;
  code: string;
  hour: number;
  weather: WeatherId;
  style: StyleId;
  hue: number;
  people: WishState | null;
  /** The tab that wrote it. */
  tab?: string;
}

interface Slot extends SaveSlot {
  city: CitySave;
  /** Put aside when another city took its place. */
  aside?: boolean;
  /** The tab it was taken from while both were building. */
  rival?: string;
}

export const DEFAULT_SETTINGS: Settings = {
  quality: 'high',
  master: 0.8,
  music: 0.6,
  effects: 0.8,
  ambience: 0.7,
  wishes: true,
  shake: 0.5,
  invertY: false,
  sensitivity: 0.5,
  reducedMotion: false,
};

/** The slice of localStorage that is used, so tests can bring their own. */
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

/** Saves in the browser. Private windows and full disks may refuse: reads fall back, writes report false. */
export class Store {
  private readonly tab = newId();
  /** The autosave as this tab last read or wrote it. */
  private seen: string | null = null;

  constructor(
    private readonly storage: Storage | null,
    private readonly cellCount: number,
  ) {}

  /** The page's own storage, or none when the browser forbids it. */
  static browser(cellCount: number): Store {
    try {
      return new Store(globalThis.localStorage ?? null, cellCount);
    } catch {
      return new Store(null, cellCount);
    }
  }

  /** `quality` stands in until the player has kept one. */
  settings(quality = DEFAULT_SETTINGS.quality): Settings {
    const out: Settings = { ...DEFAULT_SETTINGS, reducedMotion: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false };
    const saved = this.read<Partial<Settings>>('settings');
    if (saved && typeof saved === 'object')
      for (const k of Object.keys(out) as (keyof Settings)[]) if (typeof saved[k] === typeof out[k]) Object.assign(out, { [k]: saved[k] });
    out.quality = this.quality() ?? quality;
    return out;
  }

  /** What the player has kept. */
  quality(): QualityId | undefined {
    const kept = this.read<Partial<Settings>>('settings')?.quality;
    return QUALITIES.find((q) => q === kept);
  }

  keepSettings(s: Settings): boolean {
    return this.write('settings', s);
  }

  found(): Set<FormationKind> {
    const saved = this.read<unknown>('codex');
    return new Set(FORMATION_KINDS.filter((k) => Array.isArray(saved) && saved.includes(k)));
  }

  keepFound(kinds: ReadonlySet<FormationKind>): boolean {
    return this.write('codex', [...kinds]);
  }

  lessons(): Lesson[] {
    const saved = this.read<unknown>('lessons');
    return LESSONS.filter((l) => Array.isArray(saved) && saved.includes(l));
  }

  keepLessons(known: readonly Lesson[]): boolean {
    return this.write('lessons', known);
  }

  /** Called with 'auto' or 'slots' when another tab has written them. */
  onOther(fn: (key: string) => void): void {
    addEventListener('storage', (e) => fn(e.key?.slice(PREFIX.length) ?? ''));
  }

  /** undefined when there is one that cannot be read. */
  autosave(): CitySave | null | undefined {
    this.seen = this.raw('auto');
    return this.seen === null ? null : (this.repair(this.read('auto')) ?? undefined);
  }

  /** What another tab has saved since this one last looked, null when that cannot be read. */
  get rival(): CitySave | null | undefined {
    return this.raw('auto') === this.seen ? undefined : this.repair(this.read('auto'));
  }

  keepAutosave(city: CitySave): boolean {
    const ok = this.write('auto', { ...city, tab: this.tab });
    if (ok) this.seen = this.raw('auto');
    return ok;
  }

  /** Newest first. */
  slots(): SaveSlot[] {
    return this.entries().filter(isSlot).map(({ id, name, rooms, savedAt, thumb }) => ({ id, name, rooms, savedAt, thumb }));
  }

  /** Null when it cannot be read. */
  city(id: string): CitySave | null {
    return this.repair(this.entries().filter(isSlot).find((s) => s.id === id)?.city);
  }

  /** A slot with the same name is replaced. */
  keep(name: string, rooms: number, thumb: string | null, city: CitySave, now = Date.now()): boolean {
    const slot: Slot = { id: newId(), name, rooms, savedAt: now, thumb, city };
    return this.write('slots', [slot, ...this.entries().filter((s) => !isSlot(s) || s.name !== name)]);
  }

  /**
   * Give a city that is about to be replaced a slot of its own, unless one holds it already. A `rival` tab's city takes
   * the slot its last one had. Returns the slot's name, '' when nothing stands in the city, null when there is no room.
   */
  putAside(city: CitySave, rival = false): string | null {
    const now = Date.now();
    const rooms = decodeTown(city.code, this.cellCount)?.reduce((n, r) => n + Number(r > 0), 0);
    if (!rooms) return '';
    const all = this.entries();
    const slots = all.filter(isSlot);
    const twin = slots.find((s) => s.city.code === city.code && households(s.city) === households(city));
    if (twin) return twin.name;
    const aside = slots.filter((s) => s.aside);
    const older = aside.find((s) => (rival && city.tab && s.rival === city.tab) || s.city.code === city.code);
    const gone = new Set<unknown>(older ? [older] : aside.slice(ASIDE - 1));
    const when = new Date(now).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    const name = older?.name ?? this.unique(`Before ${when}`);
    const slot: Slot = { id: newId(), name, rooms, savedAt: now, thumb: null, city, aside: true, ...(rival ? { rival: city.tab } : {}) };
    return this.write('slots', [slot, ...all.filter((s) => !gone.has(s))]) ? name : null;
  }

  /** The name, or the name and the first number that no slot has. */
  unique(name: string): string {
    const names = new Set(this.slots().map((s) => s.name));
    let out = name;
    for (let n = 2; names.has(out); n++) out = `${name} ${n}`;
    return out;
  }

  forget(id: string): void {
    this.write('slots', this.entries().filter((s) => !isSlot(s) || s.id !== id));
  }

  /** Everything in the list, also what this version cannot read. */
  private entries(): unknown[] {
    const saved = this.read('slots');
    return Array.isArray(saved) ? saved : [];
  }

  /** Null without a readable city. Whatever else is damaged falls back. */
  private repair(saved: unknown): CitySave | null {
    const c = saved as Partial<CitySave> | null | undefined;
    if (c?.v !== VERSION || typeof c.code !== 'string' || !decodeTown(c.code, this.cellCount)) return null;
    const { v, code, hour, weather, style, hue, people, tab } = c;
    return {
      v,
      code,
      hour: Number.isFinite(hour) ? (((hour! % 24) + 24) % 24) : 20,
      weather: WEATHERS.find((w) => w === weather) ?? 'drizzle',
      style: within(style, STYLE_COUNT) as StyleId,
      hue: within(hue, HUE_COUNT),
      people: people && typeof people === 'object' ? people : null,
      ...(tab ? { tab } : {}),
    };
  }

  private raw(key: string): string | null {
    try {
      return this.storage?.getItem(PREFIX + key) ?? null;
    } catch {
      return null;
    }
  }

  private read<T>(key: string): T | null {
    try {
      return JSON.parse(this.raw(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  /** When space runs out, thumbnails are given up, the oldest first. */
  private write(key: string, value: unknown): boolean {
    let slots = key === 'slots' ? (value as unknown[]) : this.entries();
    while (!this.put(key, key === 'slots' ? slots : value)) {
      const i = slots.findLastIndex((s) => isSlot(s) && s.thumb);
      if (i < 0) return false;
      slots = slots.with(i, { ...(slots[i] as Slot), thumb: null });
      if (key !== 'slots' && !this.put('slots', slots)) return false;
    }
    return true;
  }

  private put(key: string, value: unknown): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

const isSlot = (entry: unknown): entry is Slot => {
  const s = entry as Partial<Slot> | null;
  return typeof s?.id === 'string' && typeof s.name === 'string' && typeof s.rooms === 'number' && typeof s.savedAt === 'number' && s.city?.v === VERSION;
};

const households = ({ people }: CitySave): string => JSON.stringify([people?.tier, people?.homes]);

const within = (n: number | undefined, count: number): number => (Number.isInteger(n) && n! >= 0 && n! < count ? n! : 0);

const newId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const citySave = (c: Omit<CitySave, 'v'>): CitySave => ({ v: VERSION, ...c });
