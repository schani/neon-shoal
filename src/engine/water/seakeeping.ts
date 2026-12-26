import type { Wave } from './spectrum';

/** A hull as the sea feels it: metres from stem to stern, across and down into the water, and seconds in which it rolls to and fro. */
export interface Body {
  length: number;
  beam: number;
  draught: number;
  roll: number;
}

const G = 9.81;
/** Damping of the roll, as a share of what would stop it from swinging back. */
const HOLD = 0.14;
/** Numbers kept for a wave: heave, pitch and roll, each in and out of step with it. */
const KEPT = 6;
/** Waves that do less than this share of what the strongest does are left out. */
const FELT = 0.06;
/** Seconds between two looks at how the waves meet the hull, and in which it settles into what they do then. */
const LOOK = 0.4;
const EASE = 0.5;

/**
 * What waves do to a hull under way. They are averaged over its length and lift it, pitch it and roll it each with its own delay, by the closed
 * forms of Jensen, Mansour and Olsen (Ocean Engineering 31, 2004) as in Fossen's Marine Systems Simulator (MIT, waveresponse345.m).
 */
export class Ride {
  /** Metres up, radians bow up, radians to starboard. */
  heave = 0;
  pitch = 0;
  roll = 0;
  private readonly answers: Float32Array;
  /** Those waves that move this hull. */
  private felt: number[] = [];
  /** Heading and speed that the answers are for. */
  private readonly met = { dx: 0, dz: 0, speed: 0 };
  private since = Infinity;

  constructor(
    private readonly body: Body,
    private readonly waves: readonly Wave[],
  ) {
    this.answers = new Float32Array(waves.length * KEPT);
  }

  /** `x`, `z` and the unit vector `dx`, `dz` ahead are in the frame of the waves, `time` is theirs. `size`: metres for one of theirs. */
  update(dt: number, x: number, z: number, dx: number, dz: number, speed: number, time: number, size: number): void {
    const { waves, answers } = this;
    const first = this.since === Infinity;
    if ((this.since += dt) > LOOK) {
      // Not all hulls in the same frame.
      this.since = first ? (Math.abs(x * 7.3 + z) % 1) * LOOK : 0;
      const { met } = this;
      if (first || Math.abs(dx * met.dz - dz * met.dx) > 0.02 || Math.abs(speed - met.speed) > 0.05) this.meet(dx, dz, speed);
    }
    let [heave, pitch, roll] = [0, 0, 0];
    for (const i of this.felt) {
      const [w, k] = [waves[i]!, i * KEPT];
      const a = w.kx * x + w.kz * z - w.omega * time;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      heave += answers[k]! * c + answers[k + 1]! * s;
      pitch += answers[k + 2]! * c + answers[k + 3]! * s;
      roll += answers[k + 4]! * c + answers[k + 5]! * s;
    }
    const e = first ? 1 : 1 - Math.exp(-dt / EASE);
    this.heave += (heave * size - this.heave) * e;
    this.pitch += (pitch * size - this.pitch) * e;
    this.roll += (roll * size - this.roll) * e;
  }

  /** How every wave is answered on this heading, at this speed. */
  private meet(dx: number, dz: number, speed: number): void {
    const { length, beam, draught, roll } = this.body;
    Object.assign(this.met, { dx, dz, speed });
    const swing = (Math.PI * 2) / roll;
    // To port of the way ahead, as in the scene.
    const [px, pz] = [dz, -dx];
    this.waves.forEach((w, i) => {
      const k = Math.hypot(w.kx, w.kz);
      const [along, across] = [w.kx * dx + w.kz * dz, w.kx * px + w.kz * pz];
      const met = Math.max(0.05, Math.abs(w.omega - along * speed));
      const alpha = Math.max(0.2, met / w.omega);
      const sigma = Math.max(1e-3, (Math.abs(along) * length) / 2);
      const down = Math.exp(-k * draught);
      const thrown = 2 * Math.sin(Math.min(Math.PI / 2, (k * beam * alpha ** 2) / 2)) * Math.exp(-k * draught * alpha ** 2);
      const f = Math.sqrt((1 - k * draught) ** 2 + (thrown ** 2 / (k * beam * alpha ** 3)) ** 2);
      // Waves shorter than the hull is wide lift one side while they lower the other.
      const wide = Math.max(1e-3, (Math.abs(across) * beam) / 2);
      const even = (down * f * Math.sin(wide)) / wide;
      const lift = (even * Math.sin(sigma)) / sigma;
      const tilt = ((even * 6) / length / sigma) * (Math.sin(sigma) / sigma - Math.cos(sigma)) * -Math.sign(along);
      const own = Math.sqrt(G / (2 * draught));
      const damp = Math.min(1.2, (thrown ** 2 / (beam * alpha ** 3)) * Math.sqrt(1 / (8 * k ** 3 * draught)));
      const list = -across * down * Math.max(0, 1 - (wide / 2.2) ** 2);
      const out = this.answers;
      // Amplitude times cosine or sine of the wave, `late` behind it.
      const keep = (at: number, size: number, natural: number, damping: number, sine: boolean) => {
        const [near, far] = [natural ** 2 - met ** 2, 2 * damping * natural * met];
        // `a` runs backwards in time, unless the hull outruns the wave.
        const late = Math.atan2(far, near) * (w.omega >= along * speed ? 1 : -1);
        const gain = (size * natural ** 2) / Math.hypot(near, far);
        // With re cos a - im sin a for the height, the slope goes with -(re sin a + im cos a).
        const [re, im] = sine ? [w.im, -w.re] : [w.re, w.im];
        const [c, s] = [Math.cos(late), Math.sin(late)];
        out[at] = gain * (re * c - im * s);
        out[at + 1] = gain * (-re * s - im * c);
      };
      keep(i * KEPT, lift, own, damp, false);
      keep(i * KEPT + 2, tilt, own, damp, true);
      keep(i * KEPT + 4, list, swing, HOLD, true);
    });
    const { answers } = this;
    const size = (i: number) => Math.hypot(answers[i * KEPT]!, answers[i * KEPT + 1]!) + (Math.hypot(answers[i * KEPT + 2]!, answers[i * KEPT + 3]!) * length + Math.hypot(answers[i * KEPT + 4]!, answers[i * KEPT + 5]!) * beam) / 2;
    const sizes = this.waves.map((_, i) => size(i));
    const least = Math.max(...sizes) * FELT;
    this.felt = sizes.flatMap((v, i) => (v > least ? [i] : []));
  }
}
