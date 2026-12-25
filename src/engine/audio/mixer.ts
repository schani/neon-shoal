import type { Bank } from './bank';
import { ROOMS, type RoomId } from './bake/rooms';

export interface Volumes {
  master: number;
  music: number;
  effects: number;
  ambience: number;
}

const BUSES = ['music', 'effects', 'ambience'] as const;
type Bus = (typeof BUSES)[number];
type Insert = 'chorus' | 'tape' | 'dust';

interface Strip {
  bus: Bus;
  gain: number;
  hall: number;
  echo: number;
  zone: number;
  insert?: Insert;
}

const strip = (bus: Bus, gain: number, hall = 0, echo = 0, zone = 0, insert?: Insert): Strip => ({ bus, gain, hall, echo, zone, insert });

/** Channel strips: where each family of sounds enters, what it runs through and how much space it gets. */
const STRIPS = {
  pads: strip('music', 1, 0.42, 0, 0, 'chorus'),
  gated: strip('music', 1, 0.3, 0.05, 0, 'chorus'),
  keys: strip('music', 1, 0.24, 0.13, 0, 'tape'),
  lead: strip('music', 1, 0.42, 0.3),
  perc: strip('music', 1, 0.2, 0.07),
  drums: strip('music', 1, 0.05, 0, 0, 'dust'),
  low: strip('music', 1, 0),
  notes: strip('effects', 1, 0.34, 0.2, 0, 'tape'),
  foley: strip('effects', 1, 0.05, 0, 0.3),
  ui: strip('effects', 1, 0.16, 0.05),
  beds: strip('ambience', 0.72),
  spots: strip('ambience', 0.6),
  far: strip('ambience', 1, 0.55, 0.12),
} satisfies Record<string, Strip>;
export type StripId = keyof typeof STRIPS;

const CEILING = 0.84;
const shape = (fn: (x: number) => number, span = 1): Float32Array<ArrayBuffer> => Float32Array.from({ length: 2049 }, (_, i) => fn((i / 1024 - 1) * span));
const saturate = (drive: number) => shape((x) => Math.tanh(x * drive) / drive);
/** Straight up to 0.55, then bends to a ceiling it never passes. */
const clip = shape((x) => {
  const a = Math.abs(x);
  const knee = 0.55;
  return Math.sign(x) * (a < knee ? a : knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee)));
}, 2);

/** Buses, sends, reverbs and the master chain. */
export class Mixer {
  readonly in: Readonly<Record<StripId, GainNode>>;
  /** Sends into the reverb of wherever the listener stands. */
  readonly zoneSend: Readonly<Record<Bus, GainNode>>;
  readonly output: GainNode;
  private readonly volume: Record<Bus, GainNode>;
  private readonly hallSend: Record<Bus, GainNode>;
  private readonly echoSend: Record<Bus, GainNode>;
  private readonly duckGain: Record<Bus, GainNode>;
  private readonly rooms = {} as Record<Exclude<RoomId, 'hall'>, GainNode>;
  private readonly echoTime: [AudioParam, AudioParam];
  private readonly air: BiquadFilterNode;
  private readonly pump: GainNode;
  private readonly gate: GainNode;
  private readonly ducks: { bus: Bus; depth: number; until: number }[] = [];
  private readonly set = new WeakMap<AudioParam, number>();

  constructor(
    private readonly ctx: BaseAudioContext,
    bank: Bank,
  ) {
    const gain = (v = 1) => new GainNode(ctx, { gain: v });
    const buses = (v: number): Record<Bus, GainNode> => ({ music: gain(v), effects: gain(v), ambience: gain(v) });
    const convolver = (id: RoomId) => {
      const c = new ConvolverNode(ctx, { disableNormalization: true });
      bank.when(`room:${id}`, (b) => (c.buffer = b));
      return c;
    };

    this.output = gain(0);
    const master = this.buildMaster(this.output);
    this.output.connect(ctx.destination);

    this.volume = buses(0);
    this.duckGain = buses(1);
    this.hallSend = buses(0);
    this.echoSend = buses(0);
    this.air = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 2600, gain: 0 });
    this.volume.music.connect(this.air).connect(this.duckGain.music).connect(master);
    this.volume.effects.connect(this.duckGain.effects).connect(master);
    this.volume.ambience.connect(this.duckGain.ambience).connect(master);

    const hall = convolver('hall');
    hall.connect(master);
    const echo = this.buildEcho(ctx);
    this.echoTime = echo.times;
    echo.output.connect(master);
    echo.output.connect(gain(0.35)).connect(hall);
    for (const b of BUSES) {
      this.hallSend[b].connect(hall);
      this.echoSend[b].connect(echo.input);
    }

    this.zoneSend = buses(0);
    const zone = gain();
    for (const b of BUSES) this.zoneSend[b].connect(zone);
    const zoneTrim = gain(0.9);
    zoneTrim.connect(master);
    for (const id of Object.keys(ROOMS) as RoomId[]) {
      if (id === 'hall') continue;
      this.rooms[id] = gain(id === 'sea' ? 1 : 0);
      zone.connect(this.rooms[id]).connect(convolver(id)).connect(zoneTrim);
    }

    this.pump = gain();
    this.gate = gain();
    this.pump.connect(this.volume.music);
    this.gate.connect(this.pump);
    const strips = {} as Record<StripId, GainNode>;
    for (const [id, s] of Object.entries(STRIPS) as [StripId, Strip][]) {
      const input = gain(s.gain);
      const dry = s.insert ? this.buildInsert(s.insert, input) : input;
      dry.connect(id === 'gated' ? this.gate : id === 'pads' || id === 'low' ? this.pump : this.volume[s.bus]);
      const send = (amount: number, to: AudioNode) => amount && (id === 'gated' ? this.gate : dry).connect(gain(amount)).connect(to);
      send(s.hall, this.hallSend[s.bus]);
      send(s.echo, this.echoSend[s.bus]);
      send(s.zone, this.zoneSend[s.bus]);
      strips[id] = input;
    }
    this.in = strips;
  }

  /** Rumble filter → tone → glue → limiter → rounded ceiling. */
  private buildMaster(output: AudioNode): AudioNode {
    const { ctx } = this;
    const input = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 30, Q: 0.6 });
    const mud = new BiquadFilterNode(ctx, { type: 'peaking', frequency: 260, Q: 0.6, gain: -1.5 });
    const silk = new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 6000, gain: 4.5 });
    const glue = new DynamicsCompressorNode(ctx, { threshold: -22, knee: 14, ratio: 1.8, attack: 0.03, release: 0.28 });
    // The browser's compressors add make-up gain; take it back out.
    const trim = new GainNode(ctx, { gain: 0.67 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -5, knee: 2, ratio: 20, attack: 0.002, release: 0.12 });
    const ceiling = new WaveShaperNode(ctx, { curve: clip, oversample: '4x' });
    input.connect(mud).connect(silk).connect(glue).connect(trim).connect(limiter).connect(new GainNode(ctx, { gain: 0.36 })).connect(ceiling).connect(output);
    return input;
  }

  /** Ping-pong delay that darkens and saturates as it repeats. */
  private buildEcho(ctx: BaseAudioContext): { input: AudioNode; output: AudioNode; times: [AudioParam, AudioParam] } {
    const input = new BiquadFilterNode(ctx, { type: 'highpass', frequency: 260 });
    const l = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.6 });
    const r = new DelayNode(ctx, { maxDelayTime: 2, delayTime: 0.6 });
    const dark = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 2300, Q: 0.4 });
    const warm = new WaveShaperNode(ctx, { curve: saturate(1.5) });
    const feedback = new GainNode(ctx, { gain: 0.46 });
    const output = new GainNode(ctx, { gain: 0.8 });
    input.connect(l);
    l.connect(new StereoPannerNode(ctx, { pan: -0.75 })).connect(output);
    l.connect(dark).connect(warm).connect(r);
    r.connect(new StereoPannerNode(ctx, { pan: 0.75 })).connect(output);
    r.connect(feedback).connect(l);
    this.wobble(l.delayTime, 0.23, 0.0011);
    this.wobble(r.delayTime, 0.31, 0.0013);
    return { input, output, times: [l.delayTime, r.delayTime] };
  }

  private wobble(param: AudioParam, hz: number, depth: number): void {
    const osc = new OscillatorNode(this.ctx, { frequency: hz });
    osc.connect(new GainNode(this.ctx, { gain: depth })).connect(param);
    osc.start();
  }

  private buildInsert(kind: Insert, input: AudioNode): AudioNode {
    const { ctx } = this;
    const out = new GainNode(ctx);
    switch (kind) {
      case 'chorus':
        input.connect(new GainNode(ctx, { gain: 0.8 })).connect(out);
        for (const [pan, time, hz] of [[-0.85, 0.013, 0.37], [0.85, 0.017, 0.29]] as const) {
          const d = new DelayNode(ctx, { maxDelayTime: 0.05, delayTime: time });
          this.wobble(d.delayTime, hz, 0.0031);
          input.connect(d).connect(new StereoPannerNode(ctx, { pan })).connect(new GainNode(ctx, { gain: 0.5 })).connect(out);
        }
        break;
      case 'tape': {
        // Slow wow and faster flutter, then soft saturation and a dull top.
        const d = new DelayNode(ctx, { maxDelayTime: 0.05, delayTime: 0.012 });
        this.wobble(d.delayTime, 0.57, 0.0007);
        this.wobble(d.delayTime, 5.9, 0.000035);
        input
          .connect(d)
          .connect(new WaveShaperNode(ctx, { curve: saturate(1.6) }))
          .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 7800, Q: 0.3 }))
          .connect(out);
        break;
      }
      case 'dust':
        input
          .connect(new WaveShaperNode(ctx, { curve: saturate(1.8) }))
          .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 12_000, Q: 0.4 }))
          .connect(out);
        break;
    }
    return out;
  }

  /** Move a parameter smoothly; repeated calls with the same target cost nothing. */
  glide(param: AudioParam, value: number, seconds: number): void {
    const old = this.set.get(param);
    if (old !== undefined && Math.abs(old - value) <= Math.abs(value) * 0.004 + 1e-5) return;
    this.set.set(param, value);
    param.setTargetAtTime(value, this.ctx.currentTime, seconds);
  }

  forget(param: AudioParam): void {
    this.set.delete(param);
  }

  setVolumes(v: Volumes): void {
    // The curves put the default sliders at the intended balance.
    const level: Record<Bus, number> = { music: (v.music / 0.6) ** 1.8, effects: (v.effects / 0.8) ** 1.8, ambience: (v.ambience / 0.7) ** 1.8 };
    for (const b of BUSES) {
      for (const g of [this.volume[b], this.hallSend[b], this.echoSend[b], this.zoneSend[b]]) this.glide(g.gain, level[b], 0.06);
    }
    this.glide(this.output.gain, (v.master / 0.8) ** 1.8, 0.06);
  }

  /** Lower a bus for a while so something else can speak. Depth 0..1. */
  duck(bus: Bus, depth: number, seconds: number): void {
    this.ducks.push({ bus, depth, until: this.ctx.currentTime + seconds });
  }

  /** The kick pushes pads and bass down for an eighth. */
  pumpAt(time: number, depth: number): void {
    this.pump.gain.setTargetAtTime(1 - depth, time, 0.012);
    this.pump.gain.setTargetAtTime(1, time + 0.06, 0.13);
  }

  /** Open or shut the gated pads at a moment. */
  gateAt(time: number, open: number): void {
    this.gate.gain.setTargetAtTime(open, time, open > 0.5 ? 0.006 : 0.035);
  }

  /** Dotted-eighth echoes at the current tempo. */
  setBeat(seconds: number): void {
    for (const p of this.echoTime) this.glide(p, seconds * 0.75, 0.6);
  }

  /** Brightness of the music in dB above 2.6 kHz. */
  setAir(db: number): void {
    this.glide(this.air.gain, db, 0.8);
  }

  setRooms(weights: Readonly<Record<Exclude<RoomId, 'hall'>, number>>): void {
    for (const id of Object.keys(this.rooms) as Exclude<RoomId, 'hall'>[]) this.glide(this.rooms[id].gain, weights[id], 0.35);
  }

  update(): void {
    const now = this.ctx.currentTime;
    for (const b of BUSES) {
      let g = 1;
      for (const d of this.ducks) if (d.bus === b) g = Math.min(g, 1 - d.depth);
      const falling = g < (this.set.get(this.duckGain[b].gain) ?? 1);
      this.glide(this.duckGain[b].gain, g, falling ? 0.05 : 0.6);
    }
    for (let i = this.ducks.length - 1; i >= 0; i--) if (this.ducks[i]!.until < now) this.ducks.splice(i, 1);
  }
}
