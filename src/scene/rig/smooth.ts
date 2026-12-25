/** Critically damped follower: reaches its goal in about `time` seconds without overshoot. */
export class Damped {
  velocity = 0;

  constructor(public value: number) {}

  step(goal: number, time: number, dt: number): number {
    const w = 2 / Math.max(1e-4, time);
    const x = w * dt;
    const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const change = this.value - goal;
    const temp = (this.velocity + w * change) * dt;
    this.velocity = (this.velocity - w * temp) * k;
    this.value = goal + (change + temp) * k;
    return this.value;
  }

  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/** Underdamped kick that returns to zero. */
export class Kick {
  value = 0;
  velocity = 0;

  constructor(
    private readonly stiffness: number,
    private readonly damping: number,
  ) {}

  step(dt: number): number {
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) {
      this.velocity += (-this.value * this.stiffness - this.velocity * this.damping) * (dt / n);
      this.value += this.velocity * (dt / n);
    }
    return this.value;
  }
}

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export const clamp01 = (x: number): number => clamp(x, 0, 1);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Ease-in-out with zero velocity and acceleration at both ends. */
export const easeInOut = (t: number): number => {
  const x = clamp01(t);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
/** Move `a` towards `b` by at most `step`. */
export const approach = (a: number, b: number, step: number): number => (a < b ? Math.min(b, a + step) : Math.max(b, a - step));
/** The representation of angle `b` closest to `a`. */
export const nearAngle = (a: number, b: number): number => a + Math.atan2(Math.sin(b - a), Math.cos(b - a));
