import type { Rng } from '../../../model';
import { bipolar, clamp, LOW_RATE, mixIn, Osc, Pole, render, smooth, Svf, TAU } from './dsp';

/** Speech in languages nobody speaks: a glottis, four formants and the habits of a tongue. */

const R = LOW_RATE;

/** First three formants in Hz. */
const VOWELS = {
  a: [740, 1180, 2500],
  e: [500, 1850, 2520],
  i: [300, 2250, 3000],
  o: [480, 860, 2450],
  u: [320, 900, 2300],
  y: [320, 1650, 2250],
  ə: [500, 1450, 2450],
  ɔ: [600, 920, 2480],
} as const;
type Vowel = keyof typeof VOWELS;

/** How a syllable begins: stop, hiss, hum, glide, or straight with the vowel. */
type Onset = 's' | 'f' | 'n' | 'l' | '-';

interface Tongue {
  vowels: readonly Vowel[];
  onsets: readonly Onset[];
  /** Syllables per second. */
  rate: number;
  /** 0 every syllable takes the same time, 1 long and short ones alternate. */
  stress: number;
  /** Share of syllables that end in a hum. */
  coda: number;
  /** Pitch over one syllable from 0 to 1, as ratios of the speaker's own; one is chosen for each syllable. */
  tones: readonly (readonly [from: number, to: number])[];
  /** Fall of the voice over a phrase. */
  fall: number;
}

/** Five languages heard on this shoal. */
export const TONGUES: readonly Tongue[] = [
  // Tonal, clipped, full of hums.
  { vowels: ['a', 'e', 'u', 'ɔ', 'i', 'y'], onsets: ['s', 's', 'n', 'l', 'f', '-'], rate: 4.6, stress: 0.1, coda: 0.42, tones: [[1.24, 1.24], [0.94, 1.22], [1.28, 0.8], [0.8, 0.76], [1.02, 1]], fall: 0.08 },
  // Even and quick, vowels on every beat.
  { vowels: ['a', 'i', 'u', 'e', 'o'], onsets: ['s', 's', 'n', 'f', 'l'], rate: 7.4, stress: 0, coda: 0.1, tones: [[0.96, 0.98], [1.1, 1.12], [1.12, 0.98]], fall: 0.16 },
  // Long stressed vowels, much hissing.
  { vowels: ['a', 'ə', 'ə', 'o', 'i', 'y'], onsets: ['f', 'f', 's', 'l', 'n', '-'], rate: 5, stress: 0.65, coda: 0.24, tones: [[1.06, 0.98], [1.16, 1.02], [0.92, 0.94]], fall: 0.26 },
  // Singing: every phrase climbs and rolls.
  { vowels: ['a', 'e', 'o', 'a', 'i'], onsets: ['l', 'n', 's', 'l', '-'], rate: 6.2, stress: 0.35, coda: 0.12, tones: [[0.96, 1.2], [1.2, 1.04], [1.04, 1.16], [1.16, 0.86]], fall: 0.12 },
  // Deep in the throat, slow, with stops like dropped crates.
  { vowels: ['ɔ', 'u', 'ə', 'a'], onsets: ['s', 's', 's', 'n', 'l'], rate: 4.1, stress: 0.4, coda: 0.3, tones: [[1, 0.96], [0.9, 0.9], [1.12, 0.94]], fall: 0.2 },
];

interface Speaker {
  pitch: number;
  /** Shorter throats sound brighter. */
  tract: number;
  breath: number;
}

const speaker = (rng: Rng): Speaker => {
  const low = rng.chance(0.5);
  return { pitch: low ? rng.range(92, 138) : rng.range(168, 238), tract: low ? rng.range(0.94, 1.03) : rng.range(1.1, 1.2), breath: rng.range(0.03, 0.1) };
};

/** One phrase in one breath. `loud` 1 is a shout across the street with its last vowel drawn out. */
function say(rng: Rng, who: Speaker, tongue: Tongue, syllables: number, loud = 0): Float32Array {
  const seq = Array.from({ length: syllables + 1 }, (_, k) => {
    const last = k >= syllables - 1;
    return {
      v: VOWELS[rng.pick(tongue.vowels)],
      onset: rng.pick(tongue.onsets),
      place: rng.pick([800, 1700, 3400]),
      hum: rng.chance(tongue.coda),
      tone: rng.pick(tongue.tones),
      force: rng.range(0.6, 1),
      seconds: ((1 + (k % 2 ? -1 : 1) * tongue.stress * 0.5 + rng.range(-0.12, 0.12)) * (last ? 1.5 + loud * 2.6 : 1) * (1 + loud * 0.25)) / tongue.rate,
    };
  });
  const asks = rng.chance(0.24);
  const starts = seq.map((_, k) => seq.slice(0, k).reduce((sum, s) => sum + s.seconds, 0));
  const length = starts[syllables]!;
  const glottis = new Osc(rng.next());
  // Raised voices are rich in overtones.
  const tilt = new Pole(R, 1100 + 1900 * loud);
  const formants = [new Svf(R), new Svf(R), new Svf(R), new Svf(R, 3500 * who.tract, 9)] as const;
  const noise = new Svf(R);
  const weights = [1, 0.62, 0.34, 0.16];
  let k = 0;
  let wander = 0;
  let f0 = who.pitch;
  return render(length + 0.05, R, (t, i) => {
    while (k < syllables - 1 && t >= starts[k + 1]!) k++;
    const s = seq[k]!;
    const next = seq[k + 1]!;
    const x = (t - starts[k]!) / s.seconds;
    const into = t - starts[k]!;
    if (i % 32 === 0) {
      const m = smooth(0.62, 1, x) * 0.7;
      const open = s.onset === 'n' ? smooth(0.045, 0.085, into) : 1;
      const rolled = s.onset === 'l' ? 1 - 0.3 * Math.exp(-(((into - 0.02) / 0.03) ** 2)) : 1;
      for (let j = 0; j < 3; j++) formants[j]!.set((s.v[j]! * (1 - m) + next.v[j]! * m) * who.tract * (j === 0 ? 0.45 + 0.55 * open : rolled), [6, 9, 10][j]!);
      wander += (rng.range(-1, 1) - wander) * 0.08;
      const line = 1 + tongue.fall * (0.5 - t / length) + (asks ? 0.3 * smooth(0.75, 1, t / length) : 0);
      const drawn = loud * smooth(0.3, 1, x) * (k === syllables - 1 ? 1 : 0);
      f0 = who.pitch * (1 + 0.42 * loud) * line * (s.tone[0] + (s.tone[1] - s.tone[0]) * smooth(0.1, 0.9, x)) * (1 + 0.02 * wander + drawn * 0.03 * Math.sin(TAU * 5.6 * t));
    }
    // Lips and teeth.
    const shut = s.onset === 's' ? smooth(0.05, 0.062, into) : s.onset === 'f' ? smooth(0.05, 0.09, into) : s.onset === 'n' ? 0.35 + 0.65 * smooth(0.045, 0.085, into) : smooth(-0.01, 0.02, into);
    const tail = s.hum ? 1 - 0.68 * smooth(0.72, 0.86, x) : 1;
    const arch = Math.sin(Math.PI * clamp(0.12 + x * 0.86, 0, 1)) ** 0.55;
    const source = tilt.run(glottis.saw(f0 / R)) + bipolar(rng) * who.breath;
    let voice = 0;
    for (let j = 0; j < 4; j++) voice += formants[j]!.run(source).band * weights[j]! * (j && s.hum ? tail : 1);
    let hiss = 0;
    if (s.onset === 's' && into > 0.044 && into < 0.075) hiss = noise.set(s.place, 1.4).run(bipolar(rng)).band * Math.exp(-(into - 0.044) / 0.008) * 0.8;
    else if (s.onset === 'f' && into < 0.1) hiss = noise.set(s.place + 2400, 1.2).run(bipolar(rng)).band * Math.sin((Math.PI * into) / 0.1) * 0.3;
    return (voice * shut * arch * tail * s.force + hiss * s.force) * (1 - smooth(length - 0.03, length + 0.02, t));
  });
}

/** Three "ha"s and more, each lower than the last. */
function laugh(rng: Rng, who: Speaker): Float32Array {
  const tongue: Tongue = { vowels: ['a'], onsets: ['f'], rate: 5.4, stress: 0, coda: 0, tones: [[1.3, 1.02]], fall: 0.7 };
  return say(rng, { ...who, pitch: who.pitch * 1.35, breath: 0.22 }, tongue, 3 + rng.int(5));
}

/** Friends who take turns, talk over each other and laugh, as a loop. */
export function conversation(rng: Rng, tongue: Tongue, people: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * R));
  const all = Array.from({ length: people }, () => speaker(rng));
  let who = 0;
  let at = 0;
  while (at < seconds - 0.8) {
    const phrases = 1 + rng.int(3);
    for (let p = 0; p < phrases && at < seconds - 0.8; p++) {
      const x = say(rng, all[who]!, tongue, 3 + rng.int(9));
      mixIn(out, x, at * R, 0.75 + 0.25 * rng.next(), true);
      at += x.length / R + rng.range(0.08, 0.4);
    }
    if (rng.chance(0.22)) for (const p of all) if (rng.chance(0.6)) mixIn(out, laugh(rng, p), (at + rng.range(-0.3, 0.3) + seconds) * R % out.length, 0.6, true);
    who = (who + 1 + rng.int(people - 1)) % people;
    at += rng.range(-0.25, 0.7);
  }
  return out;
}

/** What someone shouts who has fish to sell. */
export function call(rng: Rng): Float32Array {
  const tongue = rng.pick(TONGUES);
  const who = speaker(rng);
  const first = say(rng, who, tongue, 2 + rng.int(3), 1);
  if (rng.chance(0.45)) return first;
  const again = say(rng, who, tongue, 2, 1);
  const out = new Float32Array(first.length + again.length + Math.round(0.12 * R));
  mixIn(out, first, 0);
  mixIn(out, again, out.length - again.length, 0.85);
  return out;
}
