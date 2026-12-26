import { Vector3 } from 'three/webgpu';
import { type BedId, type Engine, G, type RoomMix, type SoundEmitter, type Stinger, type TakeId, type ToneId, type Vent } from '../engine';
import { DECK_Y, type Edit, edgeNormal, FLOOR_H, type Formation, type FormationKind, hash, LEVELS, levelBase, levelTop, roomStyle, STYLE_COUNT, type StyleId, type Town, WORLD_RADIUS } from '../model';
import { clamp01, smooth } from './rig/smooth';
import { type Folk, Voices } from './voices';

type Cue = 'hover' | 'select' | 'deny' | 'discover' | 'moveIn' | 'restless' | 'tier' | 'shutter' | 'open' | 'close' | 'step' | 'jump' | 'land' | 'splash';

/** The voice of each district: what its rooms ring like, land like, walk like. */
const VOICES: readonly { tone: ToneId; gain: number; hold: number; steps: readonly number[]; pop: TakeId; floor: TakeId }[] = [
  { tone: 'ep', gain: 0.85, hold: 0.9, steps: [0, 3, 5, 7, 10], pop: 'popStacks', floor: 'paving' },
  { tone: 'koto', gain: 0.8, hold: 1.6, steps: [0, 2, 3, 7, 8], pop: 'popYokocho', floor: 'wood' },
  { tone: 'glass', gain: 0.85, hold: 1.6, steps: [0, 3, 5, 7, 10], pop: 'popSpire', floor: 'paving' },
  { tone: 'pipe', gain: 0.85, hold: 1, steps: [0, 3, 5, 7, 10], pop: 'popFoundry', floor: 'metalStep' },
  { tone: 'mallet', gain: 0.95, hold: 1, steps: [0, 3, 5, 7, 10], pop: 'popCanopy', floor: 'grass' },
  { tone: 'pluck', gain: 0.8, hold: 0.6, steps: [0, 3, 5, 7, 10], pop: 'popVapor', floor: 'paving' },
];

/** Steps up the scale for rooms placed at the same height within one stroke. */
const STROKE = [0, 2, 1, 3, 2, 4, 3, 5, 4, 2, 3, 1];
/** Notes of one stroke never queue up further than this. */
const MAX_QUEUE = 0.8;

/** When a source is awake. */
type Clock = 'always' | 'night' | 'day' | 'busy';

interface Source extends SoundEmitter {
  base: number;
  clock: Clock;
  /** Playback speed before tuning. */
  pitch: number;
  /** Follows the key of the music. */
  tuned: boolean;
}

/** Loops that come with a formation, at its centre `up` metres above its floor. */
const FORMATION_BEDS: Partial<Record<FormationKind, readonly { bed: BedId; gain: number; reach: number; up?: number; clock?: Clock; tuned?: boolean; rate?: number }[]>> = {
  courtyard: [{ bed: 'crickets', gain: 0.5, reach: 6, clock: 'night' }],
  commons: [
    { bed: 'crickets', gain: 0.55, reach: 9, clock: 'night' },
    { bed: 'frogs', gain: 0.4, reach: 7, clock: 'night' },
  ],
  lagoon: [
    { bed: 'shimmer', gain: 0.75, reach: 14, tuned: true },
    { bed: 'frogs', gain: 0.22, reach: 8, clock: 'night' },
  ],
  arch: [
    { bed: 'sizzle', gain: 0.4, reach: 3.5, up: 1, clock: 'busy' },
    { bed: 'izakaya', gain: 0.5, reach: 4, up: 1.5, clock: 'busy' },
  ],
  skybridge: [{ bed: 'wires', gain: 0.4, reach: 6, tuned: true }],
  canyon: [{ bed: 'wires', gain: 0.3, reach: 9, up: 12, tuned: true, rate: 0.5 }],
  crown: [{ bed: 'wires', gain: 0.55, reach: 11, up: 5, tuned: true }],
  relay: [{ bed: 'plant', gain: 0.25, reach: 4 }],
  nightmarket: [
    { bed: 'market', gain: 0.85, reach: 10, up: 1.6, clock: 'busy' },
    { bed: 'sizzle', gain: 0.35, reach: 4, up: 1, clock: 'busy' },
  ],
  terrace: [{ bed: 'bath', gain: 0.5, reach: 5 }],
  skyport: [{ bed: 'skyport', gain: 0.5, reach: 13, up: 1, tuned: true }],
  stair: [{ bed: 'bath', gain: 0.22, reach: 4 }],
  pier: [{ bed: 'laps', gain: 0.45, reach: 4 }],
  stilt: [{ bed: 'laps', gain: 0.35, reach: 4 }],
  monolith: [{ bed: 'advert', gain: 0.5, reach: 12, up: 14, clock: 'night', tuned: true }],
  orbital: [{ bed: 'shimmer', gain: 0.5, reach: 16, up: 8, tuned: true }],
};

/** Loops that leak from some of a district's street-side rooms: [bed, share of rooms, gain, reach, clock]. */
const DISTRICT_BEDS: readonly (readonly (readonly [BedId, number, number, number, Clock])[])[] = [
  [['plant', 0.2, 0.34, 2.6, 'always'], ['neon', 0.14, 0.24, 1.8, 'night']],
  [['izakaya', 0.22, 0.45, 3.2, 'busy'], ['sizzle', 0.12, 0.3, 2.4, 'busy'], ['neon', 0.08, 0.2, 1.8, 'night']],
  [['plant', 0.16, 0.22, 3.4, 'always']],
  [['furnace', 0.24, 0.55, 5, 'always'], ['plant', 0.14, 0.3, 2.6, 'always']],
  [['crickets', 0.26, 0.34, 4, 'night'], ['bath', 0.08, 0.2, 2.4, 'always']],
  [['neon', 0.32, 0.26, 2, 'night'], ['plant', 0.08, 0.2, 2.4, 'always']],
];

/** Something that flies and can be heard passing. */
interface Flyer {
  key: number;
  x: number;
  y: number;
  z: number;
}
/** Only this many vehicles are followed at once, and only this near. */
const FLYERS = 6;
const FLYER_RANGE = 80;

const RASTER = 2;
const SPAN = Math.ceil((WORLD_RADIUS + 12) / RASTER) * 2;
const RAYS = 8;
const FAR = 44;

const pickOne = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

/** What the city sounds like: notes for edits, music that follows its districts, ambience in 3D. */
export class Soundscape {
  private formations: readonly Formation[] = [];
  private vents: readonly Vent[] = [];
  private stale = true;
  private sources: Source[] = [];
  /** Rooms per cell and style, highest floor per cell. */
  private readonly census: Uint8Array;
  private readonly tops: Int8Array;
  private rooms = 0;
  private tier = 0;
  /** Cell under each square of a fine grid, for quick rays. */
  private readonly raster = new Int16Array(SPAN * SPAN);
  private readonly rays = new Float32Array(RAYS).fill(FAR);
  private ray = 0;
  private surveyIn = 0;
  private cover = 0;
  private lastNote = -9;
  private stroke = 0;
  private strokeLevel = -1;
  /** Notes piled up lately. */
  private haste = 0;
  private readonly voices: Voices;
  private readonly flying = new Map<number, Source>();
  private readonly timers = { clank: 3, bird: 2, creak: 5, ping: 4, whale: 6 };
  private readonly ear = { x: 0, y: 10, z: 0 };
  private readonly look = new Vector3();
  private readonly up = new Vector3();

  constructor(
    readonly engine: Engine,
    readonly town: Town,
  ) {
    this.voices = new Voices(engine.audio);
    const { grid } = town;
    this.census = new Uint8Array(grid.cellCount * STYLE_COUNT);
    this.tops = new Int8Array(grid.cellCount).fill(-1);
    for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) this.raster[j * SPAN + i] = grid.cellAt((i + 0.5 - SPAN / 2) * RASTER, (j + 0.5 - SPAN / 2) * RASTER);
    engine.audio.occlusion = (x, y, z) => this.blocked(x, y, z);
    engine.env.onLightning = (x, _y, z, strength) => {
      const { camera, audio } = engine;
      const p = new Vector3(x, camera.position.y, z).sub(camera.position);
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      audio.thunder(p.length(), strength, p.normalize().dot(right));
    };
  }

  /** City tier 0..4: a fuller arrangement. */
  setTier(tier: number): void {
    this.tier = tier;
  }

  /** The town changed. Cheap: the work happens a moment later, once per burst of edits. */
  rebuild(formations: readonly Formation[], vents: readonly Vent[] = []): void {
    this.formations = formations;
    this.vents = vents;
    this.stale = true;
  }

  private takeStock(): void {
    const { town, census, tops } = this;
    const { grid, rooms } = town;
    census.fill(0);
    this.rooms = 0;
    for (let c = 0, i = 0; c < grid.cellCount; c++) {
      tops[c] = -1;
      for (let l = 0; l < LEVELS; l++, i++) {
        const r = rooms[i]!;
        if (!r) continue;
        tops[c] = l;
        if (l === 0) continue;
        census[c * STYLE_COUNT + roomStyle(r)]!++;
        this.rooms++;
      }
    }
    this.sources = this.findSources();
    this.publish();
  }

  private publish(): void {
    this.engine.audio.setEmitters([...this.sources, ...this.voices.sources, ...this.flying.values()]);
  }

  private findSources(): Source[] {
    const { town } = this;
    const { grid } = town;
    const out: Source[] = [];
    const add = (id: string, bed: BedId, x: number, y: number, z: number, base: number, reach: number, clock: Clock, tuned = false, pitch = 1) => out.push({ id, bed, x, y, z, base, gain: 0, reach, clock, tuned, pitch, rate: pitch });
    for (const f of this.formations) {
      const y = f.level < 0 ? 0 : levelTop(f.level);
      for (const b of FORMATION_BEDS[f.kind] ?? []) add(`${f.id}/${b.bed}`, b.bed, f.x, y + (b.up ?? 0.5), f.z, b.gain, b.reach, b.clock ?? 'always', b.tuned, b.rate);
    }
    for (const v of this.vents) {
      const hot = v.kind === 'flame' || v.kind === 'sparks';
      const [x, y, z] = [v.x, v.y, v.z].map((n) => Math.round(n * 4)) as [number, number, number];
      add(`vent:${x}:${y}:${z}`, hot ? 'furnace' : 'steam', v.x, v.y, v.z, hot ? 0.4 : 0.2 * Math.min(1.5, v.size), 2.4 + v.size, 'always', false, 0.85 + hash(x, y, z, 75) * 0.35);
    }
    for (let c = 0; c < grid.cellCount; c++) {
      if (!town.has(c, 0)) continue;
      const room = town.get(c, 1);
      const x = grid.centers[c * 2]!;
      const z = grid.centers[c * 2 + 1]!;
      for (let k = 0; k < 4; k++) {
        const n = town.neighbor(c, k);
        const water = !town.has(n, 0);
        if (room ? water || town.has(n, 1) : !water) continue;
        const out = edgeNormal(grid, c, k);
        if (!room) {
          // Bare quay with the sea against it.
          if (hash(c, 71) < 0.3) add(`laps:${c}`, 'laps', x + out.x * 3, 0.2, z + out.z * 3, 0.42, 3.4, 'always');
          break;
        }
        let h = hash(c, 72);
        for (const [bed, share, gain, reach, clock] of DISTRICT_BEDS[roomStyle(room)]!) {
          h -= share;
          if (h >= 0) continue;
          add(`${bed}:${c}`, bed, x + out.x * 2.8, DECK_Y + 1.4 + hash(c, 73) * 2, z + out.z * 2.8, gain, reach, clock, false, 0.94 + hash(c, 74) * 0.12);
          break;
        }
        break;
      }
    }
    return out;
  }

  /** Every floor plays a higher note, in the scale of its district. Strokes fall into the beat. */
  onEdits(edits: readonly Edit[]): void {
    const { audio, camera } = this.engine;
    const now = audio.now;
    if (now - this.lastNote > 0.9) this.stroke = 0;
    const ladders = new Map<StyleId, number[]>();
    const point = new Vector3();
    const batch = edits.length > 24 ? edits.filter((_, i) => i % Math.ceil(edits.length / 24) === 0) : edits;
    for (const e of batch) {
      const grown = e.to !== 0;
      const style = roomStyle(e.to || e.from);
      const v = VOICES[style]!;
      const { centers } = this.town.grid;
      point.set(centers[e.cell * 2]!, levelBase(Math.max(1, e.level)), centers[e.cell * 2 + 1]!);
      const distance = point.distanceTo(camera.position);
      point.project(camera);
      const pan = Math.max(-1, Math.min(1, point.x)) * 0.65;
      const near = 0.62 + 0.38 * Math.exp(-distance / 90);

      // The first answer is immediate; followers take the next free sixteenth, or thirty-second when they pile up.
      let at = now;
      if (now - this.lastNote < 0.14) at = audio.slot(Math.max(now, this.lastNote + 0.05), this.lastNote - now > 0.3 ? 8 : 4);
      const sounding = at - now < MAX_QUEUE;
      if (sounding) this.lastNote = at;
      this.haste++;
      const thin = 1 / (1 + Math.max(0, this.haste - 1) * 0.35);

      if (e.level === 0) {
        audio.play(grown ? 'platform' : 'splash', 'foley', { gain: (grown ? 0.62 : 0.3) * near * thin, at, pan, tone: grown ? undefined : 2600 });
        if (grown && sounding) audio.note(v.tone, audio.scale([0, 7])[0]! + (this.stroke % 3 === 2 ? 7 : 0), { at: at + 0.02, gain: 0.5 * near, hold: 1.6, pan, strip: 'notes' });
        this.stroke++;
        continue;
      }

      let scale = ladders.get(style);
      if (!scale) ladders.set(style, (scale = audio.scale(v.steps)));
      if (e.level !== this.strokeLevel) this.stroke = 0;
      this.strokeLevel = e.level;
      const step = e.level <= 10 ? e.level - 1 : 9 + (e.level - 10) * 0.7;
      const midi = scale[Math.min(scale.length - 1, Math.round(step) + STROKE[this.stroke % STROKE.length]!)]!;
      this.stroke++;
      const repaint = grown && e.from !== 0;
      if (grown) {
        if (sounding) audio.note(v.tone, midi, { at, gain: v.gain * near * (repaint ? 0.5 : 1) * (0.9 + Math.random() * 0.1) * thin ** 0.3, hold: v.hold, pan, strip: 'notes' });
        if (!repaint) audio.play(v.pop, 'foley', { gain: 0.42 * near * thin, at, pan });
      } else {
        // The same note, muffled and sinking.
        if (sounding) audio.note(v.tone, midi, { at, gain: 0.6 * near, hold: 0.16, release: 0.5, pan, strip: 'notes', tone: 620, glide: -5 });
        audio.play('crumble', 'foley', { gain: 0.3 * near * thin, at, pan });
      }
    }
  }

  /** A relay for every floor of a house whose tubes come on, `beat` seconds apart. */
  strike(floors: number, beat: number): void {
    const { audio } = this.engine;
    for (let i = 0; i < Math.min(floors, 8); i++) audio.play('popSpire', 'foley', { gain: 0.2, at: audio.now + 0.5 + i * beat, rate: 1.5 + 0.08 * i });
  }

  cue(cue: Cue): void {
    const { audio } = this.engine;
    switch (cue) {
      case 'step':
        this.footstep();
        return;
      case 'jump':
        audio.play('jump', 'foley', { gain: 0.16 });
        return;
      case 'land':
        audio.play('landing', 'foley', { gain: 0.42 });
        this.footstep();
        return;
      case 'splash':
        audio.play('splash', 'foley', { gain: 0.6 });
        return;
      default:
        audio.stinger(cue satisfies Stinger);
    }
  }

  /** The surface decides the sound; standing water adds its own. */
  private footstep(): void {
    const { audio, camera } = this.engine;
    const { x, y, z } = camera.position;
    const cell = this.cellAt(x, z);
    const level = this.floorAt(cell, y);
    const room = level < 0 ? 0 : this.town.get(cell, level);
    let floor: TakeId = room ? VOICES[roomStyle(room)]!.floor : 'wood';
    // Roofs of glasshouses are glass, not lawn.
    if (floor === 'grass' && level > 0) floor = 'wood';
    for (const f of this.formations) {
      if (f.level !== level || !f.cells.includes(cell)) continue;
      if (f.kind === 'courtyard' || f.kind === 'commons' || f.kind === 'stair') floor = 'grass';
      else if (f.kind === 'pier' || f.kind === 'arch' || f.kind === 'terrace') floor = 'wood';
      else if (f.kind === 'skybridge' || f.kind === 'skyport') floor = 'metalStep';
    }
    this.stroke++;
    const pan = this.stroke % 2 ? 0.1 : -0.1;
    const gain = 0.2 + Math.random() * 0.07;
    audio.play(floor, 'foley', { gain, pan });
    const wet = G.wet.value as number;
    if (!this.cover && floor !== 'grass' && hash(Math.round(x / 1.7), Math.round(z / 1.7), 5) < wet * 0.55) audio.play('puddle', 'foley', { gain: gain * (0.5 + 0.7 * wet), pan });
  }

  private cellAt(x: number, z: number): number {
    const i = Math.floor(x / RASTER + SPAN / 2);
    const j = Math.floor(z / RASTER + SPAN / 2);
    return i < 0 || j < 0 || i >= SPAN || j >= SPAN ? -1 : this.raster[j * SPAN + i]!;
  }

  private levelAt(y: number): number {
    return y < DECK_Y ? 0 : Math.floor((y - DECK_Y) / FLOOR_H) + 1;
  }

  private solid(x: number, y: number, z: number): boolean {
    const c = this.cellAt(x, z);
    if (c < 0 || y < -1) return false;
    const l = this.levelAt(y);
    return l <= this.tops[c]! && this.town.has(c, l);
  }

  /** Floor under a standing listener, -1 over water. */
  private floorAt(cell: number, y: number): number {
    if (cell < 0) return -1;
    let l = this.levelAt(y) - 1;
    while (l >= 0 && !this.town.has(cell, l)) l--;
    return l;
  }

  /** Share of a straight line to the ear that runs through buildings: 6 m of it is a wall. */
  private blocked(x: number, y: number, z: number): number {
    const { ear } = this;
    const dx = x - ear.x;
    const dy = y - ear.y;
    const dz = z - ear.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 3 || d > 150) return 0;
    let inside = 0;
    // Skip the last stretch: the source hangs on a wall itself.
    for (let s = 1; s < d - 2; s += 1.5) if (this.solid(ear.x + (dx * s) / d, ear.y + (dy * s) / d, ear.z + (dz * s) / d)) inside += 1.5;
    return Math.min(1, inside / 6);
  }

  /** `flyers` are the vehicles in the air, wherever they are; `stalls` the places where food is sold. */
  update(dt: number, flyers: Iterable<Flyer>, folk: Folk, stalls: readonly { x: number; y: number; z: number }[]): void {
    const { audio, camera, env } = this.engine;
    const street = G.street.value as number;
    const focus = G.focus.value as Vector3;
    const { x, y, z } = camera.position;
    camera.getWorldDirection(this.look);
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);

    // From above, the ear hovers between the camera and what it looks at, so zooming in is walking up to it.
    const away = Math.hypot(x - focus.x, y - focus.y, z - focus.z) || 1;
    const lean = street + (1 - street) * Math.min(1, (8 + away * 0.24) / away);
    Object.assign(this.ear, { x: focus.x + (x - focus.x) * lean, y: focus.y + (y - focus.y) * lean, z: focus.z + (z - focus.z) * lean });
    const { ear, look, up } = this;
    audio.setListener(ear.x, ear.y, ear.z, look.x, look.y, look.z, up.x, up.y, up.z);

    this.haste *= Math.exp(-dt * 2.5);
    this.castRay();
    for (const f of flyers) {
      const s = this.flying.get(f.key);
      if (s) Object.assign(s, { x: f.x, y: f.y, z: f.z });
    }
    this.surveyIn -= dt;
    if (this.surveyIn <= 0) {
      this.surveyIn = 0.4;
      if (this.stale) this.takeStock();
      this.stale = false;
      this.survey(street, focus, away);
      this.follow(flyers);
      this.voices.survey(folk, this.ear, G.rain.value);
      audio.conditions.crowd = this.voices.loudness;
    }
    const c = audio.conditions;
    const w = G.wind.value as { x: number; y: number };
    c.rain = G.rain.value;
    c.wet = G.wet.value;
    c.wind = Math.hypot(w.x, w.y);
    c.height = y;
    c.close = street + (1 - street) * 0.6 * (1 - smooth(16, 100, away));
    c.cover += (this.cover * street - c.cover) * (1 - Math.exp(-dt * 6));
    audio.surroundings.hour = env.hour;
    audio.surroundings.night = G.night.value;

    this.happen(dt);
    this.voices.happen(dt, stalls, ear, this.voices.loudness * (1 - 0.4 * c.rain));
    audio.update(dt);
  }

  /** One of eight rays a frame, slightly upwards so that only real walls count. */
  private castRay(): void {
    const { ear } = this;
    const i = (this.ray = (this.ray + 1) % RAYS);
    const a = (i / RAYS) * Math.PI * 2;
    const dx = Math.cos(a) * 0.95;
    const dz = Math.sin(a) * 0.95;
    let d = 1.5;
    while (d < FAR && !this.solid(ear.x + dx * d, ear.y + d * 0.3, ear.z + dz * d)) d += 1.5;
    this.rays[i] = Math.min(FAR, d);
  }

  /** Slow facts: which districts are near, how enclosed this place is, who is awake. */
  private survey(street: number, focus: { x: number; z: number }, away: number): void {
    const { audio } = this.engine;
    const { town, census, tops, ear } = this;
    const { grid } = town;
    const cx = street > 0.5 ? ear.x : focus.x;
    const cz = street > 0.5 ? ear.z : focus.z;
    const radius = street > 0.5 ? 26 : 18 + away * 0.42;
    const mix = new Array<number>(STYLE_COUNT).fill(0);
    let total = 0;
    let water = 0;
    let ground = 0;
    for (let c = 0; c < grid.cellCount; c++) {
      const d2 = ((grid.centers[c * 2]! - cx) ** 2 + (grid.centers[c * 2 + 1]! - cz) ** 2) / (radius * radius);
      if (d2 > 5) continue;
      const w = Math.exp(-d2);
      ground += w;
      if (tops[c]! < 0) water += w;
      for (let s = 0; s < STYLE_COUNT; s++) {
        const n = census[c * STYLE_COUNT + s]!;
        if (!n) continue;
        mix[s]! += Math.sqrt(n) * w;
        total += Math.sqrt(n) * w;
      }
    }
    const s = audio.surroundings;
    s.mix = total > 0.2 ? mix.map((m) => m / total) : mix.map(() => 0);
    s.size = clamp01(Math.log10(1 + this.rooms) / 3);
    s.tier = this.tier;
    // Beyond the last cell there is only sea.
    const sea = clamp01((water + Math.max(0, (radius * radius * Math.PI) / 36 - ground)) / Math.max(1, (radius * radius * Math.PI) / 36));
    const c = audio.conditions;
    c.sea = 0.2 + 0.8 * sea;
    c.city = clamp01(total / 60) * (0.5 + 0.5 * s.size);

    const cell = this.cellAt(ear.x, ear.z);
    const level = this.levelAt(ear.y);
    this.cover = 0;
    if (cell >= 0) for (let l = level + 1; l <= Math.min(level + 3, tops[cell]!); l++) if (town.has(cell, l)) this.cover = 1;
    audio.setRooms(this.roomMix(street));

    const hour = s.hour;
    const rain = c.rain;
    const busy = (0.25 + 0.75 * Math.max(Math.exp(-(((hour - 20.5) / 3.2) ** 2)), 0.7 * Math.exp(-(((hour - 12.5) / 2) ** 2)))) * (1 - 0.35 * rain);
    const awake: Record<Clock, number> = { always: 1, night: s.night * (1 - 0.55 * rain), day: 1 - s.night, busy };
    const tune = audio.keyRate;
    for (const e of this.sources) {
      e.gain = e.base * (e.bed === 'neon' ? s.night : awake[e.clock]);
      if (e.tuned) e.rate = e.pitch * tune;
    }
  }

  private roomMix(street: number): RoomMix {
    const walls = this.rays.reduce((a, d) => a + (d < 26 ? 1 : 0), 0) / RAYS;
    let facing = 0;
    for (let i = 0; i < RAYS / 2; i++) if (this.rays[i]! < 16 && this.rays[i + RAYS / 2]! < 16) facing++;
    const passage = this.cover * street * 0.9;
    const canyon = clamp01(facing / 2) * (1 - walls * 0.4);
    const courtyard = smooth(0.6, 1, walls);
    const all = { passage: passage * 1.5, canyon, courtyard, sea: Math.max(0.12, 1 - walls) };
    // Two reverbs at a time are enough to tell places apart.
    const [first, second] = Object.values(all).sort((a, b) => b - a) as [number, number];
    const share = (w: number) => (w < second ? 0 : w / (first + second));
    return { passage: share(all.passage), canyon: share(all.canyon), courtyard: share(all.courtyard), sea: share(all.sea) };
  }

  /** Things that happen now and then, each at its own place. */
  private happen(dt: number): void {
    const { audio } = this.engine;
    const { timers } = this;
    const s = audio.surroundings;
    const c = audio.conditions;
    const of = (kind: FormationKind) => this.formations.filter((f) => f.kind === kind);
    const due = (id: keyof typeof timers, every: number): boolean => {
      timers[id] -= dt;
      if (timers[id] > 0) return false;
      timers[id] = every * (0.5 + Math.random());
      return true;
    };
    if (due('clank', 4.5)) {
      const forge = this.somewhere(3);
      if (forge) audio.playAt('clank', forge.x, DECK_Y + 3 + Math.random() * 6, forge.z, 0.42, 9);
    }
    if (due('bird', 3.2) && s.night < 0.5 && c.rain < 0.5) {
      const tree = this.somewhere(4);
      const garden = [...of('courtyard'), ...of('commons'), ...of('stair')];
      const at = garden.length && Math.random() < 0.6 ? pickOne(garden) : tree;
      if (at) audio.playAt('bird', at.x + Math.random() * 6 - 3, DECK_Y + 4 + Math.random() * 5, at.z + Math.random() * 6 - 3, 0.4 * (1 - s.night), 8);
    }
    if (due('creak', 5)) {
      const wood = [...of('pier'), ...of('stilt'), ...of('skybridge')];
      if (wood.length) {
        const f = pickOne(wood);
        audio.playAt('creak', f.x, levelTop(Math.max(0, f.level)), f.z, 0.3, 4);
      }
    }
    if (due('ping', 7)) for (const f of of('relay').slice(0, 2)) audio.playAt('ping', f.x, levelTop(Math.max(0, f.level)) + 4, f.z, 0.34, 24, audio.keyRate * 2 ** (-9 / 12) * (f.x > 0 ? 1.5 : 1));
    if (due('whale', 16)) {
      const orbital = of('orbital')[0];
      if (orbital) {
        const a = Math.random() * Math.PI * 2;
        audio.playAt('whale', orbital.x + Math.cos(a) * orbital.radius, 14, orbital.z + Math.sin(a) * orbital.radius, 0.7, 45);
      }
    }
  }

  /** A random street-level spot of a district, or null. */
  private somewhere(style: StyleId): { x: number; z: number } | null {
    const { centers, cellCount } = this.town.grid;
    const start = Math.floor(Math.random() * cellCount);
    for (let i = 0; i < cellCount; i++) {
      const c = (start + i * 7) % cellCount;
      if (this.census[c * STYLE_COUNT + style]) return { x: centers[c * 2]!, z: centers[c * 2 + 1]! };
    }
    return null;
  }

  /** Keep a voice ready for the vehicles nearest to the ear. */
  private follow(flyers: Iterable<Flyer>): void {
    const { ear, flying } = this;
    const near = [...flyers]
      .map((f) => ({ f, d: Math.hypot(f.x - ear.x, f.y - ear.y, f.z - ear.z) }))
      .filter((c) => c.d < FLYER_RANGE)
      .sort((a, b) => a.d - b.d)
      .slice(0, FLYERS)
      .map((c) => c.f);
    const keep = new Set(near.map((f) => f.key));
    let changed = false;
    for (const key of flying.keys()) if (!keep.has(key)) changed = flying.delete(key);
    for (const { key, x, y, z } of near) {
      if (flying.has(key)) continue;
      const pitch = 0.78 + hash(key, 76) * 0.5;
      flying.set(key, { id: `flyer:${key}`, bed: 'flyer', x, y, z, base: 0.3, gain: 0.3, reach: 11, clock: 'always', tuned: false, moving: true, pitch, rate: pitch });
      changed = true;
    }
    if (changed) this.publish();
  }
}
