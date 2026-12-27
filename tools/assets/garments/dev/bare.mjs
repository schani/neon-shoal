// node bare.mjs <raw people> <cache> <sex> <out.glb>   The clothed body as modelled, to see things on.
import { body } from '../body.mjs';
import { write } from '../parts.mjs';
import { normals } from '../view.mjs';
const [raw, cache, sex, out] = process.argv.slice(2);
const { clothed } = await body(raw, cache, sex);
write(out, sex, [{ material: 'body', pos: clothed.pos, nrm: Array.from(normals(clothed.pos, clothed.tris)), tris: clothed.tris }]);
