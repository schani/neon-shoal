import { Mat, type MeshWriter } from '../../../../engine';
import { jambs, pierced, stain } from '../../plan';
import { spanOf } from '../common/variety';
import { arc, sweep } from '../spire/outline';
import { bar, cheek, rib, shelf } from '../spire/solids';
import { fit, FITTING, fitting } from './fittings';
import { type Bay, drafts, type Make, type Part, shifted } from './halls';
import { pipe, steel, zinc } from './look';
import { opening } from './openings';
import { LATER } from './rules';
import { girder, wallLamp } from './steelwork';
import { gate, planGate } from './yard';

/** Bulge of a cell before the wall line. */
const bulge = (f: Bay): number => 0.2 + 0.24 * f.shop.b.rnd(332);

/** Row of round cells, slipformed in one go or wound from steel sheet. The street passes under their hoppers. */
export const silo: Make = {
  plan(f) {
    const { p, shop } = f;
    const n = Math.max(1, Math.round(p.w / (1.7 + 1.5 * shop.b.rnd(333))));
    const wide = p.w / n;
    const cells = Array.from({ length: n }, (_, i): Part => ({ what: 'cell', i: -1, x0: wide * i, x1: wide * (i + 1), y0: 0, y1: f.h }));
    if (f.street) return [...cells, ...planGate(f)];
    if (f.c.door) return [...cells, { what: 'door', i: 0, x0: p.w / 2 - 0.46, x1: p.w / 2 + 0.46, y0: 0, y1: 2.08 }];
    // One cell of the row carries whatever this storey has.
    const at = Math.floor(f.own(248) * n) * wide;
    const half = Math.min(0.65, wide * 0.36);
    return [...cells, ...(f.longest ? [{ what: 'light', i: FITTING, x0: at + wide / 2 - half, x1: at + wide / 2 + half, y0: 0.7 + 0.5 * f.own(249), y1: 2 + 0.4 * f.own(250) }] : fitting(f, at + wide * 0.2, at + wide * 0.8))];
  },
  draw(w, f, parts) {
    const { p, k, h, shop, c, own } = f;
    const { b } = shop;
    const out = bulge(f);
    const cells = parts.filter((o) => o.what === 'cell');
    const holes = parts.filter((o) => o.i === 0);
    const wound = b.rnd(334) < 0.45;
    const skin = (seed: number) => (wound ? w.surface(Mat.galvanised, 0x9a9c98, { wear: 0.6 + 0.4 * seed }) : w.surface(k.skin, k.color, { wear: 0.5 + 0.4 * seed }));
    if (holes.length) {
      // Straight wall with a deep beam where the cells end over the road.
      const o = holes[0]!;
      const y = Math.min(h - 0.3, o.y1 + 0.5);
      w.surface(Mat.castConcrete, 0x77746e, { wear: 0.8 });
      w.rect(0, 0, o.x0, y, 0).rect(o.x1, 0, p.w, y, 0).rect(o.x0, o.y1, o.x1, y, 0);
      cheek(w, o.x0, 0, o.y1, -0.16, 0, 1);
      cheek(w, o.x1, 0, o.y1, -0.16, 0, -1);
      shelf(w, o.x0, o.x1, o.y1, -0.16, 0, false);
      if (f.street) gate(w, f, o);
      else opening(w, f, o, -0.12, true);
      w.surface(Mat.castConcrete, 0x716e68, { wear: 0.8 });
      sweep(w, p, [[y, 0], [y, out + 0.06], [y + 0.3, out + 0.06], [y + 0.3, 0]], { left: f.left, right: f.right });
      shells(w, f, cells, y + 0.3, h, out, skin);
    } else shells(w, f, cells, 0, h, out, skin);
    if (c.above === 0 || c.level === b.to) {
      w.surface(Mat.castConcrete, 0x716e68, { wear: 0.8 });
      sweep(w, p, [[h - 0.22, 0], [h - 0.22, out + 0.05], [h, out + 0.05], [h, 0]], { left: f.left, right: f.right });
    }
    if (c.level === b.from && c.under > 0) sweep(w.surface(Mat.castConcrete, 0x716e68, { wear: 0.8 }), p, [[0, 0], [0, out + 0.05], [0.2, out + 0.05], [0.2, 0]], { left: f.left, right: f.right });
    for (const o of parts) if (o.i === FITTING) fit(w, f, o, out * 0.9);
    // Dust that ran down when a cell was overfilled, over all floors.
    const spill = spanOf(b, c.level, 3500 + c.wall.edge, 0.5, 2, 5);
    if (spill) {
      const o = cells[Math.floor(b.rnd(3600 + spill.index + c.wall.edge * 9) * cells.length)]!;
      w.decal('leak', o.x0 + 0.2, 0.02, o.x1 - 0.2, h, out + 0.004, { seed: own(249), tint: 0xb8b0a0, opacity: 0.8 });
    }
  },
};

/** The bulging fronts of the cells between two heights. */
function shells(w: MeshWriter, f: Bay, cells: readonly Part[], y0: number, y1: number, out: number, skin: (seed: number) => MeshWriter): void {
  for (const o of cells) {
    const r = (o.x1 - o.x0) / 2;
    const R = (r * r + out * out) / (2 * out);
    const half = Math.asin(Math.min(1, r / R));
    const m = o.x0 + r;
    const seg = Math.max(6, Math.round(r * 6));
    w.push().translate(m, 0, out - R);
    skin(f.c.frnd(f.c.wall.edge, 250 + Math.round(m * 3)));
    arc(w, Math.PI / 2 + half, Math.PI / 2 - half, [[y0, R], [y1, R]], seg);
    // Lifts of the formwork, or hoops.
    w.stream('detail');
    const step = 0.7 + 0.9 * f.shop.b.rnd(335);
    zinc(w, 0.9);
    for (let y = y0 + step * 0.6; y < y1 - 0.1; y += step) arc(w, Math.PI / 2 + half, Math.PI / 2 - half, [[y, R], [y + 0.02, R + 0.022], [y + 0.05, R]], seg);
    w.stream('core');
    w.pop();
  }
}

/** Concrete frame of a daylight factory, its fields filled with steel sashes and since then with everything else. */
export const grid: Make = {
  plan: (f) => (f.street ? planGate(f) : drafts(f)),
  draw(w, f, parts) {
    const { p, k, h, s, shop, drafted } = f;
    const holes = parts.filter((o) => o.i >= 0 && o.i < FITTING);
    const flush = holes.filter((q) => !q.o?.z);
    const moved = parts.filter((q) => q.part);
    const post = 0.2 + 0.16 * shop.b.rnd(336);
    const concrete = () => w.surface(Mat.stainedConcrete, 0x86837a, { wear: 0.75 });
    // Parapets of brick or of concrete, behind the frame; at the street it is the other of the two.
    const infill = () => ((shop.b.rnd(337) < 0.55) !== f.street ? w.surface(Mat.brick, k.brick, { wear: 0.7 }) : concrete());
    infill();
    pierced(w, { x0: 0, y0: 0, x1: p.w, y1: h }, [...flush, ...moved]);
    for (const o of flush) jambs(w, o, 0, -0.18, o.o?.on);
    for (const o of flush) f.street ? gate(w, f, o) : opening(w, f, o, -0.16, true);
    for (const q of moved) shifted(w, f, q, holes.filter(({ o }) => o?.z === q.part!.z), infill, true);
    for (const m of f.street ? [] : drafted.marks) stain(w, m);
    concrete();
    // Posts between the fields, thicker towards the ground.
    if (!f.street) flush.slice(1).forEach((o, i) => {
      const [a, b] = [flush[i]!.x1, o.x0];
      const t = Math.min((b - a) / 2, post * (0.32 + 0.18 * (1 - (f.c.level - shop.b.from) / Math.max(1, shop.b.to - shop.b.from))));
      if (t > 0.03 && !moved.some((q) => q.x0 < b && q.x1 > a)) rib(w, (a + b) / 2 - t, (a + b) / 2 + t, 0, h - 0.34, 0, 0.12, 0.02);
    });
    for (const o of parts) if (o.i === FITTING) fit(w, f, o, 0.01);
    concrete();
    const out = 0.08 + 0.12 * s.v[2]!;
    sweep(w, p, [[h - 0.34, 0], [h - 0.34, out], [h - 0.02, out], [h, 0]], { left: f.left, right: f.right });
    for (const right of [false, true]) {
      if ((right ? p.right : p.left).kind === 'concave') continue;
      const x = right ? p.w - post : post;
      sweep(w, p, [[0, 0.12], [h - 0.34, 0.12]], right ? { from: x } : { to: x });
      cheek(w, x, 0, h - 0.34, 0, 0.12, right ? -1 : 1);
    }
    if (f.own(251) < 0.6) w.decal('leak', p.w * 0.7 * f.own(252), 0, p.w * 0.7 * f.own(252) + 0.9, h - 0.3, 0.005, { seed: f.own(253), opacity: 0.8 });
  },
};

/** Welded plates with their stiffeners outside: a bunker built like a ship's side by the yard next door. */
export const plate: Make = {
  plan: (f) => (f.street ? planGate(f) : drafts(f)),
  draw(w, f, parts) {
    const { p, k, h, shop, s, c, own, drafted } = f;
    const round = parts.filter((o) => o.o?.kind === 'scuttle' && !(LATER as readonly string[]).includes(o.what));
    const holes = parts.filter((o) => o.i >= 0 && o.i < FITTING && !round.includes(o));
    const moved = parts.filter((q) => q.part);
    const flush = holes.filter((q) => !q.o?.z);
    // Strakes: each plate its own coat of primer, the joints zigzag from deck to deck.
    const n = Math.max(1, Math.round(p.w / (1.6 + 1.2 * shop.b.rnd(339))));
    const wide = p.w / n;
    for (let j = 0; j < 2; j++) {
      const shift = (c.level + j) % 2 ? wide * 0.35 : 0;
      for (let i = 0; i <= n; i++) {
        const [a, b] = [Math.max(0, wide * i - shift), Math.min(p.w, wide * (i + 1) - shift)];
        if (b - a < 0.02) continue;
        const t = own(270 + i * 2 + j);
        w.surface(t < 0.16 ? Mat.metal : Mat.chippedPaint, t < 0.16 ? 0x8a4a34 : k.color, { wear: 0.5 + 0.5 * t, seed: t });
        pierced(w, { x0: a, y0: (h * j) / 2, x1: b, y1: (h * (j + 1)) / 2 }, [...flush, ...moved]);
      }
    }
    for (const o of flush) {
      steel(w, k);
      jambs(w, o, 0, -0.16, o.o?.on);
      if (f.street) gate(w, f, o);
      else opening(w, f, o, -0.12, false);
    }
    const skin = () => w.surface(Mat.chippedPaint, k.color, { wear: 0.7 });
    for (const q of moved) shifted(w, f, q, holes.filter(({ o }) => o?.z === q.part!.z), skin, false);
    for (const m of f.street ? [] : drafted.marks) stain(w, m);
    steel(w, k);
    const deep = 0.12 + 0.14 * shop.b.rnd(340);
    girder(w, p, h - 0.24, h, deep + 0.03, { left: f.left, right: f.right });
    // Uprights, cut short where something sits between them.
    const e = Math.max(2, Math.round(p.w / (0.55 + 0.7 * s.v[3]!)));
    for (let i = 0; i <= e; i++) {
      const x = Math.min(p.w - 0.05, Math.max(0.05, (p.w * i) / e));
      if (parts.some((o) => x > o.x0 - 0.07 && x < o.x1 + 0.07)) continue;
      w.box(x - 0.012, 0, 0, x + 0.012, h - 0.24, deep, 'ktb').box(x - 0.05, 0, deep, x + 0.05, h - 0.24, deep + 0.015, 'ktb');
    }
    if (s.v[4]! < 0.5 && !moved.length) bar(w, 0.05, p.w - 0.05, h * 0.48, h * 0.48 + 0.1, 0, deep + 0.04, 0.01);
    for (const o of parts) if (o.i === FITTING) fit(w, f, o, 0.005);
    for (const o of round) scuttle(w, f, o);
    if (own(255) < 0.6) w.decal('rust', p.w * 0.8 * own(256), 0.1, p.w * 0.8 * own(256) + 0.5, h - 0.3, 0.006, { seed: own(257) });
    if (f.street && own(258) < 0.5) pipe(w, own(259)).tube([[p.w - 0.25, 0.2, deep + 0.1], [p.w - 0.25, h, deep + 0.1]], 0.05, 7);
    if (c.level === 2 && own(259) < 0.6) wallLamp(w, shop, p.w * 0.3, 2.6, 0.02, 70);
  },
};

/** Round light in the plating: glass in a bolted ring, or its steel lid swung over it. */
function scuttle(w: MeshWriter, { k }: Bay, { what, o, x0, y0, x1, y1 }: Part): void {
  const r = (x1 - x0) / 2;
  w.push().translate(x0 + r, (y0 + y1) / 2, o!.z).rotate('x', Math.PI / 2);
  if (what === 'lid') steel(w, k).cylinder(0, 0.05, 0, 0.1, r * 0.94, r * 0.86, 12, 'top');
  steel(w, k).cylinder(0, 0, 0, 0.07, r, r, 12, 'none').cylinder(0, 0.07, 0, 0.071, r, r * 0.78, 12, 'none').cylinder(0, 0.07, 0, 0.01, r * 0.78, r * 0.76, 12, 'none');
  w.pop();
  if (what === 'lid') return;
  // A room behind the glass, and a cross of bars before it.
  const [m, y, z] = [x0 + r, (y0 + y1) / 2, o!.z];
  w.surface(Mat.window, 0x2a2c2b, { seed: what === 'night' ? 0.97 : 0.3 * o!.r(140), wear: 1 });
  const vert = (t: number, q: number) => w.vertex(m + Math.cos(t) * q, y + Math.sin(t) * q, z + 0.012, 0, 0, 1, 0.5 + (Math.cos(t) * q) / (2.3 * r), 0.5 + (Math.sin(t) * q) / (2.3 * r));
  const [mid, rim] = [vert(0, 0), Array.from({ length: 13 }, (_, i) => vert((i / 12) * Math.PI * 2, r * 0.79))];
  for (let i = 0; i < 12; i++) w.tri(mid, rim[i]!, rim[i + 1]!);
  steel(w, k).box(m - 0.012, y - r * 0.8, z + 0.02, m + 0.012, y + r * 0.8, z + 0.05, 'ktb').box(m - r * 0.8, y - 0.012, z + 0.02, m + r * 0.8, y + 0.012, z + 0.05, 'klr');
}
