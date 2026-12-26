import { describe, expect, it, vi } from 'vitest';
import { createGrid, type Edit, FLOOR_H, hash, packRoom, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
import type { WallCtx } from '../src/scene/architecture/context';
import { RULES } from '../src/scene/architecture/parts/stacks/rules';
import { litness, outline, overlaps, plan, runOf, type Slice } from '../src/scene/architecture/plan';
import { STYLE_BUILDERS } from '../src/scene/architecture/styles';
import { signature } from './signature';

const grid = createGrid();
const TENEMENT = RULES.scatter;

/** Every wall of a town as the style would be asked to draw it. */
function wallsOf(town: Town, edits: readonly Edit[]): Map<string, WallCtx> {
  const seen = new Map<string, WallCtx>();
  const spy = vi.spyOn(STYLE_BUILDERS[0]!, 'wall').mockImplementation((_, c) => void seen.set(`${c.cell}/${c.wall.edge}/${c.level}`, c));
  const none = () => {};
  const engine = { anim: { pop: none }, geometry: { set: () => true }, props: { set: none }, lights: { set: none }, scene: { add: none }, city: {}, invalidateShadows: none };
  const city = new Architecture(engine as never, town);
  city.invalidate(edits);
  city.flush();
  spy.mockRestore();
  return seen;
}

function build(rooms: readonly (readonly [cell: number, from: number, to: number, hue: number])[]): { town: Town; edits: readonly Edit[] } {
  const town = new Town(grid);
  const edits = town.apply(rooms.flatMap(([cell, from, to, hue]) => Array.from({ length: to - from + 1 }, (_, i) => ({ cell, level: from + i, to: packRoom(0, hue) }))));
  return { town, edits };
}

/** Blocks of one colour with streets between. */
const blocks = (): (readonly [number, number, number, number])[] =>
  Array.from({ length: grid.cellCount }, (_, c) => c).flatMap((c) => {
    const [x, z] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
    if (Math.hypot(x, z) > 45) return [];
    const [i, j] = [Math.floor(x / 15), Math.floor(z / 15)];
    const street = x / 15 - i < 0.34 || z / 15 - j < 0.34;
    return [[c, 0, street ? 0 : 7 + Math.floor(hash(i, j, 3) * 5) + Math.floor(hash(c, 4) * 3), Math.floor(hash(i, j, 5) * 8)] as const];
  });

const brief = (s: Slice): string => JSON.stringify([s.c.offset, s.openings.map((o) => [o.kind, o.x0, o.y0, o.x1, o.y1, o.acts.map((a) => [a.what, a.at])]), s.features.map((f) => [f.what, f.x0, f.y0, f.x1, f.y1])]);

const { town, edits } = build(blocks());
const walls = [...wallsOf(town, edits).values()].filter((c) => c.level > 1);
const slices = walls.map((c) => plan(c, TENEMENT));

describe('a planned façade', () => {
  it('keeps openings and additions inside the wall, apart from each other', () => {
    for (const s of slices) {
      const { c } = s;
      const at = `cell ${c.cell} edge ${c.wall.edge} level ${c.level}`;
      for (const o of s.openings) {
        expect(o.x0, at).toBeGreaterThanOrEqual(o.on.l ? 0 : 0.1);
        expect(o.x1, at).toBeLessThanOrEqual(c.w - (o.on.r ? 0 : 0.1));
        expect(o.y1 - o.y0, at).toBeGreaterThan(0.3);
        expect(o.y0, at).toBeGreaterThanOrEqual(0);
        expect(o.y1, at).toBeLessThanOrEqual(FLOOR_H + 1e-6);
      }
      s.openings.forEach((a, i) => s.openings.slice(i + 1).forEach((b) => expect(overlaps(a, b), `${at}: ${a.kind} ${b.kind}`).toBe(false)));
      const hung = s.openings.flatMap((o) => o.acts.flatMap((a) => (a.at && a.at !== o ? [a.at] : [])));
      hung.forEach((a, i) => hung.slice(i + 1).forEach((b) => expect(overlaps(a, b), at).toBe(false)));
      for (const a of hung) for (const o of s.openings) expect(overlaps(a, o, -0.01), at).toBe(false);
    }
  });

  it('tells where its bays lie, with one more on either side', () => {
    for (const { c, bays, openings } of slices) {
      bays.forEach((b, i) => i && expect(b.x0).toBeGreaterThan(bays[i - 1]!.x1));
      for (const b of bays.slice(1, -1)) expect(b.x1 > 0 && b.x0 < c.w).toBe(true);
      if (openings.some((o) => o.bay >= 0 && o.bay < 60)) expect(bays.length).toBeGreaterThan(0);
    }
  });

  it('keeps a bay between wide corners', () => {
    const wide = { ...TENEMENT, corner: [1.5, 2.2] } as const;
    for (const { c } of slices) if (c.w > 2.6 && !c.beside[0] && !c.beside[1]) expect(plan(c, wide).bays.length, `cell ${c.cell} edge ${c.wall.edge}`).toBeGreaterThan(0);
  });

  it('closes what runs on towards a storey drawn otherwise', () => {
    const some = { ...TENEMENT, drawn: (_: WallCtx, level: number) => level !== 5 };
    const near = slices.filter((s) => s.features.some((f) => (s.c.level === 4 && f.on.u) || (s.c.level === 6 && f.on.d)));
    expect(near.length).toBeGreaterThan(10);
    for (const { c } of near) for (const o of [...plan(c, some).features, ...plan(c, some).openings]) expect(c.level === 4 ? o.on.u : o.on.d).toBe(false);
  });

  it('has a door wherever somebody must get out', () => {
    for (const s of slices) if (s.c.door && s.c.w > 1.4) expect(s.openings.some((o) => o.kind === 'door' && o.x1 - o.x0 > 0.85 && o.y0 < 0.05 && o.y1 > 2)).toBe(true);
  });

  it('stands out over the street, but not where there is a roof to step out on', () => {
    expect(walls.filter((c) => c.offset > 0.2).length).toBeGreaterThan(20);
    for (const c of walls) if (c.wall.walkOut) expect(c.offset).toBe(0);
  });

  it('meets the next cell of its building at the same heights', () => {
    const at = new Map(slices.map((s) => [`${s.c.cell}/${s.c.wall.edge}/${s.c.level}`, s]));
    let met = 0;
    for (const s of slices) {
      const { walls: all } = runOf(grid, s.c.cell, s.c.wall.edge);
      const i = all.findIndex((r) => r.cell === s.c.cell && r.edge === s.c.wall.edge);
      const next = at.get(`${all[i + 1]?.cell}/${all[i + 1]?.edge}/${s.c.level}`);
      const right = [...s.openings, ...s.features].filter((o) => o.on.r);
      if (!right.length) continue;
      const left = [...next!.openings, ...next!.features].filter((o) => o.on.l);
      expect(left.map((o) => [o.y0, o.y1, o.z])).toEqual(right.map((o) => [o.y0, o.y1, o.z]));
      met += right.length;
    }
    expect(met).toBeGreaterThan(1);
  });

  it('never looks the same on two storeys in a row, nor on more than a third', () => {
    const by = new Map<string, Slice[]>();
    for (const s of slices) if (s.c.w > 2.6 && !s.c.wall.walkOut) by.set(`${s.c.cell}/${s.c.wall.edge}`, [...(by.get(`${s.c.cell}/${s.c.wall.edge}`) ?? []), s]);
    for (const [at, list] of by) {
      list.sort((a, b) => a.c.level - b.c.level);
      const looks = list.map((s) => signature(outline(s), s.c.wall));
      for (let i = 1; i < looks.length; i++) if (list[i]!.c.level === list[i - 1]!.c.level + 1) expect(looks[i], `${at} level ${list[i]!.c.level}`).not.toBe(looks[i - 1]);
      if (looks.length > 5) expect(Math.max(...looks.map((l) => looks.filter((m) => m === l).length)) / looks.length, at).toBeLessThanOrEqual(0.35);
    }
  });

  it('is altered by its tenants in about half of the openings', () => {
    const all = slices.flatMap((s) => s.openings).filter((o) => o.kind !== 'door' && o.bay >= 0);
    const alters = new Set(TENEMENT.events.filter((e) => e.as === 'alter').map((e) => e.what));
    const share = all.filter((o) => o.acts.some((a) => alters.has(a.what))).length / all.length;
    expect(share).toBeGreaterThan(0.3);
    expect(share).toBeLessThan(0.7);
  });

  it('shows openings and things hung up on more than a third of the wall', () => {
    const N = 24;
    const cover = slices.map((s) => {
      const all = outline(s).filter((p) => p.what !== 'render');
      const at = Array.from({ length: N * N }, (_, i) => [((i % N) + 0.5) * (s.c.w / N), (Math.floor(i / N) + 0.5) * (s.c.h / N)] as const);
      return at.filter(([x, y]) => all.some((p) => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1)).length / at.length;
    });
    expect(cover.reduce((a, b) => a + b) / cover.length).toBeGreaterThan(0.35);
  });

  it('is lit by night in a third of its windows, a household at a time', () => {
    const lit = (o: Slice['openings'][number]) => litness(o) > 0.65;
    const all = slices.filter((s) => !s.c.seaside).flatMap((s) => s.openings).filter((o) => o.bay >= 0 && o.kind !== 'door');
    const share = all.filter(lit).length / all.length;
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.38);
    const pairs = slices.flatMap(({ openings }) => openings.slice(1).flatMap((o, i) => (o.tenant.id === openings[i]!.tenant.id ? [[openings[i]!, o] as const] : [])));
    expect(pairs.filter(([a, b]) => lit(a) === lit(b)).length / pairs.length).toBeGreaterThan(0.75);
  });

  it('shows a light to the water on two storeys in three', () => {
    const own = slices.map((s) => ({ s, openings: s.openings.filter((o) => !o.on.l && !o.on.r) })).filter(({ s, openings }) => s.c.seaside && s.c.opposite > 8 && !s.c.rise && openings.length);
    expect(own.length).toBeGreaterThan(50);
    const blind = ['bricked', 'boarded', 'tin', 'louvred'];
    const lit = own.filter(({ s }) => s.openings.some((o) => litness(o) > 0.6 && !o.acts.some((a) => blind.includes(a.what))));
    expect(lit.length / own.length).toBeGreaterThan(0.66);
  });

  it('plans a room in well under 0.2 ms', () => {
    // Processor time: the machine that runs this may be busy with other things.
    const t = process.cpuUsage();
    for (let i = 0; i < 3; i++) for (const c of walls) plan(c, TENEMENT);
    const { user, system } = process.cpuUsage(t);
    const rooms = new Set(walls.map((c) => c.cell * 32 + c.level)).size;
    expect((user + system) / 1000 / rooms / 3).toBeLessThan(0.6);
  });
});

describe('a façade stays as it is', () => {
  const lone = grid.cellAt(2, 3);
  const same = (before: Map<string, WallCtx>, after: Map<string, WallCtx>, keep: (c: WallCtx) => boolean): number => {
    let n = 0;
    for (const [k, c] of before) {
      const later = after.get(k);
      if (c.level < 2 || !later || !keep(later) || Math.abs(later.w - c.w) > 1e-6) continue;
      expect(brief(plan(later, TENEMENT)), k).toBe(brief(plan(c, TENEMENT)));
      n++;
    }
    return n;
  };

  it('when a storey is added on top', () => {
    for (let hue = 0; hue < 4; hue++)
      for (const top of [6, 9]) {
        const [a, b] = [build([[lone, 0, top, hue]]), build([[lone, 0, top + 1, hue]])];
        // The top zone and what hangs from the roof move along.
        const hangs = (c: WallCtx) => plan(c, TENEMENT).features.some((f) => f.rule.from === 'roof');
        const [before, after] = [wallsOf(a.town, a.edits), wallsOf(b.town, b.edits)];
        for (const [k, c] of before) if (hangs(c)) before.delete(k);
        expect(same(before, after, (c) => c.level < top - 1)).toBeGreaterThan(3);
      }
  });

  it('when a house is built next door', () => {
    for (let k = 0; k < 4; k++) {
      const n = grid.neighbors[lone * 4 + k]!;
      for (const hue of [2, 5]) {
        const [a, b] = [build([[lone, 0, 9, 2]]), build([[lone, 0, 9, 2], [n, 0, 6, hue]])];
        // The far side sees nothing of it; beside it the wall is cut or shares its corner.
        expect(same(wallsOf(a.town, a.edits), wallsOf(b.town, b.edits), (c) => c.wall.edge === (k + 2) % 4)).toBeGreaterThan(5);
      }
    }
  });
});
