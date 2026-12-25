import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { centreFrame, edgeOut, parapet, shack, shrunk, ventPipe } from '../common';
import { bed } from './facade';
import { glazing } from './glass';
import { concrete, drumTint, GROW, type Look, lookFor, PLAIN, rust } from './look';
import { fern, hedgeRow, overgrow, tree, vineCurtain } from './plants';

type Use = 'glass' | 'grove' | 'beds' | 'plant';
const PARAPET = 0.85;

/** What a roof is for, by neighbourhood. */
function roofUse(c: RoomCtx): Use {
  const t = hash(Math.round(c.cx / 12), Math.round(c.cz / 12), c.level, 47);
  return t < 0.3 ? 'glass' : t < 0.62 ? 'grove' : t < 0.86 ? 'beds' : 'plant';
}

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const use = roofUse(c);
  w.stream('core').surface(use === 'plant' ? Mat.bitumen : Mat.mossConcrete, use === 'plant' ? 0x54534b : 0x62665a, { wear: 1 }).slab(c.foot, c.y);
  parapet(w, c, c.y, { height: PARAPET, thick: 0.18, mat: k.frame, color: k.frameColor, cap: 0x7c7b70 });
  for (let e = 0; e < 4; e++) overhang(w, c, k, e);
  if (c.reserved || c.headroom < 4.5) return;
  let margin = 0.4;
  if (use !== 'glass')
    for (let e = 0; e < 4; e++) {
      if (c.edges[e] !== 'open' || c.frnd(e, 36) > 0.35 + 0.6 * k.grown) continue;
      hedge(w, c, k, e);
      margin = 0.95;
    }
  const { hx, hz } = centreFrame(w, shrunk(c.foot, margin), c.y, 0);
  const [m, n, turn] = hx >= hz ? [hx, hz, 0] : [hz, hx, Math.PI / 2];
  w.rotate('y', turn);
  for (let i = 0; i < 3; i++) {
    const s = c.rnd(30 + i);
    w.groundDecal(i ? 'moss' : 'puddle', -m + s * m, -n + s * n * 0.6, -m + s * m + 1.4 + s, -n + s * n * 0.6 + 1.2 + s, 0.01, { seed: s });
  }
  if (use !== 'plant') overgrow(w, -m, -n, m, n, 0, c.rnd(34));
  if (use === 'glass' && n > 1.35) glasshouse(w, c, k, m, n);
  else if (use === 'grove') grove(w, c, k, m, n);
  else if (use === 'plant') plant(w, c, k, m, n);
  else beds(w, c, k, m, n);
}

/** Trough of soil behind the parapet with shrubs grown taller than it. */
function hedge(w: MeshWriter, c: RoofCtx, k: Look, e: number): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const [x0, x1] = [0.55, l - 0.55];
  if (x1 - x0 < 1.2) return;
  const [z0, z1] = [-0.78, -0.18];
  const s = c.frnd(e, 37);
  w.stream('detail').surface(s < 0.5 ? Mat.planks : Mat.rust, s < 0.5 ? 0x746a5b : 0x74594a, { wear: 0.95 }).box(x0, 0, z0, x1, 0.5, z1, 'btf');
  w.surface(Mat.soil, 0x43372b).quad([x0, 0.44, z1], [x1, 0.44, z1], [x1, 0.44, z0], [x0, 0.44, z0]);
  hedgeRow(w, x0, x1, 0.42, -0.36, s, 1.35);
  hedgeRow(w, x0, x1, 0.42, -0.62, s + 0.37, 1.2);
  const n = Math.max(1, Math.round((x1 - x0) / 1.7));
  for (let i = 0; i < n; i++) {
    const t = c.rnd(100 + e * 10 + i);
    if (t > 0.45 + 0.5 * k.grown) continue;
    const name = (['shrub', 'pachira_tall', 'shrub_tall', 'shrub', 'fern_large', 'anthurium'] as const)[Math.floor(t * 23) % 6]!;
    w.prop(name, x0 + ((x1 - x0) * (i + 0.5)) / n, 0.42, -0.48, { yaw: t * 40, seed: t, scale: 0.75 + 0.3 * ((t * 7) % 1) });
  }
}

/** What spills over the parapet, and the hoppers that drain the roof through it. */
function overhang(w: MeshWriter, c: RoofCtx, k: Look, e: number): void {
  if (c.edges[e] !== 'open') return;
  const l = edgeOut(w, c.foot, e, c.y);
  const s = c.frnd(e, 31);
  if (s < 0.35 + 0.6 * k.grown) {
    const wide = l * (0.35 + 0.6 * c.frnd(e, 32));
    const x = (l - wide) * c.frnd(e, 33);
    vineCurtain(w, x, PARAPET + 0.08, 0.1, wide, 1.3 + 2 * k.grown, s);
    hedgeRow(w, x, x + wide, PARAPET - 0.12, -0.32, s, 1.1);
  }
  concrete(w.stream('core'), k);
  for (let i = 0; i < 2; i++) {
    const t = c.frnd(e, 34 + i);
    w.decal(t < 0.6 ? 'leak' : 'moss', (l - 0.8) * ((i + t) / 2), 0, (l - 0.8) * ((i + t) / 2) + 0.8, PARAPET, 0.002, { seed: t });
  }
}

/** Gabled greenhouse with a lantern along its ridge. Ridge along x. */
function glasshouse(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const [a, b] = [hx - 0.25, hz - 0.3];
  const [base, eave] = [0.42, 1.95];
  const pitch = 0.72;
  const up = Math.hypot(b, b * pitch);
  const lean = Math.atan2(b, b * pitch);
  const s = c.crnd(35);
  const lamp = s < 0.34 ? (s < 0.24 ? GROW : PLAIN) : null;
  const r = (n: number) => (i: number) => c.rnd(200 + n * 60 + (i % 60));
  concrete(w.stream('core'), k).box(-a, 0, -b, a, base, b, 'bt');
  for (const side of [0, 1]) {
    w.push().rotate('y', side * Math.PI);
    w.push().translate(0, 0, b);
    glazing(w, -a, base, a, eave, { lamp, rnd: r(side), broken: 0.13 });
    w.pop();
    // Slope, up to the lantern.
    w.push().translate(0, eave, b).rotate('x', -lean);
    glazing(w, -a, 0, a, up - 0.42, { lamp, rnd: r(2 + side), broken: 0.16, shine: false });
    w.pop();
    // Gable end.
    w.push().translate(a, 0, 0).rotate('y', Math.PI / 2);
    glazing(w, -b, base, b, eave, { lamp, rnd: r(4 + side), broken: 0.1, shine: false });
    gable(w, b, eave, pitch);
    w.pop().pop();
  }
  const top = eave + b * pitch;
  // Lantern: louvred sides under a cap of sheet zinc.
  w.stream('core').surface(Mat.grate, 0x4a4238, { wear: 0.9 });
  w.box(-a, top - 0.3, -0.33, a, top + 0.02, 0.33, 'tb');
  w.surface(Mat.galvanised, 0x8a877c, { wear: 1 });
  for (const q of [-1, 1]) {
    const [p, o] = [[-q * (a + 0.08), top + 0.2, 0], [q * (a + 0.08), top + 0.2, 0]] as const;
    w.quad([-q * (a + 0.08), top, q * 0.46], [q * (a + 0.08), top, q * 0.46], o, p);
  }
  rust(w.stream('detail')).box(-a - 0.04, eave - 0.05, -b - 0.05, a + 0.04, eave + 0.04, b + 0.05, 'tb');
  if (lamp !== null) w.light('point', 0, eave + 0.6, 0, { color: lamp, power: 160, w: 1.2 });
  if (c.rnd(37) < 0.6) w.prop('barrel_plastic', a + 0.02, 0, b + 0.05, { yaw: s * 9, seed: s, tint: drumTint(s) });
  w.anchor('steam', 0, top + 0.3, 0, 0.8, 0xdfe6ea);
}

/** Glass triangle over a gable wall. */
function gable(w: MeshWriter, b: number, y: number, pitch: number): void {
  w.stream('core').surface(Mat.glasshouse, 0x3c443c, { wear: 1 });
  const i = w.vertex(-b, y, 0, 0, 0, 1, 0, 0);
  w.vertex(b, y, 0, 0, 0, 1, b * 2, 0);
  w.vertex(0, y + b * pitch, 0, 0, 0, 1, b, b * pitch);
  w.tri(i, i + 1, i + 2);
  rust(w.stream('detail'));
  for (const s of [-1, 1]) w.push().translate(s * b, y, 0).rotate('z', s > 0 ? Math.PI - Math.atan(pitch) : Math.atan(pitch)).box(0, -0.03, -0.02, Math.hypot(b, b * pitch), 0.03, 0.07, 'k').pop();
  for (const x of [-b / 2, 0, b / 2]) w.box(x - 0.012, y, 0, x + 0.012, y + (b - Math.abs(x)) * pitch, 0.04, 'ktb');
}

/** Trees that came up through a light well, and the beds built round them. */
function grove(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const s = c.rnd(40);
  const x = -hx * 0.3 + hx * 0.4 * s;
  concrete(w.stream('core'), k);
  const [a, b] = [Math.min(1.1, hx * 0.6), Math.min(0.95, hz * 0.6)];
  w.box(x - a, 0, -b, x + a, 0.5, -b + 0.14, 'b').box(x - a, 0, b - 0.14, x + a, 0.5, b, 'b').box(x - a, 0, -b + 0.14, x - a + 0.14, 0.5, b - 0.14, 'bkf').box(x + a - 0.14, 0, -b + 0.14, x + a, 0.5, b - 0.14, 'bkf');
  w.surface(Mat.moss, 0x66704a).quad([x - a, 0.4, b], [x + a, 0.4, b], [x + a, 0.4, -b], [x - a, 0.4, -b]);
  tree(w, x, 0.38, 0, Math.min(3.2 + 2.2 * s, c.headroom - 0.8), s);
  hedgeRow(w, x - a + 0.2, x + a - 0.2, 0.4, b - 0.3, s, 1.1);
  hedgeRow(w, x - a + 0.2, x + a - 0.2, 0.4, -b + 0.35, s + 0.3, 1.2);
  if (hx > 2.2) bed(w, x > -0.1 * hx ? -hx + 0.1 : hx - 1.5, 0, -hz + 0.2, 1.4, 0.6, 0.45, s, k.grown);
  w.prop('bench_street', x + a * 0.2, 0, hz - 0.2, { seed: s, wear: 1, scale: 0.8 });
  if (s > 0.5) w.prop('barrel_rusty', hx - 0.35, 0, hz - 0.35, { seed: s, yaw: s * 7 });
}

/** Rows of raised beds, hoops with torn netting over one of them. */
function beds(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const n = Math.max(1, Math.floor((hz * 2 - 0.3) / 1.35));
  const step = (hz * 2) / n;
  for (let i = 0; i < n; i++) {
    const s = c.rnd(50 + i);
    if (s > 0.88) continue;
    const z = -hz + step * i + 0.2;
    const long = hx * 2 - 0.5 - s * 0.9;
    bed(w, -hx + 0.2 + s * 0.3, 0, z, long, 0.72, 0.34 + 0.12 * s, s, k.grown);
    if (s < 0.4 && c.headroom > 3) hoops(w, -hx + 0.2 + s * 0.3, z, long, 0.72, 0.4);
    w.stream('detail').surface(Mat.plastic, 0x3b4346, { wear: 0.8 }).tube([[-hx + 0.1, 0.03, z - 0.08], [hx - 0.2, 0.03, z - 0.08]], 0.014, 4);
  }
  const s = c.rnd(56);
  w.prop(s < 0.5 ? 'barrel_plastic' : 'barrel_steel', hx - 0.3, 0, hz - 0.3, { seed: s, yaw: s * 6, tint: drumTint(s), wear: 0.9 }).prop('bucket', hx - 0.8, 0, hz - 0.3, { yaw: s * 5 });
}

function hoops(w: MeshWriter, x: number, z: number, long: number, deep: number, y: number): void {
  const n = Math.max(2, Math.round(long / 0.8));
  const arc = (i: number) => {
    const a = (i / 6) * Math.PI;
    return [y + Math.sin(a) * 0.62, z + deep / 2 - Math.cos(a) * (deep / 2)] as const;
  };
  w.stream('detail').surface(Mat.galvanised, 0x8f8c82, { wear: 0.9 });
  for (let k = 0; k <= n; k++) w.tube(Array.from({ length: 7 }, (_, i) => [x + (long * k) / n, ...arc(i)] as const), 0.011, 4);
  // Shade cloth pulled over part of them.
  w.stream('core').surface(Mat.tarp, 0x5d6a5c, { wear: 1 });
  const x1 = x + (long * Math.ceil(n * 0.55)) / n;
  for (let i = 1; i < 6; i++) {
    const [[y0, z0], [y1, z1]] = [arc(i - 1), arc(i)];
    w.quad([x1, y0 + 0.01, z0], [x, y0 + 0.01, z0], [x, y1 + 0.01, z1], [x1, y1 + 0.01, z1]).quad([x, y0, z0], [x1, y0, z0], [x1, y1, z1], [x, y1, z1]);
  }
}

/** Tanks, pumps and a shed: the works behind the gardens. */
function plant(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const s = c.rnd(60);
  if (s < 0.5 && hx > 1.6 && hz > 1.4) shack(w, -hx + 1.15, -0.1, 1.9, 1.6, 2, k.paint, (i) => c.rnd(61 + i));
  else {
    concrete(w.stream('core'), k).box(-hx + 0.1, 0, -hz + 0.1, -hx + 2, 0.35, -hz + 2, 'b');
    w.prop(s < 0.75 ? 'water_tank_wood' : 'water_tank', -hx + 1.05, 0.35, -hz + 1.05, { seed: s, wear: 1 });
  }
  for (let i = 0; i < 3; i++) {
    const t = c.rnd(90 + i);
    w.prop(t < 0.5 ? 'barrel_plastic' : 'barrel_rusty', hx - 0.35 - (i % 2) * 0.62, 0, -hz + 0.4 + i * 0.6, { seed: t, yaw: t * 8, tint: drumTint(t), wear: 0.9 });
  }
  w.stream('detail').surface(Mat.plastic, 0x55656a, { wear: 0.9 }).tube([[-hx + 1.9, 0.12, -hz + 1], [hx - 0.4, 0.12, -hz + 1], [hx - 0.4, 0.12, hz - 0.1]], 0.03, 6);
  ventPipe(w, 0.4, hz - 0.5, 0.8, 0.11, s < 0.3, 0x7f7c72);
  fern(w, hx - 0.4, 0, hz - 0.5, s, 1.2);
  hedgeRow(w, -hx + 0.3, hx - 0.8, 0, hz - 0.15, s, 0.9);
}
