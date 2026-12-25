import { nodeCell, type NodeId, nodeLevel } from '../../model';
import type { Doing } from './acting';
import { facing, type Spot, type SpotKind, type World } from './world';

/** Something to do near one's own door, or in it. */
export interface Pastime {
  doing: Extract<Doing, 'sit' | 'browse' | 'smoke' | 'idle'>;
  node: NodeId;
  x: number;
  z: number;
  face: number;
  spot: Spot | null;
  /** Metres to the nearest lamp. */
  dark: number;
}

/** Metres from the door. */
const NEAR = 20;
const USE: Partial<Record<SpotKind, Pastime['doing']>> = { seat: 'sit', browse: 'browse', wait: 'idle' };

/** The middle of an edge of the quay with nothing but water beyond, a step back from it. */
export function rail({ town }: World, cell: number, k: number, along = 0.5): { x: number; z: number; face: number } | null {
  const n = town.neighbor(cell, k);
  if (n < 0 || town.has(n, 0)) return null;
  const { quads, verts } = town.grid;
  const a = quads[cell * 4 + k]! * 2;
  const b = quads[cell * 4 + ((k + 1) & 3)]! * 2;
  const [ex, ez] = [verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
  const l = Math.hypot(ex, ez) || 1;
  const [nx, nz] = [ez / l, -ex / l];
  return { x: verts[a]! + ex * along - nx * 0.75, z: verts[a + 1]! + ez * along - nz * 0.75, face: facing(nx, nz) };
}

/** What a small place offers those who live there: a chair, a bowl of something hot, a smoke by the water. */
export function pastimes(world: World, home: NodeId): Pastime[] {
  const { nav, spots, lamps } = world;
  const at = world.center(home);
  const near = (x: number, z: number) => Math.hypot(x - at.x, z - at.z) < NEAR;
  const dark = (x: number, z: number) => lamps.reduce((d, l) => Math.min(d, Math.hypot(l.x - x, l.z - z)), 99);
  const out: Pastime[] = [];
  const add = (o: Omit<Pastime, 'dark'>) => out.push({ ...o, dark: dark(o.x, o.z) });
  for (const s of spots) {
    if (s.taken || s.why === 'guard' || !near(s.x, s.z) || nav.region[s.node] !== nav.region[home]) continue;
    const doing = s.why === 'smokers' ? 'smoke' : USE[s.kind];
    if (doing) add({ doing, node: s.node, x: s.x, z: s.z, face: s.yaw, spot: s });
  }
  for (const node of nav.nodes) {
    const c = world.center(node);
    if (nodeLevel(node) !== 0 || !near(c.x, c.z) || nav.region[node] !== nav.region[home]) continue;
    for (let k = 0; k < 4; k++) {
      const r = rail(world, nodeCell(node), k);
      if (r) add({ doing: 'smoke', node, ...r, spot: null });
    }
  }
  for (const d of world.doorsAt.get(home) ?? []) add({ doing: 'idle', node: home, x: d.x + d.dx * 0.55, z: d.z + d.dz * 0.55, face: facing(d.dx, d.dz), spot: null });
  return out;
}
