import { FORMATION_KINDS, type FormationKind, type StyleId } from '../model';
import { QUALITIES, type QualityId, type SaveSlot, type Settings, type WeatherId } from './api';
import { type Lesson, LESSONS } from './coach';
import type { WishState } from './wishes';

const VERSION = 1;
const PREFIX = 'neon-shoal:';

/** Everything needed to come back to a city. */
export interface CitySave {
  v: number;
  code: string;
  hour: number;
  weather: WeatherId;
  style: StyleId;
  hue: number;
  people: WishState;
}

interface Slot extends SaveSlot {
  city: CitySave;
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
export type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Saves in the browser. Private windows and full disks may refuse: reads fall back, writes report false. */
export class Store {
  constructor(private readonly storage: Storage | null) {}

  /** The page's own storage, or null when the browser forbids it. */
  static browser(): Store {
    try {
      return new Store(globalThis.localStorage ?? null);
    } catch {
      return new Store(null);
    }
  }

  /** `quality` stands in until the player has kept one. */
  settings(quality = DEFAULT_SETTINGS.quality): Settings {
    const out: Settings = { ...DEFAULT_SETTINGS };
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

  autosave(): CitySave | null {
    return valid(this.read<CitySave>('auto'));
  }

  keepAutosave(city: CitySave): boolean {
    return this.write('auto', city);
  }

  /** Newest first. */
  slots(): SaveSlot[] {
    return this.all().map(({ id, name, rooms, savedAt, thumb }) => ({ id, name, rooms, savedAt, thumb }));
  }

  city(id: string): CitySave | null {
    return valid(this.all().find((s) => s.id === id)?.city ?? null);
  }

  /** A slot with the same name is replaced. */
  keep(name: string, rooms: number, thumb: string | null, city: CitySave, now = Date.now()): boolean {
    const others = this.all().filter((s) => s.name !== name);
    const slot: Slot = { id: `${now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, name, rooms, savedAt: now, thumb, city };
    // A thumbnail is the first thing to give up when space runs out.
    return this.write('slots', [slot, ...others]) || this.write('slots', [{ ...slot, thumb: null }, ...others]);
  }

  forget(id: string): void {
    this.write('slots', this.all().filter((s) => s.id !== id));
  }

  private all(): Slot[] {
    const saved = this.read<Slot[]>('slots');
    return Array.isArray(saved) ? saved.filter((s) => s && typeof s.id === 'string' && valid(s.city)) : [];
  }

  private read<T>(key: string): T | null {
    try {
      return JSON.parse(this.storage?.getItem(PREFIX + key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): boolean {
    try {
      if (!this.storage) return false;
      this.storage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
}

const valid = (c: CitySave | null): CitySave | null => (c && c.v === VERSION && typeof c.code === 'string' ? c : null);

export const citySave = (c: Omit<CitySave, 'v'>): CitySave => ({ v: VERSION, ...c });
