import { Mat, type MeshWriter, screenSeed } from '../../../engine';
import { FLOOR_H, levelBase, levelTop, roomSwatch } from '../../../model';
import { edgeOut } from '../../architecture/parts/common/frames';
import { dish } from '../../architecture/parts/common/rooftop';
import { block } from '../../architecture/parts/common/shapes';
import { crateStack } from '../../architecture/parts/common/street';
import { rod, stringLights, WARM } from '../lamps';
import { ball } from '../plants';
import { corners, openPoints, Region } from '../region';
import type { Builder, Stage } from '../stage';

const BEACON = 0xff2a20;
const LAMP_ROOM = 4.4;
/** Towers of this height may carry a giant projection, in this light. */
const GIANT_LEVEL = 11;
const GIANT = 0xc88ad8;
const PROGRAMMES = ['profile', 'jellyfish', 'silk', 'whisky', 'gaze', 'koi'] as const;

export const crown: Builder = (s) => {
  const { w, formation: f } = s;
  const region = new Region(s.town.grid, f.cells);
  const y = levelTop(f.level);
  const pad = s.shared('skyport');
  const lamp = s.shared('relay');
  let spot = openPoints(region)[0]!;
  // The pad needs the air, so the mast steps aside; a lamp room carries it.
  if (pad) spot = openPoints(region).filter((p) => p.clear > 1.1).sort((a, b) => Math.hypot(b.x - pad.x, b.z - pad.z) - Math.hypot(a.x - pad.x, a.z - pad.z))[0] ?? spot;
  if (lamp) spot = { ...spot, x: lamp.x, z: lamp.z };
  const base = lamp ? y + LAMP_ROOM : y;
  const high = Math.min(17, 9 + f.level * 0.35) * (lamp ? 0.6 : 1);
  w.frame(spot.x, base, spot.z);

  s.beat(0.1, spot.x, base, spot.z);
  if (!lamp) {
    w.stream('core').surface(Mat.concrete, 0x767c7e).cylinder(0, 0, 0, 0.35, 1.25, 1.15, 8, 'top');
    w.stream('detail').surface(Mat.metal, 0x8e9698).box(-1.05, 0.35, 0.35, -0.45, 1.25, 0.9, 'b');
    w.stream('core').surface(Mat.neon, 0x4affa0, { glow: 0.35 }).rect(-0.95, 1.0, -0.85, 1.1, 0.91);
  }
  // Three-legged lattice in two lengths, then a whip.
  const wide = lamp ? 0.4 : 0.72;
  const at = (k: number, t: number): [number, number, number] => {
    const r = wide * (1 - t * 0.8);
    const a = k * 2.0944 + 0.5;
    return [Math.cos(a) * r, 0.3 + high * 0.78 * t, Math.sin(a) * r];
  };
  const bays = Math.round(high / 1.5);
  w.stream('core');
  for (const [t0, t1] of [[0, 0.5], [0.5, 1]] as const) {
    s.beat(0.15 + t0 * 0.5, spot.x, base + high * 0.78 * t0, spot.z);
    for (let k = 0; k < 3; k++) {
      w.surface(Mat.metal, t0 ? 0xd8dadb : 0xc8402e, { wear: 0.4 });
      rod(w, at(k, t0), at(k, t1), 0.06, 5);
      for (let i = Math.round(bays * t0); i < Math.round(bays * t1); i++) {
        const [a, b] = [i / bays, (i + 1) / bays];
        w.surface(Mat.metal, i % 4 < 2 ? 0xc8402e : 0xd8dadb, { wear: 0.4 });
        rod(w, at(k, b), at(k + 1, b), 0.032, 3);
        rod(w, at(k + (i & 1), a), at(k + 1 - (i & 1), b), 0.028, 3);
      }
    }
  }
  s.beat(0.6, spot.x, base + high * 0.78, spot.z);
  w.surface(Mat.metal, 0xe4e8ea).cylinder(0, 0.3 + high * 0.76, 0, high, 0.07, 0.03, 6, 'top');
  w.surface(Mat.plastic, 0xf0f2f2, { wear: 0.1 });
  for (let k = 0; k < 3; k++) {
    const a = k * 2.0944 + 1.5;
    const y0 = high * 0.66;
    w.push().rotate('y', a);
    w.box(-0.12, y0, 0.42, 0.12, y0 + 1.5, 0.54, '');
    rod(w, [0, y0 + 0.3, 0.1], [0, y0 + 0.3, 0.45], 0.03, 4);
    rod(w, [0, y0 + 1.2, 0.05], [0, y0 + 1.2, 0.45], 0.03, 4);
    w.pop();
  }
  if (!lamp) {
    s.beat(0.5, spot.x, base + high * 0.3, spot.z);
    dish(w, 0.55, high * 0.24, 0.35, 0.75, 0.9);
    dish(w, -0.5, high * 0.4, -0.25, 0.55, 3.6);
    dish(w, 0.1, high * 0.5, 0.42, 0.42, 0.1);
  }
  const strobe = (x: number, yy: number, z: number, size: number) => {
    w.stream('core').surface(Mat.neon, BEACON, { glow: 0.3 });
    ball(w, x, yy, z, size * 0.05, 6);
    s.glow(x, yy, z, BEACON, size, 3, 'strobe', 0);
  };
  strobe(0, high + 0.12, 0, 3.4);
  for (let k = 0; k < 3; k++) {
    const [x, yy, z] = at(k, 0.52);
    strobe(x * 1.25, yy, z * 1.25, 2);
  }
  w.frame(0, 0, 0);
  for (const [c, k] of region.rim) {
    const l = edgeOut(w, region.inset(c, 0.6), k, y);
    if (s.rnd(c, k + 4) > 0.4) continue;
    w.stream('detail').surface(Mat.darkMetal, 0x2b3033).cylinder(l * 0.06, 0, 0, 1.25, 0.05, 0.05, 5, 'none');
    strobe(l * 0.06, 1.32, 0, 1.7);
  }
  w.frame(0, 0, 0);
  if (f.level >= GIANT_LEVEL && s.rnd(f.cells[0]!, 90) < 0.6) giant(s, spot.x, y, spot.z);
};

/** A filmed person over the roofs, turned to where the view is widest. */
function giant(s: Stage, x: number, y: number, z: number): void {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const roofs = (a: number) =>
    [8, 16, 26, 40, 60].reduce((sum, d) => {
      const c = grid.cellAt(x + Math.sin(a) * d, z + Math.cos(a) * d);
      return sum + Math.max(0, c >= 0 ? s.town.top(c) : 0) / Math.sqrt(d);
    }, 0);
  const yaw = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2).reduce((a, b) => (roofs(b) < roofs(a) ? b : a));
  const height = Math.min(26, 13 + f.level * 0.6);
  const [px, pz] = [x + Math.sin(yaw) * 2.6, z + Math.cos(yaw) * 2.6];
  s.lives.push({ kind: 'figure', x: px, y, z: pz, yaw, height, hue: GIANT });
  w.light('point', px + Math.sin(yaw) * 2, y + height * 0.55, pz + Math.cos(yaw) * 2, { color: GIANT, power: height * height * 5, w: height * 0.25, range: height * 1.5 });
  // The lamps that throw it, in a row at its feet.
  for (const a of [-0.9, 0, 0.9]) {
    w.push().translate(px + Math.sin(yaw + a) * 1.5, y, pz + Math.cos(yaw + a) * 1.5).rotate('y', yaw + a + Math.PI);
    w.stream('detail').surface(Mat.darkMetal, 0x24282b, { wear: 0.6 }).box(-0.26, 0, -0.2, 0.26, 0.1, 0.2, 'b').box(-0.21, 0.1, -0.16, 0.21, 0.44, 0.2, '');
    w.stream('core').surface(Mat.neon, GIANT, { glow: 0.7 }).rect(-0.15, 0.16, 0.15, 0.38, 0.206);
    w.light('spot', 0, 0.3, 0.25, { color: GIANT, power: 1400, dir: [0, 1, 0.16], angle: 0.2, range: height, w: 0.3 });
    w.pop();
  }
}

export const relay: Builder = (s) => {
  const { w, formation: f } = s;
  const c = f.cells[0]!;
  const y = levelTop(f.level);
  const swatch = roomSwatch(s.town.get(c, f.level));
  const n = 8;
  const ring = (r: number, k: number): [number, number] => [Math.cos(((k + 0.5) / n) * 6.28319) * r, Math.sin(((k + 0.5) / n) * 6.28319) * r];
  /** Frame on side k of an octagon, x along it, z outwards. Returns its width. */
  const side = (r: number, k: number, yy: number): number => {
    const [ax, az] = ring(r, k + 1);
    const [bx, bz] = ring(r, k);
    const l = Math.hypot(bx - ax, bz - az);
    w.frame(f.x + ax, y + yy, f.z + az, (bx - ax) / l, (bz - az) / l);
    return l;
  };
  s.beat(0.1, f.x, y, f.z);
  w.frame(f.x, y, f.z);
  w.stream('core').surface(Mat.panel, 0xe8e2d4, { wear: 0.35 }).cylinder(0, 0, 0, 1.3, 1.75, 1.5, n, 'none');
  w.surface(Mat.panel, 0xb8402e, { wear: 0.35 }).cylinder(0, 1.3, 0, 1.75, 1.5, 2.15, n, 'none');
  // Gallery with a rail.
  s.beat(0.25, f.x, y + 1.75, f.z);
  w.surface(Mat.darkMetal, 0x2c3236).cylinder(0, 1.75, 0, 1.9, 2.3, 2.3, n, 'both');
  for (let k = 0; k < n; k++) {
    const l = side(2.2, k, 1.9);
    w.stream('detail').surface(Mat.metal, 0xd8dcdc, { wear: 0.3 });
    w.box(-0.03, 0, -0.03, 0.03, 0.95, 0.03, 'b');
    for (const r of [0.5, 0.92]) w.box(0, r, -0.02, l, r + 0.045, 0.025, '');
    const m = side(1.35, k, 1.9);
    // Glazing bars and a warm glass skin.
    w.stream('core').surface(Mat.darkMetal, 0x23292c).box(-0.05, 0, -0.05, 0.05, 1.75, 0.06, 'b').box(0, 0, -0.04, m, 0.12, 0.05, 'b').box(0, 1.66, -0.04, m, 1.75, 0.05, '');
    if (k % 2) w.box(0, 0.84, -0.02, m, 0.88, 0.03, '');
  }
  // Lens: stacked glowing rings round a core.
  s.beat(0.45, f.x, y + 1.9, f.z);
  w.frame(f.x, y + 1.9, f.z);
  w.surface(Mat.darkMetal, 0x3a4246).cylinder(0, 0, 0, 0.35, 0.5, 0.4, 10, 'top');
  for (let i = 0; i < 5; i++) {
    const r = [0.42, 0.55, 0.6, 0.55, 0.42][i]!;
    w.surface(Mat.neon, 0xffe2a8, { glow: i === 2 ? 0.75 : 0.5 }).cylinder(0, 0.4 + i * 0.24, 0, 0.58 + i * 0.24, r, r, 12, 'both');
  }
  // Cap.
  s.beat(0.6, f.x, y + 3.65, f.z);
  w.surface(Mat.metal, 0xb8402e, { wear: 0.35 }).cylinder(0, 1.72, 0, 1.86, 1.72, 1.72, n, 'both').cylinder(0, 1.86, 0, 2.75, 1.6, 0.35, n, 'none').cylinder(0, 2.75, 0, 3.05, 0.35, 0.35, n, 'none').cylinder(0, 3.05, 0, 3.3, 0.45, 0.1, n, 'both');
  if (!s.shared('crown')) {
    w.surface(Mat.metal, 0xd8dadb).cylinder(0, 3.3, 0, 5.2, 0.05, 0.02, 5, 'top');
    w.surface(Mat.neon, BEACON, { glow: 0.3 });
    ball(w, 0, 5.22, 0, 0.09, 6);
    s.glow(0, 5.22, 0, BEACON, 2.2, 2.5, 'strobe', 0);
  }
  s.glow(0, 0.98, 0, 0xffe0a0, 5.5, 0.75);
  for (let i = 0; i < 4; i++) w.emit(Math.cos(i * 1.57) * 1.9, 0.9, Math.sin(i * 1.57) * 1.9, 0xffd890, 9);
  s.lives.push({ kind: 'beam', x: f.x, y: y + 2.88, z: f.z, color: 0xffe6b0, length: 85 });
  // A neon band ties the tower to its own colour.
  w.surface(Mat.neon, swatch.neon, { glow: 0.45 }).cylinder(0, -0.62, 0, -0.52, 1.6, 1.6, n, 'none');
  w.frame(0, 0, 0);
};

export const skyport: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelTop(f.level);
  const v = grid.quads.subarray(f.cells[0]! * 4, f.cells[0]! * 4 + 4).find((q) => f.cells.every((c) => [0, 1, 2, 3].some((k) => grid.quads[c * 4 + k] === q)))!;
  const [x, z] = [grid.verts[v * 2]!, grid.verts[v * 2 + 1]!];
  const region = new Region(grid, f.cells);
  const room = Math.min(...f.cells.map((c) => region.clearance(c, x, z)));
  const r = Math.max(2.6, Math.min(3.9, room - 1.1));
  const lift = 0.7;
  const seg = 20;
  // Approach from where the roofs around are lowest.
  let into = 0;
  let low = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.28319;
    let h = 0;
    for (const d of [11, 17, 24]) {
      const c = grid.cellAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (c >= 0) h += Math.max(0, s.town.top(c));
    }
    if (h < low) [low, into] = [h, a];
  }
  w.frame(x, y, z, Math.cos(into), Math.sin(into));

  s.beat(0.05, x, y, z);
  w.stream('core').surface(Mat.darkMetal, 0x31373b);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.0472;
    w.cylinder(Math.cos(a) * r * 0.75, 0, Math.sin(a) * r * 0.75, lift - 0.12, 0.12, 0.16, 6, 'none');
  }
  s.beat(0.15, x, y + lift, z);
  w.surface(Mat.hazard, 0xf0b81e, { wear: 0.4 }).cylinder(0, lift - 0.16, 0, lift, r, r, seg, 'none');
  w.surface(Mat.darkMetal, 0x23282b).cylinder(0, lift - 0.3, 0, lift - 0.16, r * 0.9, r, seg, 'both');
  w.surface(Mat.asphalt, 0x3a4044, { wear: 0.4 }).cylinder(0, lift - 0.02, 0, lift, r, r, seg, 'top');
  // Painted ring, touchdown mark and an arrow into the wind.
  const paint = lift + 0.012;
  const arc = (r0: number, r1: number, a0: number, a1: number, parts: number) => {
    for (let i = 0; i < parts; i++) {
      const [a, b] = [a0 + ((a1 - a0) * i) / parts, a0 + ((a1 - a0) * (i + 1)) / parts];
      const p = (t: number, d: number) => [Math.cos(t) * d, paint, Math.sin(t) * d] as const;
      w.quad(p(a, r0), p(b, r0), p(b, r1), p(a, r1));
    }
  };
  w.surface(Mat.plastic, 0xf2eee0, { wear: 0.5 });
  for (let i = 0; i < 4; i++) arc(r * 0.74, r * 0.8, i * 1.5708 + 0.12, i * 1.5708 + 1.45, 5);
  const bar = (x0: number, z0: number, x1: number, z1: number) => w.quad([x0, paint, z1], [x1, paint, z1], [x1, paint, z0], [x0, paint, z0]);
  const u = r * 0.36;
  bar(-u, -u * 0.75, u, -u * 0.45);
  bar(-u, u * 0.45, u, u * 0.75);
  bar(-u * 0.15, -u * 0.45, u * 0.15, u * 0.45);
  w.surface(Mat.neon, 0x3ae8ff, { glow: 0.32 });
  arc(r * 0.9, r * 0.925, 0, 6.28319, seg);
  s.beat(0.3, x, y + lift, z);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.28319;
    const [px, pz] = [Math.cos(a) * r * 0.965, Math.sin(a) * r * 0.965];
    w.surface(Mat.neon, 0x4af0ff, { glow: 0.4 }).cylinder(px, lift, pz, lift + 0.07, 0.07, 0.05, 6, 'top');
    s.glow(px, lift + 0.12, pz, 0x4af0ff, 0.85, 1.2, 'chase', i / 12);
  }
  for (let i = 0; i < 4; i++) w.emit(Math.cos(i * 1.57 + 0.6) * r, lift + 0.4, Math.sin(i * 1.57 + 0.6) * r, 0x3ae8ff, 4);
  // Approach lights reach out over the edge on a boom.
  w.stream('detail').surface(Mat.darkMetal, 0x31373b);
  for (const q of [-0.35, 0.35]) rod(w, [r * 0.8, lift - 0.22, q], [r + 3.2, lift - 0.17, q], 0.045, 4);
  for (const [i, d] of [1.0, 2.1, 3.2].entries()) {
    s.beat(0.4 + i * 0.08, ...w.point(r + d, 0, 0));
    w.stream('detail').surface(Mat.darkMetal, 0x31373b).box(r + d - 0.05, lift - 0.12, -0.9, r + d + 0.05, lift - 0.02, 0.9, '');
    w.stream('core');
    for (const q of [-0.7, 0, 0.7]) {
      w.surface(Mat.neon, 0xfff0d0, { glow: 0.4 }).cylinder(r + d, lift - 0.02, q, lift + 0.05, 0.075, 0.05, 6, 'top');
      s.glow(r + d, lift + 0.08, q, 0xfff0d0, 0.7, 1.4, 'chase', 1 - i / 3);
    }
  }
  // Steps on the far side.
  w.stream('detail').surface(Mat.grate, 0x7a8488);
  for (let i = 0; i < 3; i++) w.box(-r - 0.85 + i * 0.28, 0, -0.55, -r - 0.57 + i * 0.28, (i + 1) * 0.2, 0.55, 'b');
  w.push().translate(0, lift, 0);
  s.spot('pad', 0, 0, 0, r, Math.PI / 2);
  w.pop();

  // The quiet corners: windsock, crates, a flyer at rest.
  const [cx, cz] = [x, z];
  const berths = f.cells
    .map((c) => {
      const far = [0, 1, 2, 3].find((k) => grid.quads[c * 4 + ((k + 2) & 3)] === v)!;
      const foot = region.inset(c, 1.25);
      const [px, pz] = [foot[far * 2]!, foot[far * 2 + 1]!];
      const a = Math.atan2(pz - cz, px - cx);
      return { c, px, pz, a, off: Math.cos(a - into), d: Math.hypot(px - cx, pz - cz) };
    })
    .filter((b) => b.d > r + 1.1 && b.off < 0.8)
    .sort((a, b) => b.d - a.d);
  for (const [i, b] of berths.slice(0, 3).entries()) {
    const back = Math.min(b.d, i ? b.d : r + 2.1);
    const [px, pz] = [cx + Math.cos(b.a) * back, cz + Math.sin(b.a) * back];
    s.beat(0.45 + i * 0.12, px, y, pz);
    // x runs across the way to the pad, z points at it.
    w.frame(px, y, pz, -Math.sin(b.a), Math.cos(b.a));
    if (i === 0 && b.d > r + 1.9) {
      w.push().rotate('y', Math.PI / 2);
      flyer(s, roomSwatch(s.town.get(b.c, f.level)));
      w.pop();
    } else if (i === 1) windsock(s);
    else crateStack(w, 0, 0, 0, (j) => s.rnd(b.c, j + 60));
  }
  w.frame(0, 0, 0);
};

function windsock(s: Stage): void {
  const { w } = s;
  w.stream('detail').surface(Mat.metal, 0xd8dcdc).cylinder(0, 0, 0, 3.1, 0.05, 0.04, 6, 'top');
  w.stream('foliage');
  for (let i = 0; i < 5; i++) {
    const [a, b] = [i / 5, (i + 1) / 5];
    const p = (t: number): [number, number] => [0.1 + t * 1.5, 2.9 - t * t * 0.55];
    const [ax, ay] = p(a);
    const [bx, by] = p(b);
    w.surface(Mat.fabric, i % 2 ? 0xf4f0e8 : 0xff5a1e, { wear: 0.3 });
    const [ra, rb] = [0.26 - a * 0.13, 0.26 - b * 0.13];
    for (let k = 0; k < 8; k++) {
      const [u, v] = [(k / 8) * 6.2832, ((k + 1) / 8) * 6.2832];
      w.quad([ax, ay + Math.cos(u) * ra, Math.sin(u) * ra], [ax, ay + Math.cos(v) * ra, Math.sin(v) * ra], [bx, by + Math.cos(v) * rb, Math.sin(v) * rb], [bx, by + Math.cos(u) * rb, Math.sin(u) * rb]);
    }
  }
  s.glow(0, 3.2, 0, 0xff5a1e, 0.8, 0.8);
}

/** Small four-pod flyer on its skids, nose towards +x, 3.4 m long. */
function flyer(s: Stage, swatch: { neon: number; wall: number }): void {
  const { w } = s;
  const hull = [
    [-1.7, 0.62, 0.34, 0.2], [-1.2, 0.66, 0.62, 0.36], [-0.3, 0.7, 0.78, 0.46], [0.6, 0.66, 0.72, 0.42], [1.3, 0.56, 0.5, 0.28], [1.7, 0.5, 0.2, 0.1],
  ] as const;
  w.stream('core').surface(Mat.panel, 0xe8e4da, { wear: 0.3 });
  loft(w, hull);
  w.surface(Mat.glass, 0x1a2a34).push().translate(0.35, 0.3, 0);
  loft(w, [[-0.85, 0.72, 0.4, 0.1], [-0.4, 0.8, 0.52, 0.34], [0.25, 0.76, 0.5, 0.34], [0.85, 0.52, 0.34, 0.1]]);
  w.pop();
  w.surface(Mat.darkMetal, 0x22272a);
  for (const x of [-1.05, 0.95])
    for (const z of [-1.05, 1.05]) {
      rod(w, [x * 0.8, 0.7, z * 0.4], [x, 0.78, z], 0.07, 5);
      w.cylinder(x, 0.66, z, 0.88, 0.42, 0.46, 12, 'none').cylinder(x, 0.74, z, 0.78, 0.4, 0.4, 12, 'both');
    }
  for (const z of [-0.55, 0.55]) {
    w.tube([[-0.95, 0.06, z], [0.95, 0.06, z], [1.15, 0.16, z]], 0.045, 5);
    for (const x of [-0.6, 0.6]) rod(w, [x, 0.06, z], [x * 0.9, 0.4, z * 0.7], 0.035, 4);
  }
  w.surface(Mat.neon, swatch.neon, { glow: 0.45 });
  for (const z of [-1, 1]) w.tube([[-1.35, 0.66, z * 0.57], [-0.3, 0.7, z * 0.79], [0.6, 0.66, z * 0.73], [1.3, 0.56, z * 0.51]], 0.022, 4);
  w.surface(Mat.neon, 0xff3020, { glow: 0.35 }).box(-1.74, 0.58, -0.24, -1.69, 0.68, 0.24, '');
  w.emit(-1.9, 0.6, 0, 0xff3020, 0.8).emit(0, 0.4, 1.1, swatch.neon, 1.2).emit(0, 0.4, -1.1, swatch.neon, 1.2);
}

/** Skin over oval sections given as x, centre y, half width, half height. */
function loft(w: MeshWriter, sections: readonly (readonly [number, number, number, number])[]): void {
  const seg = 10;
  const first = w.count;
  sections.forEach(([x, y, hz, hy], i) => {
    const [a, b] = [sections[Math.max(0, i - 1)]!, sections[Math.min(sections.length - 1, i + 1)]!];
    const slope = -(b[2] - a[2]) / (b[0] - a[0]);
    for (let k = 0; k <= seg; k++) {
      const t = (k / seg) * 6.28319;
      const [c, d] = [Math.cos(t), Math.sin(t)];
      const l = Math.hypot(1, slope);
      w.vertex(x, y + c * hy, d * hz, slope / l, c / l, d / l, x, (k / seg) * 3);
    }
  });
  for (let i = 0; i < sections.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = first + i * (seg + 1) + k;
      const b = a + seg + 1;
      w.tri(a, a + 1, b + 1);
      w.tri(a, b + 1, b);
    }
}

export const monolith: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const inside = new Set(f.cells);
  const top = levelTop(f.level);
  // The side with the most air in front of it, counted three cells out.
  let best: readonly [number, number] | null = null;
  let score = -Infinity;
  for (const c of f.cells)
    for (let k = 0; k < 4; k++) {
      if (inside.has(s.town.neighbor(c, k))) continue;
      const l = edgeOut(w, corners(grid, c), k, 0);
      let air = 0;
      for (const d of [2, 7, 13, 20]) {
        const [x, , z] = w.point(l / 2, 0, d);
        const n = grid.cellAt(x, z);
        air += (f.level - Math.max(0, n >= 0 ? s.town.top(n) : 0)) / Math.sqrt(d);
      }
      air += l * 0.3;
      if (air > score) [best, score] = [[c, k], air];
    }
  if (!best) return;
  const [c, k] = best;
  const l = edgeOut(w, corners(grid, c), k, 0);
  const n = s.town.neighbor(c, k);
  const foot = Math.max(levelTop(Math.max(0, n >= 0 ? s.town.top(n) : 0)) + 3.1, levelTop(1) + 0.4);
  const [x0, x1, y1] = [0.75, l - 0.75, top - 0.5];
  if (y1 - foot < 3 || x1 - x0 < 1.5) return;
  const z = 0.72;
  const swatch = roomSwatch(s.town.get(c, f.level));
  s.beat(0.1, ...w.point(l / 2, foot, z));
  w.stream('core').surface(Mat.darkMetal, 0x15191c);
  block(w, x0 - 0.16, foot - 0.16, z - 0.22, x1 + 0.16, y1 + 0.16, z, 0.05);
  for (let y = foot + 0.6; y < y1; y += FLOOR_H) for (const x of [x0 + 0.2, x1 - 0.2]) w.box(x - 0.06, y - 0.06, -0.35, x + 0.06, y + 0.06, z - 0.2, 'kf');
  // A tower of adverts, one above another.
  const wide = x1 - x0;
  const rows = Math.max(1, Math.round((y1 - foot) / (wide * 1.5)));
  const tall = (y1 - foot) / rows;
  for (let i = 0; i < rows; i++) {
    const y = foot + i * tall;
    w.surface(Mat.screen, i % 2 ? swatch.neon2 : swatch.neon, { glow: 0.42, seed: screenSeed(PROGRAMMES[(i + Math.floor(s.rnd(c, 71) * 6)) % 6]!, s.rnd(c, i + 72)) }).rect(x0, y + 0.06, x1, y + tall - 0.06, z + 0.02, [0, 0, 1, 1]);
    w.light('rect', l / 2, y + tall * 0.5, z + 0.1, { color: i % 2 ? swatch.neon2 : swatch.neon, power: 260, w: x1 - x0, h: tall - 0.12, shadow: 0.6 });
  }
  w.surface(Mat.neon, swatch.neon2, { glow: 0.5 });
  for (const x of [x0 - 0.13, x1 + 0.1]) w.box(x, foot - 0.13, z, x + 0.03, y1 + 0.13, z + 0.04, 'k');
  w.frame(0, 0, 0);
};

export const skybridge: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelBase(f.level);
  const inside = new Set(f.cells);
  const tie = 1.35;
  const ends: { p: [number, number, number] }[] = [];
  f.cells.forEach((c, i) => {
    const swatch = roomSwatch(s.town.get(c, f.level));
    const foot = corners(grid, c);
    s.beat(0.1 + (i % 12) * 0.06, grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    for (let k = 0; k < 4; k++) {
      const n = s.town.neighbor(c, k);
      const l = edgeOut(w, foot, k, y);
      if (inside.has(n)) continue;
      const held = s.town.has(n, f.level) && s.town.has(n, f.level - 1);
      if (held) {
        let below = f.level - 1;
        while (below >= 0 && !s.town.has(c, below)) below--;
        ends.push({ p: w.point(l / 2, -0.9, 0.3) });
        // Struts spring from the tower's wall, unless people pass beneath.
        if (y - (below < 0 ? 0 : levelTop(below)) < 6) continue;
        w.stream('core').surface(Mat.darkMetal, 0x353c41, { wear: 0.5 });
        for (const x of [0.9, l - 0.9]) {
          rod(w, [x, -3.0, 0.32], [x, -0.12, -2.7], 0.11, 6);
          rod(w, [x, -1.4, 0.32], [x, -0.7, -2.1], 0.06, 5);
          w.box(x - 0.2, -3.3, 0.2, x + 0.2, -2.7, 0.36, 'f');
        }
        rod(w, [0.9, -1.55, -1.3], [l - 0.9, -1.55, -1.3], 0.05, 5);
        continue;
      }
      if (s.town.has(n, f.level)) continue;
      // Underslung truss along every free side.
      const bays = Math.max(2, Math.round(l / 1.9));
      const z = -0.45;
      w.stream('core').surface(Mat.metal, 0x59646b, { wear: 0.5 });
      rod(w, [0, -tie, z], [l, -tie, z], 0.075, 6);
      for (let b = 0; b <= bays; b++) {
        const x = (l * b) / bays;
        rod(w, [x, -tie, z], [x, 0.02, z], 0.045, 4);
        if (b < bays) rod(w, [x, b & 1 ? -tie : 0, z], [x + l / bays, b & 1 ? 0 : -tie, z], 0.04, 4);
      }
      w.surface(Mat.neon, swatch.neon, { glow: 0.5 }).box(0.06, -tie - 0.13, z - 0.03, l - 0.06, -tie - 0.085, z + 0.03, '');
      w.light('tube', l / 2, -tie - 0.12, z, { color: swatch.neon, power: 800, w: l - 0.12, h: 0.06 });
      for (const t of [0.25, 0.75]) s.glow(l * t, -tie - 0.1, z + 0.1, swatch.neon, 1.5, 0.25);
    }
    w.frame(grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    w.stream('core').surface(Mat.neon, WARM, { glow: 0.4 }).cylinder(0, -0.34, 0, -0.26, 0.3, 0.36, 10, 'both');
    w.light('spot', 0, -0.36, 0, { color: WARM, power: 700, angle: 1.15, w: 0.7, shadow: 0.9 });
    s.glow(0, -0.4, 0, WARM, 1.7, 0.45);
  });
  // Lights swag from end to end beneath the span.
  w.frame(0, 0, 0);
  if (ends.length > 1) {
    let pair = [ends[0]!, ends[1]!] as const;
    let far = 0;
    for (const a of ends)
      for (const b of ends) {
        const d = Math.hypot(a.p[0] - b.p[0], a.p[2] - b.p[2]);
        if (d > far) [far, pair] = [d, [a, b]];
      }
    const [a, b] = [pair[0].p, pair[1].p];
    const clear = [0.15, 0.3, 0.5, 0.7, 0.85].every((t) => !s.town.has(grid.cellAt(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t), f.level - 1));
    if (clear && far > 3) {
      s.beat(0.7, (a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2);
      stringLights(s, a, b, Math.min(2.6, 0.6 + far * 0.09), [WARM, 0xffd9a0, WARM, 0xff8a5a], 0.95, 0.11);
    }
  }
};
