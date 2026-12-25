import { Mat, type MatId, type MeshWriter } from '../../../../engine';

export interface ClothLook {
  /** Gathers across the width. */
  folds?: number;
  /** Depth of the folds at the hem, metres. */
  depth?: number;
  /** How far the hem hangs out from the top edge. */
  lean?: number;
  /** 0..1 */
  seed?: number;
  /** Hem width over top width. */
  taper?: number;
  rows?: number;
  /** Part of a sign printed through it: u0, v0, u1, v1. */
  print?: readonly [number, number, number, number];
}

/** Cloth hanging from a straight edge, in folds that open towards the hem. Two-sided, in the current surface. */
export function cloth(w: MeshWriter, x0: number, x1: number, y1: number, drop: number, z: number, look: ClothLook = {}): void {
  const { folds = 2, depth = 0.03, lean = 0, seed = 0, taper = 1, rows = 2, print } = look;
  const nx = Math.max(2, Math.round(folds * 4));
  const width = x1 - x0;
  const k = folds * Math.PI * 2;
  const phase = seed * 20;
  for (const side of [1, -1]) {
    const first = w.count;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const deep = depth * (0.15 + 0.85 * t);
      const wide = 1 + (taper - 1) * t;
      const v = print ? print[3] + (print[1] - print[3]) * t : y1 - drop * t;
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const a = phase + u * k + 1.1 * Math.sin(phase * 3 + t * 2.2);
        const dx = (deep * Math.cos(a) * k) / width;
        const l = Math.hypot(dx, 1, lean / drop);
        const x = x0 + width * (0.5 + (u - 0.5) * wide);
        w.vertex(x, y1 - drop * t, z + deep * Math.sin(a) + lean * t, (-dx / l) * side, ((lean / drop) * side) / l, side / l, print ? print[0] + (print[2] - print[0]) * u : u * width * 1.2, v);
      }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < nx; i++) {
        const a = first + j * (nx + 1) + i;
        const b = a + nx + 1;
        if (side > 0) {
          w.tri(b, b + 1, a + 1);
          w.tri(b, a + 1, a);
        } else {
          w.tri(b, a + 1, b + 1);
          w.tri(b, a, a + 1);
        }
      }
  }
}

/** Washing as it comes: whites, denim, work clothes, and something loud on every line. */
const WASHING = [0xc9c4b6, 0xd6d2c8, 0x44587a, 0x2f3944, 0x6d6a62, 0xb84a3a, 0x5d4a44, 0x3c4640, 0xc9c5ba, 0xd0a848, 0x4a8f86, 0xc27f92, 0x3f6ea4, 0x7f9a5a] as const;

/** A shirt on a hanger, in the current surface: a tee, a vest or one with long sleeves and buttons. */
function shirt(w: MeshWriter, x: number, y: number, z: number, width: number, lean: number, r: (k: number) => number): void {
  const long = r(0) < 0.4;
  const vest = r(0) > 0.82;
  const [b, neck] = [width * (vest ? 0.3 : 0.37), 0.075];
  const [top, arm] = [y - 0.05, y - 0.1 - 0.03 * r(1)];
  const both = (...q: (readonly [number, number, number])[]): void => void w.quad(q[0]!, q[1]!, q[2]!, q[3]!).quad(q[3]!, q[2]!, q[1]!, q[0]!);
  cloth(w, x - b, x + b, arm - 0.02, 0.52 + 0.14 * r(2), z, { folds: 1.2 + 0.5 * r(3), depth: 0.016, lean, seed: r(4), taper: 1.05 + 0.1 * r(5) });
  for (const e of [-1, 1]) {
    // Shoulders fall away from the hanger, sleeves from the shoulders.
    const at = (dx: number, py: number, pz = z): readonly [number, number, number] => [x + e * dx, py, pz];
    both(at(0.02, arm - 0.02), at(b, arm - 0.02), at(vest ? neck + 0.05 : b, vest ? top : arm), at(neck, top));
    if (vest) continue;
    const down = long ? 0.42 + 0.06 * r(6) : 0.17 + 0.05 * r(6);
    const out = down * (long ? 0.16 : 0.5);
    both(at(b, arm - 0.17), at(b + out - 0.02, arm - 0.13 - down, z + lean), at(b + out + 0.1, arm - down, z + lean + 0.012), at(b, arm));
  }
  if (long) for (const s of [1, -1]) w.push().translate(x, 0, z).rotate('y', s > 0 ? 0 : Math.PI).box(-0.014, arm - 0.5, 0.004, 0.014, arm - 0.02, 0.022, 'ktb').pop();
  w.surface(Mat.wood, 0x9a7a54).tube([[x - b + 0.02, arm + 0.005, z - 0.004], [x, top + 0.02, z - 0.004], [x, y + 0.02, z - 0.004]], 0.006, 3).tube([[x, top + 0.02, z - 0.004], [x + b - 0.02, arm + 0.005, z - 0.004]], 0.006, 3);
}

/** Shirts, trousers and towels on a rod from x0 to x1, hanging from y. `rnd` gives stable 0..1 values. */
export function laundry(w: MeshWriter, x0: number, x1: number, y: number, z: number, rnd: (i: number) => number, density = 0.8): void {
  w.stream('detail');
  let x = x0;
  for (let i = 0; x < x1 - 0.3 && i < 9; i++) {
    const kind = rnd(i * 7);
    const width = kind < 0.45 ? 0.42 + rnd(i * 7 + 1) * 0.1 : kind < 0.72 ? 0.34 : 0.45 + rnd(i * 7 + 1) * 0.35;
    if (x + width > x1) break;
    if (rnd(i * 7 + 2) < density) {
      w.surface(Mat.fabric, WASHING[Math.floor(rnd(i * 7 + 3) * WASHING.length)]!, { wear: 0.35 });
      const seed = rnd(i * 7 + 4);
      const lean = (seed - 0.5) * 0.08;
      const m = x + width / 2;
      if (kind < 0.45) {
        shirt(w, m, y, z, width, lean, (k) => rnd(i * 7 + 100 + k));
      } else if (kind < 0.72) {
        const len = 0.82 + seed * 0.12;
        for (const e of [0, 1]) cloth(w, m - width / 2 + (e * width) / 2 + 0.006, m - 0.006 + (e * width) / 2, y, len, z, { folds: 0.6, depth: 0.015, lean, seed: seed + e, taper: 0.8 });
      } else cloth(w, x, x + width, y, 0.55 + rnd(i * 7 + 5) * 0.5, z, { folds: 1.6, depth: 0.025, lean, seed });
    }
    x += width + 0.06 + rnd(i * 7 + 6) * 0.12;
  }
}

/** Awning cloth between a wall and a front rail, sagging between its arms, with a valance. */
export function canvasAwning(w: MeshWriter, x0: number, x1: number, y: number, reach: number, drop: number, color: number, wear = 0.8, mat: MatId = Mat.tarp): void {
  w.stream('core').surface(mat, color, { wear });
  const n = 3;
  const yAt = (t: number) => y - drop * t - 0.05 * Math.sin(Math.PI * t);
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n];
    const [za, zb, ya, yb] = [0.02 + reach * a, 0.02 + reach * b, yAt(a), yAt(b)];
    w.quad([x0, yb, zb], [x1, yb, zb], [x1, ya, za], [x0, ya, za]);
    w.quad([x0, ya - 0.012, za], [x1, ya - 0.012, za], [x1, yb - 0.012, zb], [x0, yb - 0.012, zb]);
    w.quad([x0, y - drop - 0.06, za], [x0, y - drop - 0.06, zb], [x0, yb, zb], [x0, ya, za]).quad([x1, y - drop - 0.06, zb], [x1, y - drop - 0.06, za], [x1, ya, za], [x1, yb, zb]);
  }
  cloth(w, x0, x1, y - drop, 0.16, 0.02 + reach, { folds: (x1 - x0) * 1.3, depth: 0.012, rows: 1 });
  w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.7 });
  w.tube([[x0 - 0.02, y - drop, 0.02 + reach], [x1 + 0.02, y - drop, 0.02 + reach]], 0.014, 5);
  for (const x of [x0 + 0.04, x1 - 0.04]) w.tube([[x, y - drop - 0.14, 0], [x, y - drop - 0.01, reach]], 0.012, 4);
}
