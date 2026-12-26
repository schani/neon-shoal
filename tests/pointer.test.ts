import { describe, expect, it } from 'vitest';
import { Builder } from '../src/game/builder';
import { CELL, DECK_Y, LEVELS, levelBase, levelTop, packRoom, type Ray, Rng, type StyleId, touch, Town, WORLD_RADIUS } from '../src/model';
import { City } from './cityModel';
import { grid } from './sim';

const { centers, neighbors, quads, verts } = grid;
const middle = grid.cellAt(0, 0);
const beside = neighbors[middle * 4]!;
const room = packRoom(0, 0);
type Point = readonly [number, number, number];

/** A look from one point at another, which is what one sees there. */
const look = ([ox, oy, oz]: Point, [x, y, z]: Point): Ray => {
  const seen = Math.hypot(x - ox, y - oy, z - oz);
  return { ox, oy, oz, dx: (x - ox) / seen, dy: (y - oy) / seen, dz: (z - oz) / seen, seen };
};
const over = (cell: number, y: number): Point => [centers[cell * 2]!, y, centers[cell * 2 + 1]!];
const built = (...rooms: [cell: number, top: number][]): Town => {
  const town = new Town(grid);
  for (const [cell, top] of rooms) for (let level = 0; level <= top; level++) town.rooms[cell * LEVELS + level] = room;
  return town;
};
const afar: Point = [90, 40, 70];

describe('what one points at', () => {
  it('is the roof under a tank, however much sea lies behind it', () => {
    const town = built([middle, 2]);
    const ray = look(afar, over(middle, levelTop(2) + 4));
    expect(touch(town, { ...ray, seen: undefined })).toMatchObject({ level: -1 });
    expect(new Builder(town).aim(ray)).toEqual({ cell: middle, level: 3, mode: 'add' });
    expect(new Builder(town).aim(ray, 'erase')).toEqual({ cell: middle, level: 2, mode: 'remove' });
  });

  it('is the wall behind a balcony over the sea', () => {
    const town = built([middle, 3]);
    const [a, b] = [quads[middle * 4]! * 2, quads[middle * 4 + 1]! * 2];
    const [mx, mz] = [(verts[a]! + verts[b]!) / 2, (verts[a + 1]! + verts[b + 1]!) / 2];
    const out = CELL / Math.hypot(mx, mz) / 6;
    const ray = look([mx * 30, 60, mz * 30], [mx + (centers[beside * 2]! - mx) * out, levelBase(3) + 1, mz + (centers[beside * 2 + 1]! - mz) * out]);
    expect(new Builder(town).aim(ray)).toEqual({ cell: beside, level: 3, mode: 'add' });
    expect(new Builder(town).aim(ray, 'paint')).toEqual({ cell: middle, level: 3, mode: 'paint' });
  });

  it('is the platform under a stall', () => {
    const town = built([middle, 0]);
    expect(new Builder(town).aim(look(afar, over(middle, DECK_Y + 2.4)))).toEqual({ cell: middle, level: 1, mode: 'add' });
  });

  it('is not a wire high over the sea', () => {
    const town = built([middle, 0]);
    const ray = look(afar, over(beside, 30));
    expect(touch(town, ray)).toEqual(touch(town, { ...ray, seen: undefined }));
  });

  it('tells the end of the sea from the sky', () => {
    const b = new Builder(built([middle, 0]));
    const down = (x: number): Ray => ({ ox: x, oy: 50, oz: 0, dx: 0, dy: -1, dz: 0 });
    expect(b.aim(down(WORLD_RADIUS + 10))).toBe('rim');
    expect(b.aim(down(WORLD_RADIUS * 3))).toBe('none');
    expect(b.aim({ ...down(0), dy: 1 })).toBe('none');
  });
});

/** Triangles of one drawn room and the box around them. */
interface Shell {
  corners: Float32Array;
  low: number[];
  high: number[];
}

const shells = (city: City): Shell[] =>
  [...city.geometry.values()].map((chunks) => {
    const corners = Float32Array.from(
      Object.entries(chunks).flatMap(([stream, c]) => (stream === 'holo' ? [] : Array.from(c.index).flatMap((i) => [c.position[i * 3]!, c.position[i * 3 + 1]!, c.position[i * 3 + 2]!]))),
    );
    const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    corners.forEach((v, i) => ([low[i % 3], high[i % 3]] = [Math.min(low[i % 3]!, v), Math.max(high[i % 3]!, v)]));
    return { corners, low, high };
  });

/** Metres to the first triangle along a ray. */
function sight(all: readonly Shell[], { ox, oy, oz, dx, dy, dz }: Ray): number {
  const [o, d] = [[ox, oy, oz], [dx, dy, dz]];
  let best = Infinity;
  for (const { corners: p, low, high } of all) {
    let [near, far] = [0, best];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [(low[k]! - o[k]!) / d[k]!, (high[k]! - o[k]!) / d[k]!];
      [near, far] = [Math.max(near, Math.min(a, b)), Math.min(far, Math.max(a, b))];
    }
    if (near > far) continue;
    for (let i = 0; i < p.length; i += 9) {
      const [ax, ay, az] = [p[i]!, p[i + 1]!, p[i + 2]!];
      const [ux, uy, uz, vx, vy, vz] = [p[i + 3]! - ax, p[i + 4]! - ay, p[i + 5]! - az, p[i + 6]! - ax, p[i + 7]! - ay, p[i + 8]! - az];
      const [hx, hy, hz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx];
      const det = ux * hx + uy * hy + uz * hz;
      if (Math.abs(det) < 1e-10) continue;
      const [sx, sy, sz] = [ox - ax, oy - ay, oz - az];
      const u = (sx * hx + sy * hy + sz * hz) / det;
      if (u < 0 || u > 1) continue;
      const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
      const v = (dx * qx + dy * qy + dz * qz) / det;
      const t = (vx * qx + vy * qy + vz * qz) / det;
      if (v >= 0 && u + v <= 1 && t > 0 && t < best) best = t;
    }
  }
  return best;
}

/** Metres from a point to the space of a room. */
function gap(cell: number, level: number, x: number, y: number, z: number): number {
  let out = 0;
  for (let k = 0; k < 4; k++) {
    const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) & 3)]! * 2];
    const [ex, ez] = [verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
    out = Math.max(out, ((x - verts[a]!) * ez - (z - verts[a + 1]!) * ex) / Math.hypot(ex, ez));
  }
  return Math.hypot(out, Math.max(0, levelBase(level) - y, y - levelTop(level)));
}

/** A handful of streets with houses and rooms that hang over the sea. */
function quarter(rng: Rng, style: StyleId): Town {
  const town = new Town(grid);
  const cells = [middle];
  while (cells.length < 16) {
    const c = neighbors[rng.pick(cells) * 4 + rng.int(4)]!;
    if (!cells.includes(c)) cells.push(c);
  }
  for (const c of cells) for (let level = 0; level <= (rng.next() < 0.5 ? 0 : 1 + rng.int(5)); level++) town.rooms[c * LEVELS + level] = packRoom(style, rng.int(8));
  for (const c of cells) if (town.has(c, 2) && town.top(neighbors[c * 4]!) < 0) town.rooms[neighbors[c * 4]! * LEVELS + 2] = packRoom(style, 0);
  return town;
}

describe.each([0, 1, 2, 3, 4, 5] as StyleId[])('in district %i', (style) => {
  it('a click builds right beside or in front of whatever one sees', () => {
    const rng = new Rng(70 + style);
    const town = quarter(rng, style);
    const all = shells(City.fresh(town));
    const builder = new Builder(town);
    const wrong: string[] = [];
    let seen = 0;
    for (let i = 0; i < 400; i++) {
      const turn = rng.next() * 7;
      const goal: Point = [(rng.next() - 0.5) * 36, rng.next() * 22, (rng.next() - 0.5) * 36];
      const ray = look([Math.sin(turn) * 70, 25 + rng.next() * 30, Math.cos(turn) * 70], goal);
      const t = sight(all, ray);
      const [x, y, z] = [ray.ox + ray.dx * t, ray.oy + ray.dy * t, ray.oz + ray.dz * t];
      if (t === Infinity || y < 0) continue;
      seen++;
      const at = builder.aim({ ...ray, seen: t });
      if (typeof at === 'string') wrong.push(`${at} at ${[x, y, z]}`);
      else if (gap(at.cell, at.level, x, y, z) > (at.level > 0 && at.cell === grid.cellAt(x, z) ? 9 : 1.5) && ![1, 2, 3, 4, 5, 6].some((m) => gap(at.cell, at.level, x - ray.dx * m, y - ray.dy * m, z - ray.dz * m) < 0.3)) wrong.push(`${at.cell}/${at.level} at ${[x, y, z]}`);
    }
    expect(seen).toBeGreaterThan(100);
    expect(wrong).toEqual([]);
  });
});
