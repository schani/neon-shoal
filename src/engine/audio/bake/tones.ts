import { Rng } from '../../../model';
import { type Band, bipolar, type Clip, clamp, edges, hz, level, lerp, LOW_RATE, mallet, mixIn, modal, normalize, Osc, Pole, RATE, render, spectral, Svf, TAU } from './dsp';

/** Pitched instruments, sampled at a few roots each and transposed in between. */
export interface Tone {
  roots: readonly number[];
  make: (midi: number) => Clip;
}

const roots = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const PAD = 2 ** 17;

/** Detune in cents that settles after the attack, applied by re-reading the finished note. */
function bend(x: Float32Array, rate: number, cents: number, seconds: number): Float32Array {
  const out = new Float32Array(x.length);
  let pos = 0;
  for (let i = 0; i < out.length; i++) {
    const j = Math.floor(pos);
    out[i] = lerp(x[j] ?? 0, x[j + 1] ?? 0, pos - j);
    pos += 2 ** ((cents * Math.exp(-i / rate / seconds)) / 1200);
  }
  return out;
}

function harmonics(midi: number, amp: (n: number, f: number) => number, cents: number, spread = 1): Band[] {
  const f0 = hz(midi);
  const out: Band[] = [];
  for (let n = 1; n * f0 < LOW_RATE * 0.44; n++) out.push({ f: n * f0, width: f0 * n ** spread * (2 ** (cents / 1200) - 1), amp: amp(n, n * f0) });
  return out;
}

const pad = (bands: Band[], seed: number, rms: number): Clip => ({ rate: LOW_RATE, loop: true, channels: level(spectral(bands, PAD, LOW_RATE, new Rng(seed)), rms) });

const FORMANTS = [
  [420, 130, 1],
  [780, 170, 0.75],
  [2500, 320, 0.2],
  [3400, 420, 0.12],
] as const;

/** Karplus-Strong string with a plucking point, a frequency-dependent loss and a wooden body. */
function string(midi: number, seconds: number, t60: number, bright: number, pluckAt: number, seed: number): Float32Array {
  const rng = new Rng(seed);
  const f = hz(midi);
  const size = 4096;
  const line = new Float32Array(size);
  const loss = 10 ** (-3 / (f * t60));
  const period = RATE / f;
  const damp = clamp(0.5 - bright * 0.42, 0.04, 0.5);
  // The two-tap loss filter delays by `damp` samples; an all-pass supplies the rest.
  const target = period - damp;
  const whole = Math.floor(target - 0.3);
  const frac = target - whole;
  const c = (1 - frac) / (1 + frac);
  const burst = Math.ceil(period);
  const exciteTone = new Pole(RATE, 1800 + bright * 7000);
  const comb = Math.max(1, Math.round(period * pluckAt));
  const excite = new Float32Array(burst + comb);
  for (let i = 0; i < burst; i++) {
    const x = exciteTone.run(bipolar(rng) + (i < burst * pluckAt ? 0.9 : -0.35));
    excite[i] = excite[i]! + x;
    excite[i + comb] = excite[i + comb]! - x;
  }
  let prev = 0;
  let ax = 0;
  let ay = 0;
  return render(seconds, RATE, (_, i) => {
    const x = line[(i - whole + size) % size]!;
    const lp = (1 - damp) * x + damp * prev;
    prev = x;
    const y = c * lp + ax - c * ay;
    ax = lp;
    ay = y;
    const s = (excite[i] ?? 0) + y * loss;
    line[i % size] = s;
    return s;
  });
}

function body(x: Float32Array, peaks: readonly (readonly [number, number, number])[]): Float32Array {
  const filters = peaks.map(([f, q, g]) => ({ svf: new Svf(RATE, f, q), g: g / q }));
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let y = x[i]!;
    for (const { svf, g } of filters) y += svf.run(x[i]!).band * g;
    out[i] = y;
  }
  return out;
}

const stereo = (l: Float32Array, r: Float32Array, peak: number, outMs: number): Clip => ({
  rate: RATE,
  channels: normalize([edges(l, RATE, 0.5, outMs), edges(r, RATE, 0.5, outMs)], peak),
});
const mono = (x: Float32Array, peak: number, outMs: number): Clip => ({ rate: RATE, channels: normalize([edges(x, RATE, 0.5, outMs)], peak) });

export const TONES = {
  /** Electric piano: two FM pairs, body and tine, driven softly. */
  ep: {
    roots: roots(38, 92, 6),
    make: (m) => {
      const f = hz(m);
      const k = (m - 38) / 55;
      const side = (cents: number, seed: number) => {
        const w = TAU * f * 2 ** (cents / 1200);
        const ratio = Math.min(14, 7000 / f);
        const thump = new Pole(RATE, 420);
        const rng = new Rng(seed);
        const long = 1.9 * (220 / f) ** 0.45;
        const x = render(lerp(5, 1.7, k), RATE, (t) => {
          const e = Math.exp(-t / long) * 0.75 + Math.exp(-t / 0.16) * 0.25;
          const index = (1.5 * Math.exp(-t / 0.4) + 0.3) * lerp(1.15, 0.45, k);
          const low = Math.sin(w * t + index * Math.sin(w * t));
          const tine = Math.sin(w * t + 0.8 * Math.exp(-t / 0.05) * Math.sin(w * ratio * t)) * Math.exp(-t / 0.3) * 0.4;
          const ping = Math.sin(w * 4 * t) * Math.exp(-t / 0.18) * 0.05;
          const knock = thump.run(bipolar(rng)) * Math.exp(-t / 0.012) * 0.7;
          const y = (low + tine + ping) * e + knock;
          return Math.tanh(1.25 * y + 0.18) - 0.178;
        });
        return edges(x, RATE, 1.5, 60);
      };
      return stereo(side(-1.6, m), side(1.6, m + 200), 0.62, 60);
    },
  },

  /** Koto: a plucked string with a bright nail, a slight release bend and a paulownia body. */
  koto: {
    roots: roots(45, 93, 6),
    make: (m) => {
      const k = (m - 45) / 50;
      const s = lerp(4, 1.6, k);
      const a = string(m, s, lerp(3.6, 1.5, k), 0.72, 0.13, m * 7);
      const b = string(m + 0.04, s, lerp(2.4, 1, k), 0.35, 0.31, m * 7 + 1);
      const mixed = render(s, RATE, (_, i) => a[i]! + b[i]! * 0.35);
      const x = body(mixed, [
        [185, 5, 2.2],
        [430, 6, 1.8],
        [960, 5, 1.1],
        [2300, 3, 0.7],
      ]);
      return mono(bend(x, RATE, 28, 0.045), 0.7, 80);
    },
  },

  /** Marimba-like bar: soft felt strike, tuned fourth harmonic, short wooden knock. */
  mallet: {
    roots: roots(43, 97, 6),
    make: (m) => {
      const f = hz(m);
      const rng = new Rng(m * 13);
      const k = (m - 43) / 55;
      const long = lerp(2, 0.7, k);
      const x = modal(
        long * 0.95,
        RATE,
        [
          [f, 1, long],
          [f * 1.003, 0.35, long * 0.8],
          [f * 3.98, 0.3, long * 0.24],
          [f * 9.6, 0.14, long * 0.09],
          [f * 0.5, 0.05, long * 0.5],
          [310, 0.09, 0.05],
          [820, 0.05, 0.03],
        ],
        mallet(lerp(3.2, 1.3, k), RATE, rng, 0.5),
      );
      return mono(x, 0.7, 60);
    },
  },

  /** Bowed and struck glass: slow bloom, long tail, beating upper modes. */
  glass: {
    roots: roots(50, 98, 6),
    make: (m) => {
      const f = hz(m);
      const k = (m - 50) / 48;
      const long = lerp(5.5, 2.6, k);
      const side = (d: number) => {
        const strike = modal(
          long * 0.9,
          RATE,
          [
            [f * (1 + d), 0.7, long],
            [f * 2.003 * (1 - d), 0.22, long * 0.6],
            [f * 2.74, 0.1, long * 0.34],
            [f * 5.37, 0.05, long * 0.16],
            [f * 8.2, 0.02, long * 0.08],
          ],
          mallet(lerp(2.6, 1.2, k), RATE, new Rng(m), 0.1),
        );
        const w = TAU * f * (1 + d * 2);
        const bow = render(long * 0.9, RATE, (t) => {
          const e = (1 - Math.exp(-t / 0.14)) * Math.exp(-t / (long * 0.26));
          return e * (Math.sin(w * t) + 0.16 * Math.sin(w * 2 * t + 0.4 * Math.sin(TAU * 4.6 * t)) + 0.05 * Math.sin(w * 3 * t));
        });
        normalize([strike], 1);
        return render(long * 0.9, RATE, (_, i) => strike[i]! * 0.5 + bow[i]! * 0.42);
      };
      return stereo(side(-0.0007), side(0.0007), 0.6, 200);
    },
  },

  /** Celesta-like bell for phrases that must be noticed. */
  bell: {
    roots: roots(57, 99, 6),
    make: (m) => {
      const f = hz(m);
      const k = (m - 57) / 42;
      const long = lerp(4.2, 2, k);
      const x = modal(
        long * 0.9,
        RATE,
        [
          [f, 1, long],
          [f * 1.0022, 0.4, long * 0.9],
          [f * 2.001, 0.32, long * 0.55],
          [f * 3.01, 0.09, long * 0.4],
          [f * 4.17, 0.12, long * 0.22],
          [f * 5.43, 0.08, long * 0.14],
          [f * 8.9, 0.04, long * 0.06],
        ],
        mallet(lerp(1.4, 0.7, k), RATE, new Rng(m), 0.2),
      );
      return mono(x, 0.6, 150);
    },
  },

  /** Struck tube: free-bar partials, a dark gong underneath, dry rattle. */
  pipe: {
    roots: roots(38, 92, 6),
    make: (m) => {
      const f = hz(m);
      const rng = new Rng(m * 31);
      const k = (m - 38) / 54;
      const long = lerp(3.4, 1.3, k);
      const x = modal(
        long * 0.9,
        RATE,
        [
          [f, 1, long],
          [f * 1.006, 0.55, long * 0.85],
          [f * 2.756, 0.3, long * 0.4],
          [f * 5.404, 0.17, long * 0.2],
          [f * 8.933, 0.09, long * 0.1],
          [f * 1.51, 0.08, long * 0.3],
          [f * 0.5, 0.18, long * 0.5],
        ],
        mallet(lerp(2.4, 1.1, k), RATE, rng, 0.8),
      );
      return mono(x.map((v) => Math.tanh(v * 1.4)), 0.62, 90);
    },
  },

  /** Two detuned saws and a square through a closing resonant filter. */
  pluck: {
    roots: roots(38, 92, 6),
    make: (m) => {
      const f = hz(m);
      const k = (m - 38) / 55;
      const side = (d: number, p: number) => {
        const a = new Osc(p);
        const b = new Osc(p * 0.37);
        const c = new Osc(0);
        const f1 = new Svf(RATE);
        const f2 = new Svf(RATE);
        return render(lerp(1.9, 0.9, k), RATE, (t, i) => {
          if (i % 16 === 0) {
            const cut = f * 1.2 + Math.min(7500, f * 11) * Math.exp(-t / 0.11) + 900 * Math.exp(-t / 0.6);
            f1.set(cut, 0.6);
            f2.set(cut, 1.5);
          }
          const x = a.saw((f * (1 + d)) / RATE) * 0.5 + b.saw((f * (1 - d * 0.7)) / RATE) * 0.4 + c.pulse(f / 2 / RATE, 0.5) * 0.22;
          const e = Math.exp(-t / lerp(0.55, 0.28, k));
          return Math.tanh(f2.run(f1.run(x).low).low * 1.3) * e;
        });
      };
      return stereo(side(-0.0035, 0.21), side(0.0035, 0.66), 0.6, 60);
    },
  },

  /** Analogue ensemble strings. */
  warm: {
    roots: roots(36, 78, 7),
    make: (m) => pad([...harmonics(m, (n, f) => n ** -1.05 / (1 + (f / 5200) ** 3), 17, 0.85), { f: hz(m) / 2, width: 0.35, amp: 0.22 }], m, 0.13),
  },

  /** Voices on "oo", with breath. */
  choir: {
    roots: roots(43, 78, 7),
    make: (m) => {
      const bands = harmonics(
        m,
        (n, f) => {
          let a = 0.05;
          for (const [c, w, g] of FORMANTS) a += g * Math.exp(-(((f - c) / w) ** 2) * 0.5);
          return a * n ** -0.45;
        },
        30,
        0.95,
      );
      bands.push({ f: 5200, width: 1700, amp: 0.05 }, { f: hz(m), width: 0.8, amp: 0.7 });
      return pad(bands, m + 100, 0.13);
    },
  },

  /** Wide glassy air: hollow, almost pure, with a shimmer an octave and a fifth up. */
  cold: {
    roots: roots(36, 78, 7),
    make: (m) => pad([...harmonics(m, (n) => (n % 2 ? 1 : 0.35) * n ** -1.9, 7), ...harmonics(m + 12, (n) => 0.3 * n ** -2, 11), ...harmonics(m + 19.02, (n) => 0.1 * n ** -1.6, 14), { f: 6800, width: 2000, amp: 0.012 }], m + 300, 0.13),
  },

  /** Round sine bass with just enough harmonics for small speakers. */
  sub: {
    roots: roots(26, 44, 6),
    make: (m) => {
      const cycles = Math.round(hz(m) * 2);
      const n = LOW_RATE * 2;
      const x = render(2, LOW_RATE, (_, i) => {
        const p = (TAU * cycles * i) / n;
        return Math.tanh(1.5 * (Math.sin(p) + 0.22 * Math.sin(2 * p) + 0.09 * Math.sin(3 * p)));
      });
      // Correct the rate so a whole number of cycles is exactly in tune.
      return { rate: Math.round((LOW_RATE * hz(m) * 2) / cycles), loop: true, channels: level([x], 0.3) };
    },
  },

  /** Filtered saw bass with a short bite. */
  bass: {
    roots: roots(28, 52, 6),
    make: (m) => {
      const f = hz(m);
      const a = new Osc(0);
      const b = new Osc(0.5);
      const c = new Osc(0);
      const f1 = new Svf(RATE);
      const f2 = new Svf(RATE);
      const x = render(1.8, RATE, (t, i) => {
        if (i % 16 === 0) {
          const cut = 130 + f * 1.5 + 1500 * Math.exp(-t / 0.09);
          f1.set(cut, 0.6);
          f2.set(cut, 1.7);
        }
        const s = a.saw(f / RATE) * 0.45 + b.saw((f * 1.004) / RATE) * 0.3 + c.pulse(f / RATE, 0.45) * 0.25;
        return Math.tanh(1.6 * f2.run(f1.run(s).low).low + 0.5 * Math.sin(TAU * f * t)) * Math.exp(-t / 0.8);
      });
      return mono(edges(x, RATE, 2, 60), 0.75, 60);
    },
  },
} satisfies Record<string, Tone>;

export type ToneId = keyof typeof TONES;

/** Kit pieces and single hits. */
export const DRUMS = {
  kickSoft: () => kick(96, 43, 0.05, 0.34, 1.3, 2200),
  kickDeep: () => kick(150, 47, 0.035, 0.42, 2, 5200),
  brush0: () => brush(1, 0.2),
  brush1: () => brush(2, 0.26),
  brush2: () => brush(3, 0.16),
  snare0: () => snare(1),
  snare1: () => snare(2),
  rim: () => {
    const x = modal(0.12, RATE, [[430, 0.6, 0.05], [1720, 1, 0.045], [2630, 0.4, 0.03]], mallet(0.5, RATE, new Rng(5), 0.6));
    return mono(x, 0.5, 20);
  },
  clap: () => {
    const rng = new Rng(77);
    const bp = new Svf(RATE, 1350, 1.1);
    const hp = new Svf(RATE, 500, 0.7);
    // Gated tail: loud room noise that stops short instead of fading.
    const x = render(0.42, RATE, (t) => {
      const bursts = [0, 0.011, 0.023].reduce((a, s) => a + (t >= s ? Math.exp(-(t - s) / 0.006) : 0), 0);
      const room = t > 0.023 ? 0.42 * Math.exp(-t / 0.35) * (1 - clamp((t - 0.24) / 0.05, 0, 1)) : 0;
      return bp.run(hp.run(bipolar(rng)).high).band * (bursts + room);
    });
    return mono(x, 0.5, 20);
  },
  hat0: () => hat(1, 0.035),
  hat1: () => hat(2, 0.05),
  hat2: () => hat(3, 0.028),
  hatOpen: () => hat(4, 0.24),
  shaker0: () => shaker(1),
  shaker1: () => shaker(2),
  tick: () => mono(modal(0.06, RATE, [[2900, 1, 0.02], [5200, 0.5, 0.012]], mallet(0.4, RATE, new Rng(9), 0.5)), 0.35, 10),
  metal0: () => metal(1, 210),
  metal1: () => metal(2, 330),
  metal2: () => metal(3, 470),
  metal3: () => metal(4, 150),
} satisfies Record<string, () => Clip>;

export type DrumId = keyof typeof DRUMS;

function kick(from: number, to: number, drop: number, decay: number, drive: number, tone: number): Clip {
  const rng = new Rng(3);
  const lp = new Pole(RATE, tone);
  let p = 0;
  const x = render(decay * 2.2, RATE, (t) => {
    p += (to + (from - to) * Math.exp(-t / drop)) / RATE;
    const e = Math.exp(-t / decay) * Math.min(1, t / 0.002);
    const click = lp.run(bipolar(rng)) * Math.exp(-t / 0.004) * 0.3;
    return Math.tanh(drive * (Math.sin(TAU * p) * e + click)) / Math.tanh(drive);
  });
  return mono(x, 0.85, 80);
}

function snare(seed: number): Clip {
  const rng = new Rng(seed + 40);
  const bp = new Svf(RATE, 1900 + seed * 260, 0.6);
  const lp = new Pole(RATE, 5200);
  const shell = modal(0.3, RATE, [[186, 1, 0.16], [331, 0.5, 0.1], [512, 0.2, 0.07]], mallet(1.2, RATE, rng, 0.2));
  normalize([shell], 0.5);
  const x = render(0.3, RATE, (t, i) => Math.tanh(1.4 * (shell[i]! + lp.run(bp.run(bipolar(rng)).band) * Math.exp(-t / 0.062) * 0.9 * Math.min(1, t / 0.001))));
  return mono(x, 0.55, 40);
}

function brush(seed: number, seconds: number): Clip {
  const rng = new Rng(seed + 60);
  const bp = new Svf(RATE, 2400, 0.5);
  const lp = new Pole(RATE, 5600);
  const x = render(seconds * 1.7, RATE, (t) => {
    const e = Math.min(1, t / 0.012) * Math.exp(-t / (seconds * 0.34)) + 0.6 * Math.exp(-(((t - seconds * 0.32) / (seconds * 0.12)) ** 2));
    // Separate wires catch at random.
    const wire = rng.next() < 0.06 ? bipolar(rng) * 3 : bipolar(rng) * 0.6;
    return lp.run(bp.run(wire).band) * e;
  });
  return mono(x, 0.4, 40);
}

function hat(seed: number, decay: number): Clip {
  const rng = new Rng(seed + 80);
  const oscs = [205.3, 369.6, 304.4, 522.7, 540, 800].map((f) => ({ o: new Osc(rng.next()), f: f * 1.62 * rng.range(0.97, 1.03) }));
  const hp = new Svf(RATE, 7200, 0.9);
  const lp = new Pole(RATE, 11_000);
  const x = render(decay * 5, RATE, (t) => {
    let s = 0;
    for (const { o, f } of oscs) s += o.pulse(f / RATE, 0.5) / 6;
    return lp.run(hp.run(s * 0.7 + bipolar(rng) * 0.4).high) * Math.exp(-t / decay) * Math.min(1, t / 0.0008);
  });
  return mono(x, 0.35, 8);
}

function shaker(seed: number): Clip {
  const rng = new Rng(seed + 120);
  const bp = new Svf(RATE, 5200, 0.8);
  const x = render(0.13, RATE, (t) => bp.run(rng.next() < 0.22 ? bipolar(rng) : 0).band * Math.sin(Math.PI * clamp(t / 0.12, 0, 1)) ** 1.5);
  return mono(x, 0.3, 8);
}

/** A struck plate or girder: many unrelated partials, damped unevenly. */
function metal(seed: number, base: number): Clip {
  const rng = new Rng(seed + 140);
  const modes = Array.from({ length: 14 }, (_, i) => [base * (1 + i * rng.range(0.55, 0.95)) ** 1.12, rng.range(0.2, 1) / (1 + i * 0.35), rng.range(0.25, 1.1) / (1 + i * 0.16)] as const);
  const x = modal(1.1, RATE, modes, mallet(1.6, RATE, rng, 0.9));
  const thud = modal(1.1, RATE, [[base * 0.42, 1, 0.14]], mallet(3, RATE, rng, 0.2));
  normalize([x], 1);
  normalize([thud], 1);
  mixIn(x, thud, 0, 0.6);
  return mono(x.map((v) => Math.tanh(v * 1.3)), 0.5, 120);
}
