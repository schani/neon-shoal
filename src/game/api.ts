import type { FieldKind, FormationKind, StyleId } from '../model';
import type { Lesson } from './coach';
import type { CreditChapter } from './credits';

export type { Credit, CreditChapter, Span } from './credits';

export type { Lesson };

type Mode = 'title' | 'build' | 'walk' | 'photo';
export type Tool = 'build' | 'erase' | 'paint';
export const WEATHERS = ['clear', 'mist', 'drizzle', 'downpour', 'smog', 'storm'] as const;
export type WeatherId = (typeof WEATHERS)[number];
/** Each follows the frame rate within its own means. */
export const QUALITIES = ['performance', 'high', 'ultra'] as const;
export type QualityId = (typeof QUALITIES)[number];

/** One condition on a home, with how close the best spot in the city comes. */
export interface Condition {
  /** Plain words: "Somewhere hushed". */
  text: string;
  /** Lens that shows it, when it is about a field. */
  field: FieldKind | null;
  /** Formation it asks for, if any. */
  formation: FormationKind | null;
  /** 0..1 at the best candidate home. */
  progress: number;
  met: boolean;
  /** How it is counted, where that is in doubt. */
  how: string | null;
}

export interface Resident {
  id: string;
  name: string;
  trade: string;
  /** What they say when they ask. */
  ask: string;
  /** What they say once settled, and when it stops being true. */
  thanks: string;
  complaint: string;
  color: number;
  /** wishing: shown as a card. home: moved in and content. restless: home no longer fits. */
  state: 'waiting' | 'wishing' | 'home' | 'restless';
  conditions: readonly Condition[];
  /** Why the room built last does not do, while they look for one. `close`: nothing else is wrong with it. */
  note: { text: string; close: boolean } | null;
}

export interface CodexEntry {
  kind: FormationKind;
  name: string;
  /** Shown before discovery. A nudge, not a recipe. */
  hint: string;
  /** Shown after. */
  text: string;
  found: boolean;
  count: number;
}

/** Contented residents (`at`) and size of the city that make each tier. */
export const TIERS: readonly { name: string; at: number; rooms: number }[] = [
  { name: 'Drift', at: 0, rooms: 0 },
  { name: 'Shoal', at: 3, rooms: 0 },
  { name: 'Sprawl', at: 8, rooms: 80 },
  { name: 'Arcology', at: 15, rooms: 240 },
  { name: 'Legend', at: 24, rooms: 500 },
];

export interface Tier {
  index: number;
  name: string;
  /** Contented residents needed for the next tier, or null at the top. */
  next: number | null;
  /** Rooms needed for it. */
  nextRooms: number | null;
  content: number;
}

export interface Settings {
  quality: QualityId;
  master: number;
  music: number;
  effects: number;
  ambience: number;
  wishes: boolean;
  shake: number;
  invertY: boolean;
  /** Pointer speed on foot, 0..1 with the usual one in the middle. */
  sensitivity: number;
  reducedMotion: boolean;
}

/** Focal lengths in the camera bag, for a frame 24 mm tall. */
export const LENSES = [24, 35, 50, 85] as const;
/** Width of an anamorphic frame over its height. */
export const SCOPE = 2.39;

export interface PhotoState {
  aperture: number;
  focus: number;
  exposure: number;
  /** Millimetres, one of LENSES. */
  lens: number;
  /** Wide anamorphic frame between black bars. */
  scope: boolean;
  roll: number;
  grade: string;
  grades: readonly string[];
}

export interface SaveSlot {
  id: string;
  name: string;
  rooms: number;
  savedAt: number;
  /** data: URL thumbnail. */
  thumb: string | null;
}

/** What the lens reads under the cursor. */
export interface Probe {
  x: number;
  y: number;
  fields: Record<FieldKind, number>;
  formation: string | null;
  /** "Stacks, 3rd floor". */
  room: string;
  who: { name: string; color: number; happy: boolean } | null;
}

/** What a click would lead to, shown beside the ghost, or why it cannot. */
export interface Hint {
  x: number;
  y: number;
  /** Formation it would complete. `text` is "?" until that has been discovered. */
  kind: FormationKind | null;
  text: string;
  /** Nothing can be built here, and `text` says why. */
  refused: boolean;
  /** Who would move in, settle down or turn restless. */
  people: readonly { name: string; color: number; happy: boolean }[];
}

/** Whose windows these are, beside them. */
export interface Nameplate {
  x: number;
  y: number;
  name: string;
  /** "3rd floor". */
  floor: string;
  color: number;
}

/** Immutable snapshot; a new object whenever anything in it changed. */
export interface GameView {
  mode: Mode;
  tool: Tool;
  style: StyleId;
  hue: number;
  hour: number;
  hourName: string;
  clockRuns: boolean;
  weather: WeatherId;
  lens: FieldKind | null;
  canUndo: boolean;
  canRedo: boolean;
  rooms: number;
  tier: Tier;
  /** At most three, each a resident looking for a home. */
  wishes: readonly Resident[];
  residents: readonly Resident[];
  codex: readonly CodexEntry[];
  settings: Settings;
  photo: PhotoState;
  saves: readonly SaveSlot[];
  probe: Probe | null;
  /** Context action while walking, e.g. "Ride the lift". */
  prompt: string | null;
  /** Speech bubble of a resident being talked to. */
  speech: { name: string; text: string; color: number } | null;
  stats: { fps: number; gpuMs: number; triangles: number };
  /** The player asked for a clean screen (H). */
  uiHidden: boolean;
  /** Last used input, for key glyphs. */
  device: 'mouse' | 'touch' | 'gamepad';
  /** What the room under the cursor would lead to. */
  hint: Hint | null;
  nameplate: Nameplate | null;
  /** The walk camera holds the pointer. When false on foot, dragging looks around and a click captures it. */
  pointerLocked: boolean;
  /** Touch stick on foot, in CSS pixels. */
  stick: { x: number; y: number; dx: number; dy: number } | null;
  /** The one control worth pointing out right now. */
  lesson: Lesson | null;
  /** A saved city waits behind the title screen: "Continue" rather than "Begin". */
  canContinue: boolean;
}

/** One-off things worth announcing. */
export type GameEvent =
  | { type: 'discover'; entry: CodexEntry }
  | { type: 'moveIn'; resident: Resident }
  | { type: 'restless'; resident: Resident }
  | { type: 'tier'; tier: Tier }
  | { type: 'photo'; url: string; name: string }
  | { type: 'notice'; text: string };

/** Everything the UI may do. */
export interface GameApi {
  readonly view: GameView;
  subscribe(fn: (view: GameView) => void): () => void;
  onEvent(fn: (e: GameEvent) => void): () => void;

  /** Leaves the title screen; must be called from a user gesture so audio can start. `fresh` starts over instead of continuing the saved city. */
  begin(fresh?: boolean): void;
  setTool(tool: Tool): void;
  setStyle(style: StyleId): void;
  setHue(hue: number): void;
  undo(): void;
  redo(): void;
  clearCity(): void;

  setHour(hour: number): void;
  setClockRuns(on: boolean): void;
  setWeather(w: WeatherId): void;
  setLens(field: FieldKind | null): void;

  visit(): void;
  build(): void;
  photoMode(): void;
  setPhoto(p: Partial<PhotoState>): void;
  takePhoto(): Promise<void>;

  /** Fly back to the usual view of the town. */
  showTown(): void;
  /** Fly to the best spot for a wish, or to a settled resident's home. */
  showResident(id: string): void;
  skipWish(id: string): void;
  /** Colour the city by how well each room meets one condition of a resident, or stop with null. */
  weigh(id: string | null, condition?: number): void;
  showFormation(kind: FormationKind): void;

  setSettings(s: Partial<Settings>): void;
  /** The whole city as one line of text. */
  exportCode(): string;
  /** The city, the view and the last clicks that built nothing, to be read by somebody who looks for the fault. */
  report(): string;
  /** False when the text is not a city. */
  importCode(code: string): boolean;
  save(name: string): Promise<void>;
  load(id: string): void;
  deleteSave(id: string): void;

  /** Whose work is in the game. */
  credits(): Promise<CreditChapter[]>;

  /** Do what `prompt` offers (E). */
  act(): void;
  toggleUi(): void;

  /** Soft UI click / hover sounds. */
  uiSound(kind: 'hover' | 'select' | 'open' | 'close' | 'deny'): void;
}
