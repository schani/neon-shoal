import { CELL, GRID_RINGS } from './dims';
import { Rng } from './rng';

/** Irregular all-quad mesh: triangular lattice → random pair merge → subdivide → relax. */
export interface Grid {
  readonly cellCount: number;
  readonly vertCount: number;
  /** xz pairs per vertex. */
  readonly verts: Float32Array;
  /** 4 vertex ids per cell; edge k runs corner k → corner k+1 with the outside on its right (see edgeNormal). */
  readonly quads: Int32Array;
  /** 4 neighbour cells per cell across edge k, or -1 at the rim. */
  readonly neighbors: Int32Array;
  /** For cell c, edge k: the matching edge index in the neighbour, or -1. */
  readonly neighborEdges: Int8Array;
  /** xz per cell. */
  readonly centers: Float32Array;
  /** Cells around each vertex. */
  readonly vertCells: readonly (readonly number[])[];
  cellAt(x: number, z: number): number;
}

const SEED = 20771224;

export function createGrid(rings = GRID_RINGS, seed = SEED): Grid {
  const rng = new Rng(seed);
  const spacing = CELL * 2;
  const pts: number[] = [];
  const idOf = new Map<string, number>();
  for (let q = -rings; q <= rings; q++) {
    for (let r = Math.max(-rings, -q - rings); r <= Math.min(rings, -q + rings); r++) {
      idOf.set(`${q},${r}`, pts.length / 2);
      pts.push(spacing * (q + r / 2), spacing * (Math.sqrt(3) / 2) * r);
    }
  }
  const tris: number[][] = [];
  for (const key of idOf.keys()) {
    const [q, r] = key.split(',').map(Number) as [number, number];
    const a = idOf.get(key)!;
    const b = idOf.get(`${q + 1},${r}`);
    const c = idOf.get(`${q},${r + 1}`);
    const d = idOf.get(`${q + 1},${r - 1}`);
    if (b !== undefined && c !== undefined) tris.push([a, b, c]);
    if (b !== undefined && d !== undefined) tris.push([a, d, b]);
  }

  const ekey = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  const edgeTris = new Map<number, number[]>();
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const e = ekey(t[k]!, t[(k + 1) % 3]!);
      edgeTris.set(e, [...(edgeTris.get(e) ?? []), i]);
    }
  });
  const edges = [...edgeTris.entries()].filter(([, t]) => t.length === 2);
  for (let i = edges.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [edges[i], edges[j]] = [edges[j]!, edges[i]!];
  }
  const used = new Uint8Array(tris.length);
  const polys: number[][] = [];
  for (const [e, [t0, t1]] of edges as [number, [number, number]][]) {
    if (used[t0] || used[t1]) continue;
    used[t0] = used[t1] = 1;
    const a = Math.floor(e / 65536);
    const b = e % 65536;
    const c = tris[t0]!.find((v) => v !== a && v !== b)!;
    const d = tris[t1]!.find((v) => v !== a && v !== b)!;
    polys.push([a, c, b, d]);
  }
  tris.forEach((t, i) => {
    if (!used[i]) polys.push(t);
  });

  const mids = new Map<number, number>();
  const midpoint = (a: number, b: number) => {
    const e = ekey(a, b);
    let m = mids.get(e);
    if (m === undefined) {
      m = pts.length / 2;
      pts.push((pts[a * 2]! + pts[b * 2]!) / 2, (pts[a * 2 + 1]! + pts[b * 2 + 1]!) / 2);
      mids.set(e, m);
    }
    return m;
  };
  const quads: number[] = [];
  for (const p of polys) {
    const n = p.length;
    const c = pts.length / 2;
    let cx = 0;
    let cz = 0;
    for (const v of p) {
      cx += pts[v * 2]! / n;
      cz += pts[v * 2 + 1]! / n;
    }
    pts.push(cx, cz);
    for (let k = 0; k < n; k++) {
      quads.push(p[k]!, midpoint(p[k]!, p[(k + 1) % n]!), c, midpoint(p[(k + n - 1) % n]!, p[k]!));
    }
  }

  const verts = new Float32Array(pts);
  const cellCount = quads.length / 4;
  const q = Int32Array.from(quads);
  for (let c = 0; c < cellCount; c++) {
    let area = 0;
    for (let k = 0; k < 4; k++) {
      const i = q[c * 4 + k]! * 2;
      const j = q[c * 4 + ((k + 1) % 4)]! * 2;
      area += verts[i]! * verts[j + 1]! - verts[j]! * verts[i + 1]!;
    }
    if (area < 0) {
      const t = q[c * 4 + 1]!;
      q[c * 4 + 1] = q[c * 4 + 3]!;
      q[c * 4 + 3] = t;
    }
  }
  relax(verts, q, cellCount);

  const neighbors = new Int32Array(cellCount * 4).fill(-1);
  const neighborEdges = new Int8Array(cellCount * 4).fill(-1);
  const open = new Map<number, number>();
  for (let c = 0; c < cellCount; c++) {
    for (let k = 0; k < 4; k++) {
      const e = ekey(q[c * 4 + k]!, q[c * 4 + ((k + 1) % 4)]!);
      const other = open.get(e);
      if (other === undefined) open.set(e, c * 4 + k);
      else {
        neighbors[c * 4 + k] = other >> 2;
        neighborEdges[c * 4 + k] = other & 3;
        neighbors[other] = c;
        neighborEdges[other] = k;
      }
    }
  }
  const vertCount = verts.length / 2;
  const vertCells: number[][] = Array.from({ length: vertCount }, () => []);
  const centers = new Float32Array(cellCount * 2);
  for (let c = 0; c < cellCount; c++) {
    for (let k = 0; k < 4; k++) {
      const v = q[c * 4 + k]!;
      vertCells[v]!.push(c);
      centers[c * 2] = centers[c * 2]! + verts[v * 2]! / 4;
      centers[c * 2 + 1] = centers[c * 2 + 1]! + verts[v * 2 + 1]! / 4;
    }
  }

  // Every square knows the cells that reach into it. A point on an edge belongs to the first of them.
  const bucket = new Map<number, number[]>();
  const square = (v: number) => Math.floor(v / CELL) + 512;
  const place = (c: number) => square(centers[c * 2]!) * 1024 + square(centers[c * 2 + 1]!);
  for (const c of Array.from({ length: cellCount }, (_, i) => i).sort((a, b) => place(a) - place(b))) {
    const xs = [0, 1, 2, 3].map((k) => verts[q[c * 4 + k]! * 2]!);
    const zs = [0, 1, 2, 3].map((k) => verts[q[c * 4 + k]! * 2 + 1]!);
    for (let x = square(Math.min(...xs) - 0.01); x <= square(Math.max(...xs) + 0.01); x++)
      for (let z = square(Math.min(...zs) - 0.01); z <= square(Math.max(...zs) + 0.01); z++) {
        const k = x * 1024 + z;
        bucket.set(k, [...(bucket.get(k) ?? []), c]);
      }
  }
  const inside = (c: number, x: number, z: number) => {
    for (let k = 0; k < 4; k++) {
      const a = q[c * 4 + k]! * 2;
      const b = q[c * 4 + ((k + 1) % 4)]! * 2;
      if ((verts[b]! - verts[a]!) * (z - verts[a + 1]!) - (verts[b + 1]! - verts[a + 1]!) * (x - verts[a]!) < 0) return false;
    }
    return true;
  };
  const cellAt = (x: number, z: number) => {
    for (const c of bucket.get(square(x) * 1024 + square(z)) ?? []) if (inside(c, x, z)) return c;
    return -1;
  };

  return { cellCount, vertCount, verts, quads: q, neighbors, neighborEdges, centers, vertCells, cellAt };
}

/** Pull every quad towards a square of target size; rim vertices take part so the outline stays round. */
function relax(verts: Float32Array, quads: Int32Array, cellCount: number): void {
  const force = new Float32Array(verts.length);
  const half = CELL / Math.SQRT2;
  for (let iter = 0; iter < 120; iter++) {
    force.fill(0);
    for (let c = 0; c < cellCount; c++) {
      let cx = 0;
      let cz = 0;
      for (let k = 0; k < 4; k++) {
        cx += verts[quads[c * 4 + k]! * 2]! / 4;
        cz += verts[quads[c * 4 + k]! * 2 + 1]! / 4;
      }
      let rx = 0;
      let rz = 0;
      for (let k = 0; k < 4; k++) {
        const v = quads[c * 4 + k]! * 2;
        let x = verts[v]! - cx;
        let z = verts[v + 1]! - cz;
        for (let i = 0; i < k; i++) [x, z] = [z, -x];
        rx += x;
        rz += z;
      }
      const l = Math.hypot(rx, rz) || 1;
      rx = (rx / l) * half;
      rz = (rz / l) * half;
      for (let k = 0; k < 4; k++) {
        const v = quads[c * 4 + k]! * 2;
        force[v] = force[v]! + (cx + rx - verts[v]!);
        force[v + 1] = force[v + 1]! + (cz + rz - verts[v + 1]!);
        [rx, rz] = [-rz, rx];
      }
    }
    for (let i = 0; i < verts.length; i++) verts[i] = verts[i]! + force[i]! * 0.1;
  }
}
