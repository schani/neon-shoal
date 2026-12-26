import { allocCompactHeightfield, allocContourSet, allocHeightfield, allocPolyMesh, buildCompactHeightfield, buildContours, buildPolyMesh, buildRegionsMonotone, createHeightfield, createNavMeshData, erodeWalkableArea, FloatArray, freeCompactHeightfield, freeContourSet, freeHeightfield, freePolyMesh, init, IntArray, markConvexPolyArea, markCylinderArea, NavMesh, NavMeshCreateParams, NavMeshParams, QueryFilter, rasterizeTriangles, Raw, RecastBuildContext, UnsignedCharArray } from '@recast-navigation/core';
import { WALL_INSET } from '../../model';
import type { Pavement } from './pavement';

/** Metres: a voxel, and its height. */
const VOXEL = 0.1;
/** Voxels along a tile, and from a thing to the middle of whoever passes it. */
const TILE = 96;
const HIPS = 3;
/** Voxels that a tile looks beyond its edge. */
const RIM = HIPS + 3;
const SIDE = TILE * VOXEL;
/** Tiles there may be, and polygons in each. */
const TILES = 2048;
const POLYS = 1024;
/** Metres from the middle of the town to where no street is. */
const HALF = 168;
/** Of the room to walk: square metres that are too small to count, and up to which two areas become one. */
const NOOK = 1;
const MERGED = 2;
/** Metres that the edge of the room may be off, and the longest side of a polygon. */
const ROUGH = 0.1;
const LONGEST = 6;
/** A wall stands this far behind the edge of the street, and people let their shoulders pass so much nearer to it. */
const BRUSH = WALL_INSET - 0.08;
/** Streets looked at in one go. */
const AT_ONCE = 40;
/** Corners on a way at most. */
const CORNERS = 64;

/** The library that builds the mesh and moves people on it: Recast and Detour. */
export const prepare = (): Promise<void> => init();
export const prepared = (): boolean => Raw.Module !== undefined;

/** Where in the streets there is room for a person: a navigation mesh of the decks, less what stands on them, in square tiles. An edit costs the tiles that it touches. */
export class Walkmesh {
  /** What `near` and `clear` found. */
  readonly at = { x: 0, z: 0, ref: 0 };
  /** What each tile was made of, in one number. */
  private readonly made = new Map<number, number>();
  private opened: ReturnType<typeof open> | null = null;

  /** The mesh and what is needed to ask it, once the library is there. */
  private get lib(): ReturnType<typeof open> {
    return (this.opened ??= open());
  }

  get mesh(): NavMesh {
    return this.lib.mesh;
  }

  /** Builds what is not there yet or has changed, a tile at a time, those near (x, z) first. */
  *lay(street: Pavement, x = 0, z = 0): Generator<void> {
    const wanted = new Map<number, Patch>();
    const patch = (i: number, j: number): Patch => {
      const k = j * 1000 + i;
      return wanted.get(k) ?? wanted.set(k, { i, j, cells: [], strips: [], discs: [] }).get(k)!;
    };
    const touched = function* (x0: number, z0: number, x1: number, z1: number): Generator<readonly [number, number]> {
      const tile = (v: number): number => Math.floor((v + HALF) / SIDE);
      const rim = RIM * VOXEL;
      for (let j = tile(z0 - rim); j <= tile(z1 + rim); j++) for (let i = tile(x0 - rim); i <= tile(x1 + rim); i++) yield [i, j];
    };
    const { sx, sz, dx, dz, nx, nz, link, keep } = street;
    for (let s = 0; s < street.count; s++) {
      if (s % AT_ONCE === AT_ONCE - 1) yield;
      const xs = [0, 1, 2, 3].map((k) => sx[s * 4 + k]!);
      const zs = [0, 1, 2, 3].map((k) => sz[s * 4 + k]!);
      for (const [i, j] of touched(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs))) patch(i, j).cells.push(xs.flatMap((v, k) => [v, zs[k]!]));
      for (let e = s * 4; e < s * 4 + 4; e++) {
        if (link[e]! >= 0) continue;
        const [ax, az, bx, bz] = [sx[e]!, sz[e]!, sx[e]! + dx[e]!, sz[e]! + dz[e]!];
        const deep = keep[e]! < 0.44 ? keep[e]! - BRUSH : keep[e]!;
        const strip = [ax + nx[e]! * 0.3, az + nz[e]! * 0.3, bx + nx[e]! * 0.3, bz + nz[e]! * 0.3, bx - nx[e]! * deep, bz - nz[e]! * deep, ax - nx[e]! * deep, az - nz[e]! * deep];
        for (const [i, j] of touched(Math.min(ax, bx) - 0.5, Math.min(az, bz) - 0.5, Math.max(ax, bx) + 0.5, Math.max(az, bz) + 0.5)) patch(i, j).strips.push(strip);
      }
    }
    let n = 0;
    for (const { x, z, r } of new Set(street.solids.flat())) {
      if (++n % (AT_ONCE * 10) === 0) yield;
      for (const [i, j] of touched(x - r, z - r, x + r, z + r)) wanted.get(j * 1000 + i)?.discs.push([x, z, r]);
    }
    yield;
    for (const [k] of this.made) if (!wanted.has(k)) this.put(k % 1000, Math.floor(k / 1000), null, 0);
    const away = ({ i, j }: Patch): number => ((i + 0.5) * SIDE - HALF - x) ** 2 + ((j + 0.5) * SIDE - HALF - z) ** 2;
    for (const p of [...wanted.values()].sort((a, b) => away(a) - away(b))) {
      const made = [p.cells, p.strips, p.discs].reduce((sum, list) => list.reduce((a, v) => v.reduce((h, w) => Math.imul(h ^ Math.round(w * 100), 16777619), a), sum ^ list.length), 2166136261);
      if (this.made.get(p.j * 1000 + p.i) !== made) this.put(p.i, p.j, p, made);
      yield;
    }
  }

  /** The nearest place with room, no further than `reach`: `at` tells. */
  near(x: number, z: number, reach = 0.5): boolean {
    const { at } = this;
    const { query, filter, ref, point, over } = this.lib;
    query.findNearestPoly([x, 0, z], [reach, 1, reach], filter, ref, point, over);
    at.ref = ref.value;
    if (!at.ref) return false;
    at.x = point.x;
    at.z = point.z;
    return true;
  }

  /** How much of the straight way from a to b is free, 0..1. */
  clear(ax: number, az: number, bx: number, bz: number): number {
    if (!this.near(ax, az, 0.25)) return 0;
    const { at } = this;
    const { query, filter, hit } = this.lib;
    query.raycast(at.ref, [at.x, 0, at.z], [bx, 0, bz], filter, 0, hit, 0);
    return Math.min(1, hit.t);
  }

  /** The shortest way from a to b round everything: its corners after a, x and z by turns, or null if there is none. */
  way(ax: number, az: number, bx: number, bz: number): number[] | null {
    const { at } = this;
    const { query, filter, polys, corners, count, flags, refs } = this.lib;
    if (!this.near(ax, az, 1.5)) return null;
    const from = { ...at };
    if (!this.near(bx, bz, 1.5)) return null;
    query.findPath(from.ref, at.ref, [from.x, 0, from.z], [at.x, 0, at.z], filter, polys, 256);
    const n = polys.size;
    if (!n || polys.get_data(n - 1) !== at.ref) return null;
    query.findStraightPath([from.x, 0, from.z], [at.x, 0, at.z], polys, corners, flags, refs, count, CORNERS, 0);
    const out: number[] = [];
    for (let k = 1; k < count.value; k++) out.push(corners.get_data(k * 3), corners.get_data(k * 3 + 2));
    return out;
  }

  private put(i: number, j: number, patch: Patch | null, made: number): void {
    const { mesh } = this.lib;
    const old = mesh.getTileRefAt(i, j, 0);
    if (old) mesh.removeTile(old);
    const data = patch && this.build(patch);
    if (data) mesh.addTile(data, 1, 0);
    if (patch) this.made.set(j * 1000 + i, made);
    else this.made.delete(j * 1000 + i);
  }

  private build({ i, j, cells, strips, discs }: Patch): Parameters<NavMesh['addTile']>[0] | null {
    const { context } = this.lib;
    const [x0, z0] = [i * SIDE - HALF - RIM * VOXEL, j * SIDE - HALF - RIM * VOXEL];
    const wide = TILE + RIM * 2;
    const [low, high]: [number, number, number][] = [[x0, -0.5, z0], [x0 + wide * VOXEL, 1.5, z0 + wide * VOXEL]];
    const field = allocHeightfield();
    const flat = allocCompactHeightfield();
    const outlines = allocContourSet();
    const mesh = allocPolyMesh();
    const [corners, sides, areas, shape] = [new FloatArray(), new IntArray(), new UnsignedCharArray(), new FloatArray()];
    corners.copy(cells.flatMap((c) => [c[0]!, 0, c[1]!, c[2]!, 0, c[3]!, c[4]!, 0, c[5]!, c[6]!, 0, c[7]!]));
    sides.copy(cells.flatMap((_, n) => [0, 2, 1, 0, 3, 2].map((k) => n * 4 + k)));
    areas.copy(new Uint8Array(cells.length * 2).fill(63));
    createHeightfield(context, field, wide, wide, low, high, VOXEL, VOXEL);
    rasterizeTriangles(context, corners, cells.length * 4, sides, areas, cells.length * 2, field, 1);
    buildCompactHeightfield(context, 10, 2, field, flat);
    for (const [x, z, r] of discs) markCylinderArea(context, [x, -1, z], r, 3, 0, flat);
    for (const s of strips) {
      shape.copy([s[0]!, 0, s[1]!, s[2]!, 0, s[3]!, s[4]!, 0, s[5]!, s[6]!, 0, s[7]!]);
      markConvexPolyArea(context, shape, 4, -1, 2, 0, flat);
    }
    erodeWalkableArea(context, HIPS, flat);
    buildRegionsMonotone(context, flat, RIM, Math.round(NOOK / VOXEL ** 2), Math.round(MERGED / VOXEL ** 2));
    buildContours(context, flat, ROUGH / VOXEL, Math.round(LONGEST / VOXEL), outlines, 1);
    buildPolyMesh(context, outlines, 6, mesh);
    let out: Parameters<NavMesh['addTile']>[0] | null = null;
    const n = mesh.npolys();
    for (let k = 0; k < n; k++) {
      mesh.setAreas(k, 0);
      mesh.setFlags(k, 1);
    }
    if (n) {
      const params = new NavMeshCreateParams();
      params.setPolyMeshCreateParams(mesh);
      params.setWalkableHeight(1.7);
      params.setWalkableRadius(HIPS * VOXEL);
      params.setWalkableClimb(0.2);
      params.setCellSize(VOXEL);
      params.setCellHeight(VOXEL);
      params.setBuildBvTree(true);
      params.setTileX(i);
      params.setTileY(j);
      const made = createNavMeshData(params);
      if (made.success) out = made.navMeshData;
      params.destroy();
    }
    for (const a of [corners, sides, areas, shape]) a.destroy();
    freeHeightfield(field);
    freeCompactHeightfield(flat);
    freeContourSet(outlines);
    freePolyMesh(mesh);
    return out;
  }
}

function open() {
  const mesh = new NavMesh();
  mesh.initTiled(NavMeshParams.create({ orig: { x: -HALF, y: 0, z: -HALF }, tileWidth: SIDE, tileHeight: SIDE, maxTiles: TILES, maxPolys: POLYS }));
  const { NavMeshQuery, dtRaycastHit, UnsignedIntRef, Vec3, BoolRef, IntRef, UnsignedIntArray, FloatArray, UnsignedCharArray } = Raw.Module;
  const all = new QueryFilter();
  all.includeFlags = 0xffff;
  all.excludeFlags = 0;
  const lib = { mesh, query: new NavMeshQuery(), filter: all.raw, context: new RecastBuildContext(false), hit: new dtRaycastHit(), ref: new UnsignedIntRef(), point: new Vec3(), over: new BoolRef(), count: new IntRef(), polys: new UnsignedIntArray(), corners: new FloatArray(), flags: new UnsignedCharArray(), refs: new UnsignedIntArray() };
  lib.query.init(mesh.raw, 2048);
  lib.hit.maxPath = 0;
  lib.corners.resize(CORNERS * 3);
  lib.flags.resize(CORNERS);
  lib.refs.resize(CORNERS);
  return lib;
}

/** What a tile is made of: open cells, strips along what closes them, and what stands there. */
interface Patch {
  i: number;
  j: number;
  cells: number[][];
  strips: number[][];
  discs: [number, number, number][];
}
