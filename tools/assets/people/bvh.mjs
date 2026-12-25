/** Rays against one mesh, for baked occlusion and for fitting clothes. */
export class Bvh {
  constructor(pos, tris) {
    this.pos = pos;
    this.tris = Uint32Array.from(tris);
    const n = tris.length / 3;
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    this.mid = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) this.mid[i * 3 + a] = (pos[tris[i * 3] * 3 + a] + pos[tris[i * 3 + 1] * 3 + a] + pos[tris[i * 3 + 2] * 3 + a]) / 3;
    this.nodes = [];
    this.build(0, n);
  }
  build(from, to) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++)
      for (let c = 0; c < 3; c++)
        for (let a = 0; a < 3; a++) {
          const v = this.pos[this.tris[this.order[i] * 3 + c] * 3 + a];
          if (v < lo[a]) lo[a] = v;
          if (v > hi[a]) hi[a] = v;
        }
    const node = { lo, hi, from, to, left: null, right: null };
    if (to - from > 6) {
      const ext = hi.map((v, a) => v - lo[a]);
      const axis = ext.indexOf(Math.max(...ext));
      const part = this.order.slice(from, to).sort((a, b) => this.mid[a * 3 + axis] - this.mid[b * 3 + axis]);
      this.order.set(part, from);
      const m = (from + to) >> 1;
      node.left = this.build(from, m);
      node.right = this.build(m, to);
    }
    if (from === 0 && to === this.order.length) this.root = node;
    return node;
  }
  /** Every hit along a ray within `far`, as [distance, triangle, u, v]; only the first one found when `any`. */
  cast(o, d, far, any = false) {
    const { pos, tris, order } = this;
    const inv = d.map((v) => 1 / (Math.abs(v) < 1e-9 ? 1e-9 : v));
    const hits = [];
    const stack = [this.root];
    while (stack.length) {
      const n = stack.pop();
      let t0 = 0;
      let t1 = far;
      for (let a = 0; a < 3; a++) {
        const p = (n.lo[a] - o[a]) * inv[a];
        const q = (n.hi[a] - o[a]) * inv[a];
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 > t1) continue;
      if (n.left) {
        stack.push(n.left, n.right);
        continue;
      }
      for (let i = n.from; i < n.to; i++) {
        const t = order[i];
        const [a, b, c] = [tris[t * 3] * 3, tris[t * 3 + 1] * 3, tris[t * 3 + 2] * 3];
        const e1x = pos[b] - pos[a], e1y = pos[b + 1] - pos[a + 1], e1z = pos[b + 2] - pos[a + 2];
        const e2x = pos[c] - pos[a], e2y = pos[c + 1] - pos[a + 1], e2z = pos[c + 2] - pos[a + 2];
        const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = o[0] - pos[a], sy = o[1] - pos[a + 1], sz = o[2] - pos[a + 2];
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
        const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) / det;
        if (h > 1e-5 && h < far) {
          hits.push([h, t, u, v]);
          if (any) return hits;
        }
      }
    }
    return hits;
  }
}

const DIRS = Array.from({ length: 96 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 96;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.399963) * r, y, Math.sin(i * 2.399963) * r];
});
/** Openness of each vertex to its surroundings, 0..1, within half a metre. */
export function occlusion(bvh, pos, nrm) {
  const out = new Float32Array(pos.length / 3);
  for (let i = 0; i < out.length; i++) {
    const n = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
    const o = [pos[i * 3] + n[0] * 0.004, pos[i * 3 + 1] + n[1] * 0.004, pos[i * 3 + 2] + n[2] * 0.004];
    let sum = 0;
    let all = 0;
    for (const d of DIRS) {
      const c = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
      if (c < 0.05) continue;
      all += c;
      if (!bvh.cast(o, d, 0.45, true).length) sum += c;
    }
    out[i] = sum / all;
  }
  return out;
}
