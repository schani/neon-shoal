// node pair.mjs <shots> <pictures as JSON: [{ name, cams }]> <glb…>   Software pictures of GLBs together; parts called glow are lit.
import { glb } from '../../people/glb.mjs';
import { view } from '../view.mjs';
const [shots, cams, size, ...files] = process.argv.slice(2);
const look = { glow: [1.6, 1.9, 2], dead: [0.35, 0.35, 0.3], tape: [0.05, 0.05, 0.05], rubber: [0.08, 0.08, 0.08], wire: [0.6, 0.05, 0.05], shell: [0.04, 0.04, 0.05], alloy: [0.5, 0.5, 0.52], steel: [0.3, 0.3, 0.32], lens: [0.02, 0.03, 0.04], skin: [0.5, 0.36, 0.28], nylon: [0.1, 0.1, 0.1], body: [0.5, 0.48, 0.45], webbing: [0.05, 0.05, 0.06], cable: [0.5, 0.08, 0.05], key: [0.3, 0.3, 0.28] };
const things = files.flatMap((f) => glb(f).map((p) => ({ pos: p.tris, nrm: p.nrm, tris: Array.from({ length: p.tris.length / 3 }, (_, i) => i), color: look[p.material] ?? [0.3, 0.3, 0.3], shine: 0.4 })));
view(shots, things, JSON.parse(cams), JSON.parse(size));
