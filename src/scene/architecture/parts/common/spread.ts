import { type Grid, hash, type StyleId } from '../../../../model';

/** Metres to a side of the squares that points are sorted into: about one in each. */
const SQUARE = 6;

/**
 * One of the allowed kinds for every point, like ones as far apart as possible. Points are xz pairs. Depends on nothing else, so
 * rooms that ask separately agree.
 */
export function spread(points: ArrayLike<number>, allowed: (i: number) => readonly number[], salt: number, reach = 36): Int16Array {
  const n = points.length / 2;
  const out = new Int16Array(n).fill(-1);
  const rim = Math.ceil(reach / SQUARE);
  const [low, high] = [new Float64Array(2).fill(Infinity), new Float64Array(2).fill(-Infinity)];
  for (let i = 0; i < n * 2; i++) [low[i % 2], high[i % 2]] = [Math.min(low[i % 2]!, points[i]!), Math.max(high[i % 2]!, points[i]!)];
  const [columns, rows] = [0, 1].map((k) => Math.floor((high[k]! - low[k]!) / SQUARE) + 1 + rim * 2) as [number, number];
  const squares = Int32Array.from({ length: n }, (_, i) => {
    const [column, row] = [0, 1].map((k) => Math.floor((points[i * 2 + k]! - low[k]!) / SQUARE) + rim) as [number, number];
    return column * rows + row;
  });
  // The points of a square follow the one that it knows.
  const first = new Int32Array(columns * rows).fill(-1);
  const next = new Int32Array(n);
  squares.forEach((s, i) => ([next[i], first[s]] = [first[s]!, i]));
  // Squares around one, the closest first, and the least squared distance to what is in them.
  const around = Array.from({ length: (rim * 2 + 1) ** 2 }, (_, k) => {
    const [dx, dz] = [Math.floor(k / (rim * 2 + 1)) - rim, (k % (rim * 2 + 1)) - rim];
    return [dx * rows + dz, (Math.max(0, Math.abs(dx) - 1) ** 2 + Math.max(0, Math.abs(dz) - 1) ** 2) * SQUARE ** 2] as const;
  }).sort((a, b) => a[1] - b[1]);
  const [steps, least] = [Int32Array.from(around, (a) => a[0]), Float64Array.from(around, (a) => a[1])];
  const order = Array.from({ length: n }, (_, i) => [hash(i, salt, 840), i] as const).sort((a, b) => a[0] - b[0]);
  const options: (readonly number[])[] = [];
  // Squared distance from the point at hand to the nearest of each kind that it may be.
  const near = new Float64Array(64).fill(-1);
  // The later rounds let early choices give way to what has come up around them.
  for (let round = 0; round < 3; round++)
    for (const [, i] of order) {
      const kinds = (options[i] ??= allowed(i));
      if (!kinds.length) continue;
      const x = points[i * 2]!;
      const z = points[i * 2 + 1]!;
      let far = reach * reach;
      for (const kind of kinds) near[kind] = far;
      // Nothing matters that is further off than the last of these kinds.
      for (let k = 0; k < steps.length && least[k]! < far; k++) {
        let closer = false;
        for (let j = first[squares[i]! + steps[k]!]!; j >= 0; j = next[j]!) {
          const kind = out[j]!;
          if (kind < 0 || j === i) continue;
          const dx = points[j * 2]! - x;
          const dz = points[j * 2 + 1]! - z;
          const d = dx * dx + dz * dz;
          if (d >= near[kind]!) continue;
          closer ||= near[kind] === far;
          near[kind] = d;
        }
        if (!closer) continue;
        far = 0;
        for (const kind of kinds) far = Math.max(far, near[kind]!);
      }
      let best = -1;
      for (const kind of kinds) {
        const score = Math.sqrt(near[kind]!) + hash(i, kind, salt, 841) * 2;
        near[kind] = -1;
        if (score > best) [best, out[i]] = [score, kind];
      }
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
