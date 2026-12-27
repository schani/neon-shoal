// From draped cloth to what is handed on: fewer triangles with the normals of the fine ones, the chart raincoats share, and what lies where written into the corners.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { Bvh } from '../people/bvh.mjs';
import { NECK } from '../people/folds.mjs';
import { smooth } from '../people/pix.mjs';
import { INDEX } from '../people/rig.mjs';
import { random } from '../people/shell.mjs';
import { posed } from './body.mjs';
import { unposed, worn } from './drape.mjs';
import { edges } from './coats.mjs';
import { normals } from './view.mjs';

/** The chart of raincoats, as `tailor` in ../people/wardrobe.mjs has it: once round the trunk with the seam behind, or once round a sleeve. */
export function chart({ neck, arm: { arm, elbow } }, pelvis) {
  const shoulder = arm[0] + 0.02;
  const middle = (y) => neck[2] + (pelvis + 0.02 - neck[2]) * smooth(neck[1] - 0.08, neck[1] - 0.35, y);
  return ([x, y, z], sleeve) =>
    sleeve
      ? [(Math.atan2(z - elbow[2], y - (elbow[1] - (Math.abs(x) - elbow[0]) * 0.95)) / (Math.PI * 2) + 0.5) * 0.48, (Math.abs(x) - shoulder) / 1.7 + 0.1]
      : [(Math.atan2(x, z - middle(y)) / (Math.PI * 2) + 0.5) * 0.96, (y + (NECK - neck[1]) * smooth(neck[1] - 0.3, neck[1] - 0.1, y)) / 2.2];
}

/** Evens out what is finer than the cloth can show: a few passes that keep the volume. */
export function even(pos, tris, passes) {
  const n = pos.length / 3;
  const next = Array.from({ length: n }, () => new Set());
  const uses = new Map();
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [tris[i + k], tris[i + ((k + 1) % 3)]];
    next[a].add(b);
    next[b].add(a);
    const key = a < b ? a * n + b : b * n + a;
    uses.set(key, (uses.get(key) ?? 0) + 1);
  }
  // Borders only follow borders.
  const rim = Array.from({ length: n }, () => []);
  for (const [key, c] of uses) if (c === 1) {
    const [a, b] = [Math.floor(key / n), key % n];
    rim[a].push(b);
    rim[b].push(a);
  }
  let p = Float64Array.from(pos);
  for (let i = 0; i < passes * 2; i++) {
    const by = i & 1 ? -0.53 : 0.5;
    const q = p.slice();
    for (let v = 0; v < n; v++) {
      const l = rim[v].length ? rim[v] : [...next[v]];
      if (rim[v].length > 2 || !l.length) continue;
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const o of l) s += p[o * 3 + k];
        q[v * 3 + k] += (s / l.length - p[v * 3 + k]) * by;
      }
    }
    p = q;
  }
  return { pos: p, rim };
}

/** Mean curvature by corner, 1 / metres, positive where it bulges. */
function curved(pos, nrm, tris) {
  const n = pos.length / 3;
  const [sum, all] = [new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) {
    const [a, b] = [tris[i + k], tris[i + ((k + 1) % 3)]];
    const d = [0, 1, 2].map((e) => pos[b * 3 + e] - pos[a * 3 + e]);
    const l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9;
    const c = ((nrm[b * 3] - nrm[a * 3]) * d[0] + (nrm[b * 3 + 1] - nrm[a * 3 + 1]) * d[1] + (nrm[b * 3 + 2] - nrm[a * 3 + 2]) * d[2]) / l2;
    for (const v of [a, b]) (sum[v] += c), all[v]++;
  }
  return sum.map((s, v) => s / (all[v] || 1));
}

/** Of 24 directions around the normal, the share that is open for a hand's width. */
function openness(at, nrm, bvh) {
  const r = random(11);
  const out = new Float32Array(at.length / 3);
  for (let v = 0; v < out.length; v++) {
    const n = [0, 1, 2].map((k) => nrm[v * 3 + k]);
    let free = 0;
    for (let i = 0; i < 24; i++) {
      const [z, a] = [2 * r() - 1, r() * Math.PI * 2];
      const s = Math.sqrt(1 - z * z);
      const d = [n[0] + s * Math.cos(a), n[1] + s * Math.sin(a), n[2] + z];
      const l = Math.hypot(...d) || 1;
      if (!bvh.cast([0, 1, 2].map((k) => at[v * 3 + k] + n[k] * 0.003), d.map((c) => c / l), 0.25, true).length) free++;
    }
    out[v] = free / 24;
  }
  return out;
}

/** `got`: what `drape` returns; `count`: triangles kept. Everything is worked out as it was worn, and then brought back into the modelled pose. */
export function finish(cut, { sewn, x, stand, hood }, body, count, passes = 1) {
  const tris = Uint32Array.from(sewn.tris, (c) => sewn.of[c]);
  const { pos } = even(x, tris, passes);
  const nrm = normals(pos, tris);
  const bend = curved(pos, nrm, tris);
  // What a corner is, by its place on the pattern.
  const [layers, arm, uses] = [0, 0, 0].map(() => new Float32Array(sewn.count));
  const near = edges(cut, sewn);
  sewn.flat.forEach(([u, v], c) => {
    const o = sewn.of[c];
    const [hem, seam] = near(c);
    layers[o] = Math.max(layers[o], hem < 0.024 || seam < 0.007 ? 1 : 0);
    // What hangs over the arms goes where they push it.
    if (cut.pieces[sewn.piece[c]].name[0] !== 'h') arm[o] += cut.hangs ? smooth(0.09, 0.2, Math.abs(pos[o * 3])) : cut.sleeve(Math.abs(u), v);
    uses[o]++;
  });
  const marks = new Float32Array(sewn.count * 5);
  for (let v = 0; v < sewn.count; v++) marks.set([nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2], layers[v], (arm[v] /= uses[v])], v * 5);
  const [kept, error] = count * 3 >= tris.length ? [tris, 0] : MeshoptSimplifier.simplifyWithAttributes(tris, Float32Array.from(pos), 3, marks, 5, [0.35, 0.35, 0.35, 0.02, 0.05], null, count * 3, 0.02, []);
  const own = [...new Set(kept)];
  const number = new Map(own.map((v, i) => [v, i]));
  const few = Uint32Array.from(kept, (v) => number.get(v));
  const three = (from) => Float64Array.from(own.flatMap((v) => [from[v * 3], from[v * 3 + 1], from[v * 3 + 2]]));
  const [p, n] = [three(pos), three(nrm)];
  const { clothed } = body;
  const dressed = posed(clothed.pos, clothed.bone, clothed.weight, stand);
  const open = openness(p, n, new Bvh([...pos, ...dressed], [...tris, ...clothed.tris.map((v) => v + sewn.count)]));
  const skin = worn(p, few, { ...clothed, pos: dressed }, own.map((v) => arm[v]), hood === 'up', posed(body.bind[INDEX.get('L_UpperArm')].slice(0, 3), [INDEX.get('L_Clavicle'), 0, 0, 0], [1, 0, 0, 0], stand)[1] - 0.11);
  const back = unposed(p, n, skin, stand);
  const place = chart(cut, body.bind[0][2]);
  const out = { pos: [], nrm: [], uv: [], color: [], bone: [], weight: [], tris: [] };
  const made = new Map();
  for (let i = 0; i < few.length; i += 3) {
    const t = [few[i], few[i + 1], few[i + 2]];
    const sleeve = !cut.hangs && t.reduce((s, v) => s + arm[own[v]], 0) > 1.5;
    const uvs = t.map((v) => place([0, 1, 2].map((k) => (cut.hangs ? p : back.pos)[v * 3 + k]), sleeve));
    const [span, turn] = sleeve ? [0.24, 0.48] : [0.48, 0.96];
    const wraps = Math.max(...uvs.map((q) => q[0])) - Math.min(...uvs.map((q) => q[0])) > span;
    t.forEach((v, k) => {
      const shift = wraps && uvs[k][0] < span;
      const key = `${v},${sleeve},${shift}`;
      if (!made.has(key)) {
        made.set(key, out.pos.length / 3);
        for (let e = 0; e < 3; e++) out.pos.push(back.pos[v * 3 + e]), out.nrm.push(back.nrm[v * 3 + e]);
        out.uv.push(Math.min(sleeve ? 0.495 : 0.99, uvs[k][0] + (shift ? turn : 0)), uvs[k][1]);
        out.color.push(open[v], layers[own[v]], smooth(18, 75, Math.abs(bend[own[v]])), 1);
        for (let e = 0; e < 4; e++) out.bone.push(skin.bone[v * 4 + e]), out.weight.push(skin.weight[v * 4 + e]);
      }
      out.tris.push(made.get(key));
    });
  }
  return { ...out, error, fine: { pos, nrm, tris, bend, layers, arm } };
}
