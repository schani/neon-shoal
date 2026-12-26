import { Bank, type Take } from './bank';
import type { BedId } from './bake/beds';
import { RATE } from './bake/dsp';
import type { TakeId } from './bake/foley';
import type { ToneId } from './bake/tones';
import { Beds } from './beds';
import { Mixer, type StripId, type Volumes } from './mixer';
import type { Surroundings } from './music/composer';
import { type Harmony, ladder } from './music/harmony';
import { Score } from './music/score';
import { type Conditions, Outdoors } from './outdoors';
import { Player } from './player';
import { type Emitter as SoundEmitter, type Occlusion, Space } from './space';
import { type Stinger, Stingers } from './stingers';

export type { BedId, SoundEmitter, Stinger, TakeId, ToneId };
export type RoomMix = Parameters<Mixer['setRooms']>[0];

/** Everything that exists only while a context is open. */
interface Rig {
  ctx: AudioContext;
  mixer: Mixer;
  player: Player;
  beds: Beds;
  space: Space;
  score: Score;
  stingers: Stingers;
  outdoors: Outdoors;
}

/** Low-level sound: context, mix, instruments and 3D placement. No assets, everything is synthesised. */
export class AudioEngine {
  /** What the music plays to. Written by the scene. */
  readonly surroundings: Surroundings = { mix: [0, 0, 0, 0, 0, 0], size: 0, tier: 0, hour: 21, night: 1 };
  /** What the weather sounds like from here. Written by the scene. */
  readonly conditions: Conditions = { rain: 0, wet: 0, wind: 1.5, height: 10, cover: 0, close: 0, sea: 1, city: 0, crowd: 0 };
  occlusion: Occlusion | null = null;
  readonly bank = new Bank();
  private rig: Rig | null = null;
  private waiting: Rig | null = null;
  private volumes: Volumes = { master: 0.8, music: 0.6, effects: 0.8, ambience: 0.7 };
  private emitters: readonly SoundEmitter[] = [];

  /** Opening the sound device holds the page for a fifth of a second: do it while the loading screen shows. Silent until `start`. */
  async prepare(): Promise<void> {
    this.waiting ??= this.build();
  }

  /** Must run inside a user gesture. */
  async start(): Promise<void> {
    if (!this.rig) {
      const { ctx, mixer, space } = (this.rig = this.waiting ?? this.build());
      mixer.setVolumes(this.volumes);
      space.setEmitters(this.emitters);
      const sync = () => void (document.hidden ? ctx.suspend() : ctx.resume());
      document.addEventListener('visibilitychange', sync);
      // Phones interrupt the context for calls; the next touch brings it back.
      document.addEventListener('pointerdown', () => ctx.state !== 'running' && sync());
    }
    await this.rig.ctx.resume();
  }

  private build(): Rig {
    const ctx = new AudioContext({ latencyHint: 0.025, sampleRate: RATE });
    // Some browsers let a page they know well sound without a gesture.
    void ctx.suspend();
    const mixer = new Mixer(ctx, this.bank);
    const player = new Player(ctx);
    const beds = new Beds(ctx, this.bank, mixer);
    const space = new Space(ctx, this.bank, mixer);
    const score = new Score(ctx, this.bank, mixer, player);
    return { ctx, mixer, player, beds, space, score, stingers: new Stingers(ctx, this.bank, mixer, player, score), outdoors: new Outdoors(ctx, this.bank, mixer, player, beds) };
  }

  setVolumes(v: Volumes): void {
    this.volumes = v;
    this.rig?.mixer.setVolumes(v);
  }

  /** World-space ear, looking along f with u up. */
  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number, ux = 0, uy = 1, uz = 0): void {
    this.rig?.space.setListener(x, y, z, fx, fy, fz, ux, uy, uz);
  }

  /** Continuous sources. Objects stay owned by the caller, who may move them. */
  setEmitters(list: readonly SoundEmitter[]): void {
    this.emitters = list;
    this.rig?.space.setEmitters(list);
  }

  setRooms(mix: RoomMix): void {
    this.rig?.mixer.setRooms(mix);
  }

  /** Current key and chord, for anything that wants to be in tune. */
  get harmony(): Harmony {
    return this.rig?.score.current?.harmony ?? { key: 2, chord: { root: 0, tones: [0, 3, 7] } };
  }

  /** Ascending pitches that fit the music right now, starting near C3. */
  scale(steps: readonly number[]): number[] {
    return ladder(this.harmony.key, steps, 48, 100);
  }

  /** Playback speed that brings a bed in key from C to the current tonic. */
  get keyRate(): number {
    const { key } = this.harmony;
    return 2 ** ((key > 6 ? key - 12 : key) / 12);
  }

  get now(): number {
    return this.rig?.ctx.currentTime ?? 0;
  }

  /** Next sixteenth, at or after a time. */
  slot(from: number, division = 4): number {
    return this.rig?.score.slot(from, division) ?? from;
  }

  /** A note on top of the music, which leans back a little to let it through. */
  note(id: ToneId, midi: number, o: Parameters<Score['tone']>[2]): void {
    this.rig?.score.tone(id, midi, o);
    this.rig?.mixer.duck('music', 0.2, 0.4);
  }

  /** A recorded take without a place in the world. */
  play(id: TakeId | 'ping' | 'jump', strip: StripId, o: { gain: number; at?: number; pan?: number; tone?: number; rate?: number; glide?: number }): void {
    if (!this.rig) return;
    const take = this.find(id, o.rate);
    this.rig.player.play(take, { ...o, to: this.rig.mixer.in[strip] });
  }

  /** A recorded take at a point in the world. `reach` is how far it carries at full loudness. */
  playAt(id: TakeId | 'ping' | 'jump', x: number, y: number, z: number, gain: number, reach: number, rate = 1): void {
    this.rig?.space.playAt(this.find(id, rate), x, y, z, gain, reach);
  }

  private find(id: TakeId | 'ping' | 'jump', rate = 1): Take | null {
    if (id === 'ping' || id === 'jump') return this.bank.one(id, rate);
    const take = this.bank.take(id);
    return take && { ...take, rate: take.rate * rate };
  }

  stinger(id: Stinger): void {
    this.rig?.stingers.play(id);
  }

  /** Call at the moment of the flash. Strength 0..1, distance in metres. */
  thunder(distance: number, strength: number, pan: number): void {
    this.rig?.outdoors.thunder(distance, strength, pan);
  }

  update(dt: number): void {
    const { rig } = this;
    if (rig?.ctx.state !== 'running') return;
    rig.space.occlusion = this.occlusion;
    rig.score.update(this.surroundings);
    rig.outdoors.update(dt, this.conditions);
    rig.beds.set('crackle', this.rig!.score.current ? rig.score.current!.dust * 0.8 : 0, 7000);
    rig.beds.update(dt);
    rig.space.update(dt);
    // Brighter by day and near the street, softer from far away and in the rain.
    const { night, hour } = this.surroundings;
    const { close, rain } = this.conditions;
    rig.mixer.setAir(2.5 * (1 - night) + 0.5 - 2 * rain - (hour > 1 && hour < 5 ? 1.5 : 0) - 1.5 * close);
    rig.mixer.update();
  }
}
