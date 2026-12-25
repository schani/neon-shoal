import { type DecalKind, type DecalOptions, Mat, type MatId, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx } from '../../context';
import { type Floor, floorOf } from '../../floor';
import { type Rim, StreetPlan } from '../../streetPlan';
import { stretchAt } from './character';
import { shade } from './colors';

/** Surface, tint and wear. */
export type Skin = readonly [mat: MatId, tint: number, wear?: number];

export interface PavingLook {
  /** Pavement along the walls. */
  walk: Skin;
  /** Where the pavement rounds a corner. */
  corner: Skin;
  lane: Skin;
  /** Middle of a wide open space. */
  square: Skin;
  kerb: Skin;
  gutter: Skin;
  /** What runs along the kerb: an open gutter with drains, or a channel under lids. */
  drain: 'gutter' | 'lids';
  /** Edge lines and arrows. */
  painted?: boolean;
  /** Roads get dug up and filled in again. */
  dug?: boolean;
  /** Hosed down every evening: how much water the lane always holds, 0..1. */
  damp?: number;
}

/** Thickness of whatever lies on the lane. */
const LIFT = 0.007;

/** One corner of the lane's triangles: height above the deck, standing water 0..1 or -1 on a pavement, normal. */
interface Bed {
  x: number;
  z: number;
  y: number;
  pool: number;
  nx: number;
  nz: number;
}

/** The lane is laid in rings round its middle, at these shares of the way to the gutter. */
const RINGS = [1, 0.72, 0.42] as const;

/** Point x, z of a triangle: `s` of a, `t` of b, the rest of c. */
function blend(x: number, z: number, a: Bed, s: number, b: Bed, t: number, c: Bed): Bed {
  const r = 1 - s - t;
  const of = (k: 'y' | 'pool' | 'nx' | 'nz') => a[k] * s + b[k] * t + c[k] * r;
  return { x, z, y: of('y'), pool: of('pool'), nx: of('nx'), nz: of('nz') };
}

/** Draws on the ground of one open deck cell, in world coordinates. */
export class Paving {
  readonly plan: StreetPlan;
  /** What is still free. */
  readonly floor: Floor;
  private rings: Bed[][] = [];

  constructor(
    readonly w: MeshWriter,
    readonly c: DeckCtx,
    private readonly look: PavingLook,
    /** Pavement in front of each side. */
    private readonly walks: readonly Skin[],
  ) {
    this.plan = new StreetPlan(c.town, (n) => c.isReserved(n, 0), c.cell);
    this.floor = floorOf(c);
  }

  walkBeside(side: number): Skin {
    return this.walks[side] ?? this.look.walk;
  }

  /** The bare ground, complete from wall to wall. */
  lay(): void {
    const { w, plan } = this;
    w.push().frame(0, 0, 0).stream('core');
    // Earth below, for whatever joints the paving leaves.
    w.surface(Mat.soil, 0x1c1815, { wear: 1 }).slab(this.c.foot, DECK_Y - 0.26);
    this.lane();
    for (const { points } of plan.kerbs()) {
      this.walk(points);
      this.kerb(points);
      this.gutter(points);
    }
    if (plan.square) this.bands();
    w.pop();
  }

  private paint([mat, tint, wear = 0.6]: Skin, seed = 0): void {
    this.w.surface(mat, tint, { wear, seed });
  }

  private up(a: number, b: number, c: number, d?: number): void {
    this.w.facing(a, c, b);
    if (d !== undefined) this.w.facing(a, d, c);
  }

  /** Vertex on the lane, wet where water gathers. */
  private wet({ x, z, y, pool, nx, nz }: Bed, skin: Skin, lift = 0): number {
    this.paint(skin, pool < 0 ? 0 : 0.01 + 0.99 * pool);
    return this.w.vertex(x, DECK_Y + y + lift, z, nx, Math.sqrt(1 - nx * nx - nz * nz), nz, x, z);
  }

  /** The ground as it was meant to be. */
  private cast(x: number, z: number): Bed {
    const { plan, look } = this;
    const { y, pool } = plan.lane(x, z);
    const e = 0.2;
    const [nx, nz] = [(y - plan.lane(x + e, z).y) / e, (y - plan.lane(x, z + e).y) / e];
    const l = Math.hypot(nx, 1, nz);
    return { x, z, y, pool: Math.max(pool, look.damp ?? 0), nx: nx / l, nz: nz / l };
  }

  /** The ground as it was laid, flat between the corners of its triangles, so that what lies on it neither floats nor sinks. */
  private bed(x: number, z: number): Bed {
    const { rings } = this;
    const mid = rings.at(-1)![0]!;
    const rim = rings[0]!;
    const [px, pz] = [x - mid.x, z - mid.z];
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      const [a, b] = [rim[i]!, rim[j]!];
      const [ax, az, bx, bz] = [a.x - mid.x, a.z - mid.z, b.x - mid.x, b.z - mid.z];
      const det = ax * bz - az * bx;
      if (Math.abs(det) < 1e-5) continue;
      const [u, v] = [(px * bz - pz * bx) / det, (ax * pz - az * px) / det];
      if (u < -1e-4 || v < -1e-4 || u + v > 1.001) continue;
      const k = RINGS.findIndex((_, n) => Math.max(0, u + v) >= (RINGS[n + 1] ?? 0));
      const [far, near] = [RINGS[k]!, RINGS[k + 1] ?? 0];
      const [p, q] = [rings[k]![i]!, rings[k]![j]!];
      if (!near) return blend(x, z, p, u / far, q, v / far, mid);
      const s = u / far;
      const t = (v - (1 - s) * near) / (far - near);
      if (t >= 0) return blend(x, z, p, s, q, t, rings[k + 1]![j]!);
      const m = v / near;
      return blend(x, z, p, (u - (1 - m) * near) / (far - near), rings[k + 1]![j]!, m, rings[k + 1]![i]!);
    }
    return this.cast(x, z);
  }

  private lane(): void {
    const { plan, look } = this;
    const skin = plan.square ? look.square : look.lane;
    const rim = plan.rim();
    let [cx, cz] = [0, 0];
    for (const r of rim) [cx, cz] = [cx + r.gx / rim.length, cz + r.gz / rim.length];
    this.rings = [...RINGS.map((t) => rim.map((r) => this.cast(cx + (r.gx - cx) * t, cz + (r.gz - cz) * t))), [this.cast(cx, cz)]];
    const rings = this.rings.map((row) => row.map((b) => this.wet(b, skin)));
    const [mid] = rings.pop() as [number];
    rim.forEach((_, i) => {
      const j = (i + 1) % rim.length;
      for (let k = 0; k + 1 < rings.length; k++) this.up(rings[k]![i]!, rings[k]![j]!, rings[k + 1]![j]!, rings[k + 1]![i]!);
      this.up(rings.at(-1)![i]!, rings.at(-1)![j]!, mid);
    });
  }

  /** From the foot of the wall to the kerb stones. */
  private walk(points: readonly Rim[]): void {
    const { w, plan, look } = this;
    const { corners } = plan;
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i]!, points[i + 1]!];
      const side = [a.side, b.side].find((s) => s >= 0 && plan.sides[s] !== 'joined') ?? -1;
      this.paint(side < 0 ? look.corner : this.walkBeside(side));
      const [k, j] = [Math.max(0, side) * 2, ((Math.max(0, side) + 1) & 3) * 2];
      const l = Math.hypot(corners[j]! - corners[k]!, corners[j + 1]! - corners[k + 1]!) || 1;
      const [dx, dz] = [(corners[j]! - corners[k]!) / l, (corners[j + 1]! - corners[k + 1]!) / l];
      // Slabs run along the wall and carry on past the end of the cell.
      const uv = (x: number, z: number): [number, number] => (side < 0 ? [x, z] : [x * dx + z * dz, (x - corners[k]!) * -dz + (z - corners[k + 1]!) * dx]);
      const row = [0, 0.6, 1].map((t) =>
        [a, b].map((r) => {
          const [ex, ez] = [r.x - r.ox * 0.1, r.z - r.oz * 0.1];
          const [x, z] = [r.sx + (ex - r.sx) * t, r.sz + (ez - r.sz) * t];
          return w.vertex(x, DECK_Y + (t ? plan.walkway(x, z) : 0), z, 0, 1, 0, ...uv(x, z));
        }),
      );
      for (let t = 0; t < 2; t++) this.up(row[t]![0]!, row[t]![1]!, row[t + 1]![1]!, row[t + 1]![0]!);
    }
  }

  /** Stones of about `step` metres along a line of kerb points, shorter round a bend. */
  private stones(points: readonly Rim[], step: number, draw: (a: Rim, b: Rim, i: number) => void): void {
    let i = 0;
    points.slice(1).forEach((q, k) => {
      const p = points[k]!;
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      if (l < 0.01) return;
      const n = Math.max(1, Math.round(l / step));
      for (let j = 0; j < n; j++) draw(between(p, q, j / n), between(p, q, (j + 1) / n), i++);
    });
  }

  /** Walk along a line of kerb points in steps of about `step` metres. */
  along(points: readonly Rim[], step: number, draw: (a: Rim, b: Rim, i: number) => void): void {
    const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i]!.x, p.z - points[i]!.z));
    const total = lengths.reduce((s, l) => s + l, 0);
    const n = Math.max(1, Math.round(total / step));
    const at = (s: number): Rim => {
      let i = 0;
      while (i < lengths.length - 1 && s > lengths[i]!) s -= lengths[i++]!;
      return between(points[i]!, points[i + 1]!, Math.min(1, s / Math.max(1e-6, lengths[i]!)));
    };
    for (let i = 0; i < n; i++) draw(at((total * i) / n), at((total * (i + 1)) / n), i);
  }

  /** Strip between two cross-sections of a kerb: [metres out from the kerb line, height, normal up or out]. */
  private band(a: Rim, b: Rim, section: (r: Rim) => readonly (readonly [number, number, boolean])[]): void {
    const { w } = this;
    const row = [a, b].map((r, i) =>
      section(r).map(([out, y, up]) => {
        const l = Math.hypot(r.ox, r.oz) || 1;
        return w.vertex(r.x + r.ox * out, DECK_Y + y, r.z + r.oz * out, up ? 0 : r.ox / l, up ? 1 : 0, up ? 0 : r.oz / l, i * Math.hypot(b.x - a.x, b.z - a.z), out + y);
      }),
    );
    for (let i = 0; i + 1 < row[0]!.length; i++) this.up(row[0]![i]!, row[1]![i]!, row[1]![i + 1]!, row[0]![i + 1]!);
  }

  /** Kerb stones have been changed a few at a time: older granite, new castings, painted lengths, gaps filled with tar. */
  private kerbStone(x: number, z: number, i: number, s: number): Skin {
    const { kerb, painted } = this.look;
    const [mat, tint, wear] = kerb;
    const zone = stretchAt(x + (s - 0.5) * 2, z, 11, 5);
    if (zone < 0.16) return [Mat.rock, shade(0x65646a, (s - 0.5) * 0.3), 0.8];
    if (zone < 0.3) return [Mat.concrete, shade(tint, 0.18 + s * 0.08), 0.3];
    if (zone < 0.4 && painted) return i % 2 ? [Mat.chippedPaint, 0x8f7b35, 1] : [mat, shade(tint, -0.1), 0.9];
    if (zone < 0.55 && s < 0.35) return s < 0.18 ? [Mat.asphalt, 0x2c2e31, 0.6] : [Mat.concrete, shade(tint, 0.22), 0.4];
    return [mat, shade(tint, (s - 0.5) * 0.16), wear];
  }

  private kerb(points: readonly Rim[]): void {
    const { plan, look, c } = this;
    const [mat, tint] = look.kerb;
    const section = (r: Rim, lift: number) => {
      const top = plan.walkway(r.x, r.z, 0.98) + lift;
      return [[-0.16, top, true], [-0.03, top, true], [0.002, top - 0.024, false], [0.014, plan.lane(r.x, r.z).y - 0.03, false]] as const;
    };
    this.stones(points, 1, (a, b, i) => {
      const s = c.crnd(300 + i + points[0]!.side * 20);
      const skin = this.kerbStone(a.x, a.z, i, s);
      this.paint(skin);
      const gap = 0.006 / Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
      const [from, to] = [between(a, b, gap), between(a, b, 1 - gap)];
      const lift = skin[0] === Mat.asphalt ? 0.001 : 0.004 + s * 0.004;
      this.band(from, to, (r) => section(r, lift));
      this.paint([mat, shade(tint, -0.75), 0.9]);
      this.band(to, between(a, b, 1 + gap), (r) => section(r, 0.001));
    });
  }

  private gutter(points: readonly Rim[]): void {
    const { plan, look, c } = this;
    const wide = 0.3;
    const y = (r: Rim, out: number): number => plan.lane(r.x + r.ox * out, r.z + r.oz * out).y;
    if (look.drain === 'gutter') {
      const row = points.map((r) => [0.01, wide].map((d) => this.wet(this.cast(r.x + r.ox * d, r.z + r.oz * d), look.gutter)));
      for (let i = 0; i + 1 < row.length; i++) this.up(row[i]![0]!, row[i + 1]![0]!, row[i + 1]![1]!, row[i]![1]!);
      this.stones(points, 0.46, (a, b, i) => {
        if (i % 11 !== 4 + (c.cell % 4)) return;
        this.paint([Mat.darkMetal, 0x1c1e1f, 0.8]);
        this.band(a, b, (r) => [[0.02, y(r, 0) + 0.006, true], [0.29, y(r, wide) + 0.006, true]]);
        this.paint([Mat.grate, 0x4a4c4c, 0.8]);
        this.band(between(a, b, 0.07), between(a, b, 0.93), (r) => [[0.05, y(r, 0) + 0.009, true], [0.26, y(r, wide) + 0.009, true]]);
      });
      return;
    }
    this.stones(points, 0.5, (a, b, i) => {
      const s = c.crnd(500 + i + points[0]!.side * 30);
      const joint = 0.012;
      const flat = (skin: Skin, from: number, to: number, drop: number) => {
        this.paint(skin, 0.01);
        this.band(between(a, b, from), between(a, b, to), (r) => [[0.01, y(r, 0) - drop, true], [wide, y(r, wide) - drop, true]]);
      };
      if (s < 0.16) flat([Mat.grate, 0x55585a, 0.8], 0, 1 - joint * 2, 0.002);
      else flat([look.gutter[0], shade(look.gutter[1], (s - 0.5) * 0.2), look.gutter[2]], 0, 1 - joint * 2, s > 0.9 ? -0.006 : 0);
      flat([look.gutter[0], 0x101010, 1], 1 - joint * 2, 1, 0.012);
    });
  }

  /** Flush stone bands that divide a square into fields. */
  private bands(): void {
    const { plan, look } = this;
    const wide = 0.32;
    for (let k = 0; k < 4; k++) {
      if (plan.sides[k] !== 'joined' || plan.differs(k)) continue;
      const seam = plan.rim().filter((r) => r.side === k);
      const [a, b] = [seam[0]!, seam.at(-1)!];
      const l = Math.hypot(b.gx - a.gx, b.gz - a.gz) || 1;
      const [nx, nz] = [(-(b.gz - a.gz) / l) * wide, ((b.gx - a.gx) / l) * wide];
      const row = seam.map((r, i) => {
        const t = Math.max(wide / l, Math.min(1 - wide / l, i / (seam.length - 1)));
        return [this.wet(this.bed(r.gx, r.gz), look.kerb, 0.004), this.wet(this.bed(a.gx + (b.gx - a.gx) * t + nx, a.gz + (b.gz - a.gz) * t + nz), look.kerb, 0.004)];
      });
      for (let i = 0; i + 1 < row.length; i++) this.up(row[i]![0]!, row[i + 1]![0]!, row[i + 1]![1]!, row[i]![1]!);
    }
  }

  /** Ribbon on the lane through world points: a filled trench, a rail bed. */
  ribbon(path: readonly (readonly [number, number])[], width: number, skin: Skin, lift = LIFT): void {
    const { w } = this;
    w.push().frame(0, 0, 0);
    const row = path.map(([x, z], i) => {
      const [a, b] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, nz] = [((b[1] - a[1]) / l) * (width / 2), (-(b[0] - a[0]) / l) * (width / 2)];
      return [this.wet(this.bed(x + nx, z + nz), skin, lift), this.wet(this.bed(x - nx, z - nz), skin, lift)];
    });
    for (let i = 0; i + 1 < row.length; i++) this.up(row[i]![0]!, row[i + 1]![0]!, row[i + 1]![1]!, row[i]![1]!);
    w.pop();
  }

  /** Quadrangle that follows the ground, centred at world x, z and turned about it. */
  private drape(x: number, z: number, wide: number, long: number, turn: number, draw: (at: Bed, u: number, v: number) => number): void {
    const { w, plan } = this;
    w.push().frame(0, 0, 0);
    const [n, m] = [Math.max(1, Math.min(6, Math.round(wide / 0.7))), Math.max(1, Math.min(7, Math.round(long / 0.7)))];
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const grid = Array.from({ length: m + 1 }, (_, j) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const [u, v] = [i / n, j / m];
        const [p, q] = [(u - 0.5) * wide, (v - 0.5) * long];
        const [px, pz] = [x + p * c + q * s, z + p * s - q * c];
        return draw(plan.paved(px, pz) ? { x: px, z: pz, y: plan.walkway(px, pz), pool: -1, nx: 0, nz: 0 } : this.bed(px, pz), u, v);
      }),
    );
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) this.up(grid[j]![i]!, grid[j + 1]![i]!, grid[j + 1]![i + 1]!, grid[j]![i + 1]!);
    w.pop();
  }

  /** Mark on the ground. `turn` 0 reads from +z. */
  mark(kind: DecalKind, x: number, z: number, wide: number, long: number, turn: number, opt: DecalOptions = {}, lift = 0.006): void {
    const { w } = this;
    w.marked(kind, opt, () => this.drape(x, z, wide, long, turn, (at, u, v) => w.vertex(at.x, DECK_Y + at.y + lift, at.z, 0, 1, 0, u, v)));
  }

  /** Piece of other paving let into the lane; `pool` is water that stands on it anyway. */
  patch(x: number, z: number, wide: number, long: number, turn: number, skin: Skin, lift = LIFT, pool = 0): void {
    this.w.stream('core');
    this.drape(x, z, wide, long, turn, (at) => this.wet(at.pool < 0 ? at : { ...at, pool: Math.max(pool, at.pool) }, skin, lift));
  }

  /** Painted line `out` metres from the kerb. */
  line(points: readonly Rim[], out: number, width: number, opt: DecalOptions): void {
    const { w } = this;
    w.marked('line', opt, () => {
      w.push().frame(0, 0, 0);
      const row = points.map((r, i) =>
        [out, out + width].map((d, v) => {
          const [x, z] = [r.x + r.ox * d, r.z + r.oz * d];
          return w.vertex(x, DECK_Y + this.bed(x, z).y + 0.006, z, 0, 1, 0, 0.02 + (0.96 * i) / (points.length - 1), v);
        }),
      );
      for (let i = 0; i + 1 < row.length; i++) this.up(row[i]![0]!, row[i + 1]![0]!, row[i + 1]![1]!, row[i]![1]!);
      w.pop();
    });
  }
}

const between = (a: Rim, b: Rim, t: number): Rim => {
  const m = (k: 'x' | 'z' | 'gx' | 'gz' | 'ox' | 'oz' | 'sx' | 'sz') => a[k] + (b[k] - a[k]) * t;
  return { x: m('x'), z: m('z'), kerb: true, side: t < 0.5 ? a.side : b.side, t: 0, gx: m('gx'), gz: m('gz'), ox: m('ox'), oz: m('oz'), sx: m('sx'), sz: m('sz') };
};
