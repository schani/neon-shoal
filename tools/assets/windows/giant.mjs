/**
 * Films one Rocketbox avatar (MIT) for the giant projection: a few recorded motions joined into a scene, a long dress simulated over it.
 *   node tools/assets/windows/giant.mjs <rocketbox folder with av/ and anim/> [avatar]
 * giant.bin: header length (uint32), JSON header, then the arrays it lists, each on a 4-byte boundary. giant.webp: face and body
 * above, hair below, alpha cut out.
 */
import { readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadFbx, THREE } from '../people/rig.mjs';
import { pixels } from '../people/pix.mjs';
import { shrink, writeWebp } from './image.mjs';

const raw = resolve(process.argv[2]);
const AVATAR = process.argv[3] ?? 'Female_Adult_11';
const out = resolve(process.argv[4] ?? join(import.meta.dirname, '../../../public/assets/windows'));
const FPS = 8;
const SIZE = 1024;

/** Holds out a hand over the roofs, walks two steps, crouches to look between them. Seconds of the scene. */
const SCENE = [
  { clip: 'f_idle_look_around_01', at: 0, from: 0.2, fade: 0 },
  { clip: 'f_walk_cool_01', at: 6.4, from: 0.35, fade: 0.55, walks: true },
  { clip: 'f_crouch_gestic', at: 7.9, from: 3.4, fade: 1.4 },
];
const LENGTH = 12.9;
/** Way she faces, in degrees: [second, degrees]. */
const HEADING = [[6, 0], [7.2, -62], [8, -62], [9.3, -18]];
/** Nod and turn of the head on top of the recording while she looks after her hand and for something below: [second, nod, turn]. */
const SEARCH = [[0.3, 0, 0], [2.2, 6, -44], [5.2, 6, -44], [6.4, 0, 0], [8.7, 0, 0], [9.7, 24, 26], [10.7, 26, 22], [12.1, 24, -30], [12.9, 20, -26]];
/** How far the right arm is held out: [second, share]. */
const REACH = [[0.2, 0], [2.4, 1], [5.2, 1], [6.5, 0]];
/** Bones of that arm, what each points with, where to (x to her left, z ahead), and its own turn about that, in degrees: the palm ends up open to the sky. */
const ARM = [['R_UpperArm', 'R_Forearm', [-0.62, -0.62, 0.5], 40], ['R_Forearm', 'R_Hand', [-0.8, 0.22, 0.55], 60], ['R_Hand', 'R_Finger2', [-0.8, -0.02, 0.6], 30]];

const smooth = (t) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};
const keyed = (keys, t, c = 1) => {
  const i = keys.findIndex((k) => k[0] > t);
  if (i === 0) return keys[0][c];
  if (i < 0) return keys.at(-1)[c];
  const [a, b] = [keys[i - 1], keys[i]];
  return a[c] + (b[c] - a[c]) * smooth((t - a[0]) / (b[0] - a[0]));
};

const { root, bones } = loadFbx(join(raw, 'av', AVATAR, `${AVATAR}.fbx`));
const all = [];
root.traverse((o) => o.isBone && all.push(o));
/** How each bone sits on its parent where the skin was fitted. Bones keep this length and, in the face, this turn: the recorded body has other proportions. */
const fitted = new Map();
root.traverse((o) => o.isSkinnedMesh && o.skeleton.bones.forEach((b, i) => fitted.set(b, o.skeleton.boneInverses[i].clone().invert())));
const rest = all.map((b) => {
  const [p, q, s] = [b.position.clone(), b.quaternion.clone(), new THREE.Vector3()];
  if (fitted.has(b) && fitted.has(b.parent)) fitted.get(b.parent).clone().invert().multiply(fitted.get(b)).decompose(p, q, s);
  return { p, q, carried: /Bip01$|Pelvis$/.test(b.name) };
});
const face = new Set();
bones.get('Head').traverse((o) => o !== bones.get('Head') && face.add(o));
const CM = 0.01;

const reels = SCENE.map((s) => {
  const { root: r } = loadFbx(join(raw, 'anim', `${s.clip}.max.fbx`));
  const clip = r.animations[0];
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  return { ...s, clip, mixer };
});

const spot = (name, to = new THREE.Vector3()) => to.setFromMatrixPosition(bones.get(name).matrixWorld);
const hip = new THREE.Vector3();
/** Local turn and place of every bone, and how far the walk has come, in cm. */
function take(reel, t) {
  const time = reel.from + t - reel.at;
  reel.mixer.setTime(((time % reel.clip.duration) + reel.clip.duration) % reel.clip.duration);
  root.updateMatrixWorld(true);
  const trunk = all[0];
  if (reel.walks) {
    // Travel is added along the way she faces.
    spot('Pelvis', hip);
    const inv = trunk.parent.matrixWorld.clone().invert();
    trunk.position.applyMatrix4(trunk.parent.matrixWorld);
    trunk.position.z -= hip.z;
    trunk.position.applyMatrix4(inv);
  }
  return all.map((b, i) => ({ q: (face.has(b) ? rest[i].q : b.quaternion).clone(), p: (rest[i].carried ? b.position : rest[i].p).clone() }));
}

const walk = reels.find((r) => r.walks);
walk.mixer.setTime(0);
root.updateMatrixWorld(true);
const z0 = spot('Pelvis').z;
walk.mixer.setTime(walk.clip.duration - 1e-3);
root.updateMatrixWorld(true);
const PACE = ((spot('Pelvis').z - z0) * CM) / walk.clip.duration;

const stage = new THREE.Group();
stage.add(root);
const place = new THREE.Vector3();
let played = 0;
const UP = new THREE.Vector3(0, 1, 0);
/** Turn a bone in the world on top of its pose. */
function swing(b, turn) {
  const up = b.parent.getWorldQuaternion(new THREE.Quaternion());
  b.quaternion.premultiply(up.clone().invert().multiply(turn).multiply(up));
  b.updateMatrixWorld(true);
}
/** Pose the avatar for a moment of the scene; moments must come in order. */
function pose(t) {
  let mix = null;
  let going = 0;
  stage.position.set(0, 0, 0);
  stage.rotation.set(0, 0, 0);
  stage.updateMatrixWorld(true);
  for (const reel of reels) {
    if (t < reel.at && mix) break;
    const w = mix ? smooth((t - reel.at) / reel.fade) : 1;
    going = going * (1 - w) + (reel.walks ? w : 0);
    const next = take(reel, t);
    mix = mix ? next.map(({ q, p }, i) => ({ q: mix[i].q.clone().slerp(q, w), p: mix[i].p.clone().lerp(p, w) })) : next;
  }
  all.forEach((b, i) => {
    b.quaternion.copy(mix[i].q);
    b.position.copy(mix[i].p);
  });
  const yaw = (keyed(HEADING, t) * Math.PI) / 180;
  place.x += Math.sin(yaw) * PACE * going * (t - played);
  place.z += Math.cos(yaw) * PACE * going * (t - played);
  played = t;
  stage.position.copy(place).divideScalar(CM);
  stage.rotation.y = yaw;
  stage.updateMatrixWorld(true);
  // Neck and head share the search.
  const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const turn = new THREE.Quaternion().setFromAxisAngle(UP, (keyed(SEARCH, t, 2) * Math.PI) / 360).multiply(new THREE.Quaternion().setFromAxisAngle(side, (keyed(SEARCH, t, 1) * Math.PI) / 360));
  for (const name of ['Neck', 'Head']) swing(bones.get(name), turn);
  const out = keyed(REACH, t);
  if (!out) return;
  for (const [name, next, [x, y, z], twist] of ARM) {
    const from = spot(next).sub(spot(name)).normalize();
    const to = new THREE.Vector3(x, y + 0.05 * Math.sin(t * 1.7), z).normalize().applyAxisAngle(UP, yaw);
    const own = new THREE.Quaternion().setFromAxisAngle(to, (twist * out * Math.PI) / 180);
    swing(bones.get(name), own.multiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(from, to), out)));
  }
}

// The body.
const vertices = new Map();
const v = { position: [], normal: [], uv: [], joints: [], weights: [] };
const index = [];
const used = [];
root.traverse((s) => {
  if (!s.isSkinnedMesh) return;
  const g = s.geometry;
  const at = (k, i, n) => Array.from({ length: n }, (_, c) => g.attributes[k].getComponent(i, c));
  const order = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i);
  const groups = g.groups.length ? g.groups : [{ start: 0, count: order.length, materialIndex: 0 }];
  const materials = [s.material].flat();
  for (const { start, count, materialIndex } of groups) {
    const label = materials[materialIndex].name.toLowerCase();
    // Quarter of the sheet: face left above, body right above, hair left below.
    const [x, y] = label.includes('head') ? [0, 0] : label.includes('opacity') ? [0, 1] : [1, 0];
    for (let i = start; i < start + count; i++) {
      const k = order[i];
      const [p, n, uv, j, w] = [at('position', k, 3), at('normal', k, 3), at('uv', k, 2), at('skinIndex', k, 4), at('skinWeight', k, 4)];
      const own = j.map((b, c) => {
        if (!w[c]) return 0;
        const id = used.findIndex((o) => o.s === s && o.b === b);
        return id >= 0 ? id : used.push({ s, b }) - 1;
      });
      const total = w.reduce((a, b) => a + b, 0) || 1;
      const inside = (c) => Math.min(0.998, Math.max(0.002, ((c % 1) + 1) % 1));
      const t = [(x + inside(uv[0])) / 2, (y + 1 - inside(uv[1])) / 2];
      const key = [p.map((c) => c.toFixed(2)), n.map((c) => c.toFixed(1)), t.map((c) => c.toFixed(4)), own, w.map((c) => c.toFixed(2))].join();
      let id = vertices.get(key);
      if (id === undefined) {
        vertices.set(key, (id = vertices.size));
        v.position.push(...p);
        v.normal.push(...n);
        v.uv.push(...t);
        v.joints.push(...own);
        v.weights.push(...w.map((c) => c / total));
      }
      index.push(id);
    }
  }
});
const count = vertices.size;

const metres = new THREE.Matrix4().makeScale(CM, CM, CM);
const matrices = () => used.map(({ s, b }) => new THREE.Matrix4().copy(metres).multiply(s.skeleton.bones[b].matrixWorld).multiply(s.skeleton.boneInverses[b]).multiply(s.bindMatrix));
/** Every vertex where the pose puts it, in metres. */
function posed() {
  const m = matrices();
  const [p, q, sum] = [new THREE.Vector3(), new THREE.Vector3(), new Float32Array(count * 3)];
  for (let i = 0; i < count; i++) {
    p.fromArray(v.position, i * 3);
    for (let c = 0; c < 4; c++) {
      const w = v.weights[i * 4 + c];
      if (!w) continue;
      q.copy(p).applyMatrix4(m[v.joints[i * 4 + c]]);
      sum[i * 3] += q.x * w;
      sum[i * 3 + 1] += q.y * w;
      sum[i * 3 + 2] += q.z * w;
    }
  }
  return sum;
}

pose(0);
const still = posed();
let [low, top] = [Infinity, -Infinity];
for (let i = 1; i < still.length; i += 3) [low, top] = [Math.min(low, still[i]), Math.max(top, still[i])];
const tall = top - low;
/** Whether a vertex belongs to trunk and legs rather than to the arms. */
const trunk = Uint8Array.from({ length: count }, (_, i) => {
  const k = [0, 1, 2, 3].reduce((a, c) => (v.weights[i * 4 + c] > v.weights[i * 4 + a] ? c : a));
  const { s, b } = used[v.joints[i * 4 + k]];
  return /Pelvis|Spine|Thigh|Calf|Foot|Toe/.test(s.skeleton.bones[b].name) ? 1 : 0;
});

// The dress: rings from the waist to the floor, longer behind.
const ROUND = 72;
const ROWS = 24;
const WAIST = low + 1.06;
const HEM = 2.5;
const STEP = 1 / 60;
const FINE = 12;
const GRIP = 0.03;
const belt = [];
{
  const reach = Array.from({ length: ROUND }, (_, k) => {
    const a = (k / ROUND) * Math.PI * 2;
    let r = 0.1;
    for (let i = 0; i < still.length; i += 3) {
      if (Math.abs(still[i + 1] - WAIST) > 0.025 || !trunk[i / 3]) continue;
      const b = Math.atan2(still[i], still[i + 2]);
      if (Math.cos(a - b) > 0.97) r = Math.max(r, Math.hypot(still[i], still[i + 2]) * Math.cos(a - b));
    }
    return r + 0.008;
  });
  for (let k = 0; k < ROUND; k++) {
    const a = (k / ROUND) * Math.PI * 2;
    const r = [-2, -1, 0, 1, 2].reduce((sum, d) => sum + reach[(k + d + ROUND) % ROUND] / 5, 0);
    belt.push(new THREE.Vector3(Math.sin(a) * r, WAIST, Math.cos(a) * r));
  }
}
const waistRound = belt.reduce((sum, p, k) => sum + p.distanceTo(belt[(k + 1) % ROUND]), 0);
{
  const inv = bones.get('Spine').matrixWorld.clone().premultiply(metres).invert();
  for (const p of belt) p.applyMatrix4(inv);
}
// What the dress covers is left out.
const kept = [];
for (let i = 0; i < index.length; i += 3) {
  const covered = [0, 1, 2].every((c) => trunk[index[i + c]] && still[index[i + c] * 3 + 1] > low + 0.11 && still[index[i + c] * 3 + 1] < WAIST - 0.015);
  if (!covered) kept.push(index[i], index[i + 1], index[i + 2]);
}
const N = ROUND * ROWS;
const now = new Float32Array(N * 3);
const was = new Float32Array(N * 3);
const id = (j, k) => j * ROUND + ((k + ROUND) % ROUND);
for (let j = 0; j < ROWS; j++)
  for (let k = 0; k < ROUND; k++) {
    const a = (k / ROUND) * Math.PI * 2;
    const f = j / (ROWS - 1);
    const r = 0.17 + f * f * 0.28;
    const i = id(j, k) * 3;
    [now[i], now[i + 1], now[i + 2]] = [Math.sin(a) * r, Math.max(low + 0.01, WAIST - f * 1.04), Math.cos(a) * r - f * 0.1];
  }
was.set(now);
const links = [];
const link = (a, b, rest, give, slack = false) => links.push({ a: a * 3, b: b * 3, rest, give, slack });
const around = (j) => (waistRound + (HEM - waistRound) * (j / (ROWS - 1)) ** 0.85) / ROUND;
for (let j = 0; j < ROWS; j++)
  for (let k = 0; k < ROUND; k++) {
    // Cut to just touch the floor in front, with a train behind.
    const long = (1.045 + 0.45 * Math.max(0, -Math.cos((k / ROUND) * Math.PI * 2)) ** 2.5) / (ROWS - 1);
    link(id(j, k), id(j, k + 1), around(j), 2e-7);
    link(id(j, k), id(j, k + 2), around(j) * 2, 4e-3);
    if (j + 1 < ROWS) {
      link(id(j, k), id(j + 1, k), long, 0);
      const across = Math.hypot(long, (around(j) + around(j + 1)) / 2);
      link(id(j, k), id(j + 1, k + 1), across, 6e-5);
      link(id(j, k), id(j + 1, k - 1), across, 6e-5);
    }
    if (j + 2 < ROWS) link(id(j, k), id(j + 2, k), long * 2, 3e-3);
  }
const BARS = [
  ['L_Thigh', 'R_Thigh', 0.115, 0.115],
  ...['L', 'R'].flatMap((s) => [
    [`${s}_Thigh`, `${s}_Calf`, 0.1, 0.068],
    [`${s}_Calf`, `${s}_Foot`, 0.066, 0.05],
    [`${s}_Foot`, `${s}_Toe0`, 0.052, 0.04],
    [`${s}_Forearm`, `${s}_Hand`, 0.045, 0.045],
    [`${s}_Hand`, `${s}_Finger2`, 0.045, 0.04],
  ]),
];
const bars = () => {
  const list = BARS.map(([a, b, r, s]) => ({ a: spot(a).multiplyScalar(CM), b: spot(b).multiplyScalar(CM), r, s }));
  // The lap: cloth lies across from one leg to the other.
  for (const [i, t] of [[1, 0.25], [1, 0.5], [1, 0.75], [2, 0.33], [2, 0.67]]) {
    const [l, r] = [list[i], list[i + 5]];
    list.push({ a: l.a.clone().lerp(r.a, t), b: l.b.clone().lerp(r.b, t), r: l.r * 0.92, s: l.s * 0.92 });
  }
  return list;
};
const mixBars = (p, q, t) => p.map((o, i) => ({ a: o.a.clone().lerp(q[i].a, t), b: o.b.clone().lerp(q[i].b, t), r: o.r, s: o.s, da: q[i].a.clone().sub(o.a).divideScalar(FINE), db: q[i].b.clone().sub(o.b).divideScalar(FINE) }));

function step(from, to, beltFrom, beltTo, t) {
  const h = STEP / FINE;
  for (let n = 1; n <= FINE; n++) {
    const solids = mixBars(from, to, n / FINE);
    for (let i = ROUND * 3; i < N * 3; i += 3) {
      // A light wind that comes and goes; thin cloth follows the air.
      const gust = 0.35 + 0.3 * Math.sin(t * 0.9 + now[i + 1] * 1.5) + 0.25 * Math.sin(t * 2.3 + now[i] * 4);
      const air = [gust * 0.5, 0.05 * Math.sin(t * 3 + now[i] * 6), -gust * 0.35];
      const floor = now[i + 1] < low + 0.012;
      for (let c = 0; c < 3; c++) {
        const speed = (now[i + c] - was[i + c]) / h;
        was[i + c] = now[i + c];
        const drag = floor && c !== 1 ? 14 : 2.2;
        now[i + c] += (speed + ((c === 1 ? -9.81 : 0) + ((floor ? 0 : air[c]) - speed) * drag) * h) * h;
      }
    }
    for (let k = 0; k < ROUND; k++) for (let c = 0; c < 3; c++) now[k * 3 + c] = was[k * 3 + c] = beltFrom[k * 3 + c] + ((beltTo[k * 3 + c] - beltFrom[k * 3 + c]) * n) / FINE;
    for (const { a, b, rest, give } of links) {
      const [x, y, z] = [now[b] - now[a], now[b + 1] - now[a + 1], now[b + 2] - now[a + 2]];
      const d = Math.hypot(x, y, z) || 1e-6;
      const [wa, wb] = [a < ROUND * 3 ? 0 : 1, b < ROUND * 3 ? 0 : 1];
      if (!(wa + wb)) continue;
      const s = (d - rest) / d / (wa + wb + give / (h * h) * 0.01);
      now[a] += x * s * wa;
      now[a + 1] += y * s * wa;
      now[a + 2] += z * s * wa;
      now[b] -= x * s * wb;
      now[b + 1] -= y * s * wb;
      now[b + 2] -= z * s * wb;
    }
    for (let i = ROUND * 3; i < N * 3; i += 3) {
      for (const { a, b, r, s, da, db } of solids) {
        const [ex, ey, ez] = [b.x - a.x, b.y - a.y, b.z - a.z];
        const [px, py, pz] = [now[i] - a.x, now[i + 1] - a.y, now[i + 2] - a.z];
        const u = Math.min(1, Math.max(0, (px * ex + py * ey + pz * ez) / (ex * ex + ey * ey + ez * ez)));
        const [dx, dy, dz] = [px - ex * u, py - ey * u, pz - ez * u];
        const d = Math.hypot(dx, dy, dz) || 1e-6;
        const keep = r + (s - r) * u + 0.012;
        if (d >= keep) continue;
        const k = keep / d - 1;
        now[i] += dx * k;
        now[i + 1] += dy * k;
        now[i + 2] += dz * k;
        // Cloth is carried along by what it lies on.
        was[i] += (now[i] - da.x * (1 - u) - db.x * u - was[i]) * GRIP;
        was[i + 1] += (now[i + 1] - da.y * (1 - u) - db.y * u - was[i + 1]) * GRIP;
        was[i + 2] += (now[i + 2] - da.z * (1 - u) - db.z * u - was[i + 2]) * GRIP;
      }
      if (now[i + 1] < low + 0.006) now[i + 1] = low + 0.006;
    }
  }
}
const waist = () => {
  const m = bones.get('Spine').matrixWorld.clone().premultiply(metres);
  return belt.flatMap((p) => p.clone().applyMatrix4(m).toArray());
};

const frames = Math.round(LENGTH * FPS);
const film = { bones: [], cloth: [] };
let [solid, ring] = [bars(), waist()];
// Let it fall into its folds, the arms held away, before the camera runs.
const arms = (out) => solid.map((o, i) => (/Hand|Forearm/.test(BARS[i]?.[0]) ? { ...o, a: o.a.clone().setX(o.a.x + Math.sign(o.a.x) * out), b: o.b.clone().setX(o.b.x + Math.sign(o.b.x) * out) } : o));
for (let t = -5; t < 0; t += STEP) step(arms(0.16 * smooth(-t / 2)), arms(0.16 * smooth(-(t + STEP) / 2)), ring, ring, t);
const norm = new THREE.Matrix4().makeScale(1 / tall, 1 / tall, 1 / tall).multiply(new THREE.Matrix4().makeTranslation(0, -low, 0));
for (let f = 0, tick = 0; f < frames; f++) {
  for (const target = Math.round((f / FPS) / STEP); tick < target; tick++) {
    pose((tick + 1) * STEP);
    const [s, r] = [bars(), waist()];
    step(solid, s, ring, r, tick * STEP);
    [solid, ring] = [s, r];
  }
  for (const m of matrices()) {
    const e = m.premultiply(norm).elements;
    film.bones.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
  }
  for (let i = 0; i < N * 3; i += 3) film.cloth.push(now[i] / tall, (now[i + 1] - low) / tall, now[i + 2] / tall);
}

const peak = (list) => list.reduce((a, c) => Math.max(a, Math.abs(c)), 0);
const snorm = (list, k) => Int16Array.from(list, (c) => Math.round((c / k) * 32767));
const four = (list, last) => Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? last(i >> 2) : list[Math.floor(i / 4) * 3 + (i % 4)]));
/** How far a vertex may be moved off the skin: not at all on the head, where eyes and teeth lie close behind it. */
const loose = (i) => [0, 1, 2, 3].reduce((sum, c) => {
  const { s, b } = used[v.joints[i * 4 + c]];
  const bone = s.skeleton.bones[b];
  return bone === bones.get('Head') || face.has(bone) ? sum - v.weights[i * 4 + c] : sum;
}, 1);
// Turn and stretch of a bone in units of its largest, travel apart, so that both keep their bits.
const far = { position: peak(v.position), cloth: peak(film.cloth), turn: peak(film.bones.filter((_, i) => i % 4 < 3)), travel: peak(film.bones.filter((_, i) => i % 4 === 3)) };
const arrays = {
  position: snorm(four(v.position, () => 0), far.position),
  normal: Int8Array.from(four(v.normal, loose), (c) => Math.round(c * 127)),
  uv: Uint16Array.from(v.uv, (c) => Math.round(c * 65535)),
  joints: Uint8Array.from(v.joints),
  weights: Uint8Array.from(v.weights, (c) => Math.round(c * 255)),
  index: Uint16Array.from(kept),
  pose: Int16Array.from(film.bones, (c, i) => Math.round((c / (i % 4 === 3 ? far.travel : far.turn)) * 32767)),
  cloth: snorm(film.cloth, far.cloth),
};
if (count > 65535 || used.length > 255) throw new Error('too large');
let at = 0;
const parts = {};
const chunks = [];
for (const [k, a] of Object.entries(arrays)) {
  const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  parts[k] = [at, a.length];
  const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
  bytes.copy(padded);
  chunks.push(padded);
  at += padded.length;
}
let head = JSON.stringify({ frames, fps: FPS, bones: used.length, round: ROUND, rows: ROWS, far, parts });
head = head.padEnd(Math.ceil(head.length / 4) * 4);
const size = Buffer.alloc(4);
size.writeUInt32LE(head.length);
const save = (name, bytes) => {
  writeFileSync(join(out, `${name}.tmp`), bytes);
  renameSync(join(out, `${name}.tmp`), join(out, name));
};
save('giant.bin', Buffer.concat([size, Buffer.from(head), ...chunks]));

const files = readdirSync(join(raw, 'av', AVATAR));
const sheet = Buffer.alloc(SIZE * SIZE * 4);
for (const [part, x, y] of [['head', 0, 0], ['body', 1, 0], ['opacity', 0, 1]]) {
  const name = files.find((n) => n.endsWith(`_${part}_color.png`));
  if (!name) continue;
  const half = SIZE / 2;
  const { data } = pixels(join(raw, 'av', AVATAR, name), half);
  // Only the picture of the hair has holes; elsewhere alpha means something else.
  if (part !== 'opacity') for (let i = 3; i < data.length; i += 4) data[i] = 255;
  for (let row = 0; row < half; row++) data.copy(sheet, ((y * half + row) * SIZE + x * half) * 4, row * half * 4, (row + 1) * half * 4);
}
writeWebp(join(out, 'giant.webp'), SIZE, SIZE, sheet, { q: 80 });
const s = shrink(SIZE, SIZE, sheet, 2);
writeWebp(join(out, 'giant.s.webp'), s.w, s.h, s.pixels, { q: 70 });
console.log(`${count} + ${N} vertices, ${kept.length / 3} triangles, ${used.length} bones, ${frames} frames, ${tall.toFixed(2)} m tall, travels ${place.length().toFixed(2)} m, ${((at + head.length) / 1e6).toFixed(2)} MB`);
