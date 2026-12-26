/** node tools/assets/vehicles/stats.mjs [names...]: size of a published model and its triangles by coat and level. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import { Coat } from '../../../src/engine/vehicles/coats.ts';
import { open, STRIDE, TIERS } from './pack.mjs';

const DIR = resolve(import.meta.dirname, '../../../public/assets/vehicles');
const all = readdirSync(DIR).filter((f) => f.endsWith('.far.craft')).map((f) => f.slice(0, -10));
await MeshoptDecoder.ready;
for (const name of process.argv.length > 2 ? process.argv.slice(2) : all) {
  const [table, sizes, totals] = [{}, [], []];
  for (const key in TIERS) {
    const file = readFileSync(join(DIR, `${name}.${key}.craft`));
    const { info: f, body } = open(file);
    const v = new Uint8Array(f.vertices * STRIDE);
    const i = new Uint8Array(f.indices * 4);
    MeshoptDecoder.decodeVertexBuffer(v, f.vertices, STRIDE, body.subarray(0, f.split));
    MeshoptDecoder.decodeIndexBuffer(i, f.indices, 4, body.subarray(f.split));
    const index = new Uint32Array(i.buffer);
    f.levels.forEach((l, k) => {
      const at = k < 2 ? f.first + k : 4;
      totals[at] = (l.solid[1] + l.glass[1]) / 3;
      for (const [start, count] of [l.solid, l.glass]) for (let t = start; t < start + count; t += 3) (table[Object.keys(Coat)[v[index[t] * STRIDE + 6]]] ??= [0, 0, 0, 0, 0])[at]++;
    });
    sizes.push((file.length / 1e6).toFixed(2));
  }
  console.log(`${name}: ${sizes.join(' + ')} MB, ${totals.join(' ')}`);
  console.table(table);
}
