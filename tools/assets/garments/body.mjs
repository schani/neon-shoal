// The body a garment is draped on: a closed skin a little outside the clothes and hair of a Rocketbox person, with its bones, at rest and the poses it takes.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { bakeBody } from '../people/bodies.mjs';
import { bakeClip, CLIPS, REACH } from '../people/clips.mjs';
import { BONES, INDEX, MOVED, PARENT } from '../people/rig.mjs';
import { dress, grid, normalsOf, relax } from '../people/shell.mjs';

export const MODELS = { m: ['Business_Male_01', 'walkM', 'idleM'], f: ['Female_Adult_04', 'walkF', 'idleF'] };
/** Metres from the clothes to the skin: wide enough for the grid to find no holes. */
export const GAP = 0.016;

const vec = (a) => new THREE.Vector3(...a);
const turn = (a) => new THREE.Quaternion(...a).normalize();
/** Frames of a clip on a body: where the pelvis is, and how every bone is turned in its parent. */
function frames(bind, { data, count, hip }, list) {
  const stride = data.length / count;
  const lift = bind[0][1] / hip;
  return list.map((f) => ({
    at: [0, 1, 2].map((k) => (data[f * stride + k] / 32767) * REACH * (k === 1 ? lift : 1)),
    local: MOVED.map((_, i) => turn([0, 1, 2, 3].map((k) => data[f * stride + 4 + i * 4 + k] / 32767)).toArray()),
  }));
}
/** The pose a body is modelled in, in the same form. */
const rest = (bind) => ({ at: bind[0].slice(0, 3), local: MOVED.map((_, i) => (i ? turn(bind[PARENT[i]].slice(3)).invert().multiply(turn(bind[i].slice(3))) : turn(bind[0].slice(3))).toArray()) });
/** A pose between two others. */
export const between = (a, b, t) => ({ at: a.at.map((v, k) => v + (b.at[k] - v) * t), local: a.local.map((q, i) => turn(q).slerp(turn(b.local[i]), t).toArray()) });
/** Matrices that bring every bone from rest into a pose. */
export function matrices(bind, { at, local }) {
  const world = [];
  return BONES.map((_, i) => {
    const [p, q] = [vec(bind[i].slice(0, 3)), turn(bind[i].slice(3))];
    const up = PARENT[i];
    if (up < 0) world.push({ p: vec(at), q: turn(local[0]) });
    else {
      const [pp, pq] = [vec(bind[up].slice(0, 3)), turn(bind[up].slice(3)).invert()];
      const own = i < MOVED.length ? turn(local[i]) : pq.clone().multiply(q);
      world.push({ p: p.clone().sub(pp).applyQuaternion(pq).applyQuaternion(world[up].q).add(world[up].p), q: world[up].q.clone().multiply(own) });
    }
    const way = world[i].q.clone().multiply(q.clone().invert());
    return new THREE.Matrix4().makeRotationFromQuaternion(way).setPosition(world[i].p.clone().sub(p.clone().applyQuaternion(way))).elements.slice();
  });
}

/** Points moved by the bones they hang on. */
export function posed(pos, bone, weight, matrices) {
  const out = new Float64Array(pos.length);
  for (let v = 0; v < pos.length / 3; v++) {
    const [x, y, z] = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    for (let k = 0; k < 4; k++) {
      const w = weight[v * 4 + k];
      if (!w) continue;
      const m = matrices[bone[v * 4 + k]];
      for (let a = 0; a < 3; a++) out[v * 3 + a] += w * (m[a] * x + m[4 + a] * y + m[8 + a] * z + m[12 + a]);
    }
  }
  return out;
}

export async function body(raw, cache, sex) {
  mkdirSync(cache, { recursive: true });
  const file = join(cache, `body-${sex}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file));
  const [name] = MODELS[sex];
  const b = await bakeBody(join(raw, 'av', name), name);
  const { around, blur, surface } = grid({ H: 0.0105, LO: [-0.86, -0.06, -0.36], N: [164, 188, 66], FAR: 0.05 });
  // Fingers would only catch.
  const kept = [];
  for (let i = 0; i < b.tris.length; i += 3) if (!/Finger/.test(BONES[b.bone[b.tris[i] * 4]][0])) kept.push(b.tris[i], b.tris[i + 1], b.tris[i + 2]);
  const field = around(b.pos, [...kept, ...b.cards], () => GAP);
  blur(field, 1);
  const skin = surface(field);
  relax(skin, 2);
  const weights = dress(skin.pos, skin.tris, b, kept, 3);
  const four = weights.map((w) => {
    const top = [...w].sort((p, q) => q[1] - p[1]).slice(0, 4);
    const sum = top.reduce((s, [, v]) => s + v, 0);
    return [0, 1, 2, 3].map((k) => (top[k] ? [top[k][0], top[k][1] / sum] : [0, 0]));
  });
  const out = {
    name, sex, bind: b.bind, height: b.height,
    pos: Array.from(skin.pos, (v) => +v.toFixed(5)), tris: Array.from(skin.tris), bone: four.flat().map(([i]) => i), weight: four.flat().map(([, w]) => +w.toFixed(4)),
    clothed: { pos: Array.from(b.pos, (v) => +v.toFixed(5)), tris: Array.from(b.tris), bone: Array.from(b.bone), weight: Array.from(b.weight) },
  };
  writeFileSync(file, JSON.stringify(out));
  return out;
}

/** Poses: `rest` as modelled, `stand` waiting, `walk` a whole turn of steps, 30 a second. */
export function motion(raw, cache, sex, bind) {
  const file = join(cache, `motion-${sex}.json`);
  if (!existsSync(file)) {
    const [walk, stand] = MODELS[sex].slice(1).map((name) => bakeClip(join(raw, 'anim'), CLIPS.find(([n]) => n === name)));
    writeFileSync(file, JSON.stringify({ rest: rest(bind), stand: frames(bind, stand, [0])[0], walk: frames(bind, walk, Array.from({ length: walk.count }, (_, i) => i)) }));
  }
  return JSON.parse(readFileSync(file));
}
export { INDEX, normalsOf };
