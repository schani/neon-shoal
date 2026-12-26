import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { shade } from './colors';
import { edgeOut, pushed } from './frames';

type Rnd = (n: number) => number;
type V3 = readonly [number, number, number];
type Skin = readonly [MatId, number];
type Line = readonly (readonly [number, number])[];
const pick = <T>(list: readonly T[], t: number): T => list[Math.min(list.length - 1, Math.floor(t * list.length))]!;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface RimLook {
  /** Height that all of it keeps at the corners. */
  height: number;
  thick: number;
  mat: MatId;
  color: number;
  /** Coping: its colour, thickness and how far it stands out. */
  cap: { color: number; thick: number; lip: number } | null;
  /** How much of it has suffered, 0..1. */
  worn: number;
}

const SHEETS: readonly Skin[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x86857a], [Mat.planks, 0x786d5c], [Mat.plywood, 0x857862], [Mat.boxProfile, 0x7a8278]];

/** Parapet around a roof as the years left it: with a step, sunk in the middle, broken away or made good with sheets. `skip`: edges that have none. */
export function rim(w: MeshWriter, c: RoofCtx, look: RimLook, skip: readonly number[] = []): void {
  const { height: h, thick, cap } = look;
  const lines = [0, -thick, cap?.lip ?? 0, -thick - (cap?.lip ?? 0)].map((d) => pushed(c, d));
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] !== 'open' || skip.includes(e)) continue;
    const r = (n: number) => c.frnd(e, 60 + n);
    const [i, j] = [((e + 1) % 4) * 2, e * 2];
    const l = Math.hypot(c.foot[j]! - c.foot[i]!, c.foot[j + 1]! - c.foot[i + 1]!);
    /** Point `u` of the way along line `k`, from the left seen from outside; into a taller neighbour's wall at the ends. */
    const reach = [c.edges[(e + 1) % 4] === 'abuts' ? 0.36 / l : 0, c.edges[(e + 3) % 4] === 'abuts' ? 0.36 / l : 0];
    const at = (k: number, u: number, y: number): V3 => {
      const [p, v] = [lines[k]!, u <= 0 ? -reach[0]! : u >= 1 ? 1 + reach[1]! : u];
      return [mix(p[i]!, p[j]!, v), y, mix(p[i + 1]!, p[j + 1]!, v)];
    };
    w.push().frame(0, c.y, 0).stream('core');
    const wall = () => w.surface(look.mat, look.color, { wear: 1 });
    const stretch = (u0: number, u1: number, y0: number, y1: number, capped: boolean) => {
      const d = (u1 - u0) * l;
      wall().quad(at(0, u0, 0), at(0, u1, 0), at(0, u1, y1), at(0, u0, y0), [u0 * l, 0, u0 * l + d, Math.max(y0, y1)]);
      w.quad(at(1, u1, 0), at(1, u0, 0), at(1, u0, y0), at(1, u1, y1), [0, 0, d, Math.max(y0, y1)]);
      if (!capped || !cap) {
        if (!capped) w.surface(Mat.brick, 0x86695a, { wear: 1 });
        w.quad(at(0, u0, y0), at(0, u1, y1), at(1, u1, y1), at(1, u0, y0));
        return;
      }
      const t = cap.thick;
      w.surface(Mat.concrete, cap.color, { wear: 0.9 });
      w.quad(at(0, u0, y0), at(0, u1, y1), at(2, u1, y1), at(2, u0, y0)).quad(at(2, u0, y0), at(2, u1, y1), at(2, u1, y1 + t), at(2, u0, y0 + t));
      w.quad(at(2, u0, y0 + t), at(2, u1, y1 + t), at(3, u1, y1 + t), at(3, u0, y0 + t)).quad(at(3, u1, y1), at(3, u0, y0), at(3, u0, y0 + t), at(3, u1, y1 + t));
    };
    /** End of the higher of two stretches, seen from the right, or from the `left`. */
    const end = (u: number, y0: number, y1: number, left: boolean, k = 0) => {
      const [a, b] = left ? [at(k + 1, u, y0), at(k, u, y0)] : [at(k, u, y0), at(k + 1, u, y0)];
      w.quad(a, b, [b[0], y1, b[2]], [a[0], y1, a[2]]);
    };
    const close = (u: number, y0: number, y1: number, left: boolean) => {
      wall();
      end(u, y0, y1, left);
      if (cap) w.surface(Mat.concrete, cap.color, { wear: 0.9 }), end(u, y1, y1 + cap.thick, left, 2);
    };
    // Ends that the wall round the corner does not meet are closed too.
    const top = h + (cap?.thick ?? 0);
    if (c.edges[(e + 1) % 4] === 'joined' || skip.includes((e + 1) % 4)) wall(), end(0, 0, top, true);
    if (c.edges[(e + 3) % 4] === 'joined' || skip.includes((e + 3) % 4)) wall(), end(1, 0, top, false);
    const s = r(0) / Math.max(0.2, look.worn);
    const [a, b] = [mix(0.12, 0.45, r(1)), mix(0.55, 0.88, r(2))];
    if (l < 1.8 || s > 1) stretch(0, 1, h, h, true);
    else if (s < 0.28) {
      const y = r(3) < 0.55 ? h + 0.25 + 0.5 * r(4) : Math.max(0.12, h * 0.4);
      stretch(0, a, h, h, true);
      stretch(a, b, y, y, true);
      stretch(b, 1, h, h, true);
      for (const [u, left] of [[a, true], [b, false]] as const) close(u, Math.min(h, y), Math.max(h, y), y > h ? left : !left);
    } else if (s < 0.42) {
      const y = h - Math.min(0.16, h * 0.3);
      const us = [0, 0.25, 0.5, 0.75, 1];
      for (let n = 0; n < 4; n++) stretch(us[n]!, us[n + 1]!, n === 0 ? h : n === 2 ? y : mix(h, y, 0.75), n === 3 ? h : n === 1 ? y : mix(h, y, 0.75), true);
    } else {
      // Gone between a and b, down to a ragged course of brick.
      const n = 3 + Math.floor(3 * r(5));
      const ys = Array.from({ length: n + 1 }, (_, q) => h * (0.12 + 0.5 * r(6 + q)));
      stretch(0, a, h, h, true);
      for (let q = 0; q < n; q++) stretch(mix(a, b, q / n), mix(a, b, (q + 1) / n), ys[q]!, ys[q + 1]!, false);
      stretch(b, 1, h, h, true);
      close(a, ys[0]!, h, false);
      close(b, ys[n]!, h, true);
      w.pop().push();
      edgeOut(w, c.foot, e, c.y);
      if (s > 0.68) {
        let x = a * l - 0.05;
        for (let q = 0; x < b * l; q++) {
          const [wide, t] = [0.45 + 0.5 * r(14 + q), r(22 + q)];
          const [mat, color] = pick(SHEETS, r(30 + (t < 0.5 ? 0 : q)));
          w.surface(mat, color, { wear: 1, seed: t }).box(x, 0.05, -thick - 0.05 - 0.03 * (q % 2), Math.min(b * l + 0.1, x + wide), h + 0.35 * t, -thick - 0.03 - 0.03 * (q % 2), '');
          x += wide - 0.04;
        }
        w.stream('detail').surface(Mat.rust, 0x7a5a45, { wear: 1 }).box(a * l - 0.15, h * 0.55, -thick - 0.03, b * l + 0.15, h * 0.55 + 0.05, -thick + 0.01, 'k');
      } else {
        w.stream('detail').surface(Mat.rust, 0x6b4d3c, { wear: 1 });
        for (let q = 0; q < 3 + 3 * r(15); q++) {
          const [x, t] = [mix(a, b, r(16 + q)) * l, r(23 + q) - 0.5];
          w.tube([[x, 0.05, -thick / 2], [x, h * 0.8, -thick / 2], [x + 0.2 * t, h * (0.95 + 0.4 * r(40 + q)), -thick / 2 + 0.25 * t]], 0.008, 3);
        }
      }
    }
    w.pop();
  }
}

/** Pieces of a vault. */
const STAVES = 8;
/** Metres from the edge of a cell to the face of a taller wall next door. */
const GAP = 0.37;

/** A roof with a slope, over a whole house or a part of it, and the walls up to it. */
export interface Cover {
  /** Its corners, world xz, in the order of the cell's. */
  foot: ArrayLike<number>;
  y: number;
  /** One slope that falls from edge `turn` to the one opposite; a ridge or a vault from the edge after it to the one before; or a row of slopes, each with a light in its upright side. */
  form: 'slope' | 'ridge' | 'barrel' | 'teeth';
  turn: number;
  /** Height of the walls, and of the roof above them. */
  low: number;
  rise: number;
  /** How far it stands out over edges with nothing beyond them. */
  over: number;
  free(edge: number): boolean;
  /** Edges with a taller wall, which it runs on into. */
  abuts?(edge: number): boolean;
  draw: {
    /** A slope in world axes, its lower edge from a to b, its upper from d to c. */
    slope(a: V3, b: V3, c: V3, d: V3): void;
    /** The same for a piece of a vault, and which way it faces along its lower and its upper edge. */
    vault?(q: readonly [V3, V3, V3, V3], lower: V3, upper: V3): void;
    /** Wall on an edge in the frame of that edge, `l` long; `top`: its upper outline from left to right. */
    wall(edge: number, l: number, top: Line): void;
    /** Light between two slopes, `l` long, from y0 to y1 in its own frame. */
    light(l: number, y0: number, y1: number): void;
  };
}

/** Lay it out. `teeth`: how many. */
export function cover(w: MeshWriter, { foot, y, form, turn, low, rise, over, free, abuts, draw }: Cover, teeth = 2): void {
  const high = low + rise;
  const arch = (t: number) => low + rise * 4 * t * (1 - t);
  const spans: readonly (readonly [number, number, number, number])[] =
    form === 'slope' ? [[0, high, 1, low]] : form === 'ridge' ? [[0, low, 0.5, high], [0.5, high, 1, low]] : form === 'barrel' ? Array.from({ length: STAVES }, (_, i) => [i / STAVES, arch(i / STAVES), (i + 1) / STAVES, arch((i + 1) / STAVES)] as const) : Array.from({ length: teeth }, (_, i) => [i / teeth, high, (i + 1) / teeth, low] as const);
  const p = (k: number): readonly [number, number] => [foot[((turn + k) % 4) * 2]!, foot[((turn + k) % 4) * 2 + 1]!];
  const [c0, c1, c2, c3] = [p(0), p(1), p(2), p(3)];
  const at = (s: number, t: number, h: number): V3 => [mix(mix(c0[0], c1[0], s), mix(c3[0], c2[0], s), t), h, mix(mix(c0[1], c1[1], s), mix(c3[1], c2[1], s), t)];
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]) || 1;
  const wide = dist(at(0, 0.5, 0), at(1, 0.5, 0));
  const deep = dist(at(0.5, 0, 0), at(0.5, 1, 0));
  const past = (k: number) => (free((turn + k) % 4) ? over : abuts?.((turn + k) % 4) ? GAP : 0);
  const [s0, s1] = [-past(3) / wide, 1 + past(1) / wide];
  const [ax, az] = [(c2[0] + c3[0] - c0[0] - c1[0]) / 2 / deep, (c2[1] + c3[1] - c0[1] - c1[1]) / 2 / deep];
  const facing = (t: number): V3 => {
    const fall = (4 * rise * (1 - 2 * t)) / deep;
    const n = Math.hypot(1, fall);
    return [(-fall * ax) / n, 1 / n, (-fall * az) / n];
  };
  w.push().frame(0, y, 0);
  for (const [t0, h0, t1, h1] of spans) {
    const out = (t: number) => (t <= 0 ? past(0) : t >= 1 ? past(2) : form === 'teeth' ? 0.12 : 0) / deep;
    const [u0, u1] = [t0 - (t0 <= 0 || form === 'teeth' ? out(t0) : 0), t1 + (t1 >= 1 ? out(t1) : 0)];
    const fall = (h1 - h0) / (t1 - t0);
    const [g0, g1] = [h0 + fall * (u0 - t0), h1 + fall * (u1 - t1)];
    const [q, a, b] = h1 < h0 ? [[at(s0, u1, g1), at(s1, u1, g1), at(s1, u0, g0), at(s0, u0, g0)] as const, u1, u0] : [[at(s1, u0, g0), at(s0, u0, g0), at(s0, u1, g1), at(s1, u1, g1)] as const, u0, u1];
    if (form === 'barrel' && draw.vault) draw.vault(q, facing(a), facing(b));
    else draw.slope(...q);
  }
  if (form === 'teeth')
    for (let i = 1; i < teeth; i++) {
      const [a, b] = [at(1, i / teeth, 0), at(0, i / teeth, 0)];
      const l = dist(a, b);
      w.frame(a[0], y, a[2], (b[0] - a[0]) / l, (b[2] - a[2]) / l);
      draw.light(l, low, high);
    }
  for (let k = 0; k < 4; k++) {
    const l = edgeOut(w, foot, (turn + k) % 4, y);
    const top: [number, number][] =
      k === 0 ? [[0, spans[0]![1]], [l, spans[0]![1]]]
      : k === 2 ? [[0, low], [l, low]]
      : spans.flatMap(([t0, h0, t1, h1]): [number, number][] => [[t0 * l, h0], [t1 * l, h1]]);
    draw.wall((turn + k) % 4, l, k === 1 ? top.map(([x, h]): [number, number] => [l - x, h]).reverse() : top);
  }
  w.pop();
}

/** Flat wall at z = 0 from the floor to an outline. */
export function wallUnder(w: MeshWriter, top: Line, from = 0): void {
  for (let i = 1; i < top.length; i++) {
    const [[x0, h0], [x1, h1]] = [top[i - 1]!, top[i]!];
    if (x1 - x0 < 1e-3) continue;
    const a = w.vertex(x0, from, 0, 0, 0, 1, x0, from);
    w.vertex(x1, from, 0, 0, 0, 1, x1, from);
    w.vertex(x1, h1, 0, 0, 0, 1, x1, h1);
    w.vertex(x0, h0, 0, 0, 0, 1, x0, h0);
    w.tri(a, a + 1, a + 2);
    w.tri(a, a + 2, a + 3);
  }
}

/** A slope of loose sheets on purlins, some of them replaced, slipped or weighed down. */
export function sheets(w: MeshWriter, skin: Skin, r: Rnd, [a, b, c, d]: readonly [V3, V3, V3, V3], tiled = false): void {
  const on = (u: number, v: number, lift: number): V3 => [0, 1, 2].map((i) => mix(mix(a[i]!, b[i]!, u), mix(d[i]!, c[i]!, u), v) + (i === 1 ? lift : 0)) as [number, number, number];
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const long = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) || 1;
  const n = tiled ? 1 : Math.max(2, Math.round(l / (0.8 + 0.5 * r(0))));
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const t = r(1 + i);
    const [mat, color] = !tiled && t < 0.2 ? pick(SHEETS, t * 5) : skin;
    const drop = tiled ? 0 : (-0.16 * r(12 + i)) / long;
    const [u0, u1] = [i / n - (i && !tiled ? 0.02 : 0), (i + 1) / n];
    w.surface(mat, shade(color, 0.16 * (r(24 + i) - 0.5)), { wear: 1, seed: t });
    // Its upper half, laid earlier, lies under the lower.
    const lift = 0.012 * (i % 2);
    if (!tiled && t > 0.75) w.quad(on(u0, 0.45, lift - 0.01), on(u1, 0.45, lift - 0.01), on(u1, 1, lift), on(u0, 1, lift)).quad(on(u0, drop, lift + 0.03), on(u1, drop, lift + 0.03), on(u1, 0.52, lift + 0.014), on(u0, 0.52, lift + 0.014));
    else w.quad(on(u0, drop, lift), on(u1, drop, lift), on(u1, 1, lift), on(u0, 1, lift));
  }
  w.surface(Mat.planks, 0x4c453b, { wear: 1 }).quad(on(1, 0, -0.09), on(0, 0, -0.09), on(0, 1, -0.09), on(1, 1, -0.09));
  w.stream('detail').surface(Mat.timber, 0x5f5648, { wear: 1 });
  for (const [p, q] of [[on(0.004, 0, -0.045), on(0.004, 1, -0.045)], [on(0.996, 0, -0.045), on(0.996, 1, -0.045)], [on(0, 0.01, -0.045), on(1, 0.01, -0.045)], [on(0, 0.99, -0.045), on(1, 0.99, -0.045)]] as const) w.tube([p, q], 0.05, 4);
  if (tiled || r(40) > 0.45) return;
  for (let i = 0; i < 2; i++) {
    const p = on(0.2 + 0.6 * r(41 + i), 0.25 + 0.5 * r(43 + i), 0.02);
    w.prop('tyre', p[0], p[1], p[2], { yaw: r(45 + i) * 6, seed: r(47 + i), wear: 1 });
  }
}

/** Wall of a storey put up later: sheet on posts or thin block, patched, with a window or a door where they were needed. */
export function thinWall(w: MeshWriter, skin: Skin, r: Rnd, l: number, top: Line, look: { paint: number; door: boolean }): void {
  const high = (x: number) => {
    const i = Math.max(1, top.findIndex(([q]) => q >= x));
    const [[x0, h0], [x1, h1]] = [top[i - 1]!, top[i]!];
    return mix(h0, h1, (x - x0) / Math.max(1e-3, x1 - x0));
  };
  w.stream('core').surface(skin[0], skin[1], { wear: 1 });
  wallUnder(w, top);
  const least = Math.min(...top.map(([, h]) => h));
  w.stream('detail').surface(Mat.timber, 0x6a6052, { wear: 1 });
  for (const x of [0.05, l - 0.05]) w.box(x - 0.05, 0, 0, x + 0.05, high(x) - 0.02, 0.05, 'kb');
  if (least < 1.8) return;
  const n = Math.max(1, Math.floor((l - 0.3) / 1.45));
  const step = (l - 0.3) / n;
  const doorAt = look.door ? Math.floor(r(0) * n) : -1;
  for (let i = 0; i < n; i++) {
    const [m, t] = [0.15 + step * (i + 0.5) + (r(1 + i) - 0.5) * 0.2, r(8 + i)];
    if (i === doorAt) {
      w.stream('core').surface(pick([Mat.chippedPaint, Mat.plywood, Mat.rust], r(5)), look.paint, { wear: 1 }).box(m - 0.41, 0.02, 0, m + 0.41, 1.98, 0.03, 'kb');
      w.stream('detail').surface(Mat.timber, 0x6a6052, { wear: 1 }).box(m - 0.47, 0, 0, m - 0.41, 2.04, 0.05, 'kb').box(m + 0.41, 0, 0, m + 0.47, 2.04, 0.05, 'kb').box(m - 0.41, 1.98, 0, m + 0.41, 2.04, 0.05, 'k');
      continue;
    }
    if (t < 0.62) {
      const [half, y0, y1] = [Math.min(step / 2 - 0.1, 0.35 + 0.45 * r(15 + i)), 0.8 + 0.3 * r(22 + i), Math.min(least - 0.12, 1.6 + 0.4 * r(29 + i))];
      w.stream('core').surface(Mat.window, 0x77746a, { seed: 0.25 + 0.75 * r(36 + i), wear: 1 }).rect(m - half, y0, m + half, y1, 0.012, [0, 0, 1, 1]);
      w.stream('detail').surface(Mat.chippedPaint, look.paint, { wear: 1 }).box(m - half - 0.05, y0 - 0.06, 0, m + half + 0.05, y0, 0.07, 'k').box(m - half - 0.05, y1, 0, m + half + 0.05, y1 + 0.05, 0.05, 'k').box(m - half - 0.05, y0, 0, m - half, y1, 0.05, 'ktb').box(m + half, y0, 0, m + half + 0.05, y1, 0.05, 'ktb');
    } else if (t < 0.85) {
      const [mat, color] = pick(SHEETS, r(43 + i));
      const y = 0.4 * r(50 + i);
      w.stream('core').surface(mat, color, { wear: 1, seed: t }).box(m - 0.4 * step, y, 0, m + 0.35 * step, y + 0.7 + 0.5 * r(57 + i), 0.018, 'k');
    }
  }
  w.stream('core').decal('leak', 0.1, least - 0.8, l * 0.5, least - 0.02, 0.022, { seed: r(6) }).decal('grime', 0, 0, l, 0.6, 0.004, { seed: r(7) });
}

interface CoreLook {
  mat: MatId;
  color: number;
  trim: number;
  paint: number;
}

/**
 * Head of the stairs, carried up out of the façade on edge `e` between x0 and x1 of it: a slit or glass blocks to the street,
 * a door to the roof, a slab or a sheet over it. Gives how far it reaches in from the edge.
 */
export function stairCore(w: MeshWriter, c: RoofCtx, e: number, r: Rnd, x0: number, x1: number, look: CoreLook): number {
  edgeOut(w, c.foot, e, c.y);
  const [deep, tall] = [1.7 + 0.9 * r(1), 2.35 + 0.95 * r(2) ** 1.5];
  const wide = Math.min(x1 - x0, 1.9 + 1.1 * r(3));
  const [a, z, back] = [x0 + (x1 - x0 - wide) * (r(4) < 0.4 ? 0 : r(4) < 0.8 ? 1 : 0.5), 0.05, -deep];
  const b = a + wide;
  const m = (a + b) / 2;
  const sloped = r(5) < 0.35;
  const drop = sloped ? 0.35 + 0.3 * r(6) : 0;
  w.stream('core').surface(look.mat, look.color, { wear: 0.95 });
  w.rect(a, -0.3, b, tall, z).quad([b, 0, back], [a, 0, back], [a, tall - drop, back], [b, tall - drop, back]);
  w.quad([a, 0, back], [a, 0, z], [a, tall, z], [a, tall - drop, back]).quad([b, 0, z], [b, 0, back], [b, tall - drop, back], [b, tall, z]);
  w.quad([a, -0.3, 0], [b, -0.3, 0], [b, -0.3, z], [a, -0.3, z]).quad([a, -0.3, 0], [a, -0.3, z], [a, 0, z], [a, 0, 0]).quad([b, -0.3, z], [b, -0.3, 0], [b, 0, 0], [b, 0, z]);
  const s = r(7);
  const holes: readonly (readonly [number, number, number, number])[] =
    s < 0.3 ? [[m, 0.12 + 0.14 * r(8), 0.1 + 0.4 * r(9), tall - 0.35]]
    : s < 0.55 ? [[m, 0.4, tall - 1.05, tall - 0.4]]
    : s < 0.8 ? [[a + wide * 0.3, 0.2, 0.35, 0.8], [m, 0.2, 1, 1.45], [b - wide * 0.3, 0.2, 1.6, 2]]
    : [];
  for (const [m, half, y0, y1] of holes) {
    const slit = s < 0.3;
    w.stream('core').surface(slit ? Mat.glassFrosted : Mat.window, 0x77746a, { seed: 0.55 + 0.45 * r(10), wear: 0.9 }).rect(m - half, y0, m + half, y1, z + 0.01, [0, 0, 1, 1]);
    w.stream('detail').surface(Mat.stainedConcrete, look.trim, { wear: 1 }).box(m - half - 0.08, y0, z, m - half, y1, z + 0.07, 'ktb').box(m + half, y0, z, m + half + 0.08, y1, z + 0.07, 'ktb').box(m - half - 0.08, y0 - 0.08, z, m + half + 0.08, y0, z + 0.1, 'k').box(m - half - 0.08, y1, z, m + half + 0.08, y1 + 0.08, z + 0.1, 'k');
  }
  w.stream('core').decal('leak', a + 0.1, tall - 1.5, a + 0.9, tall, z, { seed: r(11) });
  // Lid.
  const o = 0.08 + 0.22 * r(12);
  const t = sloped ? 0.05 : 0.12 + 0.08 * r(13);
  w.surface(sloped ? Mat.rustCorrugated : Mat.stainedConcrete, sloped ? 0xffffff : look.trim, { wear: 1 });
  const [ya, yb] = [tall + (sloped ? 0.03 : 0), tall - drop - (sloped ? 0.05 : 0)];
  w.quad([a - o, ya + t, z + o], [b + o, ya + t, z + o], [b + o, yb + t, back - o], [a - o, yb + t, back - o]).quad([b + o, ya, z + o], [a - o, ya, z + o], [a - o, yb, back - o], [b + o, yb, back - o]);
  w.quad([a - o, ya, z + o], [b + o, ya, z + o], [b + o, ya + t, z + o], [a - o, ya + t, z + o]).quad([b + o, yb, back - o], [a - o, yb, back - o], [a - o, yb + t, back - o], [b + o, yb + t, back - o]);
  w.quad([a - o, yb, back - o], [a - o, ya, z + o], [a - o, ya + t, z + o], [a - o, yb + t, back - o]).quad([b + o, ya, z + o], [b + o, yb, back - o], [b + o, yb + t, back - o], [b + o, ya + t, z + o]);
  // Door, seen from the roof.
  w.push().translate(m, 0, back).rotate('y', Math.PI);
  w.surface(pick([Mat.chippedPaint, Mat.rust], r(14)), look.paint, { wear: 1 }).box(-0.42, 0.1, 0, 0.42, 2.05, 0.03, 'kb');
  w.surface(Mat.stainedConcrete, look.trim, { wear: 1 }).box(-0.5, 0, 0, 0.5, 0.1, 0.24, 'kb');
  if (r(15) < 0.6) {
    w.stream('detail').surface(Mat.neon, 0xffd9a0, { glow: 0.42 }).box(-0.09, 2.16, 0, 0.09, 2.24, 0.09, 'k');
    w.light('point', 0, 2.1, 0.3, { color: 0xffd9a0, power: 60, w: 0.1 });
  }
  w.pop();
  if (!sloped && r(16) < 0.55) {
    if (r(17) < 0.5) w.prop('antenna_tv', a + wide * (0.2 + 0.6 * r(18)), tall + t, back * 0.5, { yaw: r(19) * 6, seed: r(20), scale: 0.9 + 0.5 * r(21) });
    else w.stream('detail').surface(Mat.plastic, pick([0x5b6f78, 0x3c4448, 0x8a8677] as const, r(18)), { wear: 0.9 }).cylinder(m, tall + t, back * 0.5, tall + t + 0.9, 0.5, 0.46, 10, 'top');
  }
  return deep;
}
