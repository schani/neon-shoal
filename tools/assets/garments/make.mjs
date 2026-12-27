// node make.mjs <raw people> <cache> <out> <kind-sex-hood,…> [levels]   Rain wear: sewn, worn, and written as <out>/<name>/<name>.glb, and as fine as it was draped as <name>_fine.glb. A kept drape is used again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { KINDS } from './coats.mjs';
import { matrices } from './body.mjs';
import { drape, figure } from './drape.mjs';
import { finish } from './finish.mjs';
import { write } from './parts.mjs';

const TRIANGLES = 8000;
const CLEAR = { doubleSided: true, alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorFactor: [0.8, 0.85, 0.9, 0.25], metallicFactor: 0, roughnessFactor: 0.12 } };
const [raw, cache, out, list, levels] = process.argv.slice(2);
export const nameOf = (which) => which.replace(/-up$/, '').replaceAll('-', '_');

export async function make(which) {
  const [kind, sex, hood] = which.split('-');
  const b = await figure(raw, cache, sex);
  const cut = KINDS[kind](b.m);
  const kept = `${cache}/${which}.json`;
  if (!existsSync(kept)) {
    const { sewn: { flat, piece, of, tris, count }, x } = drape(cut, b, { hood, levels: levels && JSON.parse(levels), on: (what, cloth, inside) => console.log(which, what, cloth.count, JSON.stringify(cloth.state()), 'inside', inside) });
    writeFileSync(kept, JSON.stringify({ x: Array.from(x), sewn: { flat, piece, of, tris, count } }));
  }
  const { x, sewn } = JSON.parse(readFileSync(kept));
  const name = nameOf(which);
  mkdirSync(`${out}/${name}`, { recursive: true });
  const [, got] = [['_fine', Infinity], ['', TRIANGLES]].map(([end, count]) => {
    const g = finish(cut, { sewn, x, hood, stand: matrices(b.bind, b.moves.stand) }, b, count);
    write(`${out}/${name}/${name}${end}.glb`, name, [{ material: 'vinyl', ...g }], { vinyl: CLEAR });
    console.log(name + end, g.tris.length / 3, 'triangles', g.pos.length / 3, 'corners, off by', g.error);
    return g;
  });
  return { b, name, got };
}

if (import.meta.url.endsWith(process.argv[1].split('/').at(-1))) for (const which of list.split(',')) await make(which);
