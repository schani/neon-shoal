import { afterAll, expect, it, vi } from 'vitest';
import { RECIPES } from '../src/engine/audio/bake/recipes';
import type { Bank } from '../src/engine/audio/bank';
import { Mixer } from '../src/engine/audio/mixer';
import { type Emitter, Space } from '../src/engine/audio/space';
import { createGrid, Town } from '../src/model';
import { Soundscape } from '../src/scene/soundscape';

// Just enough Web Audio to follow a signal and the value of a parameter.
const clock = { currentTime: 0 };
class Param {
  private from = { t: 0, v: 0, tc: 1 };
  private ramp: { t: number; v: number } | null = null;
  constructor(private goal: number) {
    this.from.v = goal;
  }
  get value(): number {
    const { t, v, tc } = this.from;
    if (this.ramp) return v + (this.ramp.v - v) * Math.min(1, (clock.currentTime - t) / (this.ramp.t - t));
    return this.goal + (v - this.goal) * Math.exp(-(clock.currentTime - t) / tc);
  }
  setValueAtTime(v: number, t: number): void {
    this.from = { t, v, tc: 1 };
    this.goal = v;
  }
  linearRampToValueAtTime(v: number, t: number): void {
    this.ramp = { t, v };
  }
  setTargetAtTime(v: number, t: number, tc: number): void {
    this.from = { t, v: this.value, tc };
    this.goal = v;
    this.ramp = null;
  }
  /** A ramp that has not arrived never was. */
  cancelScheduledValues(t: number): void {
    if (this.ramp && this.ramp.t >= t) this.ramp = null;
  }
}
class Part {
  static made: Part[] = [];
  readonly out: unknown[] = [];
  [k: string]: unknown;
  constructor(_: unknown, options: Record<string, unknown> = {}) {
    for (const [k, v] of Object.entries({ gain: 1, frequency: 0, delayTime: 0, playbackRate: 1, pan: 0, positionX: 0, positionY: 0, positionZ: 0, ...options })) this[k] = typeof v === 'number' ? new Param(v) : v;
    Part.made.push(this);
  }
  connect(to: unknown): unknown {
    this.out.push(to);
    return to;
  }
  disconnect(): void {}
  start(): void {}
  stop(): void {}
}
class Gain extends Part {}
class Source extends Part {}
for (const name of ['BiquadFilter', 'Convolver', 'DynamicsCompressor', 'WaveShaper', 'StereoPanner', 'Delay', 'Oscillator', 'Panner']) vi.stubGlobal(`${name}Node`, Part);
vi.stubGlobal('GainNode', Gain);
vi.stubGlobal('AudioBufferSourceNode', Source);
afterAll(() => void vi.unstubAllGlobals());

const destination = new Part(null);
const listener = Object.fromEntries(['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'].map((k) => [k, new Param(0)]));
const ctx = Object.assign(clock, { destination, listener }) as unknown as AudioContext;
const bank = { get: () => ({ duration: 9 }), when: () => {} } as unknown as Bank;

/** Loudest way from a node to the speakers. */
function heard(from: Part, seen: readonly Part[] = []): number {
  if (from === destination) return 1;
  const own = from instanceof Gain ? (from.gain as Param).value : 1;
  return own * Math.max(0, ...from.out.map((o) => (o instanceof Part && !seen.includes(o) ? heard(o, [...seen, from]) : 0)));
}
const wait = (seconds: number) => void (clock.currentTime += seconds);
const market: Emitter = { id: 'm', bed: 'market', x: 30, y: 0, z: 0, gain: 0.85, reach: 10 };

it('goes silent with its slider, reverb included', () => {
  const mixer = new Mixer(ctx, bank);
  const space = new Space(ctx, bank, mixer);
  Part.made = [];
  space.setEmitters([market]);
  space.setListener(0, 0, 0, 0, 0, -1, 0, 1, 0);
  const all = () => [...Object.values(mixer.in), ...Part.made.filter((p) => p instanceof Source)].map((p) => heard(p as unknown as Part));
  mixer.setVolumes({ master: 0.8, music: 0.6, effects: 0.8, ambience: 0.7 });
  space.update(1);
  wait(9);
  space.update(1);
  wait(9);
  expect(all().filter((g) => g > 0.005)).toHaveLength(14);
  mixer.setVolumes({ master: 0.8, music: 0, effects: 0, ambience: 0 });
  wait(9);
  expect(all().filter((g) => g > 1e-6)).toEqual([]);
});

it('fades a loop out from where its fade in had got to', () => {
  const space = new Space(ctx, bank, new Mixer(ctx, bank));
  Part.made = [];
  space.setEmitters([market]);
  space.update(1);
  const fade = Part.made.find((p) => p instanceof Gain)!.gain as Param;
  wait(0.4);
  const before = fade.value;
  expect(before).toBeGreaterThan(0.5);
  space.setEmitters([]);
  space.update(0);
  expect(fade.value).toBeCloseTo(before);
  wait(2);
  expect(fade.value).toBeCloseTo(0);
});

it('starts and ends thunder at zero', () => {
  for (const [id, make] of RECIPES) {
    if (!id.startsWith('thunder')) continue;
    for (const c of make().channels) expect(Math.max(Math.abs(c[0]!), Math.abs(c.at(-1)!)), id).toBe(0);
  }
});

it('keeps the pitch of a vent when others come and go', () => {
  const town = new Town(createGrid());
  let list: readonly Emitter[] = [];
  const audio = { setEmitters: (e: readonly Emitter[]) => (list = e) };
  const city = new Soundscape({ audio, env: {} } as never, town);
  const vent = (x: number) => ({ kind: 'steam', x, y: 3, z: 1, size: 1 }) as never;
  const rates = (...xs: number[]) => {
    city.rebuild([], xs.map(vent));
    (city as unknown as { takeStock(): void }).takeStock();
    return new Map(list.filter((e) => e.id.startsWith('vent')).map((e) => [e.id, e.rate]));
  };
  const before = rates(1, 2, 3);
  const after = rates(5, 3, 1);
  expect(new Set(before.values()).size).toBe(3);
  expect([...before].filter(([id, rate]) => after.get(id) === rate)).toHaveLength(2);
});
