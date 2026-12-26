#!/usr/bin/env node
/**
 * Builds public/assets/animals from the models that fetch.mjs downloads.
 *   node tools/assets/animals/fetch.mjs <raw>
 *   node tools/assets/animals/build.mjs <raw> <out> [shapes | birds]
 * `shapes` leaves the pictures alone, `birds` everything else.
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { Bvh } from '../people/bvh.mjs';
import { bundle, Indices, optimize } from '../people/pack.mjs';
import { random } from '../people/shell.mjs';
import { avif } from '../people/textures.mjs';
import { birds } from './birds.mjs';
import { bodyOf } from './body.mjs';
import { collar, eyes, Part, whiskers } from './extras.mjs';
import { machine, prosthesis, tag } from './machine.mjs';
import { MODELS } from './models.mjs';
import { coat, SIZE } from './paint.mjs';
import { readModel } from './read.mjs';

const [raw, out, only] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
/** Readers never see half a file. */
const save = (name, data) => {
  writeFileSync(join(out, `${name}.part`), data);
  renameSync(join(out, `${name}.part`), join(out, name));
  console.log(name, (data.length / 1e6).toFixed(2), 'MB');
};

/** Metres of the longest hair that fits. */
const HAIR = 0.05;
const s16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
const s8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
const WIDTHS = { pos: 3, nrm: 3, uv: 2, bone: 4, weight: 4, flow: 3, hair: 1, ao: 1, part: 1 };

/** 28 bytes per vertex: position and hair length; normal and occlusion; picture; bones; their shares; the lie of the hair and which part it is of. */
class Vertices {
  count = 0;
  chunks = [];
  add(m, order) {
    const b = Buffer.alloc(order.length * 28);
    order.forEach((v, i) => {
      const o = i * 28;
      const at = (k, c = 0) => m[k][v * WIDTHS[k] + c];
      for (let c = 0; c < 3; c++) {
        b.writeInt16LE(s16(at('pos', c)), o + c * 2);
        b.writeInt8(s8(at('nrm', c)), o + 8 + c);
        b.writeInt8(s8(at('flow', c)), o + 24 + c);
      }
      b.writeInt16LE(s16(at('hair') / HAIR), o + 6);
      b.writeInt8(s8(at('ao')), o + 11);
      for (let c = 0; c < 2; c++) b.writeUInt16LE(Math.round(Math.min(1, Math.max(0, at('uv', c))) * 65535), o + 12 + c * 2);
      const w = [0, 1, 2, 3].map((c) => Math.round(at('weight', c) * 255));
      w[w.indexOf(Math.max(...w))] += 255 - w.reduce((a, c) => a + c, 0);
      for (let c = 0; c < 4; c++) {
        b.writeUInt8(at('bone', c), o + 16 + c);
        b.writeUInt8(w[c], o + 20 + c);
      }
      b.writeInt8(at('part'), o + 27);
    });
    this.chunks.push(b);
    this.count += order.length;
    return this.count - order.length;
  }
  streams() {
    const all = Buffer.concat(this.chunks);
    const cut = (at, size) => {
      const part = new Uint8Array(this.count * size);
      for (let i = 0; i < this.count; i++) part.set(all.subarray(i * 28 + at, i * 28 + at + size), i * size);
      return { count: this.count, size, data: MeshoptEncoder.encodeVertexBuffer(part, this.count, size) };
    };
    return { position: cut(0, 8), normal: cut(8, 4), uv: cut(12, 4), bone: cut(16, 4), weight: cut(20, 4), flow: cut(24, 4) };
  }
}

/** One set of vertices from several. */
function together(parts) {
  const all = Object.fromEntries(Object.keys(WIDTHS).map((k) => [k, []]));
  const firsts = [];
  let count = 0;
  for (const p of parts) {
    firsts.push(count);
    count += p.count;
    for (const k of Object.keys(WIDTHS)) for (let i = 0; i < p.count * WIDTHS[k]; i++) all[k].push(k === 'part' ? p.part : p[k][i]);
  }
  return { ...all, count, firsts };
}

const [vertices, indices, models] = [new Vertices(), new Indices(), {}];
for (const [name, model] of only === 'birds' ? [] : Object.entries(MODELS)) {
  const mesh = model.source && readModel(raw, model);
  const [skins, pieces] = [[], {}];
  if (mesh) {
    // One picture in place of tiles.
    const body = { ...bodyOf(model, mesh), part: Part.skin };
    for (let i = 0; i < body.uv.length; i++) body.uv[i] -= Math.floor(body.uv[i]);
    skins.push(body);
    const bvh = new Bvh(body.pos, body.lods[0]);
    if (!model.eyes.painted) Object.assign(pieces, { eyes: [eyes(model, bvh, [9, 20])], beads: [eyes(model, bvh, [4, 10])], whiskers: [whiskers(model, bvh, random(7))], tag: tag(model, bvh) });
    if (model.collar) pieces.collar = [collar(model, body, bvh)];
    if (model.leg) pieces.leg = prosthesis(model, body, bvh);
  } else for (const [k, detail] of [['near', 2], ['middle', 1], ['far', 0]]) pieces[k] = machine(model, detail);
  const all = together([...skins, ...Object.values(pieces).flat()]);
  let k = skins.length;
  const { eyes: balls = [], beads = [], ...rest } = Object.fromEntries(Object.entries(pieces).map(([name, list]) => [name, list.flatMap((p) => { const first = all.firsts[k++]; return p.tris.map((v) => v + first); })]));
  const lists = mesh ? { shells: skins[0].lods[0], ...(balls.length && { balls }), middle: [...skins[0].lods[1], ...beads], far: skins[0].lods[2], ...rest } : rest;
  const packed = optimize(all.count, Object.values(lists));
  const [first, from] = [vertices.add(all, packed.order), indices.count];
  const { balls: seeing, ...parts } = Object.fromEntries(Object.keys(lists).map((k, i) => [k, [indices.add(packed.lists[i], first)[0] - from, packed.lists[i].length]]));
  // Eyes lie right behind the skin.
  parts.near ??= [parts.shells[0], seeing ? seeing[0] + seeing[1] - parts.shells[0] : parts.shells[1]];
  models[name] = {
    parts,
    vertices: [first, packed.order.length],
    indices: [from, indices.count - from],
  };
  console.log(name, packed.order.length, Object.keys(lists).map((k, i) => `${k} ${packed.lists[i].length / 3}`).join(' '));
  if (mesh && only !== 'shapes') {
    const px = coat(model, mesh);
    avif(px, SIZE, SIZE, join(out, name), { quality: 78 });
    avif(px, SIZE, SIZE, join(out, `${name}.s`), { quality: 65, scale: 0.25 });
  }
}
if (only !== 'birds') {
  const { table, data } = bundle({ ...vertices.streams(), index: indices.stream(2) });
  save('animals.bin', data);
  save('animals.json', JSON.stringify({ hair: HAIR, streams: table, models }));
}
const flock = birds();
save('birds.bin', flock.data);
save('birds.json', JSON.stringify(flock.info));
