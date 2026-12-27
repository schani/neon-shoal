// node look.mjs <raw people> <cache> <out> <kind-sex-hood,…> <levels> <shots>   As make.mjs, with pictures, and as worn for fitting.ts.
import { matrices, posed } from '../body.mjs';
import { make } from '../make.mjs';
import { write } from '../parts.mjs';
import { view } from '../view.mjs';
const [, , , list, , shots] = process.argv.slice(2);
for (const which of list.split(',')) {
  const { b, name, got } = await make(which);
  const { clothed, moves: { walk, stand } } = b;
  const m = matrices(b.bind, stand);
  const parts = (pose) => {
    const k = pose && matrices(b.bind, pose);
    const [p, c] = k ? [posed(clothed.pos, clothed.bone, clothed.weight, k), posed(got.pos, got.bone, got.weight, k)] : [clothed.pos, got.pos];
    const n = k ? posed(got.pos.map((v, i) => v + got.nrm[i] * 0.01), got.bone, got.weight, k).map((v, i) => (v - c[i]) * 100) : got.nrm;
    return [{ pos: p, tris: clothed.tris, color: [0.25, 0.22, 0.2] }, { pos: c, nrm: n, tris: got.tris, color: [0.6, 0.6, 0.55], shine: 0.6 }];
  };
  view(`${shots}-${name}-0.ppm`, parts(stand), [{ yaw: 0 }, { yaw: 0.8 }, { yaw: 1.57 }, { yaw: 3.14 }, { yaw: 0.8, at: [0, 1.5, 0], tall: 0.8, far: 3 }, { yaw: 2.6, at: [0, 1.45, 0], tall: 0.8, far: 3 }]);
  view(`${shots}-${name}-1.ppm`, parts(null), [{ yaw: 0 }, { yaw: 2.6 }]);
  view(`${shots}-${name}-2.ppm`, parts(walk[Math.floor(walk.length * 0.28)]), [{ yaw: 0.4 }, { yaw: 1.57 }]);
  view(`${shots}-${name}-3.ppm`, parts(walk[Math.floor(walk.length * 0.78)]), [{ yaw: 0.4 }, { yaw: 2.6 }]);
  const tip = posed(got.pos.map((v, i) => v + got.nrm[i] * 0.01), got.bone, got.weight, m);
  const p = posed(got.pos, got.bone, got.weight, m);
  write(new URL(`./fit/${name}.glb`, import.meta.url).pathname, name, [{ ...got, bone: null, weight: null, pos: Array.from(p), nrm: Array.from(p, (v, i) => (tip[i] - v) * 100) }]);
}
