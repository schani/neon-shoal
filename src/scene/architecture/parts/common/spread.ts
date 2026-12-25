import { type Grid, hash, type StyleId } from '../../../../model';

/**
 * One of the allowed kinds for every point, like ones as far apart as possible. Points are xz pairs. Depends on nothing else, so
 * rooms that ask separately agree.
 */
export function spread(points: ArrayLike<number>, allowed: (i: number) => readonly number[], salt: number, reach = 36): Int16Array {
  const n = points.length / 2;
  const out = new Int16Array(n).fill(-1);
  const buckets = new Map<number, number[]>();
  const key = (x: number, z: number): number => Math.floor(x / reach) * 4096 + Math.floor(z / reach);
  for (let i = 0; i < n; i++) {
    const k = key(points[i * 2]!, points[i * 2 + 1]!);
    const list = buckets.get(k);
    if (list) list.push(i);
    else buckets.set(k, [i]);
  }
  const order = Array.from({ length: n }, (_, i) => [hash(i, salt, 840), i] as const).sort((a, b) => a[0] - b[0]);
  const options: (readonly number[])[] = [];
  // Squared distance from the point at hand to the nearest of each kind.
  const near = new Float64Array(256);
  // The later rounds let early choices give way to what has come up around them.
  for (let round = 0; round < 3; round++)
    for (const [, i] of order) {
      const kinds = (options[i] ??= allowed(i));
      if (!kinds.length) continue;
      const [x, z] = [points[i * 2]!, points[i * 2 + 1]!];
      near.fill(reach * reach);
      for (let dx = -reach; dx <= reach; dx += reach)
        for (let dz = -reach; dz <= reach; dz += reach)
          for (const j of buckets.get(key(x + dx, z + dz)) ?? []) {
            const kind = out[j]!;
            if (kind < 0 || j === i) continue;
            const d = (points[j * 2]! - x) ** 2 + (points[j * 2 + 1]! - z) ** 2;
            if (d < near[kind]!) near[kind] = d;
          }
      let best = -1;
      for (const kind of kinds) {
        const score = Math.sqrt(near[kind]!) + hash(i, kind, salt, 841) * 2;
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
