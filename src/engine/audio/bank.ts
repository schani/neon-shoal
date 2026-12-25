import type { Clip } from './bake/dsp';
import { TAKES, type TakeId } from './bake/foley';
import { TONES, type ToneId } from './bake/tones';

const WORKERS = 2;

/** A buffer and the speed that puts it in tune. */
export interface Take {
  buffer: AudioBuffer;
  rate: number;
  /** Endless: must be given a `hold`. */
  loop?: boolean;
}

/** All sounds, baked in workers while the title screen shows. Anything not baked yet stays silent. */
export class Bank {
  readonly ready: Promise<unknown>;
  private readonly buffers = new Map<string, AudioBuffer>();
  private readonly waiting = new Map<string, (b: AudioBuffer) => void>();
  private readonly loops = new WeakSet<AudioBuffer>();
  private readonly turn = new Map<string, number>();

  constructor() {
    this.ready = Promise.all(Array.from({ length: WORKERS }, (_, part) => this.bake(part)));
  }

  private bake(part: number): Promise<void> {
    return new Promise((resolve) => {
      const w = new Worker(new URL('./bake/bake.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<(Clip & { id: string }) | null>) => {
        if (!data) return resolve();
        const b = new AudioBuffer({ length: data.channels[0]!.length, numberOfChannels: data.channels.length, sampleRate: data.rate });
        data.channels.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
        this.buffers.set(data.id, b);
        if (data.loop) this.loops.add(b);
        this.waiting.get(data.id)?.(b);
        this.waiting.delete(data.id);
      };
      w.postMessage({ part, parts: WORKERS });
    });
  }

  get(id: string): AudioBuffer | undefined {
    return this.buffers.get(id);
  }

  /** Call back once the sound exists. */
  when(id: string, fn: (b: AudioBuffer) => void): void {
    const b = this.buffers.get(id);
    if (b) fn(b);
    else this.waiting.set(id, fn);
  }

  /** The recording nearest in pitch, sped up or slowed down to fit. */
  tone(id: ToneId, midi: number): Take | null {
    let root = 0;
    for (const r of TONES[id].roots) if (Math.abs(r - midi) < Math.abs(root - midi)) root = r;
    const buffer = this.buffers.get(`${id}@${root}`);
    return buffer ? { buffer, rate: 2 ** ((midi - root) / 12), loop: this.loops.has(buffer) } : null;
  }

  /** A sound with a single recording. */
  one(id: 'ping' | 'shutter' | 'felt' | 'open' | 'close' | 'jump', rate = 1): Take | null {
    const buffer = this.buffers.get(id);
    return buffer ? { buffer, rate } : null;
  }

  /** One of the recorded takes, never the same twice in a row, slightly off speed. */
  take(id: TakeId): Take | null {
    const n = TAKES[id];
    const i = ((this.turn.get(id) ?? 0) + 1 + Math.floor(Math.random() * (n - 1))) % n;
    this.turn.set(id, i);
    const buffer = this.buffers.get(id + i);
    return buffer ? { buffer, rate: 0.94 + Math.random() * 0.12 } : null;
  }
}
