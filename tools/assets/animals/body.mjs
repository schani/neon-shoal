// Everything about a body that vertices carry.
import { Bvh, occlusion } from '../people/bvh.mjs';
import { levels } from '../people/shell.mjs';
import { BONE, BONES } from './models.mjs';
import { add, dot, ease, lines, skin, smooth, sub, unit, weld } from './shape.mjs';

/** The way hair lies along each bone, seen from its start: from the nose back over the trunk, and down. */
const BACK = new Set(['pelvis', 'loin', 'chest', 'neck', 'head']);
const PART = (name) => (name.startsWith('tail') ? 'tail' : name.startsWith('ear') ? 'ears' : name === 'head' ? 'head' : name === 'neck' ? 'neck' : BACK.has(name) ? 'body' : 'legs');

export function bodyOf(model, mesh) {
  const whole = weld(mesh.pos, mesh.tris);
  let soft = smooth(mesh.pos, mesh.tris, whole.at, whole.first.length);
  // Some are modelled inside out.
  if (soft.reduce((s, v, i) => s + v * mesh.nrm[i], 0) < 0) {
    mesh = { ...mesh, tris: mesh.tris.map((_, i) => mesh.tris[i - (i % 3) + [0, 2, 1][i % 3]]) };
    soft = soft.map((v) => -v);
  }
  const lods = levels(mesh.pos, soft, mesh.tris, model.tris);
  const bvh = new Bvh(mesh.pos, mesh.tris);
  const points = whole.first.map((v) => mesh.pos.slice(v * 3, v * 3 + 3));
  const { bone, weight } = skin(model, points, whole.near, bvh);
  const open = occlusion(bvh, points.flat(), Float32Array.from(whole.first.flatMap((v) => [...soft.subarray(v * 3, v * 3 + 3)])));
  const runs = lines(model).map(([a, b], i) => unit(BACK.has(BONES[i][0]) ? sub(a, b) : sub(b, a)));
  const nose = model.spine.at(-1);
  const place = points.map((p, g) => {
    const n = [...soft.subarray(whole.first[g] * 3, whole.first[g] * 3 + 3)];
    let [lie, long] = [[0, 0, 0], 0];
    for (let k = 0; k < 4; k++) {
      const [b, w] = [bone[g * 4 + k], weight[g * 4 + k]];
      lie = add(lie, runs[b], w);
      long += model.hair[PART(BONES[b][0])] * w;
    }
    // On flanks and chest it hangs a little; it stands off the skin nowhere.
    lie = add(lie, [0, -0.35, 0]);
    lie = unit(add(lie, n, -dot(lie, n)));
    const face = Math.hypot(...sub(p, nose));
    const size = Math.hypot(...sub(nose, model.spine[4]));
    // Muzzles are short-haired, noses, soles and the inside of ears bare.
    long *= ease(0.12, 0.75, face / size) * 0.85 + 0.15;
    long *= ease(0.06, 0.16, face / size);
    if (n[1] < -0.6 && p[1] < 0.03) long *= 0.2;
    return { lie, long };
  });
  const count = mesh.pos.length / 3;
  const spread = (width, of) => { const out = new Float32Array(count * width); for (let v = 0; v < count; v++) for (let c = 0; c < width; c++) out[v * width + c] = of(whole.at[v], c); return out; };
  return {
    count, pos: mesh.pos, nrm: soft, uv: mesh.uv, lods,
    bone: spread(4, (g, c) => bone[g * 4 + c]), weight: spread(4, (g, c) => weight[g * 4 + c]),
    flow: spread(3, (g, c) => place[g].lie[c]), hair: spread(1, (g) => place[g].long), ao: spread(1, (g) => open[g]),
  };
}
