// Folds of heavy cloth: a square sheet, a little too wide for the body it lies on, is let go and buckles. It repeats in both directions.

/** Cells along an edge. */
export const DRAPE = 256;
/** How much too large the sheet is: across, along. */
const SPARE = [0.07, 0.008];
const BEND = 0.07;
const WEIGHT = 1e-5;
const [STEPS, STEP, DRAG] = [3000, 0.5, 0.985];

/** Height above the body, in cells. */
export function drape() {
  const N = DRAPE;
  let state = 7919;
  const random = () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  /** Waves of `lo` to `hi` periods in all directions. */
  const waves = (n, lo, hi) => {
    const w = Array.from({ length: n }, () => {
      let [a, b] = [0, 0];
      do [a, b] = [Math.round((random() * 2 - 1) * hi), Math.round((random() * 2 - 1) * hi)];
      while (Math.hypot(a, b) < lo);
      return [a, b, random() * Math.PI * 2];
    });
    return (x, y) => w.reduce((t, [a, b, p]) => t + Math.sin(((a * x + b * y) / N) * Math.PI * 2 + p), 0) / Math.sqrt(n);
  };
  const [broad, long, small] = [waves(6, 1, 3), waves(6, 1, 3), waves(24, 4, 14)];
  const grid = () => new Float32Array(N * N);
  const [at, speed, force, curl] = [0, 1, 2, 3].map(() => [grid(), grid(), grid()]);
  const [restX, restY, skew] = [grid(), grid(), grid()];
  const size = SPARE.map((s) => N * (1 - s));
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      [at[0][i], at[1][i], at[2][i]] = [x * (1 - SPARE[0]), y * (1 - SPARE[1]), 0.4 + 0.3 * small(x, y)];
      [restX[i], restY[i], skew[i]] = [1 + SPARE[0] * 0.9 * broad(x, y), 1 + SPARE[1] * 0.9 * long(x, y), 0.05 * long(y, x)];
    }
  const [X, Y, Z] = at;
  const [FX, FY, FZ] = force;
  const pull = (i, j, ox, oy, rest, stiff) => {
    const [dx, dy, dz] = [X[j] + ox - X[i], Y[j] + oy - Y[i], Z[j] - Z[i]];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const f = (stiff * (l - rest)) / l;
    FX[i] += f * dx;
    FY[i] += f * dy;
    FZ[i] += f * dz;
    FX[j] -= f * dx;
    FY[j] -= f * dy;
    FZ[j] -= f * dz;
  };
  /** How far each point is from the middle of its neighbours; `seam` is what a step over the edge adds. */
  const bent = (from, to, seamX, seamY) => {
    for (let y = 0; y < N; y++) {
      const [up, down] = [((y + 1) % N) * N, ((y + N - 1) % N) * N];
      for (let x = 0; x < N; x++) {
        const [right, left] = [(x + 1) % N, (x + N - 1) % N];
        const over = (right ? 0 : seamX) - (x ? 0 : seamX) + (up ? 0 : seamY) - (y ? 0 : seamY);
        to[y * N + x] = from[y * N + right] + from[y * N + left] + from[up + x] + from[down + x] + over - 4 * from[y * N + x];
      }
    }
  };
  const twice = grid();
  for (let t = 0; t < STEPS; t++) {
    for (const f of force) f.fill(0);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [right, up] = [(x + 1) % N, (y + 1) % N];
        const [ox, oy] = [right ? 0 : size[0], up ? 0 : size[1]];
        const [i, a, b, c] = [y * N + x, y * N + right, up * N + x, up * N + right];
        pull(i, a, ox, 0, restX[i], 0.5);
        pull(i, b, 0, oy, restY[i], 0.5);
        pull(i, c, ox, oy, Math.SQRT2 * (1 + skew[i]), 0.15);
        pull(a, b, -ox, oy, Math.SQRT2 * (1 - skew[i]), 0.15);
      }
    for (let a = 0; a < 3; a++) {
      bent(at[a], curl[a], a === 0 ? size[0] : 0, a === 1 ? size[1] : 0);
      bent(curl[a], twice, 0, 0);
      const [p, v, f] = [at[a], speed[a], force[a]];
      for (let i = 0; i < p.length; i++) {
        v[i] = (v[i] + (f[i] - BEND * twice[i] - (a === 2 ? WEIGHT : 0)) * STEP) * DRAG;
        p[i] += v[i] * STEP;
      }
    }
    for (let i = 0; i < Z.length; i++)
      if (Z[i] < 0) {
        Z[i] = 0;
        speed[2][i] = Math.max(0, speed[2][i]);
        speed[0][i] *= 0.9;
        speed[1][i] *= 0.9;
      }
  }
  return Z;
}
