import type { Rng } from '../../../model';

/** Building blocks for rendering sounds into arrays. No Web Audio here, so it runs in a worker or in Node. */

export const TAU = Math.PI * 2;
/** Rate of the audio context and of everything pitched. */
export const RATE = 48_000;
/** Rate of noises, beds and pads, which carry nothing above 10 kHz. */
export const LOW_RATE = 24_000;

export interface Clip {
  rate: number;
  channels: Float32Array[];
  loop?: boolean;
}

export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Render `seconds` of a per-sample function. */
export function render(seconds: number, rate: number, fn: (t: number, i: number) => number): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * rate));
  for (let i = 0; i < out.length; i++) out[i] = fn(i / rate, i);
  return out;
}

export const bipolar = (rng: Rng): number => rng.next() * 2 - 1;

export function white(n: number, rng: Rng): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = bipolar(rng);
  return out;
}

/** Topology-preserving state-variable filter. */
export class Svf {
  low = 0;
  band = 0;
  high = 0;
  private s1 = 0;
  private s2 = 0;
  private g = 0;
  private h = 0;
  private k = 1;

  constructor(
    private readonly rate: number,
    f = 1000,
    q = 0.707,
  ) {
    this.set(f, q);
  }

  set(f: number, q: number): this {
    this.g = Math.tan((Math.PI * clamp(f, 5, this.rate * 0.46)) / this.rate);
    this.k = 1 / q;
    this.h = 1 / (1 + this.g * (this.g + this.k));
    return this;
  }

  run(x: number): this {
    const { g, k, h } = this;
    this.high = (x - (g + k) * this.s1 - this.s2) * h;
    this.band = g * this.high + this.s1;
    this.s1 = g * this.high + this.band;
    this.low = g * this.band + this.s2;
    this.s2 = g * this.band + this.low;
    return this;
  }
}

/** One-pole low-pass; `x - run(x)` is the matching high-pass. */
export class Pole {
  y = 0;
  private a: number;
  constructor(
    private readonly rate: number,
    f: number,
  ) {
    this.a = 1 - Math.exp((-TAU * f) / rate);
  }
  set(f: number): this {
    this.a = 1 - Math.exp((-TAU * f) / this.rate);
    return this;
  }
  run(x: number): number {
    this.y += (x - this.y) * this.a;
    return this.y;
  }
}

/** Band-limited sawtooth and pulse. */
export class Osc {
  constructor(public phase = 0) {}
  private static blep(t: number, dt: number): number {
    if (t < dt) {
      const x = t / dt;
      return x + x - x * x - 1;
    }
    if (t > 1 - dt) {
      const x = (t - 1) / dt;
      return x * x + x + x + 1;
    }
    return 0;
  }
  saw(dt: number): number {
    this.phase = (this.phase + dt) % 1;
    return 2 * this.phase - 1 - Osc.blep(this.phase, dt);
  }
  pulse(dt: number, width: number): number {
    this.phase = (this.phase + dt) % 1;
    const p = this.phase;
    return (p < width ? 1 : -1) + Osc.blep(p, dt) - Osc.blep((p - width + 1) % 1, dt) - (2 * width - 1);
  }
}

/** Sum of ringing partials, excited by a click or by `strike`. Each mode is [hz, amplitude, seconds to -60 dB]. */
export function modal(seconds: number, rate: number, modes: readonly (readonly [number, number, number])[], strike?: Float32Array): Float32Array {
  const out = new Float32Array(Math.ceil(seconds * rate));
  for (const [f, amp, t60] of modes) {
    if (f > rate * 0.42) continue;
    const r = 10 ** (-3 / (t60 * rate));
    const w = (TAU * f) / rate;
    const a1 = 2 * r * Math.cos(w);
    const a2 = -r * r;
    const s = Math.sin(w) * amp;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < out.length; i++) {
      const x = strike ? (i < strike.length ? strike[i]! * s : 0) : i === 0 ? s : 0;
      const y = x + a1 * y1 + a2 * y2;
      y2 = y1;
      y1 = y;
      out[i] = out[i]! + y;
    }
  }
  return out;
}

/** Raised-cosine pulse of noise: a soft mallet or a fingertip. Longer is duller. */
export function mallet(ms: number, rate: number, rng: Rng, noise = 0.3): Float32Array {
  const n = Math.max(2, Math.round((ms / 1000) * rate));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = ((0.5 - 0.5 * Math.cos((TAU * i) / n)) * (1 + bipolar(rng) * noise) * 2) / n;
  return out;
}

/** Add `src` into `dst` at a sample offset; wraps around when the target is a loop. */
export function mixIn(dst: Float32Array, src: Float32Array, at: number, gain = 1, wrap = false): void {
  const n = dst.length;
  for (let i = 0; i < src.length; i++) {
    let j = Math.floor(at) + i;
    if (j >= n) {
      if (!wrap) return;
      j %= n;
    }
    dst[j] = dst[j]! + src[i]! * gain;
  }
}

/** Process a loop twice and keep the second pass, so filters have no seam. */
export function loopThrough(x: Float32Array, fn: (x: number, i: number) => number): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) fn(x[i]!, i);
  for (let i = 0; i < x.length; i++) out[i] = fn(x[i]!, i);
  return out;
}

/** Remove DC and scale so the loudest sample of all channels is `peak`. */
export function normalize(channels: Float32Array[], peak: number): Float32Array[] {
  let max = 1e-9;
  for (const c of channels) {
    let dc = 0;
    for (const x of c) dc += x / c.length;
    for (let i = 0; i < c.length; i++) max = Math.max(max, Math.abs((c[i] = c[i]! - dc)));
  }
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] = (c[i]! * peak) / max;
  return channels;
}

/** Scale a sustained sound to an RMS level. */
export function level(channels: Float32Array[], rms: number): Float32Array[] {
  let sum = 0;
  let n = 0;
  for (const c of channels) {
    let dc = 0;
    for (const x of c) dc += x / c.length;
    for (let i = 0; i < c.length; i++) {
      c[i] = c[i]! - dc;
      sum += c[i]! * c[i]!;
    }
    n += c.length;
  }
  const k = rms / Math.sqrt(sum / n + 1e-12);
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] = c[i]! * k;
  return channels;
}

/** Short fades so a one-shot starts and ends at zero. */
export function edges(x: Float32Array, rate: number, inMs: number, outMs: number): Float32Array {
  const a = Math.round((inMs / 1000) * rate);
  const b = Math.round((outMs / 1000) * rate);
  for (let i = 0; i < a && i < x.length; i++) x[i] = x[i]! * (i / a);
  for (let i = 0; i < b && i < x.length; i++) x[x.length - 1 - i] = x[x.length - 1 - i]! * (i / b);
  return x;
}

/** In-place inverse FFT of interleaved-free complex arrays; length must be a power of two. */
export function ifft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const r = re[i]!;
      const m = im[i]!;
      re[i] = re[j]!;
      im[i] = im[j]!;
      re[j] = r;
      im[j] = m;
    }
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((TAU * i) / n);
    sin[i] = Math.sin((TAU * i) / n);
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const step = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * step]!;
        const s = sin[k * step]!;
        const a = i + k;
        const b = a + half;
        const r = re[b]! * c - im[b]! * s;
        const m = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - r;
        im[b] = im[a]! - m;
        re[a] = re[a]! + r;
        im[a] = im[a]! + m;
      }
    }
  }
}

/** One smeared partial for `spectral`: centre and width in Hz. */
export interface Band {
  f: number;
  width: number;
  amp: number;
}

/**
 * Endless tone from a spectrum with random phases: every partial is a narrow hump rather than a line,
 * which sounds like many players at once. The result loops perfectly.
 */
export function spectral(bands: readonly Band[], size: number, rate: number, rng: Rng, stereo = 0.9): [Float32Array, Float32Array] {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const amp = new Float64Array(size / 2);
  const bin = rate / size;
  for (const { f, width, amp: a } of bands) {
    const w = Math.max(width / bin, 0.6);
    const c = f / bin;
    const lo = Math.max(1, Math.floor(c - w * 4));
    const hi = Math.min(size / 2 - 1, Math.ceil(c + w * 4));
    for (let k = lo; k <= hi; k++) amp[k] = amp[k]! + (a * Math.exp(-(((k - c) / w) ** 2))) / Math.sqrt(w);
  }
  for (let k = 1; k < size / 2; k++) {
    const a = amp[k]!;
    if (a < 1e-9) continue;
    const p = rng.next() * TAU;
    const d = bipolar(rng) * stereo * Math.PI * 0.5;
    const lr = a * Math.cos(p + d);
    const li = a * Math.sin(p + d);
    const rr = a * Math.cos(p - d);
    const ri = a * Math.sin(p - d);
    // Left in the real part, right in the imaginary part of one transform.
    re[k] = lr - ri;
    im[k] = li + rr;
    re[size - k] = lr + ri;
    im[size - k] = rr - li;
  }
  ifft(re, im);
  return [Float32Array.from(re), Float32Array.from(im)];
}
