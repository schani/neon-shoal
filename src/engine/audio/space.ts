import type { Bank, Take } from './bank';
import type { BedId } from './bake/beds';
import type { Mixer } from './mixer';

const VOICES = 24;
/** Of these, how many continuous emitters may hold; the rest are for one-shots. */
const LOOPS = 14;
const SOUND_SPEED = 343;

/** A continuous source in the world. The owner may move it or change its gain at any time. */
export interface Emitter {
  /** Stable across rebuilds, so a running sound is not restarted. */
  id: string;
  bed: BedId;
  x: number;
  y: number;
  z: number;
  /** Loudness at `reach`. */
  gain: number;
  /** Metres at which it starts to fall off. */
  reach: number;
  /** Playback speed; for beds in key this is the transposition. */
  rate?: number;
  /** Shifts pitch with its speed. */
  moving?: boolean;
}

/** 0 clear → 1 fully blocked, between the ear and a point. */
export type Occlusion = (x: number, y: number, z: number) => number;

interface Voice {
  input: GainNode;
  filter: BiquadFilterNode;
  panner: PannerNode;
  zone: GainNode;
  emitter: Emitter | null;
  source: AudioBufferSourceNode | null;
  fade: GainNode | null;
  /** Context time until which a one-shot or a fading tail holds it. */
  busyUntil: number;
  gain: number;
  reach: number;
  x: number;
  y: number;
  z: number;
  blocked: number;
  /** Position last frame, for Doppler. */
  px: number;
  py: number;
  pz: number;
}

/** Places sounds around the listener's head: a fixed pool of HRTF panners shared by whatever matters most. */
export class Space {
  occlusion: Occlusion | null = null;
  private readonly voices: Voice[];
  private emitters: readonly Emitter[] = [];
  private readonly ear = { x: 0, y: 20, z: 0 };
  private rankIn = 0;
  private probe = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bank: Bank,
    private readonly mixer: Mixer,
  ) {
    this.voices = Array.from({ length: VOICES }, () => {
      const input = new GainNode(ctx, { gain: 0 });
      const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 18_000, Q: 0.3 });
      // Distance is handled here, together with air and walls, so the panner only does direction.
      const panner = new PannerNode(ctx, { panningModel: 'HRTF', rolloffFactor: 0 });
      const zone = new GainNode(ctx, { gain: 0.2 });
      input.connect(filter).connect(panner).connect(mixer.in.spots);
      filter.connect(zone).connect(mixer.zoneSend);
      return { input, filter, panner, zone, emitter: null, source: null, fade: null, busyUntil: 0, gain: 0, reach: 1, x: 0, y: 0, z: 0, blocked: 0, px: 0, py: 0, pz: 0 };
    });
  }

  setEmitters(list: readonly Emitter[]): void {
    this.emitters = list;
    this.rankIn = 0;
  }

  setListener(x: number, y: number, z: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    Object.assign(this.ear, { x, y, z });
    const l = this.ctx.listener;
    if (!l.positionX) {
      l.setPosition(x, y, z);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
      return;
    }
    const { mixer } = this;
    mixer.glide(l.positionX, x, 0.03);
    mixer.glide(l.positionY, y, 0.03);
    mixer.glide(l.positionZ, z, 0.03);
    mixer.glide(l.forwardX, fx, 0.03);
    mixer.glide(l.forwardY, fy, 0.03);
    mixer.glide(l.forwardZ, fz, 0.03);
    mixer.glide(l.upX, ux, 0.03);
    mixer.glide(l.upY, uy, 0.03);
    mixer.glide(l.upZ, uz, 0.03);
  }

  private distance(x: number, y: number, z: number): number {
    return Math.hypot(x - this.ear.x, y - this.ear.y, z - this.ear.z);
  }

  /** One-shot at a point. Dropped when too faint or when every voice is taken by something nearer. */
  playAt(take: Take | null, x: number, y: number, z: number, gain: number, reach: number): void {
    if (!take) return;
    const loud = (gain * reach) / Math.max(reach, this.distance(x, y, z));
    if (loud < 0.004) return;
    const now = this.ctx.currentTime;
    const v = this.voices.find((v) => !v.emitter && v.busyUntil <= now);
    if (!v) return;
    this.place(v, x, y, z, gain, reach);
    const src = new AudioBufferSourceNode(this.ctx, { buffer: take.buffer, playbackRate: take.rate });
    src.connect(v.input);
    src.onended = () => src.disconnect();
    src.start();
    v.busyUntil = now + take.buffer.duration / take.rate + 0.05;
  }

  private place(v: Voice, x: number, y: number, z: number, gain: number, reach: number): void {
    Object.assign(v, { x, y, z, px: x, py: y, pz: z, gain, reach });
    v.blocked = this.occlusion?.(x, y, z) ?? 0;
    // Jump to the new place: the voice is silent at this moment.
    const now = this.ctx.currentTime;
    for (const [p, value] of [[v.panner.positionX, x], [v.panner.positionY, y], [v.panner.positionZ, z]] as const) {
      this.mixer.forget(p);
      p.cancelScheduledValues(now);
      p.setValueAtTime(value, now);
    }
    this.apply(v, 0.001);
  }

  /** Distance, air and walls become gain and cutoff; what is far or hidden arrives as reverb instead. */
  private apply(v: Voice, seconds: number): void {
    const d = this.distance(v.x, v.y, v.z);
    const near = v.reach / Math.max(v.reach, d);
    const wall = 1 - 0.62 * v.blocked;
    const cutoff = 18_000 * Math.exp(-d / 95) * (1 - v.blocked * 0.94) + 260;
    this.mixer.glide(v.input.gain, v.gain * near ** 1.25 * wall, seconds);
    this.mixer.glide(v.filter.frequency, cutoff, seconds);
    this.mixer.glide(v.zone.gain, 0.1 + 0.5 * Math.min(1, d / 60) + 0.2 * v.blocked, seconds);
  }

  private begin(v: Voice, e: Emitter): void {
    const buffer = this.bank.get(e.bed);
    if (!buffer) return;
    this.place(v, e.x, e.y, e.z, e.gain, e.reach);
    const now = this.ctx.currentTime;
    v.emitter = e;
    v.fade = new GainNode(this.ctx, { gain: 0 });
    v.fade.gain.setValueAtTime(0, now);
    v.fade.gain.linearRampToValueAtTime(1, now + 0.5);
    v.source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true, playbackRate: e.rate ?? 1 });
    v.source.connect(v.fade).connect(v.input);
    v.source.start(now, Math.random() * buffer.duration);
  }

  private end(v: Voice): void {
    const { source, fade } = v;
    const now = this.ctx.currentTime;
    if (source && fade) {
      fade.gain.cancelScheduledValues(now);
      fade.gain.setTargetAtTime(0, now, 0.09);
      source.stop(now + 0.5);
      source.onended = () => {
        source.disconnect();
        fade.disconnect();
      };
    }
    v.emitter = v.source = v.fade = null;
    v.busyUntil = now + 0.55;
  }

  /** Decide which emitters are worth a voice. Holders get a bonus so two equals do not swap back and forth. */
  private rank(): void {
    const byId = new Map(this.emitters.map((e) => [e.id, e]));
    for (const v of this.voices) {
      if (!v.emitter) continue;
      const e = byId.get(v.emitter.id);
      if (e) v.emitter = e;
      else this.end(v);
    }
    const held = new Set(this.voices.map((v) => v.emitter));
    const scored = this.emitters
      .map((e) => ({ e, s: e.gain * (e.reach / Math.max(e.reach, this.distance(e.x, e.y, e.z))) ** 1.25 * (held.has(e) ? 1.35 : 1) }))
      .filter((c) => c.s > 0.008)
      .sort((a, b) => b.s - a.s)
      .slice(0, LOOPS);
    const keep = new Set(scored.map((c) => c.e));
    for (const v of this.voices) if (v.emitter && !keep.has(v.emitter)) this.end(v);
    const now = this.ctx.currentTime;
    for (const { e } of scored) {
      if (held.has(e)) continue;
      const v = this.voices.find((v) => !v.emitter && v.busyUntil <= now);
      if (!v) break;
      this.begin(v, e);
    }
  }

  update(dt: number): void {
    this.rankIn -= dt;
    if (this.rankIn <= 0) {
      this.rankIn = 0.2;
      this.rank();
    }
    const now = this.ctx.currentTime;
    // Two wall checks a frame, round the pool.
    for (let i = 0; i < 2; i++) {
      const v = this.voices[(this.probe = (this.probe + 1) % VOICES)]!;
      if (v.emitter || v.busyUntil > now) v.blocked = this.occlusion?.(v.x, v.y, v.z) ?? 0;
    }
    for (const v of this.voices) {
      const e = v.emitter;
      if (!e) {
        if (v.busyUntil > now) this.apply(v, 0.08);
        continue;
      }
      v.gain = e.gain;
      if (e.x !== v.x || e.y !== v.y || e.z !== v.z) {
        Object.assign(v, { x: e.x, y: e.y, z: e.z });
        this.mixer.glide(v.panner.positionX, e.x, 0.03);
        this.mixer.glide(v.panner.positionY, e.y, 0.03);
        this.mixer.glide(v.panner.positionZ, e.z, 0.03);
      }
      if (e.moving && v.source && dt > 0) {
        const d = this.distance(e.x, e.y, e.z);
        const before = this.distance(v.px, v.py, v.pz);
        const speed = Math.max(-90, Math.min(90, (d - before) / dt));
        this.mixer.glide(v.source.playbackRate, (e.rate ?? 1) * (SOUND_SPEED / (SOUND_SPEED + speed)), 0.08);
        Object.assign(v, { px: e.x, py: e.y, pz: e.z });
      } else if (v.source) this.mixer.glide(v.source.playbackRate, e.rate ?? 1, 0.4);
      this.apply(v, 0.08);
    }
  }

  /** Voices in use, for tests. */
  get active(): number {
    const now = this.ctx.currentTime;
    return this.voices.filter((v) => v.emitter || v.busyUntil > now).length;
  }
}
