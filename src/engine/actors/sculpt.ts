import { BufferAttribute, BufferGeometry } from 'three/webgpu';

export type P3 = readonly [number, number, number];

/** What a vertex is made of. The actor material switches on it. */
export const Kind = {
  cloth: 0,
  skin: 1,
  /** Glossy bead that blinks. */
  eye: 2,
  /** Emits the slot colour. */
  glow: 3,
  /** Polished: visors, paint, boots. */
  gloss: 4,
  /** Opens with speech. */
  mouth: 5,
  metal: 6,
  /** Blinking light. */
  blink: 7,
  /** Head lamp, white. */
  lamp: 8,
  /** Glazing with a lit cabin behind. */
  cabin: 9,
} as const;
export type KindId = (typeof Kind)[keyof typeof Kind];

/** One bone, or two with the weight of the second. */
export type Rig = number | readonly [number, number, number];

export interface Ring {
  /** Centre. */
  at: P3;
  /** Half extents across the loft axis. */
  r: readonly [number, number];
  /** 2 = ellipse, larger = boxier. */
  sq?: number;
  rig?: Rig;
  /** 0..1 baked occlusion. */
  ao?: number;
}

/** Low-poly modeller for actors: lofts, beads and boxes, each vertex tied to bones, a palette slot and a surface kind. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly rig: number[] = [];
  private readonly surf: number[] = [];
  private readonly idx: number[] = [];
  private slot = 0;
  private kind: KindId = Kind.cloth;
  private bone: Rig = 0;
  /** When set, decides bones by position instead of the ring or default bone. */
  weigh: ((x: number, y: number, z: number) => Rig) | null = null;

  /** Palette slot, surface and default bone of whatever comes next. */
  use(slot: number, kind: KindId = Kind.cloth, bone: Rig = this.bone): this {
    this.slot = slot;
    this.kind = kind;
    this.bone = bone;
    return this;
  }

  private vert(p: P3, rig: Rig = this.bone, ao = 1): number {
    this.pos.push(...p);
    this.nor.push(0, 0, 0);
    if (this.weigh) rig = this.weigh(...p);
    const [a, b, w] = typeof rig === 'number' ? [rig, rig, 0] : rig;
    this.rig.push(a, b, Math.round(w * 255), this.slot);
    this.surf.push(this.kind, Math.round(ao * 255), 0, 0);
    return this.pos.length / 3 - 1;
  }

  /** Triangles share their vertices' normals; accumulate area-weighted. */
  private face(a: number, b: number, c: number): void {
    const { pos, nor } = this;
    const ux = pos[b * 3]! - pos[a * 3]!;
    const uy = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
    const uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    const vx = pos[c * 3]! - pos[a * 3]!;
    const vy = pos[c * 3 + 1]! - pos[a * 3 + 1]!;
    const vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;
    for (const i of [a, b, c]) {
      nor[i * 3] = nor[i * 3]! + nx;
      nor[i * 3 + 1] = nor[i * 3 + 1]! + ny;
      nor[i * 3 + 2] = nor[i * 3 + 2]! + nz;
    }
    this.idx.push(a, b, c);
  }

  /** Skin over rings stacked along `axis`, in increasing order. `arc` limits it to part of the circle, in turns from +x. */
  loft(rings: readonly Ring[], seg = 10, opt: { axis?: 'x' | 'y' | 'z'; caps?: 'both' | 'none' | 'start' | 'end'; arc?: readonly [number, number]; twoSided?: boolean } = {}): this {
    const axis = opt.axis ?? 'y';
    const caps = opt.arc ? 'none' : (opt.caps ?? 'both');
    const [t0, t1] = opt.arc ?? [0, 1];
    const open = !!opt.arc;
    const n = open ? seg + 1 : seg;
    const at = (r: Ring, i: number): P3 => {
      const a = (t0 + ((t1 - t0) * i) / seg) * Math.PI * 2;
      const e = 2 / (r.sq ?? 2);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = Math.sign(c) * Math.abs(c) ** e * r.r[0];
      const v = Math.sign(s) * Math.abs(s) ** e * r.r[1];
      const [x, y, z] = r.at;
      if (axis === 'y') return [x + u, y, z + v];
      if (axis === 'z') return [x + u, y + v, z];
      return [x, y + v, z + u];
    };
    // Around x and y the ring angle runs clockwise seen from the end; flip so faces point out.
    const flip = axis !== 'z';
    const tri = (a: number, b: number, c: number) => (flip ? this.face(a, c, b) : this.face(a, b, c));
    const rows = rings.map((r) => Array.from({ length: n }, (_, i) => this.vert(at(r, i), r.rig, r.ao)));
    for (let j = 0; j + 1 < rows.length; j++) {
      for (let i = 0; i < seg; i++) {
        const k = (i + 1) % n;
        const [a, b, c, d] = [rows[j]![i]!, rows[j]![k]!, rows[j + 1]![k]!, rows[j + 1]![i]!];
        tri(a, b, c);
        tri(a, c, d);
        if (opt.twoSided) {
          tri(a, c, b);
          tri(a, d, c);
        }
      }
    }
    const cap = (r: Ring, row: number[], end: boolean) => {
      const m = this.vert(r.at, r.rig, r.ao);
      for (let i = 0; i < seg; i++) {
        const [a, b] = [row[i]!, row[(i + 1) % n]!];
        if (end) tri(m, a, b);
        else tri(m, b, a);
      }
    };
    if (caps === 'both' || caps === 'start') cap(rings[0]!, rows[0]!, false);
    if (caps === 'both' || caps === 'end') cap(rings.at(-1)!, rows.at(-1)!, true);
    return this;
  }

  /** Ellipsoid. */
  ball(at: P3, r: P3, seg = 8, rows = 5, rig: Rig = this.bone, ao = 1): this {
    const rings: Ring[] = [];
    for (let j = 0; j <= rows; j++) {
      const a = (j / rows - 0.5) * Math.PI;
      const c = Math.max(0.02, Math.cos(a));
      rings.push({ at: [at[0], at[1] + Math.sin(a) * r[1], at[2]], r: [r[0] * c, r[2] * c], rig, ao });
    }
    return this.loft(rings, seg);
  }

  /** Box with bevelled long edges; flat shading comes from split faces. */
  box(at: P3, half: P3, rig: Rig = this.bone, ao = 1, bevel = 0.12): this {
    const [hx, hy, hz] = half;
    const b = Math.min(hx, hy, hz) * bevel * 2;
    const [x, y, z] = at;
    const quad = (p: readonly P3[]) => {
      const v = p.map((q) => this.vert([x + q[0], y + q[1], z + q[2]], rig, ao));
      this.face(v[0]!, v[1]!, v[2]!);
      this.face(v[0]!, v[2]!, v[3]!);
    };
    const [ix, iy, iz] = [hx - b, hy - b, hz - b];
    for (const s of [1, -1]) {
      quad([[-s * ix, -iy, s * hz], [s * ix, -iy, s * hz], [s * ix, iy, s * hz], [-s * ix, iy, s * hz]]);
      quad([[s * hx, -iy, s * iz], [s * hx, -iy, -s * iz], [s * hx, iy, -s * iz], [s * hx, iy, s * iz]]);
      quad([[-ix, s * hy, s * iz], [ix, s * hy, s * iz], [ix, s * hy, -s * iz], [-ix, s * hy, -s * iz]]);
      for (const t of [1, -1]) {
        const q: P3[] = [[s * ix, t * hy, -iz], [s * ix, t * hy, iz], [s * hx, t * iy, iz], [s * hx, t * iy, -iz]];
        quad(s * t > 0 ? q : q.toReversed());
        const f: P3[] = [[-ix, t * hy, s * iz], [ix, t * hy, s * iz], [ix, t * iy, s * hz], [-ix, t * iy, s * hz]];
        quad(s * t > 0 ? f.toReversed() : f);
        const v: P3[] = [[s * hx, -iy, t * iz], [s * hx, iy, t * iz], [s * ix, iy, t * hz], [s * ix, -iy, t * hz]];
        quad(s * t > 0 ? v : v.toReversed());
        for (const w of [1, -1]) {
          const c: P3[] = [[s * hx, w * iy, t * iz], [s * ix, w * hy, t * iz], [s * ix, w * iy, t * hz]];
          const [q0, q1, q2] = (s * t * w > 0 ? c : c.toReversed()).map((e) => this.vert([x + e[0], y + e[1], z + e[2]], rig, ao));
          this.face(q0!, q1!, q2!);
        }
      }
    }
    return this;
  }

  /** Round rod between two points. */
  rod(a: P3, b: P3, ra: number, rb = ra, seg = 6, rig: Rig = this.bone): this {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const l = Math.hypot(...d) || 1;
    const t = [d[0] / l, d[1] / l, d[2] / l] as const;
    const h: P3 = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u: P3 = [h[1] * t[2] - h[2] * t[1], h[2] * t[0] - h[0] * t[2], h[0] * t[1] - h[1] * t[0]];
    const ul = Math.hypot(...u);
    u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const w: P3 = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    const row = (p: P3, r: number) =>
      Array.from({ length: seg }, (_, i) => {
        const g = (i / seg) * Math.PI * 2;
        const c = Math.cos(g) * r;
        const s = Math.sin(g) * r;
        return this.vert([p[0] + u[0] * c + w[0] * s, p[1] + u[1] * c + w[1] * s, p[2] + u[2] * c + w[2] * s], rig);
      });
    const ra0 = row(a, ra);
    const rb0 = row(b, rb);
    const ca = this.vert(a, rig);
    const cb = this.vert(b, rig);
    for (let i = 0; i < seg; i++) {
      const k = (i + 1) % seg;
      this.face(ra0[i]!, ra0[k]!, rb0[k]!);
      this.face(ra0[i]!, rb0[k]!, rb0[i]!);
      this.face(ca, ra0[k]!, ra0[i]!);
      this.face(cb, rb0[i]!, rb0[k]!);
    }
    return this;
  }

  /** Two-sided flat polygon, convex. */
  sheet(pts: readonly P3[], rig: Rig | readonly Rig[] = this.bone, ao = 1): this {
    const each = (i: number): Rig => (Array.isArray(rig) && Array.isArray(rig[0]) ? (rig as readonly Rig[])[i]! : (rig as Rig));
    for (const side of [0, 1]) {
      const v = pts.map((p, i) => this.vert(p, each(i), ao));
      for (let i = 1; i + 1 < v.length; i++) side ? this.face(v[0]!, v[i + 1]!, v[i]!) : this.face(v[0]!, v[i]!, v[i + 1]!);
    }
    return this;
  }

  /** Attributes: position, normal, rig (bone, bone, weight, slot), surf (kind, occlusion). */
  build(): BufferGeometry {
    const n = this.pos.length / 3;
    const normal = new Float32Array(this.nor);
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(normal[i * 3]!, normal[i * 3 + 1]!, normal[i * 3 + 2]!) || 1;
      for (let j = 0; j < 3; j++) normal[i * 3 + j] = normal[i * 3 + j]! / l;
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new BufferAttribute(normal, 3));
    g.setAttribute('rig', new BufferAttribute(new Uint8Array(this.rig), 4));
    g.setAttribute('surf', new BufferAttribute(new Uint8Array(this.surf), 4));
    g.setIndex(this.idx);
    return g;
  }
}
