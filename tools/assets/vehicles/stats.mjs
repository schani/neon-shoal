/** node tools/assets/vehicles/stats.mjs [names...]: triangles of a published model by coat and level. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import { Coat } from '../../../src/engine/vehicles/coats.ts';
import { open, STRIDE } from './pack.mjs';

const DIR = resolve(import.meta.dirname, '../../../public/assets/vehicles');
const all = readdirSync(DIR).filter((f) => f.endsWith('.craft')).map((f) => f.slice(0, -6));
await MeshoptDecoder.ready;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const { info: f, body: data } = open(readFileSync(join(DIR, `${name}.craft`)));
  const v = new Uint8Array(f.vertices * STRIDE);
  const i = new Uint8Array(f.indices * 4);
  MeshoptDecoder.decodeVertexBuffer(v, f.vertices, STRIDE, data.subarray(0, f.split));
  MeshoptDecoder.decodeIndexBuffer(i, f.indices, 4, data.subarray(f.split));
  const index = new Uint32Array(i.buffer);
  const table = {};
  f.levels.forEach((l, k) => {
    for (const [first, count] of [l.solid, l.glass]) for (let t = first; t < first + count; t += 3) (table[Object.keys(Coat)[v[index[t] * STRIDE + 16]]] ??= [0, 0, 0, 0])[k]++;
  });
  console.log(`${name}: ${(data.length / 1e6).toFixed(2)} MB, ${f.lamps.length} lamps, ${f.levels.map((l) => (l.solid[1] + l.glass[1]) / 3).join(' ')}`);
  console.table(table);
}
