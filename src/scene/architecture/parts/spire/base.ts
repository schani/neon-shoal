import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import { tubeLight } from '../common';
import { choose } from '../common/variety';
import { type Scheme, wallRnd } from './design';
import { entrance } from './form';
import { doorLamp, nameWall, screen, seat, SEATS, tallScreen } from './frontage';
import { dress, lineColor } from './gear';
import { desk, lifts } from './lobby';
import { body, cast, COOL, dark, lit, metal, stone } from './look';
import { exhibit } from './showcase';
import { type Bay, between, type Family, type Front, glazing, modules } from './shaft';
import { bar, belt, boss, cheek, course, louvres, pier, pierced, rib, roomDepth, shelf, washed } from './solids';

/**
 * hall: entrance. foyer: more of it, without doors. dock: loading bay. ramp: down to the cars. vitrine: framed showcases.
 * service: steel door, louvre, cabinets. name: the owner in steel letters. show: tall screen.
 */
type Kind = 'hall' | 'foyer' | 'dock' | 'ramp' | 'service' | 'vitrine' | 'glass' | 'blank' | 'name' | 'show';
const KINDS: readonly (readonly [Kind, number])[] = [['foyer', 0.24], ['service', 0.16], ['vitrine', 0.14], ['glass', 0.1], ['blank', 0.12], ['name', 0.14], ['show', 0.1]];
/** Towards a street a tower shows its lobby. */
const FRONTS: readonly (readonly [Kind, number])[] = [['foyer', 0.44], ['vitrine', 0.18], ['service', 0.08], ['glass', 0.08], ['name', 0.12], ['show', 0.1]];
/** Below a tower's height it is somebody's house: windows, or the back door. */
const HOUSE: readonly (readonly [Kind, number])[] = [['glass', 0.6], ['vitrine', 0.2], ['service', 0.2]];
/** Kinds that go on through the upper half of a base two storeys high. */
const FULL: readonly Kind[] = ['hall', 'foyer', 'glass', 'show'];
/** What the upper half of a base two storeys high shows above anything but a hall. */
const UPPER = ['screen', 'band', 'slots'] as const;

/** A street runs along this wall. */
function onStreet({ c }: Front): boolean {
  const out = c.town.neighbor(c.cell, c.wall.edge);
  return c.town.has(out, 0) && !c.town.has(out, 1);
}

function kindOf(f: Front): Kind {
  const { c } = f;
  const e = c.wall.edge;
  const way = entrance(c.town, c.cell, isTall(f));
  if (way === e) return 'hall';
  if (!isTall(f)) return way < 0 ? 'glass' : choose(HOUSE, c.frnd(e, 420));
  const street = onStreet(f);
  const r = c.frnd(e, 419);
  if (street && c.w > 3.6 && r < 0.16) return r < 0.08 ? 'dock' : 'ramp';
  const kind = choose(street ? FRONTS : KINDS, c.frnd(e, 420));
  return kind === 'show' && c.opposite < 5 ? 'name' : kind;
}

const isTall = (f: Front): boolean => f.t.floors >= 5;
/** How far the wall stands back behind the piers of the base, and the strength of these. */
const setBack = (f: Front): readonly [deep: number, least: number] => (isTall(f) ? [0.95 + 0.4 * f.d.b.rnd(140), 0.34 + 0.3 * f.d.b.rnd(141)] : [0.7, 0.32]);
/** Transfer beam over the base: the tower rests on it. */
const beam = (f: Front): number => (isTall(f) ? 0.6 + 0.6 * f.d.b.rnd(142) : 0.6);

/** What carries the front between the corners, by building. */
const PILLARS: Record<Scheme, 'square' | 'round' | 'battered' | 'steel'> = {
  glass: 'square', crate: 'battered', fins: 'round', brace: 'steel', blank: 'battered', terrace: 'round', capsule: 'square', bands: 'round',
};

/** One or two storeys of stone piers with the wall set back behind them. */
export const base: Family = {
  plan(f) {
    const { t, h, c } = f;
    const upper = t.zone === 'gallery';
    const [deep, least] = setBack(f);
    const [x0, x1] = between(f, deep, least);
    if (x1 - x0 < 0.4) return [];
    const kind = kindOf(f);
    const top = upper || !isTall(f);
    const y1 = top ? h - beam(f) : h;
    const what = upper && !FULL.includes(kind) ? UPPER[Math.floor(c.frnd(c.wall.edge, 426) * 3)]! : kind;
    const out: Bay[] = [{ what, i: 0, x0, x1, y0: 0, y1 }];
    if (kind !== 'dock' && kind !== 'ramp' && x1 - x0 > 3.2) {
      const n = modules(x0, x1, 2.1 + 1.6 * f.d.b.rnd(143));
      const r = 0.12 + 0.12 * f.d.b.rnd(144);
      const X = (i: number) => x0 + ((x1 - x0) * i) / n;
      for (let i = 1; i < n; i++) out.push({ what: PILLARS[f.d.scheme], i, x0: X(i) - r, x1: X(i) + r, y0: 0, y1 });
      if (!upper && kind !== 'hall' && kind !== 'service')
        for (let i = 0; i < n; i++) {
          const seat = SEATS[Math.floor(c.frnd(c.wall.edge, 510 + i) * 5)];
          if (seat) out.push({ what: seat, i: -1, x0: X(i) + r * 1.6 + 0.12, x1: X(i + 1) - r * 1.6 - 0.12, y0: 0, y1: 0.5 });
        }
    }
    if (kind === 'hall' && !upper && c.opposite > 5) {
      const [m, half] = [(x0 + x1) / 2, Math.min((x1 - x0) / 2 - 0.05, 1.3 + 0.9 * f.d.b.rnd(145))];
      out.push({ what: 'canopy', i: -1, x0: m - half, x1: m + half, y0: 2.72, y1: 2.95 });
    }
    return out;
  },
  draw: baseWall,
};

function baseWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { t, k, p, h } = f;
  const upper = t.zone === 'gallery';
  const tall = isTall(f);
  const top = upper || !tall;
  const [deep, least] = setBack(f);
  const out = 0.05;
  const [x0, x1] = between(f, deep, least);
  stone(w, k);
  pier(w, p, false, x0, { y0: 0, y1: h, z: out, deep, shut: f.endL });
  pier(w, p, true, p.w - x1, { y0: 0, y1: h, z: out, deep, shut: f.endR });
  if (!upper) {
    w.surface(Mat.polishedStone, 0x3a3d40, { wear: 0.6 });
    belt(w, p, 0, 0.42, out, out + 0.05, { left: f.endL, right: true, to: x0, under: false });
    belt(w, p, 0, 0.42, out, out + 0.05, { right: f.endR, left: true, from: x1, under: false });
    w.surface(Mat.stonePaving, 0x5c6064, { wear: 0.5 });
    shelf(w, x0, x1, 0.02, -deep, out, true);
    w.rect(x0, -0.06, x1, 0.02, out);
    if (onStreet(f)) dress(w, f, x0, x1, tall ? h : h - beam(f), out, kindOf(f) === 'hall');
  }
  const y = h - beam(f);
  if (top) {
    body(w, k);
    course(w, p, y, h, -deep, 0.4, { left: f.endL, right: f.endR });
    soffit(w, f, x0, x1, y + 0.06, deep, upper);
  }
  for (const b of bays) {
    if (b.i > 0) pillar(w, f, b, upper, top);
    else if (b.what === 'canopy') canopy(w, f, b, -deep);
    else if (b.i < 0) seat(w, f, b.what, b.x0, b.x1, -0.26);
    else BUILD[b.what as keyof typeof BUILD](w, f, b.x0, b.x1, b.y1, -deep, upper);
  }
}

/** Support between the corners, on a plinth of dark stone. */
function pillar(w: MeshWriter, f: Front, { what, x0, x1, y1 }: Bay, upper: boolean, top: boolean): void {
  const [m, r, z] = [(x0 + x1) / 2, (x1 - x0) / 2, -0.3];
  const { k } = f;
  if (what === 'round') {
    stone(w, k).cylinder(m, 0, z, y1, r, r, 12, 'none');
    if (!upper) w.surface(Mat.polishedStone, 0x2c2f32, { wear: 0.6 }).cylinder(m, 0, z, 0.22, r + 0.05, r + 0.05, 12, 'top');
    if (top) body(w, k).cylinder(m, y1 - 0.12, z, y1, r, r * 1.7, 12, 'none');
  } else if (what === 'steel') {
    metal(w, k).box(m - r, 0, z + r - 0.035, m + r, y1, z + r, 'tb').box(m - r, 0, z - r, m + r, y1, z - r + 0.035, 'tb').box(m - 0.02, 0, z - r, m + 0.02, y1, z + r, 'tbfk');
    if (!upper) w.surface(Mat.steel, 0x6a6e70, { wear: 0.7 }).box(m - r - 0.08, 0.02, z - r - 0.08, m + r + 0.08, 0.06, z + r + 0.08, 'b');
  } else if (what === 'battered') {
    // Broad at the foot, or at the head where it stands on another one.
    const [b, t] = upper ? [r, r * 1.5] : [r * 1.5, r];
    body(w, k);
    w.quad([m - b, 0, z + b], [m + b, 0, z + b], [m + t, y1, z + t], [m - t, y1, z + t]);
    w.quad([m + b, 0, z + b], [m + b, 0, z - b], [m + t, y1, z - t], [m + t, y1, z + t]);
    w.quad([m - b, 0, z - b], [m - b, 0, z + b], [m - t, y1, z + t], [m - t, y1, z - t]);
  } else {
    stone(w, k);
    rib(w, m - r, m + r, 0, y1, z - r, z + r, 0.03);
    if (!upper) boss(w.surface(Mat.polishedStone, 0x3a3d40, { wear: 0.6 }), m - r - 0.03, 0, m + r + 0.03, 0.42, z, z + r + 0.03, 0.02);
  }
}

/** Roof over the doors, by building: a steel blade on rods, a concrete hood, glass on fins. Its lamps light the steps. */
function canopy(w: MeshWriter, f: Front, { x0, x1, y0, y1 }: Bay, z0: number): void {
  const { k, d, c } = f;
  const kind = Math.floor(d.b.rnd(146) * 3);
  const z1 = Math.min(c.opposite * 0.2, 0.9 + 0.7 * d.b.rnd(147));
  const wide = x1 - x0;
  if (kind === 0) {
    metal(w, k).box(x0, y0, z0, x1, y0 + 0.1, z1, 'kb').box(x0, y0 + 0.1, z1 - 0.05, x1, y1, z1, 'b');
    // Lined with metal pans, a shadow gap round each.
    const pans = modules(x0, x1, 0.85);
    shelf(dark(w), x0, x1, y0, z0, z1, false);
    for (let i = 0; i < pans; i++) shelf(cast(w, Mat.steel, 0x8b8f90, c.crnd(480 + i), 0.12), x0 + (wide * i) / pans + 0.015, x0 + (wide * (i + 1)) / pans - 0.015, y0 - 0.004, z0 + 0.05, z1 - 0.04, false);
    w.stream('detail').surface(Mat.steel, 0x9aa0a4, { wear: 0.4 });
    for (const x of [x0 + 0.3, x1 - 0.3]) w.tube([[x, y0 + 0.1, z1 - 0.25], [x, y0 + 0.95, 0.06]], 0.018, 6);
    w.stream('core');
  } else if (kind === 1) {
    body(w, k);
    w.quad([x0, y0 - 0.12, z0], [x1, y0 - 0.12, z0], [x1, y0 + 0.02, z1], [x0, y0 + 0.02, z1]);
    w.box(x0, y0 + 0.02, z0, x1, y1 + 0.2, z1, 'kb');
    // Drip groove behind the nose.
    shelf(dark(w), x0 + 0.06, x1 - 0.06, y0 + 0.002, z1 - 0.12, z1 - 0.08, false);
  } else {
    w.stream('holo').surface(Mat.glass, 0x18201f, { glow: 0 }).quad([x0, y0 + 0.16, z1], [x1, y0 + 0.16, z1], [x1, y0 + 0.24, z0], [x0, y0 + 0.24, z0]).stream('core');
    metal(w, k);
    const n = modules(x0, x1, 0.9);
    for (let i = 0; i <= n; i++) w.box(x0 + (wide * i) / n - 0.02, y0, z0, x0 + (wide * i) / n + 0.02, y0 + 0.15, z1 + 0.05, 'k');
  }
  const n = modules(x0, x1, 0.85);
  // The underside of the hood rises towards the street.
  const under = kind === 1 ? y0 - 0.13 + (0.14 * (z1 * 0.45 - z0)) / (z1 - z0) : y0;
  lit(w, d.b.rnd(148) < 0.6 ? 0xffdcae : COOL, 0.7);
  for (let i = 0; i < n; i++) {
    const x = x0 + (wide * (i + 0.5)) / n;
    if (c.crnd(460 + i) > 0.12) shelf(w, x - 0.045, x + 0.045, under - 0.006, z1 * 0.45 - 0.045, z1 * 0.45 + 0.045, false);
  }
  w.light('spot', (x0 + x1) / 2, y0 - 0.05, z1 * 0.45, { color: d.b.rnd(148) < 0.6 ? 0xffdcae : COOL, power: 620, angle: 1.1, w: 0.5, shadow: 0.8, dir: [0, -1, 0.1] });
}

type Build = (w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number, upper: boolean) => void;

/** Lamps let into the underside of the beam: a line along the wall, or a row of small ones. */
function soffit(w: MeshWriter, f: Front, x0: number, x1: number, y: number, deep: number, upper: boolean): void {
  const { c } = f;
  if (!onStreet(f) || c.frnd(c.wall.edge, 421) > 0.92) return;
  if (f.d.b.rnd(150) < 0.55) {
    const [color, z] = [lineColor(f), 0.62 - deep];
    lit(w, color, 0.62);
    shelf(w, x0 + 0.05, x1 - 0.05, y - 0.012, z - 0.02, z + 0.02, false);
    tubeLight(w, [x0 + 0.1, y - 0.06, z], [x1 - 0.1, y - 0.06, z], color, upper ? 0.9 : 0.4, 0.05, { shadow: 0.5, range: upper ? 13 : 7 });
    return;
  }
  const n = modules(x0, x1, 1.1);
  const z = -deep * 0.45;
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    lit(w, COOL, 0.62);
    shelf(w, x - 0.05, x + 0.05, y - 0.012, z - 0.05, z + 0.05, false);
  }
  w.light('spot', (x0 + x1) / 2, y - 0.05, z, { color: COOL, power: upper ? 3000 : 1500, angle: 1.05, w: 0.4, shadow: 0.8, dir: [0, -1, 0.3] });
}

/** A deep room behind tall glass, lit by one wall. Its light is painted onto the room, and thrown out by one lamp. */
const lobby = (doors: boolean): Build => (w, f, x0, x1, y1, z, upper) => {
  const { c, t, k, h } = f;
  const tall = t.floors >= 5;
  const seed = c.crnd(430);
  const [y0, full] = [upper ? -h : 0, tall ? h * 2 - beam(f) : y1];
  const depth = roomDepth(c, -z);
  const back = z - depth;
  const wide = x1 - x0;
  // 0: the far wall shines, 1 and 2: one of the sides.
  const side = seed < 0.62 ? 0 : seed < 0.81 ? 1 : 2;
  // A wall grazed by a slot of light in the ceiling, or tall sheets of back-lit glass.
  const grazed = c.crnd(431) < 0.6;
  const color = c.crnd(432) < 0.6 ? 0xffc98e : 0xe4ebf2;
  const power = grazed ? 0.15 : 0.17;
  // How much of the bright wall a point sees, by its distance from it.
  const spill = (d: number) => power * 0.8 * Math.sqrt(1 - d / Math.hypot(d, 1.7));
  // A side reaches less of the room, so lamps in the ceiling help.
  const from = (x: number, zz: number) => (side === 0 ? spill(zz - back) : 0.075 + spill(side === 1 ? x - x0 : x1 - x));
  const at = (y: number) => (y - y0) / full;
  const [v0, v1] = [at(0), at(y1)];
  const fall = (v: number) => 0.8 + 0.2 * Math.sin(Math.PI * (v0 + (v1 - v0) * v));
  const shiny = (w0: MeshWriter, on: boolean, a: (u: number, v: number) => readonly [number, number, number], n: readonly [number, number, number], length: number) => {
    const m = Math.max(2, Math.round(length / 1.1));
    if (on && grazed) {
      // Lamps in the slot throw scallops that melt together further down.
      washed(w0, Mat.plaster, color, m * 3, 6, a, n, (u, v) => {
        const d = 1 - (v0 + (v1 - v0) * v);
        const scallop = 1 - (0.5 - 0.5 * Math.cos(u * m * Math.PI * 2 + Math.PI)) * 0.55 * Math.exp(-d * 5);
        return (0.07 + 0.26 * Math.exp(-d * full * 0.5)) * scallop;
      }, [length, y1]);
    } else if (on) {
      for (let i = 0; i < m; i++) {
        const tone = 0.7 + 0.3 * c.crnd(440 + i);
        washed(w0, Mat.plastic, color, 1, 4, (u, v) => a((i + 0.02 + u * 0.96) / m, v), n, (_, v) => power * tone * (0.62 + 0.75 * (1 - v0 - (v1 - v0) * v) ** 2), [length / m, y1]);
      }
      const behind = (u: number, v: number) => { const q = a(u, v); return [q[0] - n[0] * 0.02, q[1], q[2] - n[2] * 0.02] as const; };
      dark(w0).quad(behind(0, 0), behind(1, 0), behind(1, 1), behind(0, 1));
      if (c.crnd(433) < 0.6) slats(w0, a, n, length, y1);
    } else washed(w0, Mat.marble, side ? 0x7c7f82 : 0x55585c, 4, 2, a, n, (u, v) => { const q = a(u, v); return from(q[0], q[2]) * fall(v); }, [length, y1]);
  };
  shiny(w, side === 0, (u, v) => [x0 + wide * u, y1 * v, back], [0, 0, 1], wide);
  shiny(w, side === 1, (u, v) => [x0, y1 * v, z - depth * u], [1, 0, 0], depth);
  shiny(w, side === 2, (u, v) => [x1, y1 * v, back + depth * u], [-1, 0, 0], depth);
  if (!upper) washed(w, Mat.polishedStone, 0x6c7074, 4, 4, (u, v) => [x0 + wide * u, 0.02, z - depth * v], [0, 1, 0], (u, v) => from(x0 + wide * u, z - depth * v) * 0.9, [wide, depth]);
  if (upper || !tall) washed(w, Mat.ceiling, 0x4a4d50, 4, 4, (u, v) => [x0 + wide * u, y1, back + depth * v], [0, -1, 0], (u, v) => from(x0 + wide * u, back + depth * v) * 0.7, [wide, depth]);
  const m = (x0 + x1) / 2;
  if (upper || !tall) {
    lit(w, color, 0.62);
    for (const u of [0.2, 0.5, 0.8]) shelf(w, x0 + wide * u - 0.04, x0 + wide * u + 0.04, y1 - 0.012, z - depth * 0.4 - 0.04, z - depth * 0.4 + 0.04, false);
  }
  // Steel doors against the bright wall, or in its light.
  const lift = side === 0 ? 0.12 : from(m, back);
  if (!upper && !doors) {
    // The way to the lifts: a row of gates, some of them open.
    const dz = back + depth * 0.42;
    const n = Math.max(2, Math.round((wide - 0.6) / 0.85));
    lifts(w, f, x0 + 0.2, x1 - 0.2, back, lift);
    if (c.crnd(451) < 0.6) w.anchor('guard', x0 + wide * (0.2 + 0.6 * seed), 0, z - 0.5);
    for (let i = 0; i <= n; i++) {
      const x = x0 + 0.3 + ((wide - 0.6) * i) / n;
      w.surface(Mat.steel, 0x7c8286, { wear: 0.2 }).box(x - 0.08, 0.02, dz - 0.5, x + 0.08, 0.96, dz + 0.5, 'bk');
      const open = c.crnd(450 + i) < 0.7;
      lit(w, open ? 0x7dffc0 : 0xff4a38, 0.5).rect(x - 0.05, 0.78, x + 0.05, 0.84, dz + 0.503);
      if (i < n) w.stream('holo').surface(Mat.glass, 0x1a2224, { glow: 0 }).rect(x + 0.08, 0.2, x + 0.08 + ((wide - 0.6) / n - 0.16) * (open ? 0.25 : 1), 1.15, dz).stream('core');
    }
  } else if (!upper) {
    const dx = m + (seed * 7 % 1 - 0.5) * (wide - 2.4) * 0.6;
    const dz = back + Math.min(1.15, depth * 0.45);
    desk(w, f, dx, dz, back, side === 0);
    const behind = dz - 0.3 - back;
    if (behind > 0.42) w.anchor('guard', dx + 0.3 * (seed - 0.5), 0, back + behind / 2);
    lifts(w, f, x0 + 0.1, dx - 1.05, back, lift, 2);
    lifts(w, f, dx + 1.05, x1 - 0.1, back, lift, 2);
    if (depth > 2.2) {
      // Security gates.
      const gx = dx < m ? dx + 1.7 : dx - 1.7;
      dark(w);
      for (const s of [-0.75, 0, 0.75]) if (gx + s > x0 + 0.2 && gx + s < x1 - 0.2) w.box(gx + s - 0.09, 0.02, dz - 0.55, gx + s + 0.09, 0.98, dz + 0.55, 'b');
    }
  }
  if (!upper) visitors(w, f, x0, x1, back + (doors ? Math.min(1.15, depth * 0.45) + 0.35 : depth * 0.42 + 0.5), z);
  // Glass front: uprights, a transom, two leaves with bar handles.
  const n = modules(x0, x1, doors ? 1.3 + 0.6 * f.d.b.rnd(160) : 0.9 + 1.8 * c.crnd(452));
  const door = doors ? n >> 1 : n;
  const transom = doors ? 2.4 : 2.1 + 0.9 * c.crnd(453);
  const X = (i: number) => x0 + (wide * i) / n;
  metal(w, k);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(Math.max(X(i), x0 + 0.03), x1 - 0.03);
    rib(w, x - 0.03, x + 0.03, 0, y1, z - 0.06, z + 0.1, 0.008);
    cheek(w, x - 0.03, 0, y1, z - 0.06, z + 0.09, -1);
    w.quad([x + 0.03, 0, z - 0.06], [x - 0.03, 0, z - 0.06], [x - 0.03, y1, z - 0.06], [x + 0.03, y1, z - 0.06]);
  }
  if (!upper) {
    bar(w, x0, x1, transom, transom + 0.08, z - 0.04, z + 0.06, 0.01);
    shelf(w, x0, x1, transom, z - 0.04, z + 0.06, false);
    bar(w, x0, X(door), 0.02, 0.14, z - 0.04, z + 0.06, 0.01);
  }
  if (!upper && doors) {
    bar(w, X(door + 1), x1, 0.02, 0.14, z - 0.04, z + 0.06, 0.01);
    const dm = (X(door) + X(door + 1)) / 2;
    w.box(dm - 0.02, 0.02, z - 0.02, dm + 0.02, 2.4, z + 0.04, '');
    w.stream('detail').surface(Mat.steel, 0xb8bcc0, { wear: 0.2 });
    for (const s of [-0.1, 0.1]) w.box(dm + s - 0.012, 0.85, z + 0.07, dm + s + 0.012, 1.55, z + 0.095, 'b');
    w.stream('core').anchor('door', dm, 0, 0.7);
    const beside = c.crnd(434) < 0.5 ? -1 : 1;
    if (wide > 3.6) stele(w, f, dm + beside * Math.min(wide / 2 - 0.35, 1.3 + 0.5 * c.crnd(435)), z + 0.42);
    if (c.crnd(451) < 0.5) w.anchor('guard', dm - beside * Math.min(wide / 2 - 0.3, 1.1 + 0.3 * c.crnd(435)), 0, 0.22);
  }
  w.stream('holo').surface(Mat.glass, 0x0c1012, { glow: 0 }).rect(x0, 0, x1, y1, z + 0.01).stream('core');
  if (upper) return;
  const [cy, tallness] = [full / 2, full * 0.9];
  w.light('rect', m, cy, z + 0.12, { color, power: (tall ? 9000 : 5200) * power * power, w: wide * 0.9, h: tallness, shadow: 0.7 });
  // Over the heads of those who work here, from the side of the street.
  w.light('spot', m, full - 0.1, z - 0.35, { color, power: tall ? 10000 : 3600, angle: 1, w: 0.4, shadow: 0.5, range: full + 2.5, dir: [0, -1, -0.45 * (3.4 / full)] });
};

/** Room for those who wait in a lobby between z0 and z1: one looks out at the street, two talk, one goes to the desk or the lifts. */
function visitors(w: MeshWriter, { c }: Front, x0: number, x1: number, z0: number, z1: number): void {
  if (z1 - z0 < 0.75) return;
  const side = c.crnd(456) < 0.5 ? 0 : 1;
  const X = (u: number) => x0 + (x1 - x0) * (side ? 1 - u : u);
  w.anchor('hall', X(0.16), 0.02, z1 - 0.42, 0);
  if (x1 - x0 < 2.4) return;
  w.anchor('hall', X(0.5), 0.02, z0 + 0.36, Math.PI);
  if (x1 - x0 < 3.4) return;
  const z = (z0 + z1) / 2;
  for (const s of [-1, 1]) w.anchor('hall', X(0.78) + 0.4 * s, 0.02, z, (-Math.PI / 2) * s);
}

/** Post beside the doors: names of the firms, an intercom, a camera on the frame above. */
function stele(w: MeshWriter, f: Front, x: number, z: number): void {
  const { c } = f;
  const [half, top] = [0.19 + 0.08 * c.crnd(436), 1.45 + 0.35 * c.crnd(437)];
  w.surface(Mat.steel, 0x7c8082, { wear: 0.35 }).box(x - half, 0.02, z - 0.06, x + half, top, z + 0.06, 'b');
  w.stream('detail');
  const rows = 3 + Math.floor(4 * c.crnd(438));
  for (let i = 0; i < rows; i++) {
    const slot = signSlot('label', (c.crnd(439) + i * 0.27) % 1);
    const high = Math.min(0.07, ((half - 0.04) * 2) / slot.aspect);
    w.surface(Mat.sign, i % 3 === 1 ? 0xb8b0a0 : 0x9a9c9c, { wear: 0.4 }).rect(x - (high * slot.aspect) / 2, top - 0.14 - i * 0.095, x + (high * slot.aspect) / 2, top - 0.14 - i * 0.095 + high, z + 0.063, slot.uv);
  }
  dark(w).box(x - 0.06, 0.92, z + 0.06, x + 0.06, 1.1, z + 0.075, 'k');
  lit(w, 0x9fd0ff, 0.35).rect(x - 0.045, 1.03, x + 0.045, 1.085, z + 0.077);
  w.stream('core').prop('cctv_small', x, 2.62, z - 0.32);
}

/** Thin uprights standing off a wall of light, `a(u, v)` its points and n its normal. */
function slats(w: MeshWriter, a: (u: number, v: number) => readonly [number, number, number], n: readonly [number, number, number], length: number, h: number): void {
  const count = Math.round(length / 0.34);
  const [p, q] = [a(0, 0), a(1, 0)];
  const [tx, tz] = [((q[0] - p[0]) / length) * 0.022, ((q[2] - p[2]) / length) * 0.022];
  w.surface(Mat.darkMetal, 0x3a3026, { wear: 0.2 });
  for (let i = 0; i < count; i++) {
    const [x, , z] = a((i + 0.5) / count, 0);
    const at = (side: number, out: number, y: number) => [x + tx * side + n[0] * out, y, z + tz * side + n[2] * out] as const;
    w.quad(at(-1, 0.16, 0), at(1, 0.16, 0), at(1, 0.16, h), at(-1, 0.16, h));
    w.quad(at(-1, 0.03, 0), at(-1, 0.16, 0), at(-1, 0.16, h), at(-1, 0.03, h));
    w.quad(at(1, 0.16, 0), at(1, 0.03, 0), at(1, 0.03, h), at(1, 0.16, h));
  }
}

/** Loading bay: roller door in a steel frame, buffers, scraped concrete. */
const dock: Build = (w, f, x0, x1, y1, z) => {
  const { c, k } = f;
  const face = z + 0.45;
  const e = c.wall.edge;
  const half = Math.min(1.6, (x1 - x0) / 2 - 0.25);
  const m = (x0 + x1) / 2;
  const top = Math.min(2.85, y1 - 0.3);
  w.surface(Mat.castConcrete, 0x77797a, { wear: 0.7 });
  pierced(w, x0, 0, x1, y1, [m - half, 0, m + half, top], face, 0.4);
  const open = c.frnd(e, 422) < 0.25 ? 0.5 : 0;
  if (open) dark(w).rect(m - half, 0, m + half, open, face - 0.4);
  w.surface(Mat.shutter, 0x6d7274, { wear: 0.65, seed: c.rnd(6) }).rect(m - half, open, m + half, top, face - 0.32);
  metal(w, k);
  for (const s of [-1, 1]) w.box(m + s * half - 0.07, 0, face - 0.3, m + s * half + 0.07, top, face + 0.04, 'kb');
  w.box(m - half - 0.07, top - 0.02, face - 0.3, m + half + 0.07, top + 0.3, face + 0.12);
  w.stream('detail').surface(Mat.chippedPaint, 0x8f7430, { wear: 0.95 });
  for (const s of [-1, 1]) w.cylinder(m + s * (half + 0.02), 0, 0.25, 0.95, 0.07, 0.07, 10, 'top');
  w.stream('core');
  w.prop('security_light', m + half * 0.6, top + 0.55, face, { glow: 1 });
  w.light('spot', m + half * 0.6, top + 0.4, face + 0.4, { color: 0xffe2b8, power: 420, angle: 1.1, w: 0.3, shadow: 0.8, dir: [0, -1, 0.2] });
  w.prop('cctv_box', x0 + 0.25, top + 0.4, face, { yaw: 0.4 });
  w.decal('hands', m - half, 0.3, m - half + 0.5, 1.4, face - 0.3);
  w.decal('leak', m - half, 1.3, m + half, top, face - 0.31, { opacity: 0.5, seed: c.rnd(7) });
  w.anchor('door', m, 0, 0.7);
};

/** Plain wall with a steel door, a louvre and whatever serves the building. */
const service: Build = (w, f, x0, x1, y1, z) => {
  const { c } = f;
  const e = c.wall.edge;
  const face = z + 0.4;
  const wide = x1 - x0;
  w.surface(Mat.castConcrete, f.k.planeColor, { wear: 0.65 });
  const left = c.frnd(e, 423) < 0.5;
  const d = left ? x0 + 0.72 : x1 - 0.72;
  if (wide < 1.7) {
    w.rect(x0, 0, x1, y1, face);
    return;
  }
  pierced(w, x0, 0, x1, y1, [d - 0.48, 0, d + 0.48, 2.12], face, 0.2);
  w.surface(Mat.metal, 0x3f4446, { wear: 0.7 }).rect(d - 0.48, 0.02, d + 0.48, 2.12, face - 0.2);
  w.surface(Mat.steel, 0x8a8f92, { wear: 0.5 }).rect(d - 0.4, 0.05, d + 0.4, 0.35, face - 0.194);
  w.stream('detail').box(d + (left ? 0.3 : -0.36), 0.98, face - 0.2, d + (left ? 0.36 : -0.3), 1.1, face - 0.13).stream('core');
  w.decal('hands', d - 0.48, 0.7, d + 0.48, 1.5, face - 0.2);
  doorLamp(w, f, d, face);
  if (wide > 2.8) {
    // Beside it the air inlet, a hatch for deliveries, or panes of wired glass.
    const r = (i: number) => c.frnd(e, 520 + i);
    const long = Math.min(wide - 1.7, 0.8 + 1.8 * r(0));
    const [a, b] = left ? [d + 0.8, d + 0.8 + long] : [d - 0.8 - long, d - 0.8];
    const [lo, hi] = [0.4 + 1.1 * r(1), 1.9 + (y1 - 2.3) * r(2)];
    metal(w, f.k);
    w.box(a, lo, face, b, hi, face + 0.05);
    if (r(3) < 0.4) {
      dark(w).rect(a + 0.05, lo + 0.05, b - 0.05, hi - 0.05, face + 0.052);
      metal(w, f.k);
      louvres(w, a + 0.05, b - 0.05, lo + 0.07, hi - 0.07, face + 0.14, 0.1 + 0.08 * r(4));
    } else if (r(3) < 0.65) w.surface(Mat.shutter, 0x6d7274, { wear: 0.6, seed: r(4) }).rect(a + 0.05, lo + 0.05, b - 0.05, hi - 0.05, face + 0.06);
    else w.surface(Mat.glassFrosted, 0x9fb0a8, { wear: 0.6, seed: 0.5 + 0.5 * r(4), glow: r(5) < 0.7 ? 0.12 : 0 }).rect(a + 0.05, lo + 0.05, b - 0.05, hi - 0.05, face + 0.06, [0, 0, 1, 1]);
    w.decal('leak', a, 0.1, b, lo, face, { seed: c.rnd(9) });
    if (lo > 0.95) w.prop(c.frnd(e, 424) < 0.5 ? 'electric_cabinet' : 'electric_cabinet_wide', a + 0.5 + (long - 1) * r(6), 0.02, face + 0.24, { wear: 0.6 });
  }
  w.prop('cctv_small', left ? x1 - 0.3 : x0 + 0.3, 2.9, face);
  w.anchor('door', d, 0, 0.7);
};

/** Tall dark glass, a few lamps on far inside. */
const glass: Build = (w, f, x0, x1, y1, z, upper) => {
  const { k } = f;
  const n = modules(x0, x1, 1.5);
  glazing(w, f, x0, 0, x1, y1, z, n, upper ? 0.63 : 0.55);
  metal(w, k);
  for (let i = 0; i <= n; i++) {
    const x = Math.min(Math.max(x0 + ((x1 - x0) * i) / n, x0 + 0.03), x1 - 0.03);
    rib(w, x - 0.03, x + 0.03, 0, y1, z, z + 0.16, 0.008);
  }
  if (upper) return;
  bar(w, x0, x1, 2.5, 2.58, z, z + 0.08, 0.01);
  stone(w, k);
  bar(w, x0, x1, 0.02, 0.42, z, z + 0.14, 0.02);
};

/** Way down to the car park: a height bar, a barrier, tubes that go on into the dark. */
const ramp: Build = (w, f, x0, x1, y1, z) => {
  const { c, k } = f;
  const face = z + 0.45;
  const [m, half, top] = [(x0 + x1) / 2, Math.min(1.7, (x1 - x0) / 2 - 0.2), 2.5];
  w.surface(k.plane, k.planeColor, { wear: 0.7 });
  pierced(w, x0, 0, x1, y1, [m - half, 0, m + half, top], face, 0.3);
  const depth = roomDepth(c, -face) + 0.3;
  const [back, drop] = [face - depth, -0.05];
  const near = (d: number) => 0.075 * Math.exp(-((d - 0.55) ** 2) * 5) + 0.012;
  washed(w, Mat.castConcrete, 0xd8d2b8, 5, 1, (u, v) => [m - half, drop + (top - drop) * v, face - depth * u], [1, 0, 0], near, [depth, top]);
  washed(w, Mat.castConcrete, 0xd8d2b8, 5, 1, (u, v) => [m + half, drop + (top - drop) * v, back + depth * u], [-1, 0, 0], (u) => near(1 - u), [depth, top]);
  washed(w, Mat.castConcrete, 0xb8b4a0, 2, 5, (u, v) => [m - half + half * 2 * u, 0.02, face - depth * v], [0, 1, 0], (_, v) => near(v) * 0.8, [half * 2, depth]);
  dark(w).rect(m - half, drop, m + half, top, back + 0.01).rect(m - half, top - 0.01, m + half, top, face - 0.3);
  shelf(w, m - half, m + half, top - 0.02, back, face - 0.3, false);
  lit(w, 0xe6f2d6, 0.5);
  shelf(w, m - half + 0.3, m - half + 0.38, top - 0.05, face - depth * 0.75, face - depth * 0.35, false);
  w.light('point', m - half + 0.5, top - 0.35, face - 0.5, { color: 0xe6f2d6, power: 60, w: 0.3 });
  // Height bar on chains, battered by vans.
  w.stream('detail').surface(Mat.hazard, 0x9a8848, { wear: 0.9 }).tube([[m - half + 0.1, 2.16, face + 0.12], [m + 0.2, 2.13, face + 0.14], [m + half - 0.1, 2.17, face + 0.12]], 0.06, 8);
  w.surface(Mat.steel, 0x8a8f92, { wear: 0.6 });
  for (const s of [-1, 1]) w.box(m + s * (half - 0.3) - 0.008, 2.2, face + 0.11, m + s * (half - 0.3) + 0.008, top + 0.1, face + 0.13, 'tb');
  w.stream('core');
  w.prop('barrier_striped', m + half * 0.35, 0.02, face - 0.35, { wear: 0.8, seed: c.rnd(6) });
  w.prop('cctv_box', x0 + 0.2, top + 0.35, face, { yaw: 0.5 });
  w.decal('leak', m - half, top, m + half, y1, face + 0.004, { seed: c.rnd(7), opacity: 0.7 });
  w.anchor('door', m, 0, 0.7);
};

/** Showcases let into the stone: a steel frame, a lamp behind its head. */
const vitrine: Build = (w, f, x0, x1, y1, z) => {
  const { c, k } = f;
  const e = c.wall.edge;
  const face = z + 0.5;
  const n = modules(x0, x1, 1.5 + 0.7 * c.frnd(e, 427));
  const slot = (x1 - x0) / n;
  const [lo, hi] = [0.5 + 0.3 * c.frnd(e, 428), 2.15 + 0.4 * c.frnd(e, 429)];
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + slot * i, x0 + slot * (i + 1)];
    const [l, r] = [a + slot * 0.14, b - slot * 0.14];
    stone(w, k);
    if (r - l < 0.5) {
      w.rect(a, 0, b, y1, face);
      continue;
    }
    pierced(w, a, 0, b, y1, [l, lo, r, hi], face, 0.42);
    const mood = c.frnd(e, 470 + i);
    if (mood < 0.22) w.surface(Mat.shutter, 0x6d7274, { wear: 0.6, seed: mood }).rect(l, lo, r, hi, face - 0.1);
    else {
      const [color, on] = [mood < 0.65 ? 0xffd9a8 : COOL, mood < 0.86 ? 1 : 0.08];
      washed(w, Mat.plaster, color, 2, 5, (u, v) => [l + (r - l) * u, lo + (hi - lo) * v, face - 0.42], [0, 0, 1], (_, v) => on * (0.04 + 0.2 * v * v), [r - l, hi - lo]);
      exhibit(w, l, r, lo, hi, face - 0.42, c.frnd(e, 490 + i));
      w.stream('holo').surface(Mat.glass, 0x0c1012, { glow: 0 }).rect(l, lo, r, hi, face - 0.06).stream('core');
      if (on === 1) w.light('spot', (l + r) / 2, hi - 0.04, face - 0.1, { color, power: 60, angle: 0.8, w: 0.2, range: 3, dir: [0, -1, -0.15] });
      if (on === 1 && i === n >> 1) w.light('rect', (l + r) / 2, (lo + hi) / 2, face + 0.05, { color, power: 36, w: r - l, h: hi - lo, shadow: 0.6 });
    }
    metal(w, k).box(l - 0.03, hi, face - 0.02, r + 0.03, hi + 0.05, face + 0.05, 'k').box(l - 0.03, lo - 0.05, face - 0.02, r + 0.03, lo, face + 0.06, 'k');
  }
  dark(w).rect(x0, y1 - 0.02, x1, y1, face - 0.02);
};

const blank: Build = (w, f, x0, x1, y1, z, upper) => screen(w, f, x0, x1, y1, z + 0.4, upper);

/** Low ribbon of windows under the beam: the building's offices. */
const band: Build = (w, f, x0, x1, y1, z) => {
  const [y0, face] = [y1 * 0.42, z + 0.4];
  w.surface(f.k.plane, f.k.planeColor, { wear: 0.7 }).rect(x0, 0, x1, y0, face);
  shelf(w, x0, x1, y0, z + 0.1, face, true);
  glazing(w, f, x0, y0, x1, y1, z + 0.1, modules(x0, x1, 1.5), 0.8);
};

/** Tall slots that let air into the car park, a lamp left on behind some. */
const slots: Build = (w, f, x0, x1, y1, z) => {
  const { c, k } = f;
  const face = z + 0.4;
  const on = c.frnd(c.wall.edge, 431) < 0.5;
  if (on) washed(w, Mat.castConcrete, 0xe6f2d6, Math.max(2, Math.round((x1 - x0) / 0.8)), 3, (u, v) => [x0 + (x1 - x0) * u, y1 * v, z], [0, 0, 1], (u, v) => 0.03 + 0.1 * v * Math.max(0, Math.sin(u * 9 + c.level)) ** 2, [x1 - x0, y1]);
  else dark(w).rect(x0, 0, x1, y1, z);
  const n = Math.max(3, Math.round((x1 - x0) / (0.45 + 0.35 * c.frnd(c.wall.edge, 432))));
  w.surface(k.plane, k.planeColor, { wear: 0.7 });
  for (let i = 0; i <= n; i++) {
    const [r, half] = [wallRnd(c.cell, c.wall.edge, 720 + i), 0.07 + 0.16 * wallRnd(c.cell, c.wall.edge, 740 + i)];
    const x = x0 + ((x1 - x0) * (i + (i % n ? 0.6 * (r - 0.5) : 0))) / n;
    rib(w, Math.max(x0, x - half), Math.min(x1, x + half), 0.3, y1 - 0.25, z, face, 0.02);
  }
  w.rect(x0, 0, x1, 0.3, face - 0.02).rect(x0, y1 - 0.25, x1, y1, face - 0.02);
  shelf(w, x0, x1, 0.3, z, face - 0.02, true);
};

const name: Build = (w, f, x0, x1, y1, z, upper) => (x1 - x0 > 1.6 ? nameWall(w, f, x0, x1, y1, z + 0.4) : blank(w, f, x0, x1, y1, z, upper));

const show: Build = (w, f, x0, x1, y1, z, upper) => tallScreen(w, f, x0, x1, y1, z + 0.4, upper ? f.h : 0, (isTall(f) ? f.h * 2 : f.h) - beam(f));

const BUILD: Record<Kind | (typeof UPPER)[number], Build> = { hall: lobby(true), foyer: lobby(false), dock, ramp, service, vitrine, glass, blank, name, show, screen: blank, band, slots };
