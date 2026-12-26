import { Mat, type MeshWriter } from '../../../../engine';
import { slackAt } from './shapes';

type V3 = readonly [number, number, number];

/** Mooring rope between two points of the writer's frame. */
export function rope(w: MeshWriter, a: V3, b: V3, sag: number): void {
  w.stream('detail').surface(Mat.fabric, 0x8f8468, { wear: 0.8 }).cable(a, b, sag, 0.014, 5);
}

/** Netting over n × rows knots: threads run down slantwise from every second knot of the first row, `odd` or even, and turn back at the sides. */
function threads(w: MeshWriter, at: (i: number, j: number) => V3, n: number, rows: number, odd: 0 | 1): void {
  for (let i = odd; i <= n; i += 2) for (const way of [-1, 1]) {
    if (i + way < 0 || i + way > n) continue;
    w.tube(Array.from({ length: rows + 1 }, (_, j) => {
      const k = (((i + way * j) % (2 * n)) + 2 * n) % (2 * n);
      return at(k > n ? 2 * n - k : k, j);
    }), 0.0035, 3);
  }
}

/** Fishing net hung between a and b, gathered in swags, with cork floats along the head line. */
export function net(w: MeshWriter, a: V3, b: V3, drop: number, seed: number): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(6, Math.round(l / 0.17));
  const rows = Math.max(4, Math.round(drop / 0.2));
  const out: V3 = [-(b[2] - a[2]) / l, 0, (b[0] - a[0]) / l];
  const at = (i: number, j: number): V3 => {
    const [u, v] = [i / n, j / rows];
    const p = slackAt(a, b, 0, u);
    const swag = 0.5 + 0.5 * Math.cos(u * Math.PI * 2 * Math.round(l / 1.1) + seed * 6);
    const fold = Math.sin(u * l * 7 + seed * 20 + v * 1.4) * 0.07 * (0.3 + v);
    const d = v * drop * (0.72 + 0.28 * swag);
    return [p[0] + out[0] * fold, p[1] - d - 0.1 * (1 - swag) * (1 - v), p[2] + out[2] * fold];
  };
  w.stream('detail').surface(Mat.fabric, 0x4c5a50, { wear: 0.7 });
  threads(w, at, n, rows, 0);
  w.tube(Array.from({ length: n / 2 + 1 | 0 }, (_, i) => at(Math.min(n, i * 2), 0)), 0.012, 5);
  w.surface(Mat.plastic, 0xa0603c, { wear: 0.8 });
  for (let i = 1; i < n; i += 3) {
    const [x, y, z] = at(i, 0);
    w.lathe(x, z, [[0.012, y - 0.045], [0.036, y - 0.025], [0.036, y + 0.025], [0.012, y + 0.045]], 7);
  }
}

/** Trawl float of hard plastic, faded by the sun. */
export function float(w: MeshWriter, x: number, y: number, z: number, r: number, tint: number): void {
  w.stream('detail').surface(Mat.plastic, tint, { wear: 0.8 });
  w.lathe(x, z, Array.from({ length: 8 }, (_, i) => [Math.max(0.004, Math.sin((i / 7) * Math.PI) * r), y + (1 - Math.cos((i / 7) * Math.PI)) * r] as const), 10);
}

/** Box pot of steel rod and netting, on its base. */
export function crabPot(w: MeshWriter, x: number, y: number, z: number, turn: number, seed: number): void {
  w.push().translate(x, y, z).rotate('y', turn);
  const [a, h, b] = [0.36, 0.34, 0.25];
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.9 });
  for (const yy of [0.012, h]) for (const e of [-1, 1]) {
    w.tube([[-a, yy, e * b], [a, yy, e * b]], 0.01, 4);
    w.tube([[e * a, yy, -b], [e * a, yy, b]], 0.01, 4);
  }
  for (const i of [-1, 0, 1]) for (const e of [-1, 1]) w.tube([[i * a, 0, e * b], [i * a, h, e * b]], 0.009, 4);
  w.surface(Mat.fabric, seed > 0.5 ? 0x3f5a52 : 0x5a5038, { wear: 0.7 });
  const weave = (o: V3, u: V3, v: V3, nu: number, nv: number) =>
    threads(w, (i, j) => [o[0] + (u[0] * i) / nu + (v[0] * j) / nv, o[1] + (u[1] * i) / nu + (v[1] * j) / nv, o[2] + (u[2] * i) / nu + (v[2] * j) / nv], nu, nv, 1);
  for (const e of [-1, 1]) {
    weave([-a, 0, e * b], [a * 2, 0, 0], [0, h, 0], 8, 4);
    weave([e * a, 0, -b], [0, 0, b * 2], [0, h, 0], 6, 4);
  }
  weave([-a, h, -b], [a * 2, 0, 0], [0, 0, b * 2], 8, 6);
  w.pop();
}
