/** Levels of one craft as a compressed file that opens with the numbers needed to read it (src/engine/vehicles/assets.ts). */
import { MeshoptEncoder } from 'meshoptimizer';
import { Coat } from '../../../src/engine/vehicles/coats.ts';

/** Coats whose triangles carry a picture. */
const PICTURED = new Set([Coat.decal, Coat.sign, Coat.screen, Coat.spin]);
export const STRIDE = 24;

const round = (a) => a.map((n) => Math.round(n * 1e4) / 1e4);
/** What can change without modelling anything again. */
export const describe = (craft) => ({ size: craft.size, room: craft.lit, lamps: craft.lamps.map((l) => ({ ...l, at: round(l.at), dir: round(l.dir.map((n) => n / Math.hypot(...l.dir))) })) });

/** Length of the numbers, the numbers as JSON, then vertices and indices. */
export function bind(info, body) {
  const text = Buffer.from(JSON.stringify(info));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  return Buffer.concat([length, text, body]);
}
export function open(file) {
  const at = 4 + file.readUInt32LE(0);
  return { info: JSON.parse(file.toString('utf8', 4, at)), body: file.subarray(at) };
}

export async function pack(craft, levels) {
  await MeshoptEncoder.ready;
  const scale = Math.max(...levels.flatMap((m) => [m.position.reduce((a, v) => Math.max(a, Math.abs(v)), 0)])) * 1.0001;
  const [verts, indices, ranges] = [[], [], []];
  let [base, first] = [0, 0];
  for (const m of levels) {
    const parts = {};
    for (const [key, clear] of [['solid', false], ['glass', true]]) {
      const tris = [];
      for (let i = 0; i < m.index.length; i += 3) if ((m.material[m.index[i]] === Coat.glass) === clear) tris.push(m.index[i], m.index[i + 1], m.index[i + 2]);
      const index = Uint32Array.from(tris);
      if (!index.length) {
        parts[key] = [first, 0];
        continue;
      }
      const [remap, unique] = MeshoptEncoder.reorderMesh(index, true, true);
      const data = new DataView(new ArrayBuffer(unique * STRIDE));
      const unit = (at, v) => data.setInt16(at, Math.round(Math.max(-1, Math.min(1, v)) * 32767), true);
      const fine = (at, v) => data.setInt16(at, Math.round(Math.max(-1, Math.min(1, v)) * 2047) * 16, true);
      for (let from = 0; from < remap.length; from++) {
        const to = remap[from];
        if (to === 0xffffffff) continue;
        const o = to * STRIDE;
        for (let c = 0; c < 3; c++) {
          unit(o + c * 2, m.position[from * 3 + c] / scale);
          fine(o + 8 + c * 2, m.normal[from * 3 + c]);
        }
        const [open, edge, hollow, tone] = m.wear.subarray(from * 4, from * 4 + 4);
        unit(o + 6, Math.round(tone * 64) / 64);
        fine(o + 14, Math.round(edge * 32) / 32);
        data.setUint8(o + 16, m.material[from]);
        data.setUint8(o + 17, Math.round(open * 63) * 4);
        data.setUint8(o + 18, Math.round(hollow * 63) * 4);
        if (!PICTURED.has(m.material[from])) continue;
        const [u, v] = [m.uv[from * 2], m.uv[from * 2 + 1]].map((k) => (m.material[from] === Coat.spin ? k * 0.5 + 0.5 : k));
        data.setUint16(o + 20, Math.round(Math.max(0, Math.min(1, u)) * 65535), true);
        data.setUint16(o + 22, Math.round(Math.max(0, Math.min(1, v)) * 65535), true);
      }
      verts.push(new Uint8Array(data.buffer));
      indices.push(index.map((i) => i + base));
      parts[key] = [first, index.length];
      base += unique;
      first += index.length;
    }
    ranges.push(parts);
  }
  const vertex = Buffer.concat(verts);
  const index = new Uint32Array(first);
  let at = 0;
  for (const i of indices) {
    index.set(i, at);
    at += i.length;
  }
  const v = MeshoptEncoder.encodeVertexBuffer(vertex, base, STRIDE);
  const i = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4);
  return bind({ ...describe(craft), scale, vertices: base, indices: first, split: v.length, levels: ranges }, Buffer.concat([v, i]));
}
