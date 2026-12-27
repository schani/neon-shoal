// Puts a cut of cloth on a body: sewn round it as modelled, then worn: arms lowered, a few steps, standing. What comes back is brought into the modelled pose by the same bones.
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { BONES } from '../people/rig.mjs';
import { smooth } from '../people/pix.mjs';
import { dress } from '../people/shell.mjs';
import { between, body, GAP, INDEX, matrices, motion, posed } from './body.mjs';
import { Cloth, finer, Skin } from './cloth.mjs';
import { begin, doubled, gathered, measures } from './coats.mjs';
import { along, mesh } from './pattern.mjs';

/** Metres between clothes and rain wear, and where it stands off further. */
const [CLEAR, MORE] = [0.009, 0.007];
/** A bun would show in every hood: from the back of the head on, hair lies as close as this about a middle, in metres from the eyes. */
const COMBED = { f: { middle: [0, 0.012, -0.081], size: [0.09, 0.122, 0.104] } };
function combed({ pos, ...rest }, eye, { middle, size }) {
  const o = [0, eye[1] + middle[1], eye[2] + middle[2]];
  const out = pos.slice();
  for (let v = 0; v < pos.length; v += 3) {
    if (pos[v + 1] < eye[1] - 0.045 || pos[v + 2] > o[2] - 0.04) continue;
    const r = Math.hypot(...[0, 1, 2].map((k) => (pos[v + k] - o[k]) / size[k]));
    if (r > 1) for (let k = 0; k < 3; k++) out[v + k] = o[k] + (pos[v + k] - o[k]) / r;
  }
  return { pos: out, ...rest };
}
const ease = (t) => t * t * (3 - 2 * t);

export async function figure(raw, cache, sex) {
  await MeshoptSimplifier.ready;
  let b = await body(raw, cache, sex);
  const moves = motion(raw, cache, sex, b.bind);
  const m = measures(b);
  const hair = COMBED[sex];
  // The skin lies GAP outside.
  if (hair) b = { ...combed(b, m.eye, { ...hair, size: hair.size.map((s) => s + GAP) }), clothed: combed(b.clothed, m.eye, hair) };
  const pos = Float32Array.from(b.pos);
  const [few] = MeshoptSimplifier.simplify(Uint32Array.from(b.tris), pos, 3, 9000 * 3, 0.01);
  const thick = Array.from({ length: pos.length / 3 }, (_, i) => {
    const [x, y, z] = [Math.abs(pos[i * 3]), pos[i * 3 + 1], pos[i * 3 + 2]];
    const elbow = Math.hypot(x - m.elbow[0], y - m.elbow[1], z - m.elbow[2]) < 0.09;
    const chest = x < 0.2 && y > m.arm[1] - 0.25 && y < m.arm[1] - 0.02;
    const hand = x > m.wrist[0] - 0.02 && y < m.wrist[1] + 0.05 && y > m.wrist[1] - 0.25;
    return CLEAR + (elbow || chest || hand ? MORE : 0) - GAP;
  });
  return { ...b, moves, m, tris: few, thick };
}

const LEGS = new Set(['L_Thigh', 'R_Thigh', 'L_Calf', 'R_Calf'].map((n) => INDEX.get(n)));
const named = (c, match) => {
  const own = new Set(BONES.flatMap(([n], i) => (match.test(n) ? [i] : [])));
  const out = [];
  for (let i = 0; i < c.tris.length; i += 3) if (own.has(c.bone[c.tris[i] * 4])) out.push(c.tris[i], c.tris[i + 1], c.tris[i + 2]);
  return out;
};
/**
 * Weights of cloth from the body beneath, as people dress rain wear: what hangs over the legs hangs from the hips. `arm`: how far each point is part of a sleeve,
 * for arms hang close to a side they do not carry; from the armpits `pit` up cloth follows what it lies on; `high`: whether a hood is on the head.
 */
export function worn(at, tris, c, arm, high, pit) {
  const head = high ? '|Head' : '';
  const [trunk, sleeve, close] = [[`Pelvis|Spine|Neck|Clavicle|Thigh|Calf${head}`, 7], ['Clavicle|UpperArm|Forearm|Hand', 7], [`Spine|Neck|Clavicle|UpperArm${head}`, 3]].map(([match, passes]) => dress(at, tris, c, named(c, new RegExp(match)), passes));
  const out = { bone: new Uint8Array((at.length / 3) * 4), weight: new Float32Array((at.length / 3) * 4) };
  trunk.forEach((w, v) => {
    const all = new Map();
    const lies = smooth(pit + 0.02, pit + 0.09, at[v * 3 + 1]);
    for (const [from, part] of [[w, (1 - arm[v]) * (1 - lies)], [sleeve[v], arm[v] * (1 - lies)], [close[v], lies]]) if (part > 0) for (const [i, x] of from) all.set(LEGS.has(i) ? 0 : i, (all.get(LEGS.has(i) ? 0 : i) ?? 0) + x * part);
    const top = [...all].sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = top.reduce((s, [, x]) => s + x, 0) || 1;
    top.forEach(([i, x], k) => {
      out.bone[v * 4 + k] = i;
      out.weight[v * 4 + k] = x / sum;
    });
  });
  return out;
}

/** How many points of cloth lie as deep in a body as its clothes. */
function caught(x, skin) {
  const o = new Float64Array(7);
  let n = 0;
  for (let v = 0; v < x.length; v += 3) if (skin.plane(x[v], x[v + 1], x[v + 2], o, 0) && o[3] - o[0] * x[v] - o[1] * x[v + 1] - o[2] * x[v + 2] > CLEAR) n++;
  return n;
}

/**
 * `levels`: metres between points and steps in a frame, coarse first; `hood`: up, or down on the back; `cloth(sewn)`: what it is made of, as `Cloth` takes it; `on`: told after each stage.
 */
export function drape(cut, b, { levels = [[0.03, 10], [0.018, 12], [0.0105, 16]], hood = 'up', cloth: how = () => ({}), on = () => {} } = {}) {
  const skin = new Skin(b.tris, b.pos.length / 3, b.thick);
  const at = (pose) => posed(b.pos, b.bone, b.weight, matrices(b.bind, pose));
  const { rest, stand, walk } = b.moves;
  const still = Float64Array.from(b.pos);
  let sewn = null;
  let x = null;
  let cloth = null;
  const weave = (h) => {
    const next = mesh(cut.pieces, h);
    x = sewn ? finer(sewn, x, next) : begin(cut, next);
    sewn = next;
    const twice = doubled(cut, sewn);
    cloth = new Cloth(sewn, x, { apart: Math.min(0.006, h * 0.6), stiff: (p, q) => Math.min(twice(p), twice(q)), gather: gathered(cut, sewn, hood === 'up' ? 0.9 : 1), friction: hood === 'up' ? 0.8 : 0.3, ...how(sewn) });
  };
  const [[h0, s0], [h1, s1], [h2, s2]] = levels;
  let now = still;
  const tell = (what) => on(what, cloth, caught(cloth.x, skin));
  // Sewn round the body, slowly, so that no thread is pulled through it.
  weave(h0);
  skin.moved(still);
  for (let f = 0; f < 90; f++) cloth.frame(skin, 1 / 240, 3, { drag: 1e-4, gravity: 0.1, soft: 400 * (1 - f / 90) ** 2 + 1 });
  for (let f = 0; f < 40; f++) cloth.frame(skin, 1 / 60, s0, { drag: 0.05 });
  if (hood === 'down') {
    const own = new Map();
    sewn.flat.forEach(([u, v], c) => {
      if (cut.pieces[sewn.piece[c]].name[0] === 'h') own.set(sewn.of[c], Math.min(1, along(cut.cap.fore, u, v) / 0.15));
    });
    // Off the head and behind the neck, however much of it catches.
    const over = () => [...own.keys()].some((i) => cloth.x[i * 3 + 1] > b.m.eye[1]);
    for (let f = 0; f < 300 && (f < 60 || over()); f++) cloth.frame(skin, 1 / 60, s0, { drag: 0.02, pull: (i) => {
      const k = own.get(i);
      if (!k || cloth.x[i * 3 + 2] < b.m.neck[2] - 0.1 - 0.0004 * Math.max(0, f - 60)) return null;
      const more = 1 + Math.max(0, f - 60) / 60;
      return [0, 11 * k * Math.min(1.6, more), -15 * k * more];
    } });
    for (let f = 0; f < 40; f++) cloth.frame(skin, 1 / 60, s0, { drag: 0.05 });
  }
  x = cloth.x;
  tell('sewn');
  // Arms down, half a round of steps, and to a stand.
  const move = (pose, steps, o) => {
    const next = at(pose);
    skin.moved(next, now);
    now = next;
    cloth.frame(skin, 1 / 60, steps, o);
  };
  const loose = { drag: 0.1 };
  for (let f = 1; f <= 45; f++) move(between(rest, stand, ease(f / 45)), s0, loose);
  x = cloth.x;
  weave(h1);
  const half = Math.floor(walk.length / 2);
  for (let f = 1; f <= 12; f++) move(between(stand, walk[0], ease(f / 12)), s1, loose);
  for (let f = 1; f <= half * 2; f++) move(between(walk[(f - 1) >> 1], walk[f >> 1], f & 1 ? 0.5 : 1), s1, loose);
  for (let f = 1; f <= 18; f++) move(between(walk[half], stand, ease(f / 18)), s1, loose);
  for (let f = 0; f < 25; f++) move(stand, s1, loose);
  x = cloth.x;
  tell('worn');
  weave(h2);
  for (let f = 0; f < 45; f++) move(stand, s2, { drag: f < 25 ? 0.1 : 0.01 });
  x = cloth.x;
  tell('done');
  return { sewn, x, tris: cloth.tris, stand: matrices(b.bind, stand) };
}

/** Back from a pose to how the body is modelled: every point and normal by the inverse of what its bones do to it. */
export function unposed(x, normal, { bone, weight }, matrix) {
  const pos = new Float64Array(x.length);
  const nrm = new Float64Array(x.length);
  for (let v = 0; v < x.length / 3; v++) {
    const m = new Float64Array(12);
    for (let k = 0; k < 4; k++) {
      const w = weight[v * 4 + k];
      const e = matrix[bone[v * 4 + k]];
      if (w) for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) m[c * 3 + r] += w * e[c * 4 + r];
    }
    const [a, b, c, d, e, f, g, h, i] = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
    const [px, py, pz] = [x[v * 3] - m[9], x[v * 3 + 1] - m[10], x[v * 3 + 2] - m[11]];
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    pos[v * 3] = ((e * i - f * h) * px + (c * h - b * i) * py + (b * f - c * e) * pz) / det;
    pos[v * 3 + 1] = ((f * g - d * i) * px + (a * i - c * g) * py + (c * d - a * f) * pz) / det;
    pos[v * 3 + 2] = ((d * h - e * g) * px + (b * g - a * h) * py + (a * e - b * d) * pz) / det;
    const [nx, ny, nz] = [normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]];
    const t = [a * nx + d * ny + g * nz, b * nx + e * ny + h * nz, c * nx + f * ny + i * nz];
    const l = Math.hypot(...t) || 1;
    for (let k = 0; k < 3; k++) nrm[v * 3 + k] = t[k] / l;
  }
  return { pos, nrm };
}
