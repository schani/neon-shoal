import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/** One cross-section: position along the body 0 (nose) → 1 (tail), half-width, height above and below the spine. */
export type Station = readonly [t: number, width: number, up: number, down: number];

/** Collects vertices of a creature that a vertex shader will bend along its spine. */
export class Loft {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  /** x: 0 body, 1 left-right fin, 2 tail fin. y: 0..1 out along a fin. z: angle around the body / π. */
  private readonly aux: number[] = [];
  private readonly index: number[] = [];

  vertex(x: number, y: number, t: number, kind = 0, out = 0, around = 0): number {
    this.position.push(x, y, t);
    this.normal.push(0, 0, 0);
    this.aux.push(kind, out, around);
    return this.position.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.index.push(a, b, c);
  }

  body(stations: readonly Station[], rings: number, segments: number): this {
    const base = this.position.length / 3;
    for (let i = 0; i <= rings; i++) {
      const [t, w, up, down] = sample(stations, i / rings);
      for (let j = 0; j <= segments; j++) {
        const a = (j / segments) * Math.PI * 2;
        const s = Math.sin(a);
        const c = Math.cos(a);
        this.vertex(s * w, c > 0 ? c * up : c * down, t, 0, 0, a / Math.PI);
      }
    }
    const row = segments + 1;
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < segments; j++) {
        const a = base + i * row + j;
        this.tri(a, a + 1, a + row);
        this.tri(a + 1, a + row + 1, a + row);
      }
    return this;
  }

  /** Thin blade: a list of (root-to-tip) sections given as leading edge, trailing edge and thickness. */
  blade(sections: readonly { x: number; y: number; t0: number; t1: number; thick: number }[], kind: number): this {
    const n = sections.length;
    const base = this.position.length / 3;
    const chord = 5;
    for (const side of [1, -1])
      sections.forEach((s, i) => {
        for (let k = 0; k <= chord; k++) {
          const u = k / chord;
          const bulge = Math.sin(Math.PI * Math.sqrt(u)) * s.thick * side;
          this.vertex(s.x, s.y + bulge, s.t0 + (s.t1 - s.t0) * u, kind, i / (n - 1), u);
        }
      });
    const row = chord + 1;
    const right = sections[n - 1]!.x > sections[0]!.x ? 1 : 0;
    for (let side = 0; side < 2; side++)
      for (let i = 0; i < n - 1; i++)
        for (let k = 0; k < chord; k++) {
          const a = base + side * n * row + i * row + k;
          if (side !== right) {
            this.tri(a, a + row, a + 1);
            this.tri(a + 1, a + row, a + row + 1);
          } else {
            this.tri(a, a + 1, a + row);
            this.tri(a + 1, a + row + 1, a + row);
          }
        }
    return this;
  }

  /** Smooth normals, measured with the body stretched to `length` units. */
  build(length: number): BufferGeometry {
    const g = new BufferGeometry();
    const p = new Float32Array(this.position);
    const stretched = p.map((v, i) => (i % 3 === 2 ? -v * length : v * length));
    g.setAttribute('position', new BufferAttribute(stretched, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.setAttribute('position', new BufferAttribute(p, 3));
    g.setAttribute('aux', new BufferAttribute(new Float32Array(this.aux), 3));
    return g;
  }
}

/** Catmull-Rom through the stations. */
function sample(st: readonly Station[], u: number): Station {
  const t = st[0]![0] + (st[st.length - 1]![0] - st[0]![0]) * u;
  let i = 0;
  while (i < st.length - 2 && st[i + 1]![0] < t) i++;
  const p1 = st[i]!;
  const p2 = st[i + 1]!;
  const p0 = st[i - 1] ?? p1;
  const p3 = st[i + 2] ?? p2;
  const f = (t - p1[0]) / (p2[0] - p1[0] || 1);
  const c = (k: 1 | 2 | 3) => {
    const m1 = ((p2[k] - p0[k]) / (p2[0] - p0[0] || 1)) * (p2[0] - p1[0]);
    const m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0] || 1)) * (p2[0] - p1[0]);
    const f2 = f * f;
    const f3 = f2 * f;
    return Math.max(0, (2 * f3 - 3 * f2 + 1) * p1[k] + (f3 - 2 * f2 + f) * m1 + (3 * f2 - 2 * f3) * p2[k] + (f3 - f2) * m2);
  };
  return [t, c(1), c(2), c(3)];
}
