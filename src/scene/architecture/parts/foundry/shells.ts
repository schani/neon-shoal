import { Mat, type MeshWriter } from '../../../../engine';
import { spanOf } from '../common/variety';
import { arc, sweep } from '../spire/outline';
import { bar, cheek, rib, shelf } from '../spire/solids';
import { fit, FITTING, fitting } from './fittings';
import type { Bay, Make, Part } from './halls';
import { pipe, SODIUM, steel, zinc } from './look';
import { kinds, opening } from './openings';
import { bulkhead, girder, ladder } from './steelwork';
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
    return [...cells, ...fitting(f, at + wide * 0.2, at + wide * 0.8)];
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
    for (let y = y0 + step * 0.6; y < y1 - 0.1; y += step) arc(w, Math.PI / 2 + half, Math.PI / 2 - half, [[y, R], [y, R + 0.02], [y + 0.05, R + 0.02], [y + 0.05, R]], seg);
    w.stream('core');
    w.pop();
  }
}

/** Concrete frame of a daylight factory, its fields filled with steel sashes and since then with everything else. */
export const grid: Make = {
  plan(f) {
    if (f.street) return planGate(f);
    const { p, s, h, c } = f;
    const post = 0.2 + 0.16 * f.shop.b.rnd(336);
    const [x0, x1] = [post, p.w - post];
    if (x1 - x0 < 0.8) return fitting(f, 0.2, p.w - 0.2);
    const n = Math.max(1, Math.round((x1 - x0) / (1.7 + 1.5 * s.v[0]!)));
    const wide = (x1 - x0) / n;
    const low = c.door ? 0 : Math.max(0.5 + 0.6 * s.v[1]!, c.rise + 0.3);
    const door = c.door ? n >> 1 : -1;
    return kinds(f, n).map((what, i): Part => {
      const [a, b] = [x0 + wide * i + (i ? post / 2 : 0), x0 + wide * (i + 1) - (i < n - 1 ? post / 2 : 0)];
      if (i === door) return { what: 'door', i, x0: (a + b) / 2 - 0.46, x1: (a + b) / 2 + 0.46, y0: 0, y1: 2.08 };
      return { what: what === 'none' ? 'blocked' : what, i, x0: a, x1: b, y0: low, y1: h - 0.42 };
    });
  },
  draw(w, f, parts) {
    const { p, k, h, s, shop } = f;
    const holes = parts.filter((o) => o.i < FITTING);
    const post = 0.2 + 0.16 * shop.b.rnd(336);
    const concrete = () => w.surface(Mat.stainedConcrete, 0x86837a, { wear: 0.75 });
    // Parapets of brick or of concrete, behind the frame.
    const infill = () => (shop.b.rnd(337) < 0.55 ? w.surface(Mat.brick, k.brick, { wear: 0.7 }) : concrete());
    if (f.street) {
      const o = holes[0];
      infill();
      if (o) {
        w.rect(0, 0, o.x0, h, 0).rect(o.x1, 0, p.w, h, 0).rect(o.x0, o.y1, o.x1, h, 0);
        cheek(w, o.x0, o.y0, o.y1, -0.16, 0, 1);
        cheek(w, o.x1, o.y0, o.y1, -0.16, 0, -1);
        shelf(w, o.x0, o.x1, o.y1, -0.16, 0, false);
        if (o.y0 > 0) w.rect(o.x0, 0, o.x1, o.y0, 0);
        gate(w, f, o);
      } else w.rect(0, 0, p.w, h, 0);
    } else if (!holes.length) infill().rect(0, 0, p.w, h, 0);
    else {
      const z = -0.16;
      infill();
      w.rect(0, 0, holes[0]!.x0, h, 0).rect(holes[holes.length - 1]!.x1, 0, p.w, h, 0);
      holes.forEach((o, i) => {
        const next = holes[i + 1];
        infill();
        if (o.y0 > 0) w.rect(o.x0, 0, o.x1, o.y0, 0);
        w.rect(o.x0, o.y1, o.x1, h, 0);
        cheek(w, o.x0, o.y0, o.y1, z, 0, 1);
        cheek(w, o.x1, o.y0, o.y1, z, 0, -1);
        shelf(w, o.x0, o.x1, o.y1, z, 0, false);
        if (next) w.rect(o.x1, 0, next.x0, h, 0);
        opening(w, f, o, z, true);
        // Post of the frame, thicker towards the ground.
        concrete();
        const t = post * (0.32 + 0.18 * (1 - (f.c.level - shop.b.from) / Math.max(1, shop.b.to - shop.b.from)));
        if (next) rib(w, (o.x1 + next.x0) / 2 - t, (o.x1 + next.x0) / 2 + t, 0, h - 0.34, 0, 0.12, 0.02);
      });
    }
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
  plan(f) {
    const { p, s, shop, c, h } = f;
    if (f.street) return planGate(f);
    if (c.door) return [{ what: 'door', i: 0, x0: p.w / 2 - 0.46, x1: p.w / 2 + 0.46, y0: 0, y1: 2.08 }];
    const [x0, x1] = [0.3, p.w - 0.3];
    if (x1 - x0 < 0.5) return [];
    const out = fitting(f, x0, x1);
    // Scuttles in a row on some decks.
    if (s.v[0]! < 0.45 && c.rise === 0) {
      const n = Math.max(1, Math.round((x1 - x0) / (1 + 1.2 * s.v[1]!)));
      const r = 0.15 + 0.1 * shop.b.rnd(338);
      const y = 1.5 + 0.7 * s.v[2]!;
      for (let i = 0; i < n; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
        if (f.own(254 + i) < 0.78 && !out.some((o) => o.i === FITTING && x + r > o.x0 - 0.05 && x - r < o.x1 + 0.05)) out.push({ what: 'scuttle', i: FITTING + 1, x0: x - r, x1: x + r, y0: y - r, y1: Math.min(h, y + r) });
      }
    }
    return out;
  },
  draw(w, f, parts) {
    const { p, k, h, shop, s, c, own } = f;
    const holes = parts.filter((o) => o.i === 0);
    // Strakes: each plate its own coat of primer, the joints zigzag from deck to deck.
    const [n, m] = [Math.max(1, Math.round(p.w / (1.6 + 1.2 * shop.b.rnd(339)))), 2];
    const wide = p.w / n;
    for (let j = 0; j < m; j++) {
      const [y0, y1] = [(h * j) / m, (h * (j + 1)) / m];
      const shift = (c.level + j) % 2 ? wide * 0.35 : 0;
      for (let i = 0; i <= n; i++) {
        const [a, b] = [Math.max(0, wide * i - shift), Math.min(p.w, wide * (i + 1) - shift)];
        if (b - a < 0.02) continue;
        const t = own(270 + i * 2 + j);
        w.surface(t < 0.16 ? Mat.metal : Mat.chippedPaint, t < 0.16 ? 0x8a4a34 : k.color, { wear: 0.5 + 0.5 * t, seed: t });
        const o = holes.find((q) => q.x0 < b && q.x1 > a && q.y0 < y1 && q.y1 > y0);
        if (!o) w.rect(a, y0, b, y1, 0);
        else {
          if (o.x0 > a) w.rect(a, y0, o.x0, y1, 0);
          if (o.x1 < b) w.rect(o.x1, y0, b, y1, 0);
          if (o.y1 < y1) w.rect(Math.max(a, o.x0), o.y1, Math.min(b, o.x1), y1, 0);
          if (o.y0 > y0) w.rect(Math.max(a, o.x0), y0, Math.min(b, o.x1), o.y0, 0);
        }
      }
    }
    for (const o of holes) {
      steel(w, k);
      cheek(w, o.x0, o.y0, o.y1, -0.16, 0, 1);
      cheek(w, o.x1, o.y0, o.y1, -0.16, 0, -1);
      shelf(w, o.x0, o.x1, o.y1, -0.16, 0, false);
      if (f.street) gate(w, f, o);
      else opening(w, f, o, -0.12, false);
    }
    steel(w, k);
    const deep = 0.12 + 0.14 * shop.b.rnd(340);
    girder(w, p, h - 0.24, h, deep + 0.03, { left: f.left, right: f.right });
    // Uprights, cut short where something sits between them.
    const e = Math.max(2, Math.round(p.w / (0.55 + 0.7 * s.v[3]!)));
    for (let i = 0; i <= e; i++) {
      const x = Math.min(p.w - 0.03, Math.max(0.03, (p.w * i) / e));
      if (parts.some((o) => x > o.x0 - 0.07 && x < o.x1 + 0.07)) continue;
      w.box(x - 0.012, 0, 0, x + 0.012, h - 0.24, deep, 'ktb').box(x - 0.05, 0, deep, x + 0.05, h - 0.24, deep + 0.015, 'ktb');
    }
    if (s.v[4]! < 0.5) bar(w, 0.05, p.w - 0.05, h * 0.48, h * 0.48 + 0.1, 0, deep + 0.04, 0.01);
    for (const o of parts) {
      if (o.i === FITTING) fit(w, f, o, 0.005);
      if (o.what !== 'scuttle') continue;
      const [x, y, r] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, (o.x1 - o.x0) / 2];
      w.push().translate(x, y, 0).rotate('x', Math.PI / 2);
      const seed = own(260 + Math.round(x * 4));
      w.surface(Mat.plastic, seed < 0.22 ? 0xffc98e : 0x14181a, { glow: seed < 0.22 ? 0.24 : 0, wear: 0.5 }).cylinder(0, 0, 0, 0.02, r * 0.8, r * 0.8, 12, 'top');
      steel(w, k).cylinder(0, 0, 0, 0.07, r, r, 12, 'none').cylinder(0, 0.07, 0, 0.071, r, r * 0.78, 12, 'none');
      w.pop();
    }
    if (own(255) < 0.6) w.decal('rust', p.w * 0.8 * own(256), 0.1, p.w * 0.8 * own(256) + 0.5, h - 0.3, 0.006, { seed: own(257) });
    if (c.level === shop.b.from + 1 && shop.b.rnd(341) < 0.5 && p.w > 3 && !c.door) ladder(w, p.w - 0.6, 0, h, deep + 0.12, true);
    if (f.street && own(258) < 0.5) pipe(w, own(259)).tube([[p.w - 0.25, 0.2, deep + 0.1], [p.w - 0.25, h, deep + 0.1]], 0.05, 7);
    if (c.level === 2 && own(259) < 0.3) bulkhead(w, p.w * 0.3, 2.6, 0.02, 70, SODIUM);
  },
};
