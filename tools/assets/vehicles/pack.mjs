/** Levels of one craft as compressed files that open with the numbers needed to read them (src/engine/vehicles/assets.ts). */
import { gunzipSync, gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer';
import { Coat } from '../../../src/engine/vehicles/coats.ts';

/** Coats whose triangles carry a picture, or say which window they are. */
const PICTURED = new Set([Coat.decal, Coat.sign, Coat.screen, Coat.spin, Coat.glass]);
/**
 * A vertex: place (3 × int16, steps of `step`), coat, tone 0..127, normal folded into a square (2 × int16, 0..`FOLD`), openness,
 * edge and hollow 0..31, 0, uv (2 × uint16; without a picture, u is 1 on what is drawn up in flight).
 */
export const STRIDE = 20;
const FOLD = 1023;
/** Metres; finer than any level needs. */
const STEP = 0.0002;
/** Levels in the small file, which is loaded first, and in the large one, which has the one between the second and the third too. */
export const TIERS = { far: [2, 3], near: [0, 1, 4] };

const round = (a) => a.map((n) => Math.round(n * 1e4) / 1e4);
/** What can change without modelling anything again. */
export const describe = (craft) => ({ size: craft.size, room: craft.lit, lamps: craft.lamps.map((l) => ({ ...l, at: round(l.at), dir: round(l.dir.map((n) => n / Math.hypot(...l.dir))) })) });

/** Length of the numbers, the numbers as JSON, then vertices and indices, zipped. */
export function bind(info, body) {
  const text = Buffer.from(JSON.stringify(info));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  return gzipSync(Buffer.concat([length, text, body]), { level: 9 });
}
export function open(zipped) {
  const file = gunzipSync(zipped);
  const at = 4 + file.readUInt32LE(0);
  return { info: JSON.parse(file.toString('utf8', 4, at)), body: file.subarray(at) };
}

const within = (v, low, high) => Math.max(low, Math.min(high, v));
/** A direction as a point of the octahedron unfolded into a square. */
function fold(x, y, z) {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const [a, b] = [x / s, y / s];
  return z >= 0 ? [a, b] : [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
}

function tier(craft, first, levels, step) {
  const [verts, indices, ranges] = [[], [], []];
  let [base, start] = [0, 0];
  for (const m of levels) {
    const parts = {};
    for (const [key, clear] of [['solid', false], ['glass', true]]) {
      const tris = [];
      for (let i = 0; i < m.index.length; i += 3) if ((m.material[m.index[i]] === Coat.glass) === clear) tris.push(m.index[i], m.index[i + 1], m.index[i + 2]);
      const index = Uint32Array.from(tris);
      if (!index.length) {
        parts[key] = [start, 0];
        continue;
      }
      const [remap, unique] = MeshoptEncoder.reorderMesh(index, true, true);
      const data = new DataView(new ArrayBuffer(unique * STRIDE));
      for (let from = 0; from < remap.length; from++) {
        const to = remap[from];
        if (to === 0xffffffff) continue;
        const o = to * STRIDE;
        for (let c = 0; c < 3; c++) data.setInt16(o + c * 2, Math.round(m.position[from * 3 + c] / step), true);
        fold(...m.normal.subarray(from * 3, from * 3 + 3)).forEach((v, c) => data.setInt16(o + 8 + c * 2, Math.round(v * FOLD), true));
        const [open, edge, hollow, tone] = m.wear.subarray(from * 4, from * 4 + 4).map((v) => within(v, 0, 1));
        data.setUint8(o + 6, m.material[from]);
        data.setUint8(o + 7, Math.round(tone * 127));
        [open, edge, hollow].forEach((v, c) => data.setUint8(o + 12 + c, Math.round(v * 31)));
        if (!PICTURED.has(m.material[from])) {
          if (m.gear[from]) data.setUint16(o + 16, 65535, true);
          continue;
        }
        const uv = [m.uv[from * 2], m.uv[from * 2 + 1]].map((k) => (m.material[from] === Coat.spin ? k * 0.5 + 0.5 : k));
        uv.forEach((v, c) => data.setUint16(o + 16 + c * 2, Math.round(within(v, 0, 1) * 65535), true));
      }
      verts.push(new Uint8Array(data.buffer));
      indices.push(index.map((i) => i + base));
      parts[key] = [start, index.length];
      base += unique;
      start += index.length;
    }
    ranges.push({ ...parts, off: Math.round(m.off * 1e5) / 1e5 });
  }
  const index = new Uint32Array(start);
  let at = 0;
  for (const i of indices) {
    index.set(i, at);
    at += i.length;
  }
  const v = MeshoptEncoder.encodeVertexBufferLevel(Buffer.concat(verts), base, STRIDE, 3);
  const i = MeshoptEncoder.encodeIndexBuffer(new Uint8Array(index.buffer), index.length, 4);
  return bind({ ...describe(craft), step, first, vertices: base, indices: start, split: v.length, levels: ranges }, Buffer.concat([v, i]));
}

/** The files of a craft by tier. */
export async function pack(craft, levels) {
  await MeshoptEncoder.ready;
  const most = Math.max(...levels.map((m) => m.position.reduce((a, v) => Math.max(a, Math.abs(v)), 0)));
  const step = Math.max(STEP, most / 32767);
  return Object.fromEntries(Object.entries(TIERS).map(([key, list]) => [key, tier(craft, list[0], list.flatMap((i) => levels[i] ?? []), step)]));
}
