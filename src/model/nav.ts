import { DECK_Y, FLOOR_H, LEVELS, levelBase, levelTop } from './dims';
import { hash } from './rng';
import { edgeNormal, footprint, walls } from './shape';
import type { Town } from './town';

/** A walkable surface is named like the room whose top it is: cell * LEVELS + level. Level 0 is street deck. */
export type NodeId = number;
export const nodeId = (cell: number, level: number): NodeId => cell * LEVELS + level;
export const nodeCell = (node: NodeId): number => Math.floor(node / LEVELS);
export const nodeLevel = (node: NodeId): number => node % LEVELS;

/** The top of room (cell, level) can be stood on: it exists and has a storey of clear air above. */
export const standable = (town: Town, cell: number, level: number): boolean => town.has(cell, level) && !town.has(cell, level + 1);

/** Highest standable level whose surface is at or below y + reach, or -1 for open water. */
export function floorBelow(town: Town, cell: number, y: number, reach = 0.6): number {
  if (cell < 0) return -1;
  for (let l = LEVELS - 1; l >= 0; l--) if (levelTop(l) <= y + reach && standable(town, cell, l)) return l;
  return -1;
}

/** You can walk across edge `edge` at this level: both sides are floors at the same height with nothing between. */
export const passable = (town: Town, cell: number, edge: number, level: number): boolean =>
  standable(town, cell, level) && standable(town, town.neighbor(cell, edge), level);

function insideQuad(f: ArrayLike<number>, x: number, z: number): boolean {
  for (let k = 0; k < 4; k++) {
    const j = ((k + 1) & 3) * 2;
    const i = k * 2;
    if ((f[j]! - f[i]!) * (z - f[i + 1]!) - (f[j + 1]! - f[i + 1]!) * (x - f[i]!) < 0) return false;
  }
  return true;
}

/** Height of the surface under a point, no higher than y + reach, or null over open water. Roofs end at their walls, kerbs count as deck. */
export function groundAt(town: Town, x: number, z: number, y: number, reach = 0.6): number | null {
  const cell = town.grid.cellAt(x, z);
  if (cell < 0) return null;
  for (let l = town.top(cell); l > 0; l--) if (levelTop(l) <= y + reach && standable(town, cell, l) && insideQuad(footprint(town, cell, l), x, z)) return levelTop(l);
  return town.has(cell, 0) && DECK_Y <= y + reach ? DECK_Y : null;
}

/** Something solid within the capsule's height at this point. */
export function blocked(town: Town, x: number, z: number, y: number, height = 1.7): boolean {
  const cell = town.grid.cellAt(x, z);
  if (cell < 0) return false;
  for (let l = 0; l < LEVELS; l++) {
    if (levelBase(l) >= y + height) break;
    if (levelTop(l) > y + STEP && town.has(cell, l) && (l === 0 || insideQuad(footprint(town, cell, l), x, z))) return true;
  }
  return false;
}

/** Ledges up to this high do not stop a walker. */
const STEP = 0.45;

export interface Slide {
  x: number;
  z: number;
  /** Outward normal of the last wall touched, or null when the way was free. */
  nx: number;
  nz: number;
  hit: boolean;
}

/**
 * Move a standing capsule with its feet at height y by (dx, dz), sliding along building walls.
 * Edges of decks and roofs do not stop it: falling is up to the caller.
 */
export function slide(town: Town, x: number, z: number, y: number, radius: number, dx: number, dz: number, height = 1.7): Slide {
  const out: Slide = { x, z, nx: 0, nz: 0, hit: false };
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / (radius * 0.6)));
  for (let s = 0; s < steps; s++) {
    out.x += dx / steps;
    out.z += dz / steps;
    // Two passes settle inside corners.
    for (let i = 0; i < 2; i++) pushOut(town, out, y, radius, height);
  }
  return out;
}

function pushOut(town: Town, p: Slide, y: number, radius: number, height: number): void {
  const { grid } = town;
  const { quads, verts, vertCells, neighbors } = grid;
  const here = grid.cellAt(p.x, p.z);
  if (here < 0) return;
  const near: number[] = [];
  for (let k = 0; k < 4; k++) for (const c of vertCells[quads[here * 4 + k]!]!) if (!near.includes(c)) near.push(c);
  const first = Math.max(0, Math.floor((y + STEP - DECK_Y) / FLOOR_H) + 1);
  for (let l = first; l < LEVELS && levelBase(l) < y + height; l++) {
    for (const c of near) {
      if (!town.has(c, l)) continue;
      let foot: Float32Array | null = null;
      for (let k = 0; k < 4; k++) {
        if (town.has(neighbors[c * 4 + k]!, l)) continue;
        // Cheap look at the bare cell edge before working out the inset wall.
        const a = quads[c * 4 + k]! * 2;
        const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
        const gx = verts[b]! - verts[a]!;
        const gz = verts[b + 1]! - verts[a + 1]!;
        const gap = ((p.x - verts[a]!) * gz - (p.z - verts[a + 1]!) * gx) / (Math.hypot(gx, gz) || 1);
        if (gap > radius || gap < -2.2) continue;
        foot ??= footprint(town, c, l);
        const [lx, lz] = [foot[((k + 1) & 3) * 2]!, foot[((k + 1) & 3) * 2 + 1]!];
        const width = Math.hypot(foot[k * 2]! - lx, foot[k * 2 + 1]! - lz) || 1e-3;
        const rx = (foot[k * 2]! - lx) / width;
        const rz = (foot[k * 2 + 1]! - lz) / width;
        const px = p.x - lx;
        const pz = p.z - lz;
        const d = pz * rx - px * rz;
        if (d >= radius || d < -1.2) continue;
        const along = px * rx + pz * rz;
        if (along > 0 && along < width) {
          p.x -= rz * (radius - d);
          p.z += rx * (radius - d);
          Object.assign(p, { nx: -rz, nz: rx, hit: true });
        } else if (d > 0) {
          // Round the corner.
          const end = along > 0 ? width : 0;
          const ex = px - rx * end;
          const ez = pz - rz * end;
          const r = Math.hypot(ex, ez);
          if (r >= radius || r < 1e-5) continue;
          p.x += (ex / r) * (radius - r);
          p.z += (ez / r) * (radius - r);
          Object.assign(p, { nx: ex / r, nz: ez / r, hit: true });
        }
      }
    }
  }
}

/** Where someone stands in front of a door, and which way the door faces. */
export interface Door {
  /** Building column behind the door. */
  cell: number;
  /** Floor the door opens on: 1 is street level. */
  level: number;
  edge: number;
  /** Surface outside. */
  node: NodeId;
  x: number;
  y: number;
  z: number;
  /** Outward normal of the wall. */
  nx: number;
  nz: number;
}

/** Every wall you could step out of, best street door first. */
export function doors(town: Town, cell: number): Door[] {
  const out: (Door & { score: number })[] = [];
  const top = town.top(cell);
  for (let level = 1; level <= top; level++) {
    if (!town.has(cell, level)) continue;
    for (const w of walls(town, cell, level)) {
      if (!w.walkOut || !standable(town, w.outCell, level - 1)) continue;
      out.push({
        cell,
        level,
        edge: w.edge,
        node: nodeId(w.outCell, level - 1),
        x: w.lx + (w.rx * w.width) / 2 + w.nx * 0.7,
        y: w.y0,
        z: w.lz + (w.rz * w.width) / 2 + w.nz * 0.7,
        nx: w.nx,
        nz: w.nz,
        score: -level * 10 + w.width * 0.1 + hash(cell, w.edge, 41),
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

export interface Lift {
  from: Door;
  /** Surface it arrives at. */
  node: NodeId;
  x: number;
  y: number;
  z: number;
}

/** The lift in a building column: from its street door to its roof, if both exist and nothing hangs loose between. */
export function lift(town: Town, cell: number): Lift | null {
  let top = 1;
  if (!town.has(cell, 1) || !town.has(cell, 0)) return null;
  while (town.has(cell, top + 1)) top++;
  if (!standable(town, cell, top)) return null;
  const from = doors(town, cell).find((d) => d.level === 1);
  if (!from) return null;
  return { from, node: nodeId(cell, top), x: town.grid.centers[cell * 2]!, y: levelTop(top), z: town.grid.centers[cell * 2 + 1]! };
}

/** Lift door within reach of a point on the street, or the lift down when standing on its roof. */
export function liftNear(town: Town, x: number, y: number, z: number, reach = 1.8): { lift: Lift; up: boolean } | null {
  const here = town.grid.cellAt(x, z);
  if (here < 0) return null;
  const roof = lift(town, here);
  if (roof && Math.abs(roof.y - y) < 1 && Math.hypot(roof.x - x, roof.z - z) < reach) return { lift: roof, up: false };
  for (let k = 0; k < 4; k++) {
    const l = lift(town, town.neighbor(here, k));
    if (l && Math.abs(l.from.y - y) < 1 && Math.hypot(l.from.x - x, l.from.z - z) < reach) return { lift: l, up: true };
  }
  return null;
}

/** The walkable surfaces of a town as a graph. Immutable; build a new one after an edit. */
export interface Nav {
  /** Every walkable surface. */
  nodes: readonly NodeId[];
  /** Per node id: walking region it belongs to, -1 when not walkable. Lifts do not join regions. */
  region: Int32Array;
  /** Surfaces per region. */
  regionSize: readonly number[];
  /** Up to four level neighbours per node id, -1 where blocked; index node * 4 + edge. */
  links: Int32Array;
}

export function buildNav(town: Town): Nav {
  const n = town.rooms.length;
  const nodes: NodeId[] = [];
  const region = new Int32Array(n).fill(-1);
  const links = new Int32Array(n * 4).fill(-1);
  for (let i = 0; i < n; i++) if (town.rooms[i] && (i % LEVELS === LEVELS - 1 || !town.rooms[i + 1])) nodes.push(i);
  const walkable = new Uint8Array(n);
  for (const i of nodes) walkable[i] = 1;
  for (const i of nodes) {
    const level = nodeLevel(i);
    for (let k = 0; k < 4; k++) {
      const c = town.neighbor(nodeCell(i), k);
      if (c >= 0 && walkable[nodeId(c, level)]) links[i * 4 + k] = nodeId(c, level);
    }
  }
  const regionSize: number[] = [];
  const queue: NodeId[] = [];
  for (const start of nodes) {
    if (region[start]! >= 0) continue;
    const id = regionSize.length;
    region[start] = id;
    queue.length = 0;
    queue.push(start);
    for (let q = 0; q < queue.length; q++)
      for (let k = 0; k < 4; k++) {
        const m = links[queue[q]! * 4 + k]!;
        if (m >= 0 && region[m]! < 0) {
          region[m] = id;
          queue.push(m);
        }
      }
    regionSize.push(queue.length);
  }
  return { nodes, region, regionSize, links };
}

/** Steps from every reachable surface to the nearest target, walking only. Follow decreasing values. -1 = unreachable. */
export function flowField(nav: Nav, targets: Iterable<NodeId>, maxSteps = 1e9): Int32Array {
  const dist = new Int32Array(nav.region.length).fill(-1);
  const queue: NodeId[] = [];
  for (const t of targets)
    if (nav.region[t]! >= 0 && dist[t]! < 0) {
      dist[t] = 0;
      queue.push(t);
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    if (dist[i]! >= maxSteps) break;
    for (let k = 0; k < 4; k++) {
      const m = nav.links[i * 4 + k]!;
      if (m >= 0 && dist[m]! < 0) {
        dist[m] = dist[i]! + 1;
        queue.push(m);
      }
    }
  }
  return dist;
}

/** Every lift of the town by both of its ends. */
export function liftMap(town: Town): Map<NodeId, Lift[]> {
  const out = new Map<NodeId, Lift[]>();
  for (let c = 0; c < town.grid.cellCount; c++) {
    const l = lift(town, c);
    if (l) for (const end of [l.node, l.from.node]) out.set(end, [...(out.get(end) ?? []), l]);
  }
  return out;
}

/** Shortest walk between two surfaces including both ends, or null. Given `lifts`, buildings connect streets and roofs. */
export function findPath(nav: Nav, from: NodeId, to: NodeId, lifts?: ReadonlyMap<NodeId, readonly Lift[]>): NodeId[] | null {
  if (nav.region[from]! < 0 || nav.region[to]! < 0) return null;
  if (!lifts && nav.region[from] !== nav.region[to]) return null;
  const prev = new Map<NodeId, NodeId>([[from, from]]);
  const queue = [from];
  for (let q = 0; q < queue.length && !prev.has(to); q++) {
    const i = queue[q]!;
    const visit = (m: NodeId) => {
      if (m < 0 || prev.has(m)) return;
      prev.set(m, i);
      queue.push(m);
    };
    for (let k = 0; k < 4; k++) visit(nav.links[i * 4 + k]!);
    for (const l of lifts?.get(i) ?? []) visit(l.node === i ? l.from.node : l.node);
  }
  if (!prev.has(to)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]!)!);
  return path;
}

export interface SpawnPoint {
  node: NodeId;
  x: number;
  y: number;
  z: number;
  /** Walk-camera yaw (0 looks along -z) down the longest open view. */
  yaw: number;
}

/** Good places to arrive on foot, best first: streets that lead somewhere, with buildings around. Falls back to roofs. */
export function spawnPoints(town: Town, nav: Nav = buildNav(town), limit = 12): SpawnPoint[] {
  const { grid } = town;
  const scored: { node: NodeId; score: number }[] = [];
  const street = nav.nodes.some((i) => nodeLevel(i) === 0);
  for (const node of nav.nodes) {
    if (street && nodeLevel(node) !== 0) continue;
    const cell = nodeCell(node);
    let open = 0;
    let built = 0;
    for (let k = 0; k < 4; k++) {
      if (nav.links[node * 4 + k]! >= 0) open++;
      else if (town.has(town.neighbor(cell, k), nodeLevel(node) + 1)) built++;
    }
    const size = Math.min(40, nav.regionSize[nav.region[node]!]!);
    const r = Math.hypot(grid.centers[cell * 2]!, grid.centers[cell * 2 + 1]!);
    scored.push({ node, score: size * 0.1 + Math.min(open, 2) + built * 1.2 - r * 0.02 + hash(cell, 97) * 0.5 });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ node }) => {
    const cell = nodeCell(node);
    const x = grid.centers[cell * 2]!;
    const z = grid.centers[cell * 2 + 1]!;
    const y = levelTop(nodeLevel(node));
    let yaw = 0;
    let best = -1;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      let d = 0;
      while (d < 36 && !blocked(town, x - Math.sin(a) * (d + 1.5), z - Math.cos(a) * (d + 1.5), y)) d += 1.5;
      // Prefer a street with an end over the empty horizon.
      const score = d >= 36 ? 18 : d;
      if (score > best) [best, yaw] = [score, a];
    }
    return { node, x, y, z, yaw };
  });
}

/** Unit normal pointing out of a cell across `edge`, with the edge's midpoint. */
export function edgeMid(town: Town, cell: number, edge: number): { x: number; z: number; nx: number; nz: number } {
  const { quads, verts } = town.grid;
  const a = quads[cell * 4 + edge]! * 2;
  const b = quads[cell * 4 + ((edge + 1) & 3)]! * 2;
  const n = edgeNormal(town.grid, cell, edge);
  return { x: (verts[a]! + verts[b]!) / 2, z: (verts[a + 1]! + verts[b + 1]!) / 2, nx: n.x, nz: n.z };
}

/** Top of the highest thing in a cell in metres, 0 for sea. */
export const skylineAt = (town: Town, cell: number): number => {
  const t = town.top(cell);
  return t < 0 ? 0 : DECK_Y + t * FLOOR_H;
};
