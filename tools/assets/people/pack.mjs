// Vertex and index streams for the game: small integers, meshopt-compressed, one file.
import { MeshoptEncoder } from 'meshoptimizer/encoder';

/** Metres of the largest position: steps of 0.15 mm. */
export const POSITION_SCALE = 5;
const s16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));

/** 28 bytes per vertex: position, normal, uv, bones, weights, and flags (layer, region, occlusion, cover). */
export class Vertices {
  constructor() {
    this.chunks = [];
    this.count = 0;
  }
  add({ count, pos, nrm, uv, bone, weight, flag }) {
    const b = Buffer.alloc(count * 28);
    for (let i = 0; i < count; i++) {
      const o = i * 28;
      // Height is measured from one metre, so that everything stays within the scale.
      b.writeInt16LE(s16(pos[i * 3] / POSITION_SCALE), o);
      b.writeInt16LE(s16((pos[i * 3 + 1] - 1) / POSITION_SCALE), o + 2);
      b.writeInt16LE(s16(pos[i * 3 + 2] / POSITION_SCALE), o + 4);
      const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) b.writeInt8(Math.round((nrm[i * 3 + k] / l) * 127), o + 8 + k);
      // Twelve bits; assets.ts widens them again.
      b.writeUInt16LE(Math.round((uv[i * 2] - Math.floor(uv[i * 2])) * 4095), o + 12);
      b.writeUInt16LE(Math.round((uv[i * 2 + 1] - Math.floor(uv[i * 2 + 1])) * 4095), o + 14);
      const w = [0, 1, 2, 3].map((k) => Math.round(weight[i * 4 + k] * 255));
      w[w.indexOf(Math.max(...w))] += 255 - w.reduce((a, c) => a + c, 0);
      for (let k = 0; k < 4; k++) {
        b.writeUInt8(bone[i * 4 + k], o + 16 + k);
        b.writeUInt8(w[k], o + 20 + k);
        b.writeUInt8(flag[i * 4 + k], o + 24 + k);
      }
    }
    this.chunks.push(b);
    const first = this.count;
    this.count += count;
    return first;
  }
  /** One compressed stream per attribute group, of some of the vertices. */
  streams(from, to) {
    const all = Buffer.concat(this.chunks);
    const count = to - from;
    const cut = (at, size) => {
      const out = new Uint8Array(count * size);
      for (let i = 0; i < count; i++) out.set(all.subarray((from + i) * 28 + at, (from + i) * 28 + at + size), i * size);
      return { count, size, data: MeshoptEncoder.encodeVertexBuffer(out, count, size) };
    };
    return { position: cut(0, 8), normal: cut(8, 4), uv: cut(12, 4), bone: cut(16, 4), weight: cut(20, 4), flag: cut(24, 4) };
  }
}

/** Animals: 20 bytes per vertex, two bones each. The last byte holds the part (3 bits) and occlusion (5 bits). */
export function packBeast({ count, pos, nrm, uv, rig, part, ao }, scale) {
  const [position, normal, chart, bones] = [new Int16Array(count * 4), new Int8Array(count * 4), new Uint16Array(count * 2), new Uint8Array(count * 4)];
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      position[i * 4 + k] = s16(pos[i * 3 + k] / scale);
      normal[i * 4 + k] = Math.round(nrm[i * 3 + k] * 127);
    }
    for (let k = 0; k < 2; k++) chart[i * 2 + k] = Math.round((uv[i * 2 + k] - Math.floor(uv[i * 2 + k])) * 65535);
    bones.set([rig[i * 3], rig[i * 3 + 1], Math.round(rig[i * 3 + 2] * 255), part[i] | (Math.round(ao[i] * 31) << 3)], i * 4);
  }
  const stream = (a, size) => ({ count, size, data: MeshoptEncoder.encodeVertexBuffer(new Uint8Array(a.buffer), count, size) });
  return { position: stream(position, 8), normal: stream(normal, 4), uv: stream(chart, 4), rig: stream(bones, 4) };
}

export class Indices {
  constructor() {
    this.parts = [];
    this.ranges = [];
    this.count = 0;
  }
  /** Returns [first index, index count]. */
  add(list, base) {
    const at = [this.count, list.length];
    this.parts.push(Uint32Array.from(list, (v) => v + base));
    this.ranges.push(at);
    this.count += list.length;
    return at;
  }
  stream(from = 0, to = this.count) {
    const all = new Uint32Array(this.count);
    let at = 0;
    for (const p of this.parts) {
      all.set(p, at);
      at += p.length;
    }
    return { count: to - from, size: 4, data: MeshoptEncoder.encodeIndexBuffer(new Uint8Array(all.slice(from, to).buffer), to - from, 4) };
  }
}

/** Puts triangles of the ranges `soon`, and their corners, before all others, so that they can be sent on their own. Ranges change in place. Returns how many vertices and indices come first. */
export function ahead(vertices, indices, soon) {
  const order = [true, false].flatMap((first) => indices.ranges.flatMap((r, i) => (soon.has(r) === first ? [i] : [])));
  const used = new Uint8Array(vertices.count);
  indices.ranges.forEach((r, i) => soon.has(r) && indices.parts[i].forEach((v) => (used[v] = 1)));
  const all = Buffer.concat(vertices.chunks);
  const moved = Buffer.alloc(all.length);
  const to = new Uint32Array(vertices.count);
  let n = 0;
  for (const first of [1, 0]) for (let v = 0; v < vertices.count; v++) if (used[v] === first) all.copy(moved, (to[v] = n++) * 28, v * 28, v * 28 + 28);
  vertices.chunks = [moved];
  indices.parts = order.map((i) => indices.parts[i].map((v) => to[v]));
  indices.ranges = order.map((i) => indices.ranges[i]);
  let at = 0;
  for (const r of indices.ranges) [r[0], at] = [at, at + r[1]];
  return { corners: used.reduce((a, b) => a + b, 0), count: indices.ranges.reduce((a, r) => a + (soon.has(r) ? r[1] : 0), 0) };
}

/** Concatenates streams; the table says where each one lies. */
export function bundle(streams) {
  const table = {};
  const parts = [];
  let at = 0;
  for (const [name, { count, size, data }] of Object.entries(streams)) {
    table[name] = { at, bytes: data.byteLength, count, size };
    parts.push(Buffer.from(data));
    at += data.byteLength;
  }
  return { table, data: Buffer.concat(parts) };
}

/** Order each list for the vertex cache, and vertices by first use. Returns the new lists and, per new vertex, the old one. */
export function optimize(count, lists) {
  const sorted = lists.map((l) => {
    const c = Uint32Array.from(l);
    if (!c.length) return c;
    const [remap] = MeshoptEncoder.reorderMesh(c, true, false);
    const back = new Uint32Array(count);
    remap.forEach((to, from) => to !== 0xffffffff && (back[to] = from));
    return c.map((v) => back[v]);
  });
  const to = new Int32Array(count).fill(-1);
  const order = [];
  for (const l of sorted) for (const v of l) if (to[v] < 0) to[v] = order.push(v) - 1;
  return { order, lists: sorted.map((l) => l.map((v) => to[v])) };
}

/** Rearranged copy of a mesh's attributes. */
export function pick(mesh, order, widths) {
  const out = { ...mesh, count: order.length };
  for (const [k, w] of Object.entries(widths)) {
    const from = mesh[k];
    out[k] = new Float32Array(order.length * w);
    order.forEach((v, i) => {
      for (let c = 0; c < w; c++) out[k][i * w + c] = from[v * w + c];
    });
  }
  return out;
}
