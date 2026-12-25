/** Levels of detail, quantisation and packing of one model. */
import { MeshoptEncoder as enc, MeshoptSimplifier as sim } from 'meshoptimizer';

/** crown: a leaf that carries its light; view: the turning card of a far tree. */
export const KIND = { solid: 0, glass: 1, leaf: 2, bulb: 3, wire: 4, screen: 5, crown: 6, view: 7 };
/** Glass, leaves and wire meshes need a cut-out pipeline; the rest is solid. */
export const isCut = (kind) => kind === KIND.glass || kind === KIND.leaf || kind === KIND.wire;

await Promise.all([enc.ready, sim.ready]);

/** Merge parts { position, normal, uv, index, layer, kind, bend? } into one vertex list, equal vertices joined. */
export function weld(parts) {
  const seen = new Map();
  const v = [];
  const index = [];
  for (const s of parts) {
    const id = s.layer | (s.kind << 10);
    const n = s.position.length / 3;
    const to = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const p = [s.position[i * 3], s.position[i * 3 + 1], s.position[i * 3 + 2]];
      let nr = [s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]];
      const l = Math.hypot(...nr) || 1;
      nr = nr.map((c) => c / l);
      const uv = [s.uv[i * 2], s.uv[i * 2 + 1]];
      const bend = s.bend ? s.bend[i] : 0;
      const key = `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)},${nr.map((c) => Math.round(c * 200))},${Math.round(uv[0] * 8192)},${Math.round(uv[1] * 8192)},${id}`;
      let k = seen.get(key);
      if (k === undefined) {
        seen.set(key, (k = v.length / 10));
        v.push(...p, ...nr, ...uv, id, bend);
      }
      to[i] = k;
    }
    for (let i = 0; i < s.index.length; i += 3) {
      const [a, b, c] = [to[s.index[i]], to[s.index[i + 1]], to[s.index[i + 2]]];
      if (a !== b && b !== c && c !== a) index.push(a, b, c);
    }
  }
  return { v: Float32Array.from(v), index: Uint32Array.from(index) };
}

const area = (v, ix) => {
  let sum = 0;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 10, ix[i + 1] * 10, ix[i + 2] * 10];
    const e = [0, 1, 2].map((k) => v[b + k] - v[a + k]);
    const f = [0, 1, 2].map((k) => v[c + k] - v[a + k]);
    sum += Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) / 2;
  }
  return sum;
};

/** Deviation in metres: the shape's own, plus a share of what happens to normals and texture coordinates. */
export function simplify({ v, index }, triangles, { coarse = false } = {}) {
  const n = v.length / 10;
  const pos = new Float32Array(n * 3);
  const att = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    pos.set(v.subarray(i * 10, i * 10 + 3), i * 3);
    att.set(v.subarray(i * 10 + 3, i * 10 + 8), i * 5);
  }
  const scale = sim.getScale(pos, 3);
  const weights = coarse ? [0.2, 0.2, 0.2, 0.25, 0.25] : [0.5, 0.5, 0.5, 1, 1];
  const goal = triangles * 3;
  const attempt = (flags) => sim.simplifyWithAttributes(index, pos, 3, att, 5, weights, null, goal, 1, flags);
  // Pruning loose bits helps clutter but can swallow a panel or a lattice whole; the reported error tells.
  const tries = [[], ['Prune'], ['Permissive'], ['Permissive', 'Prune']].map((f) => [...attempt(f), f.includes('Prune')]).filter(([ix]) => ix.length > goal * 0.6);
  const fit = tries.filter(([ix]) => ix.length < goal * 1.25);
  let [out, error, pruned] = fit.length ? fit.sort((p, q) => p[1] - q[1])[0] : (tries.sort((p, q) => p[0].length - q[0].length)[0] ?? attempt([]));
  if (out.length > goal * 1.6 && coarse) {
    const [ix, e] = sim.simplifySloppy(index, pos, 3, null, goal, 1);
    if (ix.length > goal * 0.4) [out, error, pruned] = [ix, e, false];
  }
  const [, shape] = sim.simplify(index, pos, 3, Math.max(out.length, 12), 1, []);
  return { v, index: out, error: (pruned ? error : Math.max(Math.min(shape, error), error * 0.12)) * scale };
}

/** Foliage thins out instead: whole leaves go, the rest grow to keep the covered area. */
function thin(mesh, triangles) {
  const { v, index } = mesh;
  const n = v.length / 10;
  const root = new Uint32Array(n).map((_, i) => i);
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  const at = new Map();
  for (let i = 0; i < n; i++) {
    const k = `${v[i * 10].toFixed(4)},${v[i * 10 + 1].toFixed(4)},${v[i * 10 + 2].toFixed(4)}`;
    if (at.has(k)) root[find(i)] = find(at.get(k));
    else at.set(k, i);
  }
  for (let i = 0; i < index.length; i += 3) {
    root[find(index[i])] = find(index[i + 1]);
    root[find(index[i + 1])] = find(index[i + 2]);
  }
  const leaves = new Map();
  for (let i = 0; i < index.length; i += 3) {
    const r = find(index[i]);
    if (!leaves.has(r)) leaves.set(r, []);
    leaves.get(r).push(index[i], index[i + 1], index[i + 2]);
  }
  if (leaves.size < 24) return null;
  const list = [...leaves.values()].map((ix, i) => ({ ix, a: area(v, ix), order: ((i * 0.61803398875) % 1) }));
  const total = list.reduce((s, l) => s + l.a, 0);
  const mean = total / list.length;
  // Big pieces stay longest; among equals the golden ratio spreads the cut evenly.
  list.sort((p, q) => p.order / Math.min(2, p.a / mean + 0.2) - q.order / Math.min(2, q.a / mean + 0.2));
  const keep = [];
  let tris = 0;
  let kept = 0;
  for (const l of list) {
    if (tris + l.ix.length / 3 > triangles && keep.length) break;
    keep.push(l);
    tris += l.ix.length / 3;
    kept += l.a;
  }
  const grow = Math.min(1.9, Math.sqrt(total / Math.max(kept, 1e-9)));
  const out = [];
  const ix = [];
  for (const l of keep) {
    const map = new Map();
    let foot = null;
    let low = Infinity;
    for (const i of l.ix) {
      // Leaves grow from the end nearest the plant's own axis.
      const d = v[i * 10] ** 2 + v[i * 10 + 2] ** 2 + v[i * 10 + 1] ** 2 * 0.25;
      if (d < low) [low, foot] = [d, i];
    }
    for (const i of l.ix) {
      if (!map.has(i)) {
        map.set(i, out.length / 10);
        const w = [...v.subarray(i * 10, i * 10 + 10)];
        for (let k = 0; k < 3; k++) w[k] = v[foot * 10 + k] + (w[k] - v[foot * 10 + k]) * grow;
        out.push(...w);
      }
      ix.push(map.get(i));
    }
  }
  return { v: Float32Array.from(out), index: Uint32Array.from(ix), error: Math.sqrt(mean) * (grow - 1) * 1.2 };
}

/** Simplify to the goal, or less far where that would harm the shape: beyond 2, 5 or 15 % of its size by level. */
function reduce(mesh, goal, most, level) {
  const limit = [0.02, 0.05, 0.15][level] * sim.getScale(Float32Array.from({ length: (mesh.v.length / 10) * 3 }, (_, i) => mesh.v[Math.floor(i / 3) * 10 + (i % 3)]), 3) * 0.5;
  let best = null;
  for (let g = goal; g <= Math.max(goal, most); g *= 1.6) {
    const next = simplify(mesh, Math.round(g), { coarse: level > 0 });
    if (!best || next.error < best.error * 0.8) best = next;
    if (best.error < limit) break;
  }
  return best;
}

/** For things a few pixels large: the goal counts, and of what meets it the closest to the shape. */
export function coarsest({ v, index }, goal) {
  const column = (from, n) => Float32Array.from({ length: (v.length / 10) * n }, (_, i) => v[Math.floor(i / n) * 10 + from + (i % n)]);
  const pos = column(0, 3);
  const flags = [[], ['Prune'], ['Permissive'], ['Permissive', 'Prune']];
  const made = flags.map((f) => sim.simplifyWithAttributes(index, pos, 3, column(3, 5), 5, [0.2, 0.2, 0.2, 0.25, 0.25], null, goal * 3, 1, f)[0]).filter((ix) => ix.length <= goal * 3.6);
  const spots = scatter(v, index, 600);
  const all = [...made.map((ix) => ({ v, index: ix })), ...[1, 0.7].map((k) => faced(v, sim.simplifySloppy(index, pos, 3, null, Math.round(goal * k) * 3, 1)[0]))];
  return all.filter((m) => m.index.length >= 12).map((m) => ({ ...m, error: stray(spots, m) })).sort((p, q) => p.error - q.error)[0];
}

/** Every triangle by itself. Where a corner's normal does not suit the face, it gets the face's. */
function faced(v, ix) {
  const out = [];
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => v.subarray(ix[i + k] * 10, ix[i + k] * 10 + 10));
    const n = cross(minus(b, a), minus(c, a));
    const l = Math.hypot(...n) || 1;
    for (const w of [a, b, c]) {
      const own = (w[3] * n[0] + w[4] * n[1] + w[5] * n[2]) / l > 0.7;
      out.push(...w.subarray(0, 3), ...(own ? w.subarray(3, 6) : n.map((x) => x / l)), ...w.subarray(6));
    }
  }
  return { v: Float32Array.from(out), index: Uint32Array.from(ix.keys()) };
}

const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const corners = (v, ix, i) => [0, 1, 2].map((k) => v.subarray(ix[i + k] * 10, ix[i + k] * 10 + 3));

/** Points spread evenly over a surface. */
function scatter(v, ix, count) {
  const step = area(v, ix) / count;
  const out = [];
  let due = step / 2;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = corners(v, ix, i);
    for (due -= Math.hypot(...cross(minus(b, a), minus(c, a))) / 2; due < 0; due += step) {
      const [s, t] = [(out.length * 0.7548776662) % 1, (out.length * 0.5698402909) % 1];
      const [p, q] = s + t > 1 ? [1 - s, 1 - t] : [s, t];
      out.push([0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * p + (c[k] - a[k]) * q));
    }
  }
  return out;
}

/** How far most of these points are from a surface. */
function stray(spots, { v, index }) {
  const faces = Array.from({ length: index.length / 3 }, (_, i) => corners(v, index, i * 3));
  const far = spots.map((p) => faces.reduce((least, f) => Math.min(least, away(p, f)), Infinity)).sort((x, y) => x - y);
  return far[Math.floor(far.length * 0.95)];
}

/** Distance of a point from a triangle. */
function away(p, [a, b, c]) {
  const n = cross(minus(b, a), minus(c, a));
  const l = Math.hypot(...n);
  const sides = [[a, b], [b, c], [c, a]];
  if (l > 1e-12 && sides.every(([q, r]) => dot(cross(minus(r, q), minus(p, q)), n) >= 0)) return Math.abs(dot(minus(p, a), n)) / l;
  return Math.min(
    ...sides.map(([q, r]) => {
      const e = minus(r, q);
      const t = Math.min(1, Math.max(0, dot(minus(p, q), e) / (dot(e, e) || 1)));
      return Math.hypot(...minus(p, q.map((x, k) => x + e[k] * t)));
    }),
  );
}

/** Levels as separate meshes, finest first; `error` is the deviation in metres. */
export function levels(mesh, triangles, { foliage = false, last = 110 } = {}) {
  const count = mesh.index.length / 3;
  const first = count > triangles * 1.05 ? simplify(mesh, triangles) : { ...mesh, error: 0 };
  const out = [{ ...compact(first), error: 0 }];
  const n0 = out[0].index.length / 3;
  const goals = [0.34, 0.1, 0.028].map((f, i) => Math.max(i === 2 ? Math.min(60, last) : 90, Math.round(n0 * f))).map((g, i) => (i === 2 ? Math.min(g, last) : g));
  for (const [i, goal] of goals.entries()) {
    const have = out.at(-1).index.length / 3;
    if (goal > have * 0.75) continue;
    let next = null;
    if (foliage) next = thin(out[0], goal);
    const from = foliage || mesh.index.length > 6e6 ? out[0] : first;
    if (!next && (foliage || i < 2)) next = reduce(from, goal, have * 0.75, i);
    if (!foliage && i && !(next?.index.length <= goal * 3.9)) next = coarsest(from, goal) ?? next;
    if (!next) continue;
    if (foliage && next.index.length / 3 > goal * 1.6) {
      const more = simplify(next, goal, { coarse: true });
      next = { ...more, error: next.error + more.error };
    }
    if (next.index.length / 3 > have * 0.8) continue;
    out.push({ ...compact(next), error: Math.max(next.error, out.at(-1).error * 1.5, 1e-4) });
  }
  return out;
}

export function compact({ v, index, error }) {
  const ix = Uint32Array.from(index);
  const [remap, unique] = enc.reorderMesh(ix, true, false);
  const w = new Float32Array(unique * 10);
  for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) w.set(v.subarray(i * 10, i * 10 + 10), remap[i] * 10);
  return { v: w, index: ix, error };
}

const oct = ([x, y, z]) => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let [u, v] = [x / s, y / s];
  if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)];
  return [u, v];
};

/**
 * Pack { solid?: levels, cut?: levels }. Vertex, 16 bytes: position u16×3 in the box, layer | kind << 10 | bend << 13,
 * octahedral normal s16×2, uv u16×2 in the uv range. Indices u16, counted from each level's first vertex.
 * `coarse` holds what comes first: the levels from the third on, and always the last. `fine` holds the rest.
 * Within a file: solid before cut, coarser after finer; vertices, then indices, meshopt-encoded.
 * info: box [lo, size], uv [lo, span], radius, and per stream [vertices, indices, error, vertex bytes, index bytes] by level.
 */
export function pack(streams) {
  const all = Object.values(streams).flat();
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  const t0 = [Infinity, Infinity];
  const t1 = [-Infinity, -Infinity];
  for (const { v } of all)
    for (let i = 0; i < v.length; i += 10) {
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], v[i + k]);
        hi[k] = Math.max(hi[k], v[i + k]);
      }
      for (let k = 0; k < 2; k++) {
        t0[k] = Math.min(t0[k], v[i + 6 + k]);
        t1[k] = Math.max(t1[k], v[i + 6 + k]);
      }
    }
  const size = lo.map((c, k) => Math.max(1e-4, hi[k] - c));
  const span = t0.map((c, k) => Math.max(1e-4, t1[k] - c));
  const center = lo.map((c, k) => c + size[k] / 2);
  let radius = 0;
  const files = { coarse: [], fine: [] };
  const info = {};
  for (const stream of ['solid', 'cut']) {
    if (!streams[stream]?.length) continue;
    info[stream] = streams[stream].map(({ v, index, error }, level, list) => {
      const n = v.length / 10;
      if (n > 65535) throw new Error('level too large');
      const vb = new DataView(new ArrayBuffer(n * 16));
      for (let i = 0; i < n; i++) {
        const o = i * 16;
        const p = v.subarray(i * 10, i * 10 + 10);
        radius = Math.max(radius, Math.hypot(p[0] - center[0], p[1] - center[1], p[2] - center[2]));
        for (let k = 0; k < 3; k++) vb.setUint16(o + k * 2, Math.round(((p[k] - lo[k]) / size[k]) * 65535), true);
        // Leaves of a crown have light 0..255 in front of the point of their bend; it goes to the low bits of the normal.
        const crown = p[8] >> 10 === KIND.crown;
        const bend = crown ? p[9] % 1 : Math.min(1, p[9]);
        vb.setUint16(o + 6, p[8] | (Math.round(bend * 7) << 13), true);
        oct([p[3], p[4], p[5]]).forEach((c, k) => {
          const n = Math.round(c * 32767);
          vb.setInt16(o + 8 + k * 2, crown ? (n & ~15) | ((Math.floor(p[9]) >> (k * 4)) & 15) : n, true);
        });
        for (let k = 0; k < 2; k++) vb.setUint16(o + 12 + k * 2, Math.round(((p[6 + k] - t0[k]) / span[k]) * 65535), true);
      }
      const vz = n ? enc.encodeVertexBuffer(new Uint8Array(vb.buffer), n, 16) : new Uint8Array(0);
      const iz = n ? enc.encodeIndexBuffer(new Uint8Array(Uint16Array.from(index).buffer), index.length, 2) : new Uint8Array(0);
      files[level < Math.min(2, list.length - 1) ? 'fine' : 'coarse'].push(vz, iz);
      return [n, index.length, +error.toPrecision(3), vz.length, iz.length];
    });
  }
  const r = (l) => l.map((c) => +c.toFixed(5));
  return { coarse: Buffer.concat(files.coarse), fine: Buffer.concat(files.fine), info: { box: r([...lo, ...size]), uv: r([...t0, ...span]), radius: +radius.toFixed(4), ...info } };
}
