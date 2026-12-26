/** Wave vectors along each axis of a patch. */
export const FREQS = 64;
/** Seconds after which the sea repeats. Every wave runs a whole number of cycles in it. */
export const LOOP = 1200;
/** Mean direction of travel in radians, along the prevailing wind. */
export const HEADING = 0.35;

export interface Band {
  /** Metres covered by one patch. */
  span: number;
  /** Rotation of the patch against the world, so patches never line up. */
  turn: number;
  /** Wavelengths in metres. */
  longest: number;
  shortest: number;
  /** How tightly waves follow the wind; larger is narrower. */
  spread: number;
}

/** One travelling wave: complex amplitude in metres, wave vector and angular speed. */
export interface Wave {
  re: number;
  im: number;
  kx: number;
  kz: number;
  omega: number;
}

/** A small repeatable stream, so the sea looks the same every session. */
const stream = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Random wind waves between two wavelengths on a FREQS² grid of wave vectors, scaled to an RMS slope of 1. */
export function spectrum(b: Band, seed: number): Wave[] {
  const rnd = stream(seed);
  const unit = (Math.PI * 2) / b.span;
  const lo = (Math.PI * 2) / b.longest;
  const hi = (Math.PI * 2) / b.shortest;
  const waves: Wave[] = [];
  for (let j = 0; j < FREQS; j++)
    for (let i = 0; i < FREQS; i++) {
      const kx = (i - FREQS / 2) * unit;
      const kz = (j - FREQS / 2) * unit;
      const k = Math.hypot(kx, kz);
      // Gaussian amplitude and uniform phase.
      const size = Math.sqrt(-2 * Math.log(rnd()));
      const phase = rnd() * Math.PI * 2;
      const w: Wave = { re: 0, im: 0, kx, kz, omega: Math.round((Math.sqrt(9.81 * k) * LOOP) / (Math.PI * 2)) * ((Math.PI * 2) / LOOP) };
      waves.push(w);
      if (!i || !j || !k) continue;
      const facing = Math.max(0, 0.5 + 0.5 * Math.cos(Math.atan2(kz, kx) - HEADING - b.turn));
      // Phillips' equilibrium range: slope energy is spread evenly over octaves.
      const a = size * k ** -2 * facing ** b.spread * smooth(lo * 0.85, lo * 1.3, k) * (1 - smooth(hi * 0.75, hi, k));
      w.re = a * Math.cos(phase);
      w.im = a * Math.sin(phase);
    }
  const rms = Math.sqrt(waves.reduce((s, w) => s + ((w.re ** 2 + w.im ** 2) * (w.kx ** 2 + w.kz ** 2)) / 2, 0));
  for (const w of waves) {
    w.re /= rms;
    w.im /= rms;
  }
  return waves;
}

/** The `n` highest waves, tallest first. */
export const strongest = (waves: readonly Wave[], n: number): Wave[] => [...waves].sort((a, b) => b.re ** 2 + b.im ** 2 - a.re ** 2 - a.im ** 2).slice(0, n);
