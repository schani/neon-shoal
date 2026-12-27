import { glb } from '../../people/glb.mjs';
import { view } from '../view.mjs';
const S = process.argv[2];
for (const n of process.argv.slice(3)) {
  const parts = glb(`${S}/raw/scout/${n}/${n}.glb`);
  const things = parts.map((p) => ({ pos: p.tris, nrm: p.nrm, tris: Array.from({ length: p.tris.length / 3 }, (_, i) => i), color: [0.5, 0.5, 0.5], shine: 0.3 }));
  for (const p of parts) { const lo = [9, 9, 9], hi = [-9, -9, -9]; p.tris.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); console.log(n, p.mesh, p.material, p.tris.length / 9, lo.map((v) => v.toFixed(2)).join(), hi.map((v) => v.toFixed(2)).join()); }
  view(`${S}/shots/scout/g-${n}.ppm`, things, [{ yaw: 0, at: [0, 1.2, 0], tall: 1 }, { yaw: 0.9, at: [0, 1.2, 0], tall: 1 }, { yaw: 3.14, at: [0, 1.2, 0], tall: 1 }], [460, 460]);
}
