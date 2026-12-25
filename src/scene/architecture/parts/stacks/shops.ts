import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, at, batten, doorUnit, downlight, face, FLUORESCENT, glazing, type Hole, holedWall, hood, mixColor, nook, roller, roomBehind, shade, steps, stockedShelves, TUNGSTEN, wallSign } from '../common';
import type { Block } from './building';

export type Trade = 'stairs' | 'noodles' | 'grocer' | 'workshop' | 'window' | 'half' | 'shut' | 'plant' | 'lattice' | 'hatch' | 'parlour';

/** One shop between two piers. */
export interface Front extends Hole {
  trade: Trade;
  way: string;
}

type Shop = (w: MeshWriter, c: WallCtx, h: Front, f: Block, r: (k: number) => number) => void;

/** Night light from an open shop falling into the street. */
const spill = (w: MeshWriter, h: Hole, color: number, glow: number, share: number): void => face(w, h.x0, Math.max(0.4, h.y0), h.x1, h.y1, 0.02, color, glow, share, { shadow: 0.7, range: 9 });

const TINS = [0x6b3a30, 0x8f7f58, 0x4a574a, 0x8b867a, 0x3f4d5a, 0x7a5a42, 0x9d978a, 0x57504a] as const;

export const SHOPS: Record<Trade, Shop> = {
  /** Stairs to the flats: mailboxes, meters, a bare tube, a steel gate that never shuts. */
  stairs(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.75);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, y1: 3, z0: -0.3, depth: deep, wall: Mat.grimyTile, wallColor: 0x8f9c8c, floor: Mat.terrazzo, floorColor: 0x77726a });
    w.stream('core').surface(Mat.plaster, 0x77756a, { wear: 0.9 }).quad([h.x0, 2.42, -1.05], [h.x1, 2.42, -1.05], [h.x1, 2.42, -0.3], [h.x0, 2.42, -0.3]).rect(h.x0, 2.42, h.x1, 3, -1.05);
    w.surface(Mat.terrazzo, 0x8a857a, { wear: 0.9 });
    steps(w, h.x0, h.x1, 0, -0.72, 6);
    batten(w, m, 2.41, -0.62, 0.62, { glow: 0.52, mode: r(2) < 0.15 ? 2 : 0 });
    // Mailboxes on one side, meters on the other.
    w.push().translate(h.x0, 1.05, -0.36).rotate('y', Math.PI / 2);
    w.stream('detail').surface(Mat.chippedPaint, mixColor(f.paint, 0x8d9188, 0.35), { wear: 0.6 });
    for (let i = 0; i < 6; i++) w.box((i % 3) * 0.17, Math.floor(i / 3) * 0.24, 0, (i % 3) * 0.17 + 0.158, Math.floor(i / 3) * 0.24 + 0.225, 0.09, 'k');
    w.surface(Mat.darkMetal, 0x1c1d1e);
    for (let i = 0; i < 6; i++) w.rect((i % 3) * 0.17 + 0.03, Math.floor(i / 3) * 0.24 + 0.16, (i % 3) * 0.17 + 0.13, Math.floor(i / 3) * 0.24 + 0.18, 0.092);
    w.decal('stickers', 0.02, -0.5, 0.42, -0.08, 0, { seed: r(3) }).pop();
    at(w, h.x1, 1.55, -0.62, -Math.PI / 2, () => w.prop('meter_row', 0, 0, 0, { wear: 0.8, scale: 0.6 }));
    // Gate folded back against the reveal.
    w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.85 });
    const s = r(4) < 0.5;
    const hinge = s ? h.x0 + 0.03 : h.x1 - 0.03;
    for (let i = 0; i < 8; i++) w.box(hinge - 0.009, 0.05, 0.02 + i * 0.115, hinge + 0.009, 2.2, 0.038 + i * 0.115, 'tb');
    for (const y of [0.05, 0.9, 2.2]) w.box(hinge - 0.014, y, -0.02, hinge + 0.014, y + 0.03, 0.86, 'b');
    wallSign(w, 'label', r(5), m, 2.42, 0.22, 0.7, 0xf2e6c4, r(6) < 0.5 ? 0.3 : 0, 0.03, { tags: ['way', 'notice'] });
    w.anchor('door', m, 0, 0.8);
  },

  /** Counter to the street, stools, a cook lit from above, broth on the glass. */
  noodles(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.9);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.whiteTile, wallColor: 0xb3ad98, floor: Mat.paving, floorColor: 0x4a4640 });
    const back = -0.3 - deep;
    stockedShelves(w, h.x0 + 0.2, h.x1 - 0.2, [1.35, 1.75], back, 0.26, (i) => r(100 + i), TINS, 0x5a4a38);
    for (let i = 0, x = h.x0 + 0.15; x < h.x1 - 0.25; i++, x += 0.27) if (r(200 + i) < 0.8) w.decal('poster', x, 2.02, x + 0.2, 2.42, back, { seed: r(210 + i), tint: r(220 + i) < 0.25 ? 0xc89a40 : 0xd6ceb8 });
    // Counter with a glazed front half and a steamed-up screen.
    const door = r(7) < 0.5 ? h.x0 : h.x1 - 0.75;
    const [a, b] = door === h.x0 ? [h.x0 + 0.8, h.x1] : [h.x0, h.x1 - 0.8];
    w.stream('core').surface(Mat.mosaic, mixColor(f.paint, 0x7a766a, 0.3), { wear: 0.8 }).box(a, 0, -0.62, b, 0.92, -0.22, 'kb');
    w.surface(Mat.steel, 0xffffff, { wear: 0.6 }).box(a - 0.02, 0.92, -0.66, b, 0.97, 0.14, 'k');
    glazing(w, { x0: a, x1: b, y0: 0.97, y1: 1.36 }, -0.6, { frame: 0x8a8d88, seed: r(8), glow: 0.015, mat: Mat.glassFrosted, wear: 0.8 });
    w.prop('wok_burner', a + 0.5, 0, -1.3, { seed: r(9) }).prop('steamer', a + 0.95, 0.97, -0.4, { yaw: r(10) }).prop('pot_brass', b - 0.3, 0.97, -0.42);
    for (let i = 0, x = a + 0.3; x < b - 0.1; i++, x += 0.52 + r(230 + i) * 0.1) {
      w.prop(r(11) < 0.5 ? 'stool_metal' : 'stool_plastic', x, 0, 0.5 + r(240 + i) * 0.12, { yaw: r(250 + i) * 6, tint: 0xb05a48 });
      if (r(260 + i) < 0.5) w.prop('bowl_noodle', x, 0.97, -0.05, { yaw: i });
    }
    batten(w, m, h.y1 - 0.02, -0.95, 1.15, { glow: 0.5, color: r(12) < 0.6 ? FLUORESCENT : 0xffe6bd });
    downlight(w, m + 0.3, h.y1 - 0.1, -0.35, TUNGSTEN, 120, 1.2, { shadow: 0.7, range: 6 });
    w.prop('bulb_bare', m + 0.3, h.y1, -0.35, { glow: 1 });
    w.anchor('door', (door === h.x0 ? h.x0 : h.x1) + (door === h.x0 ? 0.4 : -0.4), 0, 0.8);
    w.anchor('counter', (a + b) / 2, 0, 0.95).anchor('seat', a + 0.3, 0.46, 0.55).anchor('steam', a + 0.6, 2.2, 0.1, 0.5, 0xe8f0e4);
  },

  /** Crates of fruit under a tube, shelves to the ceiling. */
  grocer(w, c, h, _f, r) {
    const deep = roomBehind(c, h, 1.7);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.plaster, wallColor: 0x8d9a84, floor: Mat.grimyTile, floorColor: 0x7a7468 });
    stockedShelves(w, h.x0 + 0.05, h.x1 - 0.05, [0.5, 0.95, 1.4, 1.85], -0.3 - deep, 0.34, (i) => r(100 + i), TINS);
    const goods = ['fruit_pears', 'fruit_limes', 'veg_onions', 'fruit_lychees', 'veg_sweet_potatoes'] as const;
    for (let i = 0, x = h.x0 + 0.3; x < h.x1 - 0.8; i++, x += 0.56) {
      const low = i % 2 ? 0.27 : 0.35;
      w.prop(i % 2 ? 'crate_plastic_yellow' : 'crate_wood', x + 0.02, 0, 0.26, { seed: r(110 + i), yaw: i % 2 ? 0 : 0.02 });
      w.prop('styrofoam_box', x, low, 0.24, { seed: r(120 + i), scale: 0.85 }).prop(goods[Math.floor(r(130 + i) * 5)]!, x, low + 0.24, 0.24);
    }
    batten(w, m, h.y1 - 0.02, -0.6, 1.15, { glow: 0.52 });
    batten(w, m, h.y1 - 0.02, -1.5, 1.15, { glow: 0.5, light: false });
    spill(w, h, FLUORESCENT, 0.2, 0.45);
    w.anchor('counter', m, 0, 1.05).anchor('door', h.x1 - 0.4, 0, 0.9);
  },

  /** Repair shop: bench, tyres, tools, one lamp. */
  workshop(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.9);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.peelingPlaster, wallColor: 0x7d8378, floor: Mat.concreteFloor, floorColor: 0x4c4a46, ceiling: 0x55534c });
    w.prop('shelves_steel', m + 0.1, 0, -0.3 - deep + 0.38, { wear: 0.9, seed: r(8), scale: Math.min(1, (h.x1 - h.x0 - 0.1) / 2.4) });
    w.prop('tool_chest', h.x0 + 0.5, 0, -0.75, { yaw: 0.5 }).prop('hand_truck', h.x1 - 0.45, 0, -0.5, { yaw: -0.6 });
    for (let i = 0; i < 4; i++) w.prop('tyre', h.x1 - 0.42, i * 0.16, 0.36, { yaw: i, seed: r(140 + i) });
    w.prop('cardboard_box', h.x0 + 0.36, 0, 0.3, { yaw: 0.3 }).prop('gas_bottle', h.x0 + 0.85, 0, 0.24, { tint: f.paint });
    batten(w, m, h.y1 - 0.02, -1, 1.15, { glow: 0.5, color: 0xf0fff0, mode: r(9) < 0.2 ? 2 : 1 });
    spill(w, h, FLUORESCENT, 0.17, 0.35);
    w.anchor('door', m, 0, 0.9);
  },

  /** Plate glass over a tiled riser, door beside it. */
  window(w, c, h, f, r) {
    const width = h.x1 - h.x0;
    const door = r(1) < 0.5 ? h.x0 : h.x1 - 0.85;
    const [a, b] = width < 1.9 ? [h.x0, h.x1] : door === h.x0 ? [h.x0 + 0.88, h.x1] : [h.x0, h.x1 - 0.88];
    const lit = c.frnd(c.wall.edge, 460) < 0.7 + c.homely;
    const frame = [0x6d706c, 0x3b3a38, 0x4a5a50][Math.floor(r(3) * 3)]!;
    w.stream('core').surface(Mat.mosaic, mixColor(f.paint, 0x7a766a, 0.3), { wear: 0.85 }).box(a, 0, -0.3, b, 0.42, -0.1, 'klrb');
    glazing(w, { x0: a, x1: b, y0: 0.42, y1: h.y1 }, -0.24, { frame, seed: r(4), glow: lit ? 0.12 : 0, mat: Mat.shopWindow, wear: 0.7 });
    if (width >= 1.9) glazing(w, { x0: door, x1: door + 0.85, y0: 0.02, y1: h.y1 }, -0.26, { frame, seed: r(5), glow: lit ? 0.1 : 0, mat: r(6) < 0.4 ? Mat.glassFrosted : Mat.shopWindow, wear: 0.8 });
    if (r(7) < 0.6) w.decal('stickers', a + 0.1, 0.55, a + 0.5, 0.95, -0.235, { seed: r(7) });
    if (lit) spill(w, h, r(4) < 0.5 ? 0xffd9a6 : FLUORESCENT, 0.24, 0.5);
    w.anchor('door', width >= 1.9 ? door + 0.42 : (a + b) / 2, 0, 0.8);
    if (lit) w.anchor('counter', (a + b) / 2, 0, 0.9);
    if (r(8) < 0.5) w.prop(r(9) < 0.4 ? 'chalkboard' : r(9) < 0.7 ? 'crate_plastic_red' : 'potted_plant_broad', (a + b) / 2 + 0.4, 0, 0.5, { yaw: (r(10) - 0.5) * 0.8, seed: r(11) });
  },

  /** Closing time: the shutter halfway down, light on the pavement. */
  half(w, c, h, _f, r) {
    const m = (h.x0 + h.x1) / 2;
    const gap = 0.75 + r(2) * 0.65;
    nook(w, { ...h, z0: -0.3, depth: roomBehind(c, h, 1.2), wall: Mat.whiteTile, wallColor: 0xa9a28e, floor: Mat.grimyTile, floorColor: 0x7a7468 });
    w.prop('stool_plastic', m - 0.3, 0, -0.9, { yaw: 1 }).prop('stool_plastic', m - 0.3, 0.06, -0.9, { yaw: 1.4 }).prop('crate_plastic_red', m + 0.4, 0, -1, { yaw: 0.2 }).prop('trash_bag', h.x1 - 0.35, 0, 0.28, { seed: r(3) });
    roller(w, h, gap, 0x8a877c, r(1));
    batten(w, m, 1.9, -0.85, 0.9, { glow: 0.5, shadow: 0.9 });
    if (r(4) < 0.7) w.decal('tag', m - 0.8, gap + 0.1, m + 0.7, gap + 0.8, -0.2, { seed: r(5), tint: 0x23262c });
    w.anchor('door', m, 0, 0.8);
  },

  /** Closed for the night, or since the nineties. */
  shut(w, _c, h, f, r) {
    const m = (h.x0 + h.x1) / 2;
    const width = h.x1 - h.x0;
    const paint = [0x8a877c, 0x6a7d7a, 0x7a5f50, 0x5f6a72][Math.floor(r(2) * 4)]!;
    if (h.way === 'roller') roller(w, h, 0.02, paint, r(1));
    else if (h.way === 'leaves') {
      // Sheet-steel leaves folding on a floor rail.
      const n = 2 * Math.max(2, Math.round(width / 0.9));
      const at = (i: number) => [h.x0 + (width * i) / n, i % 2 ? -0.24 : -0.16] as const;
      w.stream('core').surface(Mat.chippedPaint, mixColor(f.paint, 0x8a867c, 0.35), { wear: 0.85 });
      for (let i = 0; i < n; i++) {
        const [[p, y], [q, z]] = [at(i), at(i + 1)];
        w.quad([p, 0.03, y], [q, 0.03, z], [q, h.y1, z], [p, h.y1, y]);
      }
      w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 }).box(h.x0, 0, -0.27, h.x1, 0.03, -0.13, 'klr');
    } else {
      // Numbered planks slotted into a groove, one bar across.
      const n = Math.round(width / 0.24);
      for (let i = 0; i < n; i++) w.stream('core').surface(Mat.timber, shade(0x6f5b46, (r(60 + i) - 0.6) * 0.4), { wear: 0.8 }).rect(h.x0 + (width * i) / n + 0.006, 0.03, h.x0 + (width * (i + 1)) / n - 0.006, h.y1, -0.2 - 0.012 * (i % 2));
      w.surface(Mat.darkMetal, 0x101112).rect(h.x0, 0, h.x1, h.y1, -0.24);
      w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 }).box(h.x0, 1.1, -0.2, h.x1, 1.16, -0.17, 'k');
    }
    const z = h.way === 'leaves' ? -0.14 : -0.19;
    if (r(3) < 0.75) w.decal('tag', m - width * 0.42, 0.45, m + width * (0.1 + 0.3 * r(4)), 1.55, z, { seed: r(5), tint: [0x1f2226, 0x8a2f2a, 0x2f4f7a, 0xb9b2a0][Math.floor(r(6) * 4)]! });
    if (r(7) < 0.5) w.decal('flyers', h.x0 + 0.15, 0.9, h.x0 + 0.95, 1.7, z, { seed: r(7) });
    if (r(8) < 0.3) w.prop('trash_bag_pile', m, 0, 0.45, { yaw: r(9) * 3 });
    else if (r(8) < 0.5) w.prop('scooter', m, 0, 0.6, { yaw: Math.PI / 2 + (r(9) - 0.5) * 0.3 });
    else if (r(8) < 0.62) w.prop('pallet', m, 0, 0.42, { yaw: 0.1 }).prop('cardboard_flat', m, 0.14, 0.42, { yaw: r(9) });
    w.anchor('door', m, 0, 0.8);
  },

  /** Folding gate drawn across a window that stays lit. */
  lattice(w, c, h, _f, r) {
    const width = h.x1 - h.x0;
    const lit = r(2) < 0.6;
    glazing(w, { ...h, y0: 0.04 }, -0.27, { frame: 0x4b4d4a, seed: r(1), glow: lit ? 0.07 : 0, mat: Mat.shopWindow, wear: 0.8 });
    w.stream('detail').surface(Mat.galvanised, 0x8d8a80, { wear: 0.9 });
    const [n, rise] = [Math.round(width / 0.3), 0.72];
    const step = width / n;
    for (let y = 0.06; y < h.y1 - 0.4; y += rise)
      for (let i = 0; i < n; i++) {
        const [p, q, top] = [h.x0 + i * step, h.x0 + (i + 1) * step, Math.min(h.y1, y + rise)];
        w.quad([p, y, -0.1], [p + 0.03, y, -0.1], [q, top, -0.1], [q - 0.03, top, -0.1]).quad([q - 0.03, y, -0.095], [q, y, -0.095], [p + 0.03, top, -0.095], [p, top, -0.095]);
      }
    for (const y of [0.03, h.y1 - 0.05]) w.box(h.x0, y, -0.12, h.x1, y + 0.04, -0.07, 'klr');
    if (lit) spill(w, h, r(3) < 0.5 ? 0xffe2b8 : FLUORESCENT, 0.12, 0.4);
    if (r(4) < 0.5) w.prop(r(5) < 0.5 ? 'cardboard_flat' : 'crate_plastic_pink', h.x0 + 0.6, 0, 0.35, { yaw: r(6) });
    w.anchor('door', (h.x0 + h.x1) / 2, 0, 0.8);
  },

  /** Food sold through a hole in the wall. */
  hatch(w, c, h, f, r) {
    const deep = roomBehind(c, h, 0.95);
    const m = (h.x0 + h.x1) / 2;
    const [y, top] = [0.98, h.y1 - 0.12];
    const tile = r(1) < 0.5 ? Mat.whiteTile : Mat.grimyTile;
    w.stream('core').surface(tile, mixColor(f.paint, 0xb3ad98, 0.6), { wear: 0.8 }).rect(h.x0, 0, h.x1, y, -0.06).rect(h.x0, top, h.x1, h.y1, -0.06);
    nook(w, { ...h, y0: y, y1: top, z0: -0.06, depth: deep, wall: Mat.whiteTile, wallColor: 0xb3ad98, floor: Mat.steel, floorColor: 0x9a9c98 });
    w.surface(Mat.steel, 0xffffff, { wear: 0.7 }).box(h.x0 - 0.04, y - 0.04, -0.06, h.x1 + 0.04, y + 0.02, 0.3, 'k');
    stockedShelves(w, h.x0 + 0.1, h.x1 - 0.1, [1.6], -0.06 - deep, 0.22, (i) => r(100 + i), TINS);
    // What there is, on strips of paper: over the shelf, along the lintel, on the riser.
    for (let i = 0, x = h.x0 + 0.12; x < h.x1 - 0.2; i++, x += 0.16 + 0.1 * r(130 + i)) {
      if (r(140 + i) < 0.7) w.decal('poster', x, 1.98, x + 0.13, 2.3, -0.06 - deep, { seed: r(150 + i), tint: r(160 + i) < 0.25 ? 0xc8643c : 0xd6ceb8 });
      if (r(170 + i) < 0.45) w.decal('poster', x, top - 0.27 - 0.1 * r(180 + i), x + 0.11, top + 0.02, -0.055, { seed: r(190 + i), tint: r(200 + i) < 0.3 ? 0xc89a40 : 0xd8ccaa });
    }
    if (r(12) < 0.6) w.decal('flyers', m - 0.45, 0.2, m + 0.4, 0.85, -0.06, { seed: r(13) });
    // Glass case on one end of the board, pots on the other.
    const flip = r(2) < 0.5;
    const [a, b] = flip ? [h.x0 + 0.05, h.x0 + 0.65] : [h.x1 - 0.65, h.x1 - 0.05];
    glazing(w, { x0: a, x1: b, y0: y + 0.02, y1: y + 0.44 }, 0.2, { frame: 0x9a9c98, seed: r(3), glow: 0.03, mat: Mat.glassFrosted, wear: 0.6 });
    w.stream('detail').surface(Mat.steel, 0xffffff, { wear: 0.6 }).box(a, y + 0.44, -0.06, b, y + 0.47, 0.22, '');
    const p = flip ? b + 0.25 : h.x0 + 0.3;
    w.prop('steamer', p, y + 0.02, -0.02, { yaw: r(4) }).prop(r(5) < 0.5 ? 'pot_enamel' : 'pot_brass', p + 0.4, y + 0.02, -0.1).prop('wok_burner', m, y - 0.75, -0.06 - deep / 2, { seed: r(14) });
    w.prop('bowl_noodle', p + 0.75, y + 0.02, 0.12, { yaw: r(4) * 6 }).prop('teacup', p + 0.92, y + 0.02, 0.16);
    batten(w, m, top - 0.01, -0.3, Math.min(1.15, h.x1 - h.x0 - 0.3), { glow: 0.5, color: r(6) < 0.4 ? 0xffe0b0 : FLUORESCENT });
    if (h.way === 'flap') hood(w, h.x0 - 0.05, h.x1 + 0.05, h.y1 + 0.02, 0.85, 0.05, Mat.corrugated, mixColor(f.paint, 0x8a867c, 0.4));
    if (r(7) < 0.6) w.prop('stool_plastic', m - 0.5, 0, 0.75, { yaw: r(8) * 3, tint: 0x9a5a48 }).prop('stool_plastic', m + 0.25, 0, 0.7, { yaw: r(9) * 3, tint: 0x9a5a48 });
    if (r(10) < 0.5) w.prop('gas_bottle_round', flip ? h.x1 - 0.3 : h.x0 + 0.3, 0, 0.25, { seed: r(11) });
    w.anchor('counter', m, 0, 0.8).anchor('door', m, 0, 0.9).anchor('steam', p, y + 0.5, 0, 0.4, 0xe8f0e4);
  },

  /** Tiled front that gives nothing away: a door, a lamp, one high window. */
  parlour(w, _c, h, f, r) {
    const width = h.x1 - h.x0;
    const left = r(1) < 0.5;
    const door: Hole = { x0: left ? h.x0 + 0.2 : h.x1 - 1.1, x1: left ? h.x0 + 1.1 : h.x1 - 0.2, y0: 0.02, y1: 2.12 };
    const [a, b] = left ? [door.x1 + 0.3, h.x1 - 0.2] : [h.x0 + 0.2, door.x0 - 0.3];
    const high: Hole = { x0: a, x1: Math.min(b, a + 1.3), y0: 1.55, y1: 2.05 };
    const tint = [0x6f8a80, 0x8a5a4c, 0x55707c, 0x9a8a5c, 0x5a5650][Math.floor(r(2) * 5)]!;
    w.stream('core').surface(h.way === 'mosaic' ? Mat.mosaic : h.way === 'stone' ? Mat.polishedStone : Mat.tile, tint, { wear: 0.7 });
    holedWall(w, h.x0, 0, h.x1, h.y1, b - a > 0.6 ? [door, high] : [door], 0.14, -0.05);
    w.surface(Mat.paintedWood, mixColor(f.paint, 0x3a2c24, 0.4), { wear: 0.6 }).rect(door.x0, door.y0, door.x1, door.y1, -0.19);
    glazing(w, { x0: door.x0 + 0.2, x1: door.x1 - 0.2, y0: 1.3, y1: 1.9 }, -0.18, { frame: 0x3b3a38, seed: 0.9, glow: 0.05, mat: Mat.glassFrosted, wear: 0.5 });
    if (b - a > 0.6) glazing(w, high, -0.17, { frame: 0x3b3a38, seed: r(3), glow: r(3) < 0.5 ? 0.06 : 0, mat: Mat.glassFrosted, wear: 0.7 });
    const m = (door.x0 + door.x1) / 2;
    w.prop('wall_lamp_bulkhead', m, 2.24, -0.05, { glow: 1 });
    downlight(w, m, 2.2, 0.12, r(4) < 0.5 ? 0xff9a5a : TUNGSTEN, 70, 1.2, { shadow: 0.5, range: 5 });
    if (width > 2 && r(5) < 0.6) w.prop(r(6) < 0.5 ? 'potted_plant_tall' : 'potted_plant_broad', (a + b) / 2, 0, 0.35, { seed: r(7), yaw: r(8) * 6 });
    w.anchor('door', m, 0, 0.8);
  },

  /** Switch room, condensers, meters. */
  plant(w, c, h, f, r) {
    const m = (h.x0 + h.x1) / 2;
    const split = h.x0 + 0.95;
    doorUnit(w, { ...h, x0: h.x0, x1: split - 0.05 }, mixColor(f.paint, 0x70706a, 0.3), r(1) < 0.5 ? FLUORESCENT : 0xffb46b, 0, 0.3);
    w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.9 });
    for (let y = 0.12; y < h.y1 - 0.05; y += 0.105) w.quad([split, y, -0.14], [h.x1, y, -0.14], [h.x1, y + 0.1, -0.24], [split, y + 0.1, -0.24]);
    w.surface(Mat.darkMetal, 0x0c0d0d).rect(split, 0, h.x1, h.y1, -0.3).box(split - 0.05, 0, -0.3, split, h.y1, -0.05, 'ktb');
    if (r(2) < 0.6) w.prop('electric_cabinet', (split + h.x1) / 2, 0, 0.22, { seed: r(3), wear: 0.9 });
    if (c.opposite > 3) {
      airCon(w, m + 0.35, h.y1 + 0.02, 0, r(4));
      if (r(5) < 0.4) hood(w, h.x0 - 0.05, split, h.y1 + 0.3, 0.6, 0.2, Mat.rustCorrugated, 0xffffff);
    }
  },
};
