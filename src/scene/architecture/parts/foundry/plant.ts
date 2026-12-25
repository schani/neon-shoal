import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { spanOf } from '../common/variety';
import { arc, type End, type Pt, rail, skin, sweep } from '../spire/outline';
import type { Bay, Make, Part } from './halls';
import { dark, grating, lit, type Look, MERCURY, pipe, sheet, SODIUM, steel, zinc } from './look';
import { flange, wheel } from './services';
import { brace, column, girder, guard, ladder } from './steelwork';
import { openStorey, type Stage } from './works';

/** Depth of an open floor up to its inner wall. */
const DEEP = 1.35;

/** Sweep of what is only seen from the outside. */
const FRONT = [Math.PI * 1.1, -Math.PI * 0.1] as const;

/** Band round a vessel about the y axis. */
const hoop = (w: MeshWriter, r: number, y: number, high: number, out: number, seg: number): void => arc(w, ...FRONT, [[y, r], [y, r + out], [y + high, r + out], [y + high, r]], seg);

/** What stands about, in the order it turns up from floor to floor. */
const KIT = ['barrels', 'cabinet', 'hose', 'crates', 'ladder', 'bottles', 'chest'] as const;

/** Stretch of an open floor between its columns, along its inner wall. */
function bed({ p }: Bay): readonly [number, number] {
  const line = rail(p, -DEEP);
  return [line[0]!.x + 0.25, line[line.length - 1]!.x - 0.25];
}

export const spacious = (f: Bay): boolean => {
  const [x0, x1] = bed(f);
  return x1 - x0 >= 0.6;
};

const COUNT: Record<Stage, readonly [most: number, each: number]> = { pumps: [3, 1.3], drum: [1, 1.6], vessels: [3, 1.2], mill: [1, 2], hopper: [2, 1.6], belt: [1, 2], switchgear: [1, 1.5] };

/**
 * Open floor. Goods come down from the floor above through one line, pass this floor's machines, and leave through another.
 * In a still the same tall vessels stand through all floors of a zone.
 */
export const floor: Make = {
  plan(f) {
    const { s, shop, own, c, h } = f;
    const [x0, x1] = bed(f);
    const wide = x1 - x0;
    const out: Part[] = [];
    if (shop.works === 'still') {
      const span = spanOf(shop.b, c.level, 41, 0.95, 2, 6);
      const n = span ? Math.max(1, Math.min(3, Math.round(wide / (1.5 + shop.b.rnd(350 + span.index))))) : 0;
      const r = Math.min(0.5, (wide / Math.max(1, n)) * 0.36) * (1 - 0.35 * (span ? shop.b.rnd(360 + span.index) : 0));
      for (let i = 0; i < n; i++) {
        const m = x0 + (wide * (i + 0.5)) / n;
        const [foot, top] = [c.level === span!.from, c.level === span!.to];
        out.push({ what: top ? 'column head' : foot ? 'column foot' : 'column', i, x0: m - r, x1: m + r, y0: foot ? 0.5 : 0, y1: top ? h - 1.2 : h });
      }
      if (!span) out.push({ what: 'drum', i: 0, x0: (x0 + x1) / 2 - Math.min(1.5, wide / 2), x1: (x0 + x1) / 2 + Math.min(1.5, wide / 2), y0: 0.5, y1: 1.5 });
    } else {
      const [most, each] = COUNT[s.stage];
      const n = Math.max(1, Math.min(most, Math.floor(wide / each)));
      const size = Math.min(wide / n, each * (1.1 + 0.5 * own(64)));
      const spare = wide - size * n;
      const a = x0 + spare * own(65);
      if (wide > 1.1) for (let i = 0; i < n; i++) out.push({ what: s.stage, i, x0: a + size * i, x1: a + size * (i + 1), y0: 0, y1: 2.6 });
    }
    // Sheeting hung before a few floors against the wind, or a cross of angle irons.
    const e = c.wall.edge;
    const veil = spanOf(shop.b, c.level, 9000 + c.cell * 4 + e, 0.42, 1, 3);
    if (veil) {
      const r = (i: number) => c.frnd(e, 900 + veil.index * 5 + i);
      const span = (f.p.w - 0.2) * Math.min(1, 0.35 + 0.95 * r(0));
      const a = r(1) < 0.5 ? 0.1 : f.p.w - 0.1 - span;
      // Each floor cut out of it what it needed.
      out.push({ what: 'veil', i: 10, x0: a, x1: a + span, y0: [0.05, 1.15, 0.6, 1.75][(Math.floor(r(2) * 4) + c.level) % 4]!, y1: h - 0.04 });
    } else if (own(63) < 0.3 && f.p.w > 2.4) out.push({ what: 'cross', i: 10, x0: 0.15, x1: f.p.w - 0.15, y0: 0.05, y1: h - 0.32 });
    const kit = KIT[(Math.floor(f.col(66) * 7) + c.level * 3) % 7]!;
    const at = f.own(67) < 0.5 ? x0 + 0.2 : x1 - 0.2;
    out.push({ what: kit, i: 9, x0: at - 0.3, x1: at + 0.3, y0: 0, y1: 1.2 });
    return out;
  },
  draw(w, f, parts) {
    const { c, p, k, h, own, shop } = f;
    const line = rail(p, 0);
    const [tipL, tipR] = [line[0]!, line[line.length - 1]!];
    const back = rail(p, -DEEP);
    const [inL, inR] = [back[0]!, back[back.length - 1]!];
    const top = h - 0.3;
    if (f.s.v[0]! < 0.5) sheet(w, { ...k, skin: Mat.corrugated }, 0.95);
    else w.surface(k.patch, k.patchColor, { wear: 0.95 });
    skin(w, p, 0, top, -DEEP);
    // Ends against a closed neighbour show from both sides.
    const end = (a: Pt, b: Pt) => w.quad([a.x, 0, a.z], [b.x, 0, b.z], [b.x, top, b.z], [a.x, top, a.z]).quad([b.x, 0, b.z], [a.x, 0, a.z], [a.x, top, a.z], [b.x, top, b.z]);
    if (!opens(c, p.left)) end(tipL, inL);
    if (!opens(c, p.right)) end(inR, tipR);
    grating(w);
    sweep(w, p, [[0.02, 0], [0.02, -DEEP]]);
    zinc(w);
    sweep(w, p, [[top, -DEEP], [top, 0]]);
    steel(w, k);
    girder(w, p, h - 0.32, h, 0.16, { left: f.left, right: f.right });
    for (const right of [false, true]) {
      const e = right ? p.right : p.left;
      if (e.kind === 'concave' || (!right && opens(c, e))) continue;
      const q = rail(p, -0.17).at(right ? -1 : 0)!;
      column(w, q.x, q.z, 0, h - 0.3);
    }
    const n = Math.max(1, Math.round(p.w / (1.6 + shop.b.rnd(342))));
    for (let i = 0; i < n; i++) {
      const x = inL.x + ((inR.x - inL.x) * (i + 0.5)) / n;
      w.box(x - 0.05, top - 0.16, -DEEP, x + 0.05, top, 0, 'ktf');
    }
    w.stream('detail');
    guard(w, p, 0.02, -0.06, {});
    w.stream('core');
    flow(w, f, parts);
    for (const o of parts) {
      if (o.i < 9) machine(w, f, o);
      else if (o.i === 9) kit(w, f, o);
      else before(w, f, o);
    }
    if (own(61) > 0.42) return;
    const x = p.w * (0.3 + 0.4 * own(62));
    const color = shop.b.rnd(343) < 0.3 ? MERCURY : SODIUM;
    dark(w).box(x - 0.34, top - 0.14, -0.42, x + 0.34, top - 0.04, -0.24);
    lit(w, color, 0.72).box(x - 0.3, top - 0.18, -0.38, x + 0.3, top - 0.14, -0.28, 'kt');
    w.light('spot', x, top - 0.22, -0.3, { color, power: 420, angle: 1.25, w: 0.5, shadow: 0.7, dir: [0, -1, -0.35] });
    w.anchor('lamp', x, top - 0.2, -0.3, 1, color);
  },
};

/** What hangs in front of a floor. */
function before(w: MeshWriter, f: Bay, { what, x0, x1, y0, y1 }: Part): void {
  const { k, p, own } = f;
  if (what === 'cross') {
    steel(w, k);
    brace(w, [x0, y0], [x1, y1], -0.02);
    brace(w, [x0, y1], [x1, y0], -0.035);
    return;
  }
  const n = Math.max(1, Math.round((x1 - x0) / 1.1));
  const gone = n > 2 ? Math.floor(own(92) * n * 1.4) : n;
  for (let i = 0; i < n; i++) {
    if (i === gone) continue;
    const t = own(94 + i);
    if (t < 0.4) w.surface(k.patch, k.patchColor, { wear: 0.9, seed: t });
    else sheet(w, k);
    // Lapped, none hung quite level.
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    w.box(a, y0 + 0.09 * own(98 + i), 0.17 + 0.012 * (i % 2), Math.min(b + 0.06, p.w - 0.06), y1, 0.185 + 0.012 * (i % 2), '');
  }
  w.decal('rust', x0, y0 + 0.1, x1, y1, 0.2, { seed: own(93), opacity: 0.6 });
}

const opens = (c: WallCtx, e: End): boolean => openStorey(c.town, e.cell, c.level);

/** Where the line between two floors passes through the ceiling of the lower one. */
const lineAt = (f: Bay, level: number): number => {
  const [x0, x1] = bed(f);
  return x0 + (x1 - x0) * (0.2 + 0.6 * f.c.frnd(f.c.wall.edge, 350 + level));
};

/** The line that feeds this floor from above, the header it runs into, and the one that leaves through the floor. */
function flow(w: MeshWriter, f: Bay, parts: readonly Part[]): void {
  const { c, h, own, p } = f;
  const [x0, x1] = bed(f);
  if (x1 - x0 < 0.8 || !parts.length) return;
  const top = h - 0.3;
  const [y, z, r] = [top - 0.36, -DEEP + 0.25, 0.085];
  pipe(w, f.shop.b.rnd(344)).tube([[x0 - 0.2, y, z], [x1 + 0.2, y, z]], r, 7);
  pipe(w, own(66)).tube([[x0 - 0.2, y - 0.24, z], [x1 + 0.2, y - 0.24, z]], 0.055, 6);
  const at = (level: number) => openStorey(c.town, c.cell, level);
  pipe(w, f.shop.b.rnd(344));
  if (at(c.level + 1)) w.cylinder(lineAt(f, c.level), y, z, h, r, r, 7, 'none');
  if (at(c.level - 1)) w.cylinder(lineAt(f, c.level - 1), 0, z, y, r, r, 7, 'none');
  w.stream('detail');
  flange(w, Math.min(p.w - 0.4, lineAt(f, c.level) + 0.3), y, z, r);
  w.stream('core');
}

function machine(w: MeshWriter, f: Bay, o: Part): void {
  const { k, h, own } = f;
  const { what, i, x0, x1 } = o;
  const [m, top, wide] = [(x0 + x1) / 2, h - 0.3, x1 - x0];
  const z = -DEEP / 2 - 0.1;
  if (what.startsWith('column')) {
    still(w, f, o, z);
    return;
  }
  if (what === 'vessels') vessel(w, k, m, z, Math.min(0.46, wide * 0.4) * (0.75 + 0.25 * own(67 + i)), 0.4 + 0.3 * own(68), top - 0.6 - 0.5 * own(70 + i), own(73 + i), top);
  else if (what === 'belt') conveyor(w, k, x0, x1, own(74));
  else if (what === 'drum') {
    const half = Math.min(1.7, wide / 2 - 0.05);
    drum(w, k, m, 1.02, z, 0.34 + 0.16 * own(75), half, own(74));
    pipe(w, own(76)).tube([[m - half * 0.4, 1.4, -0.75], [m - half * 0.4, 2.1, -0.75], [m - half * 0.4, 2.2, -0.85], [m - half * 0.4, 2.2, -DEEP]], 0.06, 7);
  } else if (what === 'pumps') pump(w, k, m, -0.72, own(76 + i));
  else if (what === 'hopper') hopper(w, k, m, z, Math.min(0.5, wide * 0.42), top, own(77 + i));
  else if (what === 'mill') crusher(w, k, m, z, Math.min(1, wide / 2 - 0.1), top, own(78));
  else switchgear(w, f, m, Math.max(2, Math.min(5, Math.floor(wide / 0.72))));
}

/** One storey of a tall vessel: skirt, plates, a ring of steel now and then, the domed head with its vapour line. */
function still(w: MeshWriter, f: Bay, { what, i, x0, x1, y0, y1 }: Part, z: number): void {
  const { k, c, h, shop } = f;
  const [m, r] = [(x0 + x1) / 2, (x1 - x0) / 2];
  const seed = shop.b.rnd(351 + i);
  const turn = c.level + i;
  if (what === 'column foot') steel(w, k).cylinder(m, 0.02, z, y0, r * 0.92, r * 0.92, 12, 'none');
  w.push().translate(m, 0, z);
  pipe(w, seed);
  arc(w, ...FRONT, what === 'column head' ? [[0, r], [y1 - r * 0.5, r], [y1 - r * 0.15, r * 0.72], [y1, 0]] : [[y0, r], [y1, r]], 12);
  if (turn % 3 === 0) hoop(steel(w, k), r, 1.1, 0.06, 0.32, 12);
  zinc(w);
  for (const t of [0.3, 0.75]) if ((turn + Math.round(t * 4)) % 2) hoop(w, r, h * t, 0.07, 0.03, 10);
  w.pop();
  if (what === 'column head') pipe(w, seed + 0.2).tube([[m, y1 - 0.05, z], [m, h - 0.62, z], [m + 0.12, h - 0.5, z], [m + r + 0.4, h - 0.5, z], [m + r + 0.52, h - 0.62, z], [m + r + 0.52, 0, z]], 0.08, 7);
  else if (turn % 4 === 1) {
    w.push().translate(m, 1.55, z + r - 0.03).rotate('x', Math.PI / 2);
    steel(w, k).cylinder(0, 0, 0, 0.14, 0.24, 0.24, 12, 'none').cylinder(0, 0.14, 0, 0.19, 0.3, 0.3, 12, 'top');
    w.pop();
  }
}

/** Funnel under the ceiling, its gate over the next floor's chute. */
function hopper(w: MeshWriter, k: Look, x: number, z: number, r: number, top: number, seed: number): void {
  const [y0, y1] = [0.85 + 0.3 * seed, top - 0.35];
  w.surface(Mat.chippedPaint, 0x8a8272, { wear: 0.95, seed });
  const t = 0.16;
  // Four sloping sides, then a square skirt.
  const at = (q: number, y: number) => [[x - q, y, z + q], [x + q, y, z + q], [x + q, y, z - q], [x - q, y, z - q]] as const;
  const mid = y0 + (y1 - y0) * 0.55;
  const [a, b, d] = [at(t, y0), at(r, mid), at(r, y1)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    w.quad(a[i]!, a[j]!, b[j]!, b[i]!).quad(b[i]!, b[j]!, d[j]!, d[i]!);
  }
  steel(w, k).box(x - t - 0.05, y0 - 0.1, z - t - 0.05, x + t + 0.05, y0, z + t + 0.05, '').box(x - r - 0.04, mid - 0.04, z + r, x + r + 0.04, mid + 0.04, z + r + 0.04, '');
  for (const s of [-1, 1]) w.box(x + s * r - 0.04, 0.02, z + r - 0.04, x + s * r + 0.04, mid, z + r + 0.04, 'b');
  zinc(w, 0.9).cylinder(x, 0.02, z, y0 - 0.1, 0.13, 0.13, 9, 'none');
}

/** Crusher: a heavy drum in a cast housing, its flywheel and motor beside it. */
function crusher(w: MeshWriter, k: Look, x: number, z: number, half: number, top: number, seed: number): void {
  w.surface(Mat.concrete, 0x74726c, { wear: 0.8 }).box(x - half, 0.02, z - 0.5, x + half, 0.3, z + 0.5, 'b');
  w.surface(Mat.chippedPaint, [0x5d6e64, 0x6a5a4a, 0x59636c][Math.floor(seed * 3)]!, { wear: 0.9 });
  const r = 0.55;
  w.push().translate(x - half * 0.3, 0.95, z - 0.36).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.72, r, r, 18, 'both').pop();
  w.box(x - half * 0.3 - r, 0.3, z - 0.3, x - half * 0.3 + r, 0.75, z + 0.3, 'b');
  w.box(x - half * 0.3 - 0.26, 1.35, z - 0.22, x - half * 0.3 + 0.26, 1.85, z + 0.22, 'b');
  zinc(w, 0.9).cylinder(x - half * 0.3, 1.85, z, top, 0.18, 0.18, 10, 'none');
  dark(w).push().translate(x - half * 0.3, 0.95, z + 0.38).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.1, 0.42, 0.42, 16, 'both').pop();
  steel(w, k).push().translate(x + half * 0.62, 0.55, z).rotate('z', Math.PI / 2).cylinder(0, -0.3, 0, 0.3, 0.2, 0.2, 12, 'both').pop();
}

function switchgear(w: MeshWriter, f: Bay, m: number, n: number): void {
  const { own } = f;
  const a = m - n * 0.35;
  w.surface(Mat.chippedPaint, 0x6f7872, { wear: 0.5 }).box(a, 0.02, -DEEP, a + n * 0.7, 2, -DEEP + 0.5);
  w.stream('detail');
  dark(w);
  for (let i = 1; i < n; i++) w.rect(a + i * 0.7 - 0.006, 0.1, a + i * 0.7 + 0.006, 1.95, -DEEP + 0.502);
  for (let i = 0; i < n; i++) w.box(a + i * 0.7 + 0.56, 0.95, -DEEP + 0.5, a + i * 0.7 + 0.6, 1.15, -DEEP + 0.54);
  for (let i = 0; i < n; i++) lit(w, own(80 + i) < 0.6 ? 0x46ff7a : 0xff3a24, own(85 + i) < 0.7 ? 0.45 : 0).box(a + i * 0.7 + 0.12, 1.7, -DEEP + 0.5, a + i * 0.7 + 0.15, 1.73, -DEEP + 0.515);
  w.stream('core');
}

/** Whatever is left standing by the rail. */
function kit(w: MeshWriter, f: Bay, { what, x0, x1 }: Part): void {
  const { own } = f;
  const [m, z, seed] = [(x0 + x1) / 2, -0.42, own(69)];
  const turn = own(71) * 6.28;
  w.stream('detail');
  if (what === 'barrels') w.prop(seed < 0.5 ? 'barrel_steel' : 'barrel_rusty', m, 0.02, z, { seed, wear: 0.8, yaw: turn });
  else if (what === 'cabinet') w.prop('electric_cabinet', m, 0.02, z, { seed, wear: 0.7 });
  else if (what === 'crates') w.prop('crate_metal', m, 0.02, z, { seed, wear: 0.8, yaw: 0.3 * seed });
  else if (what === 'bottles') w.prop('gas_bottle', m, 0.02, z, { seed, wear: 0.7, yaw: turn });
  else if (what === 'chest') w.prop('tool_chest', m, 0.02, z, { seed, wear: 0.7, yaw: 0.2 });
  else if (what === 'hose') w.prop('hose_coil', m, 0.9, z + 0.28, { seed, wear: 0.7 });
  w.stream('core');
  if (what !== 'ladder') return;
  w.push().translate(0, 0, -DEEP);
  ladder(w, m, 0.02, f.h - 0.3, 0.2, false);
  w.pop();
  dark(w).box(m - 0.35, f.h - 0.33, -DEEP, m + 0.35, f.h - 0.3, -DEEP + 0.7, 't');
}

/** Loaded belt on idlers, waist-high along the bay; its head drum tips into a chute through the floor. */
function conveyor(w: MeshWriter, k: Look, x0: number, x1: number, seed: number): void {
  const [z, half, y] = [-DEEP / 2 - 0.02, 0.34, 0.86];
  const n = Math.max(2, Math.round((x1 - x0) / 1.1));
  const X = (i: number) => x0 + 0.1 + ((x1 - x0 - 0.8) * i) / n;
  steel(w, k);
  for (const s of [-1, 1]) {
    w.box(x0, y - 0.16, z + s * (half + 0.06) - 0.03, x1 - 0.35, y, z + s * (half + 0.06) + 0.03, '');
    for (let i = 0; i <= n; i++) w.box(X(i) - 0.035, 0.02, z + s * (half + 0.06) - 0.035, X(i) + 0.035, y - 0.16, z + s * (half + 0.06) + 0.035, 'tb');
  }
  // Troughed belt, its return strand, the load.
  w.surface(Mat.rubber, 0x161616, { wear: 0.9 });
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [z - half, z - half * 0.4] : [z + half * 0.4, z + half];
    const [ya, yb] = s < 0 ? [y + 0.13, y + 0.02] : [y + 0.02, y + 0.13];
    w.quad([x0, yb, b], [x1 - 0.4, yb, b], [x1 - 0.4, ya, a], [x0, ya, a]).quad([x0, ya, a], [x1 - 0.4, ya, a], [x1 - 0.4, yb, b], [x0, yb, b]);
  }
  w.box(x0, y - 0.3, z - half, x1 - 0.3, y - 0.28, z + half, '');
  w.surface(Mat.asphalt, 0x3a332c, { wear: 1, seed });
  for (const s of [-1, 1]) {
    const m = [x1 - 0.42, y + 0.21, z] as const;
    const e = [x0 + 0.02, y + 0.17, z] as const;
    const out = z + s * half * 0.72;
    if (s > 0) w.quad([e[0], y + 0.07, out], [m[0], y + 0.07, out], m, e);
    else w.quad([m[0], y + 0.07, out], [e[0], y + 0.07, out], e, m);
  }
  dark(w).push().translate(x1 - 0.42, y - 0.13, z - half - 0.05).rotate('x', Math.PI / 2).cylinder(0, 0, 0, half * 2 + 0.1, 0.17, 0.17, 12, 'both').pop();
  zinc(w, 0.95).box(x1 - 0.3, 0.02, z - half, x1 + 0.12, y + 0.42, z + half, 'b');
  w.stream('detail');
  dark(w);
  for (let i = 0; i <= n; i++) w.box(X(i) - 0.03, y - 0.06, z - half, X(i) + 0.03, y, z + half, 'lr');
  w.stream('core');
}

/** Upright pressure vessel on a skirt, with a line from its head. */
function vessel(w: MeshWriter, k: Look, x: number, z: number, r: number, y0: number, y1: number, seed: number, ceiling: number): void {
  steel(w, k).cylinder(x, 0.02, z, y0, r * 0.8, r * 0.8, 12, 'none');
  pipe(w, seed);
  w.push().translate(x, 0, z);
  arc(w, ...FRONT, [[y0 - 0.02, r * 0.6], [y0 + 0.12, r], [y1 - 0.14, r], [y1 - 0.03, r * 0.72], [y1 + 0.02, 0]], 10);
  hoop(steel(w, k), r, (y0 + y1) / 2, 0.05, 0.03, 10);
  w.pop();
  pipe(w, seed + 0.3).cylinder(x, y1 - 0.05, z, ceiling, 0.06, 0.06, 7, 'none');
}

/** Lying drum on saddles, axis along x. */
export function drum(w: MeshWriter, k: Look, x: number, y: number, z: number, r: number, half: number, seed: number): void {
  w.push().translate(x, y, z).rotate('z', -Math.PI / 2);
  pipe(w, seed);
  const body = half - 0.16;
  arc(w, Math.PI * 2, 0, [[-half, 0], [-half + 0.05, r * 0.7], [-body, r], [body, r], [half - 0.05, r * 0.7], [half, 0]], 14);
  steel(w, k);
  for (const s of [-body * 0.6, body * 0.6]) w.cylinder(0, s, 0, s + 0.08, r + 0.015, r + 0.015, 14, 'both');
  w.pop();
  for (const s of [-body * 0.6, body * 0.6]) w.box(x + s - 0.01, 0.02, z - r * 0.7, x + s + 0.09, y - r * 0.5, z + r * 0.7, 'tb');
  w.push().translate(x + body * 0.3, y, z + r - 0.03).rotate('x', Math.PI / 2);
  dark(w).cylinder(0, 0, 0, 0.09, 0.19, 0.19, 12, 'top');
  w.pop();
}

/** Motor, coupling and pump on a concrete plinth, suction and delivery lines with a valve. */
export function pump(w: MeshWriter, k: Look, x: number, z: number, seed: number): void {
  w.surface(Mat.concrete, 0x74726c, { wear: 0.8 }).box(x - 0.5, 0.02, z - 0.28, x + 0.5, 0.28, z + 0.28, 'b');
  w.push().translate(x, 0.55, z).rotate('z', -Math.PI / 2);
  steel(w, k).cylinder(0, -0.45, 0, -0.02, 0.19, 0.19, 12, 'both');
  dark(w).cylinder(0, -0.02, 0, 0.16, 0.05, 0.05, 8, 'none');
  pipe(w, seed).cylinder(0, 0.16, 0, 0.36, 0.24, 0.24, 14, 'both');
  w.pop();
  steel(w, k).box(x - 0.4, 0.28, z - 0.15, x - 0.08, 0.42, z + 0.15, 'b');
  pipe(w, seed).tube([[x + 0.26, 0.7, z], [x + 0.26, 1.9, z], [x + 0.26, 2.02, z - 0.1], [x + 0.26, 2.02, -DEEP]], 0.07, 7);
  w.stream('detail');
  flange(w, x + 0.38, 0.55, z, 0.07);
  wheel(w, x + 0.26, 1.35, z + 0.24, 0.11);
  w.stream('core');
}
