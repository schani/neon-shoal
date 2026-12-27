// node close.mjs <raw people> <cache> <kind-sex-hood> <out.ppm> [triangles]   Fine cloth beside what is kept of it, close.
import { readFileSync } from 'node:fs';
import { matrices, posed } from '../body.mjs';
import { KINDS } from '../coats.mjs';
import { figure } from '../drape.mjs';
import { finish } from '../finish.mjs';
import { view } from '../view.mjs';
const [raw, cache, which, out, count = 8000] = process.argv.slice(2);
const [kind, sex, hood] = which.split('-');
const b = await figure(raw, cache, sex);
const { x, sewn } = JSON.parse(readFileSync(`${cache}/${which}.json`));
const stand = matrices(b.bind, b.moves.stand);
const got = finish(KINDS[kind](b.m), { sewn, x, hood, stand }, b, +count);
const cam = [{ yaw: 0.4, at: [0.05, 1.32, 0], tall: 0.55, far: 3 }];
const m = posed(got.pos, got.bone, got.weight, stand);
const tip = posed(got.pos.map((v, i) => v + got.nrm[i] * 0.01), got.bone, got.weight, stand);
const look = { color: [0.6, 0.6, 0.55], shine: 0.6 };
view(`${out}-a.ppm`, [{ pos: got.fine.pos, tris: got.fine.tris, ...look }], cam, [900, 900]);
view(`${out}-b.ppm`, [{ pos: m, tris: got.tris, nrm: Float32Array.from(m, (v, i) => (tip[i] - v) * 100), ...look }], cam, [900, 900]);
