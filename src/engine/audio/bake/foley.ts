import { Rng } from '../../../model';
import { bipolar, type Clip, clamp, edges, LOW_RATE, lerp, mallet, mixIn, modal, normalize, Osc, Pole, RATE, render, smooth, Svf, TAU } from './dsp';
import { call } from './voices';

/** Single sounds of the world and the interface. */

const one = (x: Float32Array, rate: number, peak: number, outMs = 30, inMs = 0.5): Clip => ({ rate, channels: normalize([edges(x, rate, inMs, outMs)], peak) });

/** A gas bubble closing under water: a short sine that rises as it nears the surface. */
export function bubble(rate: number, f: number, seconds: number, rise: number): Float32Array {
  let p = 0;
  return render(seconds, rate, (t) => {
    p += (f * (1 + rise * (t / seconds))) / rate;
    return Math.sin(TAU * p) * Math.exp((-t * 5) / seconds) * Math.min(1, t / 0.0015);
  });
}

/** A caisson driven up through the sea: pressure wave, straining steel, a rush of bubbles. */
function platform(seed: number): Clip {
  const rate = LOW_RATE;
  const rng = new Rng(seed * 97);
  const seconds = 3.2;
  const lp = new Svf(rate, 200, 0.6);
  let p = 0;
  const base = rng.range(33, 39);
  const out = render(seconds, rate, (t, i) => {
    if (i % 32 === 0) lp.set(120 + 900 * Math.exp(-t / 0.09) + 260 * Math.exp(-(((t - 0.7) / 0.35) ** 2)), 0.6);
    p += (base + 62 * Math.exp(-t / 0.07)) / rate;
    const boom = Math.tanh(1.8 * Math.sin(TAU * p) * Math.exp(-t / 0.36)) * Math.min(1, t / 0.003);
    const wash = lp.run(bipolar(rng)).low * (Math.exp(-t / 0.16) * 1.3 + 0.5 * Math.exp(-(((t - 0.75) / 0.4) ** 2)));
    return boom * 0.9 + wash * 0.8;
  });

  // Stick-slip friction driving hull resonances that slide as the load shifts.
  const groan = new Float32Array(out.length);
  const root = rng.range(82, 118);
  const partials = [1, 1.52, 2.31, 3.17, 4.6].map((r, i) => ({ svf: new Svf(rate), f: root * r * rng.range(0.96, 1.05), g: 1 / (1 + i * 0.7) }));
  let slip = 0;
  let hold = 0;
  for (let i = 0; i < groan.length; i++) {
    const t = i / rate;
    if (--hold <= 0) {
      hold = Math.floor(rate / (root * 0.5 * rng.range(0.85, 1.2)));
      slip = rng.range(0.4, 1);
    } else slip *= 0.982;
    const e = smooth(0.08, 0.42, t) * (1 - smooth(0.8, 1.7, t));
    if (e <= 0) continue;
    const glide = 1 + 0.16 * Math.sin(t * 2.3 + seed) - 0.12 * t;
    let y = 0;
    for (const m of partials) {
      if (i % 32 === 0) m.svf.set(m.f * glide, 26);
      y += m.svf.run(slip * e).band * m.g;
    }
    groan[i] = y;
  }
  normalize([groan], 0.3);
  mixIn(out, groan, 0);
  for (let k = 0; k < 46; k++) {
    const at = 0.18 + rng.next() ** 1.6 * 2.4;
    const f = rng.range(180, 420) * (1 + rng.next() ** 3 * 2.4);
    mixIn(out, bubble(rate, f, rng.range(0.03, 0.11), rng.range(0.2, 0.8)), at * rate, rng.range(0.03, 0.13) * (1 - at / 3.4));
  }
  return one(out, rate, 0.85, 300);
}

/** The body of a room landing, by material. Played under its note. */
function pop(modes: readonly (readonly [number, number, number])[], noise: number, tone: number, seed: number): Clip {
  const rng = new Rng(seed);
  const x = modal(0.34, RATE, modes, mallet(2.2, RATE, rng, 0.6));
  normalize([x], 0.8);
  const lp = new Svf(RATE, tone, 0.8);
  let p = 0;
  const y = render(0.34, RATE, (t, i) => {
    p += (62 + 95 * Math.exp(-t / 0.018)) / RATE;
    return x[i]! + lp.run(bipolar(rng)).low * Math.exp(-t / 0.022) * noise + Math.sin(TAU * p) * Math.exp(-t / 0.06) * 0.7;
  });
  return one(y, RATE, 0.6, 60);
}

/** A room folding away: air drawn in, then grit settling. */
function crumble(seed: number): Clip {
  const rng = new Rng(seed + 500);
  const bp = new Svf(RATE, 600, 0.9);
  const x = render(0.62, RATE, (t, i) => {
    if (i % 32 === 0) bp.set(1500 * Math.exp(-t / 0.13) + 240, 0.9);
    const draw = t < 0.09 ? (t / 0.09) ** 2 : Math.exp(-(t - 0.09) / 0.09);
    return bp.run(bipolar(rng)).band * draw;
  });
  normalize([x], 0.6);
  for (let k = 0; k < 16; k++) {
    const f = rng.range(700, 2600);
    mixIn(x, modal(0.05, RATE, [[f, 1, 0.03], [f * 1.7, 0.4, 0.02]], mallet(0.6, RATE, rng, 0.8)), (0.07 + rng.next() ** 1.5 * 0.42) * RATE, rng.range(0.03, 0.16));
  }
  return one(x, RATE, 0.5, 60);
}

type Ground = 'paving' | 'metal' | 'wood' | 'grass' | 'puddle';

/** Heel, roll and toe on one surface. */
export function footfall(ground: Ground, seed: number, rate = RATE): Float32Array {
  const rng = new Rng(seed * 131 + ground.length * 17);
  const out = new Float32Array(Math.round(0.36 * rate));
  const toe = rng.range(0.055, 0.08);
  const scuff = (at: number, f: number, q: number, seconds: number, gain: number) => {
    const bp = new Svf(rate, f, q);
    const x = render(seconds * 5, rate, (t) => bp.run(bipolar(rng)).band * Math.exp(-t / seconds) * Math.min(1, t / 0.0012));
    mixIn(out, x, at * rate, gain);
  };
  const knock = (at: number, modes: [number, number, number][], ms: number, gain: number) => {
    const x = modal(0.3, rate, modes.map(([f, a, d]) => [f * rng.range(0.94, 1.06), a, d]), mallet(ms, rate, rng, 0.6));
    normalize([x], gain);
    mixIn(out, x, at * rate);
  };
  const rubber = (at: number, gain: number) => {
    let p = 0;
    mixIn(out, render(0.09, rate, (t) => Math.sin(TAU * (p += (70 + 60 * Math.exp(-t / 0.01)) / rate)) * Math.exp(-t / 0.022)), at * rate, gain);
  };
  switch (ground) {
    case 'paving':
      rubber(0, 0.55);
      scuff(0, 1900 * rng.range(0.8, 1.2), 0.7, 0.012, 0.5);
      scuff(toe, 3100 * rng.range(0.8, 1.2), 0.8, 0.016, 0.28);
      break;
    case 'metal':
      rubber(0, 0.4);
      knock(0, [[176, 1, 0.22], [391, 0.8, 0.26], [742, 0.55, 0.2], [1310, 0.35, 0.13], [2260, 0.2, 0.08]], 1.6, 0.42);
      scuff(0, 3600, 0.8, 0.007, 0.25);
      knock(toe, [[402, 0.6, 0.18], [905, 0.5, 0.12]], 1.2, 0.14);
      break;
    case 'wood':
      rubber(0, 0.35);
      knock(0, [[118, 1, 0.1], [246, 0.9, 0.085], [505, 0.4, 0.05], [1100, 0.15, 0.03]], 2.6, 0.6);
      scuff(toe, 1500, 0.7, 0.014, 0.12);
      break;
    case 'grass':
      rubber(0, 0.3);
      for (let k = 0; k < 14; k++) scuff(rng.next() * 0.12, rng.range(1800, 5200), 1.2, rng.range(0.003, 0.011), rng.range(0.04, 0.16));
      break;
    case 'puddle':
      scuff(0, 900, 0.6, 0.03, 0.5);
      for (let k = 0; k < 12; k++) mixIn(out, bubble(rate, rng.range(500, 2100), rng.range(0.012, 0.045), rng.range(0.1, 0.6)), rng.next() ** 1.5 * 0.2 * rate, rng.range(0.05, 0.2));
      scuff(toe, 2600, 0.6, 0.02, 0.22);
      break;
  }
  return normalize([edges(out, rate, 0.5, 50)], 0.6)[0]!;
}

const footstep = (ground: Ground, seed: number): Clip => ({ rate: RATE, channels: [footfall(ground, seed)] });

/** A bowl set down, or a few that knock together. */
export function crockery(rng: Rng): Float32Array {
  const out = new Float32Array(Math.round(0.6 * LOW_RATE));
  const root = rng.range(1500, 3600);
  const hits = 1 + rng.int(3);
  for (let k = 0, at = 0; k < hits; k++, at += rng.range(0.04, 0.16)) {
    const x = modal(0.3, LOW_RATE, [[root, 1, rng.range(0.08, 0.22)], [root * 1.72, 0.7, 0.1], [root * 2.61, 0.4, 0.06], [rng.range(300, 700), 0.6, 0.03]], mallet(0.4, LOW_RATE, rng, 0.7));
    mixIn(out, normalize([x], 1)[0]!, at * LOW_RATE, rng.range(0.4, 1));
  }
  return out;
}

/** Falling into the sea. */
function splash(seed: number, size: number): Clip {
  const rate = LOW_RATE;
  const rng = new Rng(seed + 700);
  const bp = new Svf(rate, 900, 0.5);
  const x = render(1.2 + size, rate, (t, i) => {
    if (i % 32 === 0) bp.set(400 + 2600 * Math.exp(-t / (0.12 + size * 0.1)), 0.5);
    const e = Math.min(1, t / 0.006) * (Math.exp(-t / (0.07 + size * 0.05)) + 0.3 * Math.exp(-(((t - 0.28) / 0.13) ** 2)));
    return bp.run(bipolar(rng)).band * e;
  });
  normalize([x], 0.8);
  for (let k = 0; k < 40; k++) mixIn(x, bubble(rate, rng.range(300, 1900), rng.range(0.015, 0.07), rng.range(0.1, 0.7)), (0.03 + rng.next() ** 1.4 * (0.8 + size * 0.5)) * rate, rng.range(0.03, 0.16));
  return one(x, rate, 0.7, 120);
}

/** A single drop into standing water or onto tin. */
function drip(seed: number): Clip {
  const rng = new Rng(seed + 900);
  const f = rng.range(620, 1900);
  const x = new Float32Array(Math.round(0.3 * RATE));
  mixIn(x, bubble(RATE, f, rng.range(0.05, 0.11), rng.range(0.35, 0.9)), 0.004 * RATE, 1);
  mixIn(x, bubble(RATE, f * 1.7, 0.03, 0.4), rng.range(0.03, 0.09) * RATE, 0.25);
  mixIn(x, modal(0.02, RATE, [[4200, 1, 0.006]], mallet(0.3, RATE, rng, 1)), 0, 0.5);
  return one(x, RATE, 0.5, 40);
}

/** A strike up to a few kilometres away: tearing crack, then echoes rolling off the cloud. */
function thunder(seed: number): Clip {
  const rate = LOW_RATE;
  const rng = new Rng(seed + 1100);
  const seconds = 9;
  const bursts = Array.from({ length: 14 }, (_, i) => ({ at: i === 0 ? 0.04 : rng.next() ** 1.3 * 5.2, g: i === 0 ? 1 : rng.range(0.25, 0.8), d: rng.range(0.2, 1.1) }));
  for (const b of bursts) if (b.at > 0.1) b.g *= Math.exp(-b.at / 3.6);
  const channels = [0, 1].map((side) => {
    const own = new Rng(seed * 3 + side);
    const lp = new Svf(rate, 100, 0.6);
    const lp2 = new Svf(rate, 100, 0.6);
    const crack = new Svf(rate, 1500, 0.5);
    let drift = 0;
    return render(seconds, rate, (t, i) => {
      if (i % 48 === 0) {
        const f = 70 + 1100 * Math.exp(-t / 0.35) + 130 * Math.exp(-t / 3);
        lp.set(f, 0.6);
        lp2.set(f * 1.6, 0.6);
      }
      drift += (own.next() - 0.5) * 0.5;
      drift *= 0.995;
      let e = 0;
      for (const b of bursts) {
        const s = t - b.at - side * 0.012 * b.d;
        if (s > 0) e += b.g * Math.exp(-s / b.d) * Math.min(1, s / 0.02);
      }
      const n = bipolar(own);
      const roll = lp2.run(lp.run(n + drift * 0.7).low).low * 2.6;
      const tear = crack.run(own.next() < 0.18 ? n * 2 : 0).band * Math.exp(-t / 0.16) * 0.5;
      return Math.tanh((roll + tear) * e * 0.9);
    });
  });
  for (const c of channels) edges(c, rate, 4, 1500);
  return { rate, channels: normalize(channels, 0.85) };
}

/** Whale song: a throat of sliding harmonics, half heard through water. */
function whale(seed: number): Clip {
  const rate = LOW_RATE;
  const rng = new Rng(seed + 1300);
  const seconds = rng.range(3.6, 5.4);
  const f0 = rng.range(105, 190);
  const points = Array.from({ length: 6 }, () => rng.range(0.7, 1.9));
  points[5] = points[4]! * rng.range(0.5, 0.75);
  const osc = new Osc(0);
  const a = new Svf(rate, 400, 3);
  const b = new Svf(rate, 900, 4);
  let p = 0;
  const breath = new Svf(rate, 700, 1);
  const x = render(seconds, rate, (t, i) => {
    const u = (t / seconds) * 5;
    const k = Math.min(4, Math.floor(u));
    const ratio = lerp(points[k]!, points[k + 1]!, smooth(0, 1, u - k));
    const f = f0 * ratio * (1 + 0.012 * Math.sin(TAU * 5.2 * t) * smooth(0.6, 2, t));
    p += f / rate;
    if (i % 32 === 0) {
      a.set(f * 2.2, 3);
      b.set(700 + 500 * ratio, 4);
    }
    const src = osc.saw(f / rate) * 0.35 + Math.sin(TAU * p) + 0.3 * Math.sin(TAU * p * 2.01);
    const e = Math.sin(Math.PI * clamp(t / seconds, 0, 1)) ** 0.8;
    return (Math.sin(TAU * p) * 0.7 + a.run(src).band * 0.5 + b.run(src).band * 0.16 + breath.run(bipolar(rng)).band * 0.05) * e;
  });
  return one(x, rate, 0.6, 400, 60);
}

/** FM songbird: a few quick swoops. */
function bird(seed: number): Clip {
  const rng = new Rng(seed + 1500);
  const out = new Float32Array(Math.round(1.1 * RATE));
  const base = rng.range(2100, 3600);
  const notes = 2 + rng.int(4);
  let at = 0.01;
  for (let k = 0; k < notes; k++) {
    const d = rng.range(0.05, 0.15);
    const from = base * rng.range(0.8, 1.35);
    const to = from * rng.range(0.72, 1.4);
    const trill = rng.chance(0.4) ? rng.range(24, 40) : 0;
    let p = 0;
    mixIn(
      out,
      render(d, RATE, (t) => {
        const u = t / d;
        p += (lerp(from, to, u * u) * (1 + (trill ? 0.05 * Math.sin(TAU * trill * t) : 0))) / RATE;
        return Math.sin(TAU * p + 0.5 * Math.sin(TAU * p * 2)) * Math.sin(Math.PI * u) ** 1.4;
      }),
      at * RATE,
      rng.range(0.5, 1),
    );
    at += d + rng.range(0.02, 0.09);
  }
  return one(out, RATE, 0.35, 40);
}

/** Beacon ping: a pure tone with a metallic halo. */
const ping = (): Clip => {
  const x = modal(2.4, RATE, [[880, 1, 1.6], [882.4, 0.6, 1.8], [1760, 0.12, 0.6], [2637, 0.08, 0.35]], mallet(4, RATE, new Rng(3), 0));
  return one(x, RATE, 0.5, 300, 4);
};

/** Rope and timber working against each other. */
function creak(seed: number): Clip {
  const rate = LOW_RATE;
  const rng = new Rng(seed + 1700);
  const seconds = rng.range(0.7, 1.2);
  const res = [310, 640, 1150].map((f) => new Svf(rate, f * rng.range(0.85, 1.2), 9));
  let hold = 0;
  let s = 0;
  const x = render(seconds, rate, (t) => {
    if (--hold <= 0) {
      hold = Math.floor(rate / (lerp(38, 78, Math.sin((Math.PI * t) / seconds)) * rng.range(0.8, 1.25)));
      s = rng.range(0.4, 1);
    } else s *= 0.9;
    return res.reduce((y, f, i) => y + f.run(s).band / (1 + i), 0) * Math.sin((Math.PI * t) / seconds) ** 0.7;
  });
  return one(x, rate, 0.4, 60, 10);
}

/** Work in a shop far down the street: hammer, chain, dropped plate. */
function clank(seed: number): Clip {
  const rng = new Rng(seed + 1900);
  const base = rng.range(170, 420);
  const modes = Array.from({ length: 12 }, (_, i) => [base * (1 + i * rng.range(0.6, 0.9)) ** 1.15, 1 / (1 + i * 0.4), rng.range(0.4, 1.5) / (1 + i * 0.2)] as const);
  const hit = modal(1.5, RATE, modes, mallet(1.8, RATE, rng, 0.9));
  normalize([hit], 1);
  const out = new Float32Array(Math.round(2.1 * RATE));
  const hits = 1 + rng.int(3);
  let at = 0;
  for (let k = 0; k < hits; k++) {
    mixIn(out, hit, at * RATE, rng.range(0.4, 1) / (1 + k * 0.5));
    at += rng.range(0.09, 0.32);
  }
  return one(out, RATE, 0.5, 400);
}

const shutter = (): Clip => {
  const rng = new Rng(2100);
  const out = new Float32Array(Math.round(0.42 * RATE));
  const click = (at: number, f: number, g: number) => {
    const x = modal(0.05, RATE, [[f, 1, 0.012], [f * 1.8, 0.7, 0.009], [f * 3.1, 0.4, 0.005], [240, 0.6, 0.02]], mallet(0.5, RATE, rng, 1));
    normalize([x], g);
    mixIn(out, x, at * RATE);
  };
  click(0, 1700, 0.8);
  click(0.052, 2300, 1);
  click(0.075, 1200, 0.4);
  const bp = new Svf(RATE, 1500, 1.4);
  const gear = render(0.26, RATE, (t) => bp.run(bipolar(rng) * (0.6 + 0.4 * Math.sign(Math.sin(TAU * 92 * t)))).band * Math.sin(Math.PI * clamp(t / 0.25, 0, 1)) ** 0.6);
  normalize([gear], 0.16);
  mixIn(out, gear, 0.1 * RATE);
  return one(out, RATE, 0.5, 30);
};

/** Air moved by a panel or a jacket. */
function whoosh(from: number, to: number, seconds: number, seed: number): Clip {
  const rng = new Rng(seed + 2300);
  const bp = new Svf(RATE, from, 0.9);
  const lp = new Pole(RATE, 5000);
  const x = render(seconds, RATE, (t, i) => {
    const u = t / seconds;
    if (i % 32 === 0) bp.set(from * (to / from) ** u, 0.9);
    return lp.run(bp.run(bipolar(rng)).band) * Math.sin(Math.PI * u) ** 2;
  });
  return one(x, RATE, 0.3, 20, 5);
}

/** Fingertip on felt. */
const felt = (): Clip => one(modal(0.09, RATE, [[310, 1, 0.045], [742, 0.35, 0.03], [1900, 0.08, 0.012]], mallet(2.4, RATE, new Rng(8), 0.4)), RATE, 0.4, 20);

/** Feet arriving: weight first, then grit. */
function landing(seed: number): Clip {
  const rng = new Rng(seed + 2500);
  const lp = new Svf(RATE, 900, 0.6);
  let p = 0;
  const x = render(0.4, RATE, (t) => {
    p += (48 + 70 * Math.exp(-t / 0.02)) / RATE;
    return Math.sin(TAU * p) * Math.exp(-t / 0.075) + lp.run(bipolar(rng)).low * Math.exp(-t / 0.035) * 1.1;
  });
  return one(x, RATE, 0.6, 80);
}

const variants = <K extends string>(name: K, count: number, make: (seed: number) => Clip): Record<string, () => Clip> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`${name}${i}`, () => make(i + 1)]));

/** How many takes exist of each numbered sound. */
export const TAKES = {
  platform: 3,
  popStacks: 2,
  popYokocho: 2,
  popSpire: 2,
  popFoundry: 2,
  popCanopy: 2,
  popVapor: 2,
  crumble: 3,
  paving: 5,
  metalStep: 5,
  wood: 5,
  grass: 5,
  puddle: 5,
  splash: 2,
  drip: 6,
  thunder: 3,
  whale: 4,
  bird: 7,
  creak: 3,
  clank: 5,
  landing: 2,
  call: 8,
  dish: 6,
} as const;
export type TakeId = keyof typeof TAKES;

const TAKE_MAKERS: Record<TakeId, (seed: number) => Clip> = {
  platform,
  popStacks: (s) => pop([[212, 1, 0.07], [468, 0.5, 0.05], [905, 0.2, 0.03]], 0.6, 1500, s),
  popYokocho: (s) => pop([[286, 1, 0.09], [610, 0.7, 0.06], [1240, 0.3, 0.03]], 0.25, 2400, s + 10),
  popSpire: (s) => pop([[540, 0.7, 0.16], [1480, 0.5, 0.12], [3350, 0.25, 0.07]], 0.2, 5000, s + 20),
  popFoundry: (s) => pop([[168, 1, 0.2], [402, 0.8, 0.22], [871, 0.5, 0.15], [1630, 0.25, 0.08]], 0.4, 1800, s + 30),
  popCanopy: (s) => pop([[196, 1, 0.08], [390, 0.35, 0.05]], 0.9, 3800, s + 40),
  popVapor: (s) => pop([[330, 1, 0.1], [660, 0.4, 0.07], [990, 0.2, 0.05]], 0.3, 2800, s + 50),
  crumble,
  paving: (s) => footstep('paving', s),
  metalStep: (s) => footstep('metal', s),
  wood: (s) => footstep('wood', s),
  grass: (s) => footstep('grass', s),
  puddle: (s) => footstep('puddle', s),
  splash: (s) => splash(s, 0.8),
  drip,
  thunder,
  whale,
  bird,
  creak,
  clank,
  landing,
  call: (s) => one(call(new Rng(s * 53)), LOW_RATE, 0.6, 60, 8),
  dish: (s) => one(crockery(new Rng(s * 71)), LOW_RATE, 0.5),
};

export const FOLEY: Record<string, () => Clip> = {
  ...Object.assign({}, ...(Object.keys(TAKES) as TakeId[]).map((id) => variants(id, TAKES[id], TAKE_MAKERS[id]))),
  ping,
  shutter,
  felt,
  open: () => whoosh(420, 1500, 0.24, 1),
  close: () => whoosh(1300, 380, 0.2, 2),
  jump: () => whoosh(500, 1100, 0.2, 3),
};
