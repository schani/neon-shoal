import { type Grid, hash, type StyleId } from '../../../../model';

/** Squares that points are sorted into, to a side of the distance that matters. */
const SQUARES = 3;

/**
 * One of the allowed kinds for every point, like ones as far apart as possible. Points are xz pairs. Depends on nothing else, so
 * rooms that ask separately agree.
 */
export function spread(points: ArrayLike<number>, allowed: (i: number) => readonly number[], salt: number, reach = 36): Int16Array {
  const n = points.length / 2;
  const out = new Int16Array(n).fill(-1);
  // Sorted by square, those of a column following each other.
  const low = [0, 1].map((k) => Array.from({ length: n }, (_, i) => points[i * 2 + k]!).reduce((a, b) => Math.min(a, b), Infinity));
  const square = (v: number, k: number): number => Math.floor(((v - low[k]!) / reach) * SQUARES);
  const rows = Array.from({ length: n }, (_, i) => square(points[i * 2 + 1]!, 1) + 1).reduce((a, b) => Math.max(a, b), 0);
  const squares = Int32Array.from({ length: n }, (_, i) => square(points[i * 2]!, 0) * rows + square(points[i * 2 + 1]!, 1));
  const sorted = Array.from({ length: n }, (_, i) => i).sort((a, b) => squares[a]! - squares[b]!);
  const [X, Z] = [0, 1].map((k) => Float64Array.from(sorted, (i) => points[i * 2 + k]!)) as [Float64Array, Float64Array];
  const from = new Int32Array(squares.reduce((a, b) => Math.max(a, b), 0) + rows + 2);
  for (const s of squares) from[s + 1]!++;
  for (let s = 1; s < from.length; s++) from[s]! += from[s - 1]!;
  const got = new Int16Array(n).fill(-1);
  const order = sorted.map((i, at) => [hash(i, salt, 840), i, at] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const options: (readonly number[])[] = [];
  // Squared distance from the point at hand to the nearest of each kind.
  const near = new Float64Array(64);
  // The later rounds let early choices give way to what has come up around them.
  for (let round = 0; round < 3; round++)
    for (const [, i, at] of order) {
      const kinds = (options[i] ??= allowed(i));
      if (!kinds.length) continue;
      const [x, z] = [X[at]!, Z[at]!];
      near.fill(reach * reach);
      const own = got[at]!;
      got[at] = -1;
      const row = squares[i]! % rows;
      const column = squares[i]! - row;
      for (let c = Math.max(0, column - SQUARES * rows); c <= column + SQUARES * rows && c < from.length - 1; c += rows) {
        const end = from[c + Math.min(rows, row + SQUARES + 1)]!;
        for (let j = from[c + Math.max(0, row - SQUARES)]!; j < end; j++) {
          const kind = got[j]!;
          if (kind < 0) continue;
          const dx = X[j]! - x;
          const dz = Z[j]! - z;
          const d = dx * dx + dz * dz;
          if (d < near[kind]!) near[kind] = d;
        }
      }
      let best = -1;
      let pick = own;
      for (const kind of kinds) {
        const score = Math.sqrt(near[kind]!) + hash(i, kind, salt, 841) * 2;
        if (score > best) [best, pick] = [score, kind];
      }
      out[i] = got[at] = pick;
    }
  return out;
}

/** Remembers one result per grid and district. */
export function perDistrict<T>(make: (grid: Grid, style: StyleId) => T): (grid: Grid, style: StyleId) => T {
  const known = new WeakMap<Grid, Map<StyleId, T>>();
  return (grid, style) => {
    let of = known.get(grid);
    if (!of) known.set(grid, (of = new Map()));
    let v = of.get(style);
    if (v === undefined) of.set(style, (v = make(grid, style)));
    return v;
  };
}
