import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { sameTower, type Tower, tower } from './form';
import { body, COOL, dark, lit, type Look, metal, officeSeed, plane } from './look';
import type { End, Panel } from './outline';
import { bar, belt, cheek, louvres, pier, type PierOptions, pierced, pierWidth, rib, shelf } from './solids';

/** One storey of one wall with everything its parts need to line up with the ones around it. */
export interface Front {
  c: WallCtx;
  t: Tower;
  k: Look;
  p: Panel;
  h: number;
  /** The same wall continues on the floor above / below without a step. */
  up: boolean;
  down: boolean;
  /** The next wall has another front: close ours. */
  endL: boolean;
  endR: boolean;
}

export function front(c: WallCtx, t: Tower, k: Look, p: Panel): Front {
  const { town, cell, level } = c;
  const next = town.neighbor(cell, c.wall.edge);
  const same = (l: number) => {
    if (!town.has(cell, l) || town.has(next, l)) return false;
    const o = tower(town, cell, l);
    return o.floors > 0 && o.inset === t.inset;
  };
  const breaks = (e: End) => tower(town, e.cell, level).zone !== t.zone || !sameTower(c, e.cell);
  return { c, t, k, p, h: c.h, up: t.above > 0 && same(level + 1), down: t.under > 0 && same(level - 1), endL: breaks(p.left), endR: breaks(p.right) };
}

/** Modules of about `size` metres between two points. */
export const modules = (a: number, b: number, size: number): number => Math.max(1, Math.round((b - a) / size));

/** Curtain wall with offices behind. Whole 1.5 m modules are stretched to fit, so its mullions fall behind the ribs. */
export function glazing(w: MeshWriter, f: Front, x0: number, y0: number, x1: number, y1: number, z: number, n = modules(x0, x1, 1.5), low = 0.62): void {
  const { c, k } = f;
  const u = Math.floor(c.frnd(c.wall.edge, 90) * 5) * 1.5;
  const v = c.level * 3.4;
  w.surface(Mat.glass, k.glass, { seed: officeSeed(c), wear: 0.25 }).rect(x0, y0, x1, y1, z, [u, v + low, u + n * 1.5, v + 3.39]);
  frames(w, k, x0, y0, x1, y1, z, n);
}

/** Aluminium frame of a row of panes, a tilting light at the head of some of them. */
function frames(w: MeshWriter, k: Look, x0: number, y0: number, x1: number, y1: number, z: number, n: number): void {
  w.stream('detail');
  metal(w, k);
  const [t, d] = [0.03, 0.055];
  for (let i = 0; i <= n; i++) {
    const x = Math.min(x1 - t, Math.max(x0 + t, x0 + ((x1 - x0) * i) / n));
    w.box(x - t, y0, z, x + t, y1, z + d, 'ktb');
  }
  w.box(x0, y0, z, x1, y0 + 0.055, z + d, 'klrb').box(x0, y1 - 0.055, z, x1, y1, z + d, 'klrt');
  if (y1 - y0 > 1.5) w.box(x0, y1 - 0.62, z, x1, y1 - 0.575, z + d - 0.01, 'klr');
  w.stream('core');
}

interface Ends {
  x0: number;
  x1: number;
}

function piers(w: MeshWriter, f: Front, z: number, deep: number, least?: number): Ends {
  const { p, h } = f;
  const o = (shut: boolean): PierOptions => ({ y0: 0, y1: h, z, deep, shut });
  const [l, r] = [pierWidth(p.left, deep, least), pierWidth(p.right, deep, least)];
  pier(w, p, false, l, o(f.endL));
  pier(w, p, true, r, o(f.endR));
  return { x0: l, x1: p.w - r };
}

/** Service door onto a roof or terrace, in place of the glass of one bay. */
function roofDoor(w: MeshWriter, f: Front, x0: number, x1: number, z: number): void {
  const m = (x0 + x1) / 2;
  const half = Math.min(0.47, (x1 - x0) / 2 - 0.1);
  plane(w, f.k);
  pierced(w, x0, 0, x1, f.h, [m - half, 0, m + half, 2.1], z, 0.12);
  w.surface(Mat.metal, 0x4a4e50, { wear: 0.6 }).rect(m - half, 0, m + half, 2.1, z - 0.12);
  w.prop('wall_lamp_bulkhead', m, 2.5, z, { glow: 1, seed: f.c.rnd(8) });
  w.light('point', m, 2.4, z + 0.25, { color: COOL, power: 60 });
  w.anchor('door', m, 0, Math.max(0.6, z + 0.6));
}

/** Middle bay of a run of n, where a door goes. */
const doorBay = (f: Front, n: number): number => (f.c.door ? n >> 1 : -1);

type Draw = (w: MeshWriter, f: Front, blind: boolean) => void;

/** Regular floors. `blind` fills the openings with concrete: the cap of the tower. */
const SCHEMES: Record<Look['scheme'], Draw> = {
  fins(w, f, blind) {
    const { k, h, c } = f;
    const [deep, out] = [0.5, 0.34];
    body(w, k);
    const { x0, x1 } = piers(w, f, out, deep, 0.24);
    const n = modules(x0, x1, 1.45);
    const x = (i: number) => x0 + ((x1 - x0) * i) / n;
    for (let i = 1; i < n; i++) rib(w, x(i) - 0.13, x(i) + 0.13, 0, h, -deep, out, 0.035);
    const door = doorBay(f, n);
    if (door >= 0) {
      roofDoor(w, f, x(door), x(door + 1), -0.3);
      body(w, k);
    }
    if (blind) {
      plane(w, k).rect(x0, 0, x1, h, -0.24);
      return;
    }
    for (const [a, b] of door < 0 ? [[x0, x1]] : [[x0, x(door)], [x(door + 1), x1]]) {
      if (b! - a! < 0.3) continue;
      const m = modules(a!, b!, 1.45);
      plane(w, k).rect(a!, 0, b!, 0.72, -0.24);
      w.quad([a!, 0.72, -0.24], [b!, 0.72, -0.24], [b!, 0.8, -deep], [a!, 0.8, -deep]);
      shelf(w, a!, b!, 0, -deep, -0.24, false);
      glazing(w, f, a!, 0.8, b!, h, -deep, m);
    }
    if (c.frnd(c.wall.edge, 30 + c.level) < 0.3) w.decal('leak', x0 + 0.1, 0, Math.min(x1, x0 + 1.4), 0.74, -0.24, { seed: c.rnd(31), opacity: 0.8 });
  },

  bands(w, f, blind) {
    const { k, h, c, p } = f;
    const [deep, out] = [0.42, 0.24];
    const ends = { left: f.endL, right: f.endR };
    plane(w, k);
    const { x0, x1 } = piers(w, f, 0, deep, 0.2);
    const n = modules(x0, x1, 1.5);
    const door = doorBay(f, n);
    if (door >= 0) {
      // The spandrel stops beside the door.
      const [a, b] = [x0 + ((x1 - x0) * door) / n, x0 + ((x1 - x0) * (door + 1)) / n];
      roofDoor(w, f, a, b, -0.05);
      body(w, k);
      belt(w, p, 0, 1.06, -deep, out, { ...ends, to: a, right: true });
      belt(w, p, 0, 1.06, -deep, out, { ...ends, from: b, left: true });
      glazing(w, f, x0, 1.06, a, 2.92, -deep, Math.max(1, door));
      if (x1 - b > 0.2) glazing(w, f, b, 1.06, x1, 2.92, -deep, Math.max(1, n - door - 1));
    } else {
      body(w, k);
      belt(w, p, 0, blind ? 2.2 : 1.06, -deep, out, { ...ends, under: !f.down });
      if (blind) plane(w, k).rect(x0, 2.2, x1, 2.92, -deep);
      else glazing(w, f, x0, 1.06, x1, 2.92, -deep, n);
    }
    body(w, k);
    belt(w, p, 2.92, h, -deep, out, { ...ends, over: !f.up });
    // Panel joints, and what forty years of rain made of them.
    for (let i = 1; i < n; i += 2) w.decal('line', x0 + ((x1 - x0) * i) / n - 0.012, 0.02, x0 + ((x1 - x0) * i) / n + 0.012, 1.02, out, { tint: 0x101112, seed: 0.3 });
    const s = c.frnd(c.wall.edge, 40 + c.level);
    if (s < 0.5) w.decal('leak', x0 + s * 2, 0, x0 + s * 2 + 0.9, 1.0, out, { seed: s, opacity: 0.9 });
  },

  crate(w, f, blind) {
    const { k, h } = f;
    const [deep, out] = [0.42, 0.26];
    body(w, k);
    const { x0, x1 } = piers(w, f, out, deep, 0.13);
    const n = modules(x0, x1, 1.7);
    const s = (x1 - x0) / n;
    const lip = 0.08;
    const door = doorBay(f, n);
    // Lips where boxes meet.
    for (let i = 1; i < n; i++) w.rect(x0 + s * i - lip, 0, x0 + s * i + lip, h, out);
    w.rect(x0, h - lip, x1, h, out).rect(x0, 0, x1, lip, out);
    if (!f.down) shelf(w, x0, x1, 0, -deep, out, false);
    for (let i = 0; i < n; i++) {
      const [a, b] = [x0 + s * i + (i ? lip : 0), x0 + s * (i + 1) - (i < n - 1 ? lip : 0)];
      const [c0, c1, d0, d1] = [a + 0.24, b - 0.24, i === door ? 0.02 : 0.78, h - 0.34];
      body(w, k);
      w.quad([a, lip, out], [b, lip, out], [c1, d0, -deep], [c0, d0, -deep]);
      w.quad([c0, d1, -deep], [c1, d1, -deep], [b, h - lip, out], [a, h - lip, out]);
      w.quad([a, lip, out], [c0, d0, -deep], [c0, d1, -deep], [a, h - lip, out]);
      w.quad([c1, d0, -deep], [b, lip, out], [b, h - lip, out], [c1, d1, -deep]);
      if (i === door) roofDoor(w, f, c0, c1, -deep + 0.005);
      else if (blind) plane(w, k).rect(c0, d0, c1, d1, -deep);
      else glazing(w, f, c0, d0, c1, d1, -deep, 1, 0.64);
    }
  },

  glass(w, f, blind) {
    const { k, h, p } = f;
    const [deep, out] = [0.16, 0.08];
    body(w, k);
    const { x0, x1 } = piers(w, f, out, deep, 0.3);
    const n = modules(x0, x1, 1.5);
    const x = (i: number) => x0 + ((x1 - x0) * i) / n;
    const door = doorBay(f, n);
    if (blind) {
      dark(w).rect(x0, 0, x1, h, -deep);
      metal(w, k);
      louvres(w, x0, x1, 0.5, h - 0.5, 0, 0.3);
    } else glazing(w, f, x0, 0, x1, h, -deep, n, 0);
    if (door >= 0) roofDoor(w, f, x(door) + 0.03, x(door + 1) - 0.03, -0.02);
    metal(w, k);
    for (let i = 1; i < n; i++) rib(w, x(i) - 0.03, x(i) + 0.03, 0, h, -deep, 0.05, 0.008);
    bar(w, x0, x1, 0, 0.09, -deep, 0.02, 0.01);
    if (blind) belt(w, p, h - 0.5, h, 0, out + 0.02, { left: f.endL, right: f.endR });
  },

  blank(w, f, blind) {
    const { c, k, h, p, t } = f;
    const e = c.wall.edge;
    const joint = (from?: number, to?: number) => {
      const o = { ...(from !== undefined && { from }), ...(to !== undefined && { to }) };
      body(w, k);
      belt(w, p, 0, 0.05, -0.03, -0.03, { ...o, bevel: 0, under: false, over: false });
      belt(w, p, 0.05, h, -0.03, 0, { ...o, bevel: 0.012, over: false });
    };
    const room = p.w - pierWidth(p.left, 0.6) - pierWidth(p.right, 0.6);
    const has = !blind && room > 1.6 && (c.frnd(e, 50) < 0.7 || c.door);
    if (!has) {
      joint();
      streaks(w, f, 0.2, p.w - 0.2, 0);
      return;
    }
    const wide = c.frnd(e, 52) < 0.35 ? 1.5 : 0.74;
    const m = pierWidth(p.left, 0.6) + wide / 2 + 0.1 + (room - wide - 0.2) * c.frnd(e, 51);
    const [a, b, deep] = [m - wide / 2, m + wide / 2, 0.6];
    joint(undefined, a);
    joint(b);
    cheek(w, a, 0, h, -deep, 0, 1);
    cheek(w, b, 0, h, -deep, 0, -1);
    if (!f.up) shelf(w, a, b, h, -deep, 0, false);
    if (!f.down) shelf(w, a, b, 0.02, -deep, 0, true);
    if (c.door) roofDoor(w, f, a, b, -0.4);
    else if (isBeam(f)) {
      // The only light on the whole face.
      dark(w).rect(a, 0, b, h, -deep);
      lit(w, COOL, 0.42).rect(m - 0.045, 0, m + 0.045, h, -deep + 0.02);
      if (t.under % 2 === 0) w.light('tube', m, h, -0.15, { color: COOL, power: 420, along: [0, 1, 0], w: h * 2, h: 0.09 });
    } else {
      glazing(w, f, a, 0, b, h, -deep, 1, 0);
      metal(w, k);
      bar(w, a, b, 0, 0.12, -deep, -deep + 0.1, 0.01);
    }
    streaks(w, f, 0.2, a - 0.2, 0);
    streaks(w, f, b + 0.2, p.w - 0.2, 0);
  },
};

/** One tall tower in a few carries a slot of light from base to cap. */
function isBeam(f: Front): boolean {
  const { c, t } = f;
  const { town, cell, level, wall, frnd } = c;
  if (t.floors < 9 || c.crnd(55) > 0.4) return false;
  return [0, 1, 2, 3].every((k) => k === wall.edge || town.has(town.neighbor(cell, k), level) || frnd(k, 56) < frnd(wall.edge, 56));
}

/** Rain marks and tie-hole weeping on a plain wall. */
function streaks(w: MeshWriter, f: Front, a: number, b: number, z: number): void {
  const { c, h } = f;
  if (b - a < 0.8) return;
  const s = (i: number) => c.frnd(c.wall.edge, 60 + i + c.level * 5);
  if (s(0) < 0.6) {
    const wide = Math.min(b - a, 0.7 + s(1) * 1.6);
    const x = a + (b - a - wide) * s(2);
    w.decal('leak', x, h * 0.15, x + wide, h, z, { seed: s(3), opacity: 0.55 + 0.4 * s(0) });
  }
  if (s(4) < 0.12) w.decal('rust', a + (b - a - 0.3) * s(1), 0.6, a + (b - a - 0.3) * s(1) + 0.25, 2.2, z, { seed: s(2) });
}

export function shaft(w: MeshWriter, f: Front, blind = false): void {
  SCHEMES[f.k.scheme](w, f, blind);
}

/** Machine floor: a dark belt of louvres that divides the tower. */
export function plantFloor(w: MeshWriter, f: Front): void {
  const { k, h, p } = f;
  const deep = 0.5;
  body(w, k);
  const { x0, x1 } = piers(w, f, 0, deep);
  dark(w).rect(x0, 0, x1, h, -deep);
  shelf(w, x0, x1, 0.3, -deep, -0.06, true);
  metal(w, k);
  const n = modules(x0, x1, 1.6);
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    louvres(w, a + 0.05, b - 0.05, 0.32, h - 0.34, -0.14, 0.27);
    if (i) w.box(a - 0.05, 0.3, -deep, a + 0.05, h - 0.3, -0.1, 'ktb');
  }
  body(w, k);
  belt(w, p, 0, 0.3, -deep, 0.05, { left: f.endL, right: f.endR });
  belt(w, p, h - 0.3, h, -deep, 0.05, { left: f.endL, right: f.endR });
}

/** Bottom and top beams where a shaft starts or stops against another outline. */
export function lintels(w: MeshWriter, f: Front): void {
  if (f.up || f.t.zone === 'crown' || f.t.zone === 'plant') return;
  body(w, f.k);
  belt(w, f.p, f.h - 0.42, f.h, -0.6, 0.37, { left: f.endL, right: f.endR });
}
