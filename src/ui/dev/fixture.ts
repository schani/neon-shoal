import type { CodexEntry, Condition, GameApi, GameEvent, GameView, Resident } from '../../game';
import { TIERS } from '../../game/api';
import { readCredits } from '../../game/credits';
import { FORMATION_KINDS, type FormationKind } from '../../model';
import { mountUi } from '../ui';

/** A pretend game for working on the interface without the engine. Open ?fixture; drive it from the console with __fx. */

const NAMES: Record<FormationKind, readonly [string, string, string]> = {
  courtyard: ['Courtyard', 'Walls on every side, and a square of sky.', 'A pocket garden, a stone lantern, a pond. Noise stops at the walls.'],
  commons: ['Commons', 'Give the walls more room to breathe.', 'Grass, a crooked path and benches that are always taken.'],
  lagoon: ['Lagoon', 'What happens to water with nowhere to go?', 'Black water, lit from below. The carp are punctual.'],
  arch: ['Lantern arch', 'Somewhere to stand when it rains.', 'A covered passage with a noodle bar and two lanterns.'],
  skybridge: ['Skybridge', 'Two towers, one idea.', 'Struts, cable lights and a very good view of the street.'],
  canyon: ['Neon canyon', 'Tall neighbours, narrow street.', 'Signs lean over the street and cables cross above it.'],
  crown: ['Crown', 'Outgrow everybody.', 'A mast, its stays and the red lights that pilots steer by.'],
  relay: ['Relay', 'Lonely, tall and useful.', 'A beam sweeps the harbour all night.'],
  nightmarket: ['Night market', 'Different districts, one table.', 'Three districts, one street, no agreement on prices. Awnings up at dusk, down when the soup runs out.'],
  terrace: ['Bath terrace', 'A roof can have walls too.', 'Hot water, steam and gossip.'],
  skyport: ['Skyport', 'Flat, high and square.', 'Flyers dock here, mostly on time.'],
  stair: ['Garden stair', 'Up, a step at a time.', 'Planters cascade down with the rain.'],
  pier: ['Pier', 'Go out on a limb.', 'Moored boats and people who claim to be fishing.'],
  stilt: ['Stilt house', 'Trust one wall.', 'Lamps under the floor, nets, and a hammock over open sea.'],
  monolith: ['Monolith', 'Four of a kind.', 'One advert, the height of a building.'],
  orbital: ['Orbital', 'An island inside an island.', 'A holographic whale keeps circling it.'],
};

const FOUND = new Set<FormationKind>(['courtyard', 'arch', 'canyon', 'pier', 'nightmarket', 'skybridge', 'stair']);

const need = (text: string, progress: number, more: Partial<Condition> = {}): Condition => ({ text, progress, met: progress >= 1, field: null, formation: null, how: null, ...more });

const person = (id: string, name: string, trade: string, color: number, state: Resident['state'], ask: string, thanks: string, complaint: string, ...conditions: Condition[]): Resident => ({ id, name, trade, color, state, ask, thanks, complaint, conditions, note: null });

const PEOPLE: readonly Resident[] = [
  person('ume', 'Ume Brightwater', 'Noodle cook, nights', 0xf0644a, 'wishing', 'I want steam, crowds and a roof over the queue. I read recipes by whatever leaks through the blinds, so do not be shy with the signs.', 'Broth is on. Sit anywhere.', 'Nobody walks past any more.', need('Under an arch', 1, { formation: 'arch' }), need('Bright with neon', 0.62, { field: 'glow' })),
  person('dax', 'Dax Castellane', 'Night archivist', 0x7c86ea, 'wishing', 'Somewhere so quiet I can hear the paper age.', 'Hush. Perfect.', 'That foundry hums in B flat.', need('Somewhere hushed', 0.45, { field: 'hush' }), need('On a courtyard', 0.2, { formation: 'courtyard' }), need('Below the fourth floor', 1)),
  person('ilse', 'Ilse', 'Radio pirate', 0x3dbba6, 'wishing', 'High up, strong signal, no questions.', 'You are listening to nobody.', 'All I get is weather.', need('Strong signal', 0.8, { field: 'signal' }), need('Tenth floor or higher', 0.7), need('A view of the sea', 1, { field: 'view' }), need('In the Spire district', 0)),
  person('bo', 'Bo', 'Moss gardener', 0x86c653, 'restless', 'Green on all sides, please.', 'The moss likes you.', 'They built over my light. The moss is sulking.', need('Lush', 0.3, { field: 'green' })),
  person('mirre', 'Mirre', 'Ferry pilot', 0x5c9af0, 'home', 'Close to the boats.', 'I can see my ferry from bed.', '', need('By a pier', 1, { formation: 'pier' })),
  person('tov', 'Tov', 'Sign painter', 0xefad33, 'home', '', 'Every wall is a customer.', '', need('Bright', 1, { field: 'glow' })),
  person('nadi', 'Nadi', 'Lift mechanic', 0xf08bb4, 'home', '', 'Forty floors, no stairs. A dream.', ''),
  person('oskar', 'Oskar', 'Retired smuggler', 0xc98adf, 'home', '', 'Quiet water. Quiet neighbours.', ''),
  ...['Clockmaker', 'Kite courier', 'Tea thief', 'Whale watcher', 'Pump engineer', 'Dream editor'].map((t, i) => person(`later${i}`, 'Somebody', t, [0xf0644a, 0x3dbba6, 0xefad33, 0x7c86ea, 0x86c653, 0xf08bb4][i]!, 'waiting', '', '', '')),
];

const THUMB = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50"><path fill="#2a2347" d="M0 0h80v50H0z"/><path fill="#0d1a2b" d="M0 34h80v16H0z"/><path fill="#f0644a" d="M22 34V18h12v16z"/><path fill="#5c9af0" d="M34 34V8h9v26z"/><path fill="#efad33" d="M43 34V22h14v12z"/></svg>')}`;

const hourName = (h: number): string => (h < 5 ? 'Neon hour' : h < 8 ? 'Dawn smog' : h < 15.5 ? 'Hazy noon' : h < 18.5 ? 'Golden hour' : h < 19.6 ? 'Violet dusk' : h < 20.9 ? 'Blue hour' : 'Neon hour');

class Fixture implements GameApi {
  view: GameView = {
    mode: 'title',
    tool: 'build',
    style: 1,
    hue: 0,
    hour: 21.07,
    hourName: 'Neon hour',
    clockRuns: false,
    weather: 'drizzle',
    lens: null,
    canUndo: true,
    canRedo: false,
    rooms: 214,
    tier: { index: 1, name: 'Shoal', next: 8, nextRooms: 80, content: 5 },
    wishes: PEOPLE.filter((r) => r.state === 'wishing'),
    residents: PEOPLE,
    codex: FORMATION_KINDS.map((kind): CodexEntry => ({ kind, name: NAMES[kind][0], hint: NAMES[kind][1], text: NAMES[kind][2], found: FOUND.has(kind), count: kind === 'pier' ? 0 : FOUND.has(kind) ? NAMES[kind][0].length % 4 + 1 : 0 })),
    settings: { quality: 'high', master: 0.8, music: 0.6, effects: 0.8, ambience: 0.7, wishes: true, shake: 0.5, invertY: false, sensitivity: 0.5, reducedMotion: false },
    photo: { aperture: 2.8, focus: 60, exposure: 0, lens: 35, scope: false, roll: 0, grade: 'neutral', grades: ['neutral', 'Teal rain', 'Kodak night', 'Blue hour', 'Sodium', 'Bleach', 'Fog', 'Mono'] },
    saves: [
      { id: 'a', name: 'Lantern bay', rooms: 412, savedAt: Date.now() - 86_400_000, thumb: THUMB },
      { id: 'b', name: 'Test of many towers', rooms: 1893, savedAt: Date.now() - 400_000_000, thumb: null },
    ],
    probe: null,
    prompt: null,
    speech: null,
    stats: { fps: 60, gpuMs: 9.4, triangles: 3_400_000 },
    uiHidden: false,
    device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse',
    hint: null,
    nameplate: null,
    pointerLocked: false,
    stick: null,
    lesson: null,
    canContinue: true,
  };
  readonly calls: string[] = [];
  private readonly subs = new Set<(v: GameView) => void>();
  private readonly ears = new Set<(e: GameEvent) => void>();

  set(patch: Partial<GameView>): void {
    this.view = { ...this.view, ...patch };
    for (const fn of this.subs) fn(this.view);
  }
  emit(e: GameEvent): void {
    for (const fn of this.ears) fn(e);
  }
  discover(kind: FormationKind): void {
    const codex = this.view.codex.map((c) => (c.kind === kind ? { ...c, found: true, count: c.count + 1 } : c));
    this.set({ codex });
    this.emit({ type: 'discover', entry: codex.find((c) => c.kind === kind)! });
  }
  moveIn(id: string): void {
    const residents = this.view.residents.map((r): Resident => (r.id === id ? { ...r, state: 'home', conditions: r.conditions.map((c) => ({ ...c, met: true, progress: 1 })) } : r));
    this.set({ residents, wishes: this.view.wishes.filter((r) => r.id !== id) });
    this.emit({ type: 'moveIn', resident: residents.find((r) => r.id === id)! });
  }
  arrive(index: number): void {
    const t = TIERS[index]!;
    const tier = { index, name: t.name, next: TIERS[index + 1]?.at ?? null, nextRooms: TIERS[index + 1]?.rooms ?? null, content: t.at };
    this.set({ tier });
    this.emit({ type: 'tier', tier });
  }

  subscribe(fn: (v: GameView) => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }
  onEvent(fn: (e: GameEvent) => void): () => void {
    this.ears.add(fn);
    return () => this.ears.delete(fn);
  }

  begin = (): void => this.set({ mode: 'build' });
  setTool = (tool: GameView['tool']): void => this.set({ tool });
  setStyle = (style: GameView['style']): void => this.set({ style });
  setHue = (hue: number): void => this.set({ hue });
  undo = (): void => this.set({ canUndo: false, canRedo: true });
  redo = (): void => this.set({ canUndo: true, canRedo: false });
  clearCity = (): void => this.set({ rooms: 0, canUndo: true });
  setHour = (hour: number): void => this.set({ hour, hourName: hourName(hour) });
  setClockRuns = (clockRuns: boolean): void => this.set({ clockRuns });
  setWeather = (weather: GameView['weather']): void => this.set({ weather });
  setLens = (lens: GameView['lens']): void => this.set({ lens });
  visit = (): void => this.set({ mode: 'walk' });
  build = (): void => this.set({ mode: 'build' });
  photoMode = (): void => this.set({ mode: 'photo' });
  setPhoto = (p: Partial<GameView['photo']>): void => this.set({ photo: { ...this.view.photo, ...p } });
  takePhoto = async (): Promise<void> => {
    await new Promise((r) => setTimeout(r, 300));
    this.emit({ type: 'photo', url: document.body.dataset.shot ?? THUMB, name: 'neon-shoal-2104.png' });
  };
  showTown = (): void => void this.calls.push('showTown');
  showResident = (id: string): void => void this.calls.push(`showResident ${id}`);
  skipWish = (id: string): void => this.set({ wishes: this.view.wishes.filter((r) => r.id !== id) });
  weigh = (id: string | null, condition = 0): void => void this.calls.push(`weigh ${id} ${condition}`);
  showFormation = (kind: FormationKind): void => void this.calls.push(`showFormation ${kind}`);
  setSettings = (s: Partial<GameView['settings']>): void => this.set({ settings: { ...this.view.settings, ...s } });
  credits = async () => readCredits('# Animals\n\nUnder CC BY 4.0:\n\n' + '- `kitten`: ["Kitten with a rather long name, sitting"](https://example.com/kitten) by Somebody\n'.repeat(30) + '\nChanged: turned, scaled and `simplified`.');
  report = (): string => `${this.exportCode()}\nclicks that built nothing: none`;
  exportCode = (): string => 'NS1-c0ffee7a9b2d4e8f0a1b3c5d7e9f';
  importCode = (code: string): boolean => code.startsWith('NS1');
  save = async (name: string): Promise<void> => this.set({ saves: [{ id: name, name, rooms: this.view.rooms, savedAt: Date.now(), thumb: THUMB }, ...this.view.saves] });
  load = (id: string): void => void this.calls.push(`load ${id}`);
  deleteSave = (id: string): void => this.set({ saves: this.view.saves.filter((s) => s.id !== id) });
  act = (): void => void this.calls.push('act');
  toggleUi = (): void => this.set({ uiHidden: !this.view.uiHidden });
  uiSound = (kind: string): void => void this.calls.push(`sound ${kind}`);
}

const fx = new Fixture();
Object.assign(window, { __fx: fx });
document.documentElement.style.setProperty('--boot', '1');
mountUi(document.querySelector('#ui')!, fx);
document.body.dataset.ready = '1';
