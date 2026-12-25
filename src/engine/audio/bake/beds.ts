import { Rng } from '../../../model';
import { type Band, bipolar, type Clip, clamp, hz, level, loopThrough, LOW_RATE, mallet, mixIn, modal, normalize, Osc, Pole, RATE, render, smooth, spectral, Svf, TAU, white } from './dsp';
import { bubble, crockery, footfall } from './foley';
import { conversation, TONGUES } from './voices';

/** Seamless loops: weather, water, machines, crowds, animals. All at the low rate. */

const R = LOW_RATE;

/** Level a loop and round off anything that sticks out more than 15 dB. */
function loop(channels: Float32Array[], rms: number, rate = R): Clip {
  const top = rms * 5.6;
  for (const c of level(channels, rms)) for (let i = 0; i < c.length; i++) c[i] = top * Math.tanh(c[i]! / top);
  return { rate, loop: true, channels };
}
const blank = (seconds: number): Float32Array => new Float32Array(Math.round(seconds * R));

/** Pitch-class roots are baked on C, so the player can tune these to the current key. */
const C2 = 36;

/** Noise shaped by a spectrum: endless and free of audible repetition. */
function hiss(seconds: 5 | 11, bands: readonly Band[], seed: number, rms: number, stereo = 1): Clip {
  return loop(spectral(bands, seconds === 5 ? 2 ** 17 : 2 ** 18, R, new Rng(seed), stereo), rms);
}

/** Many small impacts, each a spit of noise and a ring of whatever it fell on. */
function drops(seconds: number, perSecond: number, seed: number, make: (rng: Rng) => Float32Array): Float32Array {
  const rng = new Rng(seed);
  const out = blank(seconds);
  const kinds = Array.from({ length: 48 }, () => make(rng));
  const count = Math.round(seconds * perSecond);
  // Sizes follow a power law: a carpet of small ones with a few that stand out.
  for (let i = 0; i < count; i++) mixIn(out, rng.pick(kinds), rng.next() * out.length, 0.12 + 0.9 * rng.next() ** 6, true);
  return out;
}

const tinDrop = (rng: Rng): Float32Array => {
  const f = rng.range(900, 3600);
  const x = modal(0.05, R, [[f, 1, rng.range(0.012, 0.04)], [f * 1.63, 0.5, 0.012], [rng.range(4200, 8000), 0.7, 0.004]], mallet(0.35, R, rng, 1));
  return normalize([x], 1)[0]!;
};
const clothDrop = (rng: Rng): Float32Array => {
  const x = modal(0.05, R, [[rng.range(240, 620), 1, 0.022], [rng.range(1400, 2600), 0.35, 0.007]], mallet(0.9, R, rng, 1));
  return normalize([x], 1)[0]!;
};
const puddleDrop = (rng: Rng): Float32Array => bubble(R, rng.range(900, 4200), rng.range(0.008, 0.03), rng.range(0.1, 0.6));

function lapping(seed: number, seconds: number, waves: number): Float32Array {
  const rng = new Rng(seed);
  const out = blank(seconds);
  for (let k = 0; k < waves; k++) {
    const at = ((k + rng.range(-0.3, 0.3) + 1) / waves) * out.length;
    const long = rng.range(1.4, 2.6);
    const bp = new Svf(R, 500, 0.6);
    const g = rng.range(0.5, 1);
    const wash = render(long * 1.6, R, (t, i) => {
      if (i % 32 === 0) bp.set(260 + 900 * Math.exp(-(((t - long * 0.35) / (long * 0.3)) ** 2)), 0.6);
      return bp.run(bipolar(rng)).band * smooth(0, long * 0.35, t) * Math.exp(-Math.max(0, t - long * 0.35) / (long * 0.3)) * (1 - smooth(long * 1.3, long * 1.6, t));
    });
    mixIn(out, wash, at, g, true);
    for (let b = 0; b < 9; b++) mixIn(out, bubble(R, rng.range(260, 900), rng.range(0.03, 0.1), rng.range(0.1, 0.5)), at + long * rng.range(0.3, 1.2) * R, g * rng.range(0.03, 0.14), true);
  }
  return out;
}

/** Sounds of a crowd, thinned to what gets through a wall of people or a curtain. */
const muffle = (x: Float32Array, f: number): Float32Array => {
  const lp = new Svf(R, f, 0.6);
  return loopThrough(x, (v) => lp.run(v).low);
};

/** `x` once around the loop at another speed: the same people, but nobody would know. */
const again = (x: Float32Array, speed: number, n: number): Float32Array => {
  const turns = Math.max(1, Math.round((speed * n) / x.length));
  const step = (turns * x.length) / n;
  return Float32Array.from({ length: n }, (_, i) => {
    const at = i * step;
    const k = Math.floor(at);
    const f = at - k;
    return x[k % x.length]! * (1 - f) + x[(k + 1) % x.length]! * f;
  });
};

let talk: Float32Array[] | undefined;

/** Hundreds of people who all have something to say. */
function babble(seed: number, seconds: number, groups: number, sides: number): Float32Array[] {
  const rng = new Rng(seed);
  talk ??= TONGUES.map((t, k) => conversation(new Rng(90 + k), t, 4, 14));
  const n = Math.round(seconds * R);
  const out = Array.from({ length: sides }, () => new Float32Array(n));
  for (let k = 0; k < groups; k++) {
    const x = again(talk[k % talk.length]!, rng.range(0.84, 1.2), n);
    const pan = rng.next();
    const gain = 0.3 + 0.7 * rng.next() ** 2;
    const at = rng.next() * n;
    out.forEach((o, side) => mixIn(o, x, at, gain * (sides === 1 ? 1 : side ? Math.sin((pan * Math.PI) / 2) : Math.cos((pan * Math.PI) / 2)), true));
  }
  return out;
}

const tongue = (k: number) => (): Clip => loop([muffle(conversation(new Rng(300 + k), TONGUES[k]!, 3, 17), 5200)], 0.085);

function chorus(count: number, seconds: number, seed: number, voice: (rng: Rng) => { chirp: Float32Array; every: number; gain: number }): [Float32Array, Float32Array] {
  const rng = new Rng(seed);
  const l = blank(seconds);
  const r = blank(seconds);
  for (let k = 0; k < count; k++) {
    const { chirp, every, gain } = voice(rng);
    const pan = rng.next();
    // A whole number of calls per loop keeps each animal steady across the seam.
    const calls = Math.max(1, Math.round(seconds / every));
    const phase = rng.next() * every;
    for (let i = 0; i < calls; i++) {
      if (rng.chance(0.12)) continue;
      const at = (((i + rng.range(-0.04, 0.04) + 1) / calls) * seconds + phase) * R;
      const g = gain * rng.range(0.7, 1);
      mixIn(l, chirp, at % l.length, g * Math.cos((pan * Math.PI) / 2), true);
      mixIn(r, chirp, at % l.length, g * Math.sin((pan * Math.PI) / 2), true);
    }
  }
  return [l, r];
}

/** Slow periodic wobble for machine loops: whole cycles per loop. */
const lfo = (i: number, n: number, cycles: number, phase = 0): number => Math.sin(TAU * ((cycles * i) / n + phase));

const comb = (midi: number, count: number, amp: (n: number) => number, width: number): Band[] => Array.from({ length: count }, (_, i) => ({ f: hz(midi) * (i + 1), width: width * (i + 1) ** 0.6, amp: amp(i + 1) }));

export const BEDS = {
  /** Rain over a whole district. At the full rate: its sheen lives above 10 kHz. */
  rainWash: () => loop(spectral([{ f: 2600, width: 2400, amp: 1 }, { f: 700, width: 420, amp: 0.55 }, { f: 6200, width: 2600, amp: 0.42 }, { f: 11_000, width: 4200, amp: 0.26 }], 2 ** 18, RATE, new Rng(11), 1), 0.1, RATE),
  /** Rain on tin, rails and puddles within arm's reach. */
  rainNear: () => {
    const side = (s: number) => {
      const x = drops(9.5, 330, s, tinDrop);
      const y = drops(9.5, 170, s + 1, puddleDrop);
      return x.map((v, i) => v * 0.6 + y[i]! * 0.4);
    };
    return loop([side(21), side(23)], 0.07);
  },
  /** Rain on an awning or umbrella overhead. */
  rainCover: () => loop([drops(8.3, 260, 31, clothDrop), drops(8.3, 260, 32, clothDrop)], 0.08),
  /** Moving air, to be swept by a filter. */
  wind: () => hiss(11, [{ f: 330, width: 260, amp: 1 }, { f: 900, width: 700, amp: 0.34 }, { f: 90, width: 60, amp: 0.8 }, { f: 2600, width: 1500, amp: 0.07 }], 41, 0.12),
  sea: () => loop([lapping(51, 23, 9), lapping(52, 23, 9)], 0.08),
  /** One spot of quay wall. */
  laps: () => loop([lapping(55, 13, 8)], 0.1),
  /** Far traffic, plant rooms and ten thousand windows. */
  city: () => hiss(11, [{ f: 62, width: 26, amp: 1 }, { f: 170, width: 90, amp: 0.55 }, { f: 480, width: 260, amp: 0.2 }, { f: 50, width: 0.4, amp: 1.2 }, { f: 100, width: 0.5, amp: 0.8 }, { f: 1300, width: 700, amp: 0.045 }], 61, 0.11),
  /** Dust in the groove. */
  crackle: () => {
    const rng = new Rng(71);
    const side = () => {
      const x = blank(9);
      for (let i = 0; i < 100; i++) mixIn(x, modal(0.012, R, [[rng.range(900, 5200), 1, 0.004]], mallet(0.2, R, rng, 1)), rng.next() * x.length, rng.next() ** 5 * 9, true);
      const lp = new Pole(R, 5000);
      const hiss = loopThrough(white(x.length, rng), (v) => lp.run(v) * 0.006);
      return x.map((v, i) => v + hiss[i]!);
    };
    return loop([side(), side()], 0.012);
  },
  /** A sign's transformer: mains hum, a rasp on top, now and then a stutter. */
  neon: () => {
    const rng = new Rng(81);
    const n = Math.round(R * 6);
    const osc = new Osc(0);
    const hp = new Svf(R, 700, 0.8);
    const lp = new Pole(R, 5200);
    const gaps = Array.from({ length: 3 }, () => ({ at: rng.next() * n, len: rng.range(0.04, 0.12) * R }));
    const x = loopThrough(new Float32Array(n), (_, i) => {
      const s = osc.saw(100 / R);
      const cut = gaps.some((g) => i > g.at && i < g.at + g.len) ? 0.15 : 1;
      return (lp.run(hp.run(Math.tanh(s * 3)).high) * (0.55 + 0.12 * lfo(i, n, 7)) + 0.3 * Math.sin((TAU * 100 * i) / R) + 0.18 * Math.sin((TAU * 200 * i) / R)) * cut;
    });
    return loop([x], 0.1);
  },
  steam: () => hiss(5, [{ f: 5200, width: 2600, amp: 1 }, { f: 2200, width: 900, amp: 0.4 }], 91, 0.09, 0),
  /** Oil in a wide pan. */
  sizzle: () => {
    const rng = new Rng(95);
    const x = drops(7.3, 620, 96, (r) => normalize([modal(0.012, R, [[r.range(2800, 9000), 1, 0.004]], mallet(0.2, R, r, 1))], 1)[0]!);
    const hp = new Svf(R, 3600, 0.7);
    const n = x.length;
    const bed = loopThrough(white(n, rng), (v, i) => hp.run(v).high * 0.05 * (1 + 0.5 * lfo(i, n, 3) + 0.3 * lfo(i, n, 11, 0.3)));
    for (const at of [1.3, 1.52, 4.9]) mixIn(x, modal(0.4, R, [[2350, 1, 0.3], [4120, 0.6, 0.2], [6020, 0.3, 0.1]], mallet(0.5, R, rng, 0.4)), at * R, 1.6, true);
    return loop([x.map((v, i) => v + bed[i]!)], 0.07);
  },
  /** A market crowd close up. */
  market: () => {
    const out = babble(100, 17, 11, 2).map((x) => muffle(x, 3000));
    // Bowls and lids somewhere at the back.
    const rng = new Rng(109);
    for (let k = 0; k < 26; k++) mixIn(out[rng.int(2)]!, crockery(rng), rng.next() * out[0]!.length, rng.range(0.02, 0.09), true);
    return loop(out, 0.09);
  },
  /** A few voices behind a curtain. */
  izakaya: () => {
    const rng = new Rng(160);
    const out = conversation(rng, TONGUES[1]!, 5, 13);
    mixIn(out, conversation(rng, TONGUES[4]!, 3, 13), 0, 0.7, true);
    for (let k = 0; k < 9; k++) mixIn(out, crockery(rng), rng.next() * out.length, rng.range(0.1, 0.35), true);
    return loop([muffle(out, 1300)], 0.09);
  },
  /** Three people talking nearby, one bed for each language. */
  tongue0: tongue(0),
  tongue1: tongue(1),
  tongue2: tongue(2),
  tongue3: tongue(3),
  tongue4: tongue(4),
  /** A knot of people some way off. */
  murmur: () => loop([muffle(babble(120, 19, 14, 1)[0]!, 2100)], 0.085),
  /** The whole street at once: words are gone, the roar is left. */
  throng: () => {
    const n = 2 ** 19;
    const out = babble(130, n / R, 24, 2).map((x) => muffle(x, 1500));
    const roar = spectral([{ f: 420, width: 260, amp: 1 }, { f: 1100, width: 500, amp: 0.3 }], n, R, new Rng(131), 1);
    level(out, 0.1);
    level(roar, 0.05);
    return loop(out.map((x, side) => x.map((v, i) => v + roar[side]![i]!)), 0.09);
  },
  /** A dozen pairs of shoes on wet paving. */
  shoes: () => {
    const rng = new Rng(141);
    const n = Math.round(R * 12);
    const out = new Float32Array(n);
    const feet = Array.from({ length: 6 }, (_, k) => footfall(k % 3 === 2 ? 'puddle' : 'paving', 40 + k, R));
    for (let k = 0; k < 12; k++) {
      const steps = Math.round(12 * rng.range(1.65, 2.1));
      const [phase, gain] = [rng.next(), rng.range(0.25, 1)];
      for (let i = 0; i < steps; i++) mixIn(out, rng.pick(feet), (((i + phase + rng.range(-0.03, 0.03) + 1) / steps) * n) % n, gain * rng.range(0.7, 1), true);
    }
    return loop([out], 0.05);
  },
  /** Blast furnace: a throat of fire over grinding rollers. */
  furnace: () => {
    const rng = new Rng(171);
    const n = Math.round(R * 9);
    const lp = new Svf(R, 210, 0.8);
    const mid = new Svf(R, 640, 1.2);
    let flicker = 0;
    const x = loopThrough(white(n, rng), (v, i) => {
      flicker += (v - flicker) * 0.0009;
      const f = clamp(0.8 + flicker * 9, 0.2, 1.8);
      return lp.run(v).low * 1.4 * f + mid.run(v).band * 0.16 * f * (1 + 0.6 * lfo(i, n, 13)) + 0.1 * Math.sin((TAU * 48 * i) / R) * (1 + 0.3 * lfo(i, n, 5));
    });
    return loop([x], 0.13);
  },
  /** Fans and compressors on a wall. */
  plant: () => hiss(5, [...comb(35, 9, (n) => 0.9 * n ** -1.1, 0.4), { f: 820, width: 380, amp: 0.3 }, { f: 230, width: 90, amp: 0.4 }], 181, 0.1, 0),
  crickets: () =>
    loop(
      chorus(9, 13, 191, (rng) => {
        const f = rng.range(3900, 5300);
        const pulses = 3 + rng.int(2);
        const rate = rng.range(26, 34);
        const chirp = render(pulses / rate, R, (t) => Math.sin(TAU * f * t) * Math.max(0, Math.sin(TAU * rate * 0.5 * t) ** 2) ** 1.6 * Math.sin((Math.PI * t * rate) / pulses) ** 0.4);
        return { chirp, every: rng.range(0.42, 0.95), gain: rng.next() ** 2 * 0.9 + 0.1 };
      }),
      0.05,
    ),
  frogs: () =>
    loop(
      chorus(5, 17, 201, (rng) => {
        const f = rng.range(420, 980);
        const rate = rng.range(28, 62);
        const a = new Svf(R, f, 9);
        const b = new Svf(R, f * 2.3, 8);
        const len = rng.range(0.16, 0.42);
        const chirp = render(len, R, (t, i) => {
          const pulse = Math.floor((i * rate) / R) !== Math.floor(((i - 1) * rate) / R) ? 1 : 0;
          return (a.run(pulse).band + b.run(pulse).band * 0.35) * Math.sin(Math.PI * clamp(t / len, 0, 1)) ** 0.5;
        });
        normalize([chirp], 1);
        return { chirp, every: rng.range(1.3, 4.2), gain: rng.range(0.25, 1) };
      }),
      0.05,
    ),
  /** Lit water with something alive in it. In key. */
  shimmer: () => {
    const rng = new Rng(211);
    const [l, r] = spectral([...comb(C2 + 24, 3, (n) => n ** -2, 1.4), ...comb(C2 + 31, 2, (n) => 0.7 * n ** -2, 1.6), { f: 5200, width: 1700, amp: 0.012 }], 2 ** 18, R, rng, 1);
    level([l, r], 0.05);
    for (let k = 0; k < 34; k++) {
      const m = C2 + 36 + rng.pick([0, 7, 12, 14, 19, 24]);
      const x = modal(1.6, R, [[hz(m), 1, 1.3], [hz(m) * 2.01, 0.2, 0.5]], mallet(5, R, rng, 0));
      normalize([x], 1);
      const pan = rng.next();
      const at = rng.next() * l.length;
      const g = rng.range(0.03, 0.12);
      mixIn(l, x, at, g * (1 - pan), true);
      mixIn(r, x, at, g * pan, true);
    }
    return loop([l, r], 0.07);
  },
  /** Landing pad turbines at idle. In key. */
  skyport: () => hiss(5, [...comb(C2, 14, (n) => (n % 3 === 0 ? 1.4 : 0.8) * n ** -0.95, 0.5), { f: 1650, width: 60, amp: 0.1 }, { f: 1100, width: 700, amp: 0.3 }], 221, 0.1, 0.5),
  /** Hovering vehicle passing by. */
  flyer: () => {
    const n = Math.round(R * 4);
    const rng = new Rng(231);
    const a = new Osc(0);
    const b = new Osc(0.4);
    const lp = new Svf(R, 1500, 0.8);
    const air = new Svf(R, 900, 0.6);
    const x = loopThrough(white(n, rng), (v, i) => {
      const s = a.saw(92 / R) * 0.5 + b.saw(138.5 / R) * 0.4;
      return lp.run(s).low * (1 + 0.25 * lfo(i, n, 44)) + air.run(v).band * 0.35 + 0.09 * Math.sin((TAU * 740 * i) / R) + 0.05 * Math.sin((TAU * 1111 * i) / R);
    });
    return loop([x], 0.11);
  },
  /** Hot pool, jets on. */
  bath: () => {
    const rng = new Rng(241);
    const x = blank(8);
    for (let k = 0; k < 420; k++) mixIn(x, bubble(R, rng.range(210, 1300), rng.range(0.015, 0.07), rng.range(0.1, 0.7)), rng.next() * x.length, rng.range(0.05, 0.4), true);
    const lp = new Svf(R, 700, 0.6);
    const wash = loopThrough(white(x.length, rng), (v) => lp.run(v).low * 0.12);
    return loop([x.map((v, i) => v + wash[i]!)], 0.09);
  },
  /** Wind across wires and masts. In key. */
  wires: () => hiss(11, [{ f: hz(C2 + 24), width: 5, amp: 1 }, { f: hz(C2 + 31), width: 8, amp: 0.6 }, { f: hz(C2 + 43), width: 16, amp: 0.2 }, { f: 500, width: 300, amp: 0.14 }], 251, 0.08),
  /** A wall of light the height of a building. In key. */
  advert: () => hiss(11, [...comb(C2, 7, (n) => n ** -1.2, 0.9), ...comb(C2 + 7, 4, (n) => 0.5 * n ** -1.3, 1.2), { f: 3100, width: 900, amp: 0.02 }], 261, 0.09),
} satisfies Record<string, () => Clip>;

export type BedId = keyof typeof BEDS;
