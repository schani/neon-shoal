// One avatar: FBX to a welded, classified, occluded mesh in metres with four levels of detail, plus its bind pose.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { AVATARS } from './avatars.mjs';
import { Bvh, occlusion } from './bvh.mjs';
import { hairOn } from './hair.mjs';
import { locks } from './locks.mjs';
import { OUTFITS, redress } from './outfits.mjs';
import { pixels, sample, smooth, toLinear } from './pix.mjs';
import { BONES, FACE, HEM, INDEX, keeper, loadFbx, THREE } from './rig.mjs';
import { cross, random, settle, unit } from './shell.mjs';

/** What a vertex is made of; those from the coat on belong to wardrobe.mjs. */
export const Region = { skin: 0, upper: 1, lower: 2, shoe: 3, scalp: 4, eye: 5, mouth: 6, hard: 7, hair: 8, coat: 9, canopy: 10, gear: 11, screen: 12, glow: 13, steel: 14, drop: 15, bag: 16, paper: 17, ember: 18, card: 19, wood: 20, cap: 21, rib: 22, news: 23, shell: 24, alloy: 25, rubber: 26, lens: 27 };
/** Vests, open coats and scarves, which gape at the arms too. */
const LINED = /Construction|Security|Police|Delivery|Medical_(Male_0[135]|Female_02)|Female_Adult_(06|10)|Male_Adult_07/;
/** Trousers under a long dress of the same region. */
const GOWN = 'Female_Adult_06';
/** An apron and a shirt that are folded, and swing apart. */
const SLIT = ['Medical_Male_05', 'Male_Adult_15'];
/** Light that reaches the inside of clothes. */
const INSIDE = 0.5;
/** Marks a lining where hair has the number of its shell. */
const LINING = 0.5;
/** Triangles per level, solid and cut-out hair, and how much normals, charts and colours count (see settle). */
const LEVELS = [[1e9, 1e9], [3000, 600, [0.15, 0.4, 0.2]], [1600, 280, [0.1, 0.2, 0.15]], [800, 90, [0.05, 0.1, 0.1]], [400, 50, [0.05, 0.1, 0.1]], [190, 0, [0.03, 0.05, 0.05]]];
/** Triangles per level of lamps sewn on, which would be the first to go, and of what holds them. */
const LAMPS = [[1e9, 1e9], [600, 500], [320, 140], [150, 0], [70, 0], [36, 0]];
/** How many times more a machine gets, whose parts would fall to splinters. */
const MACHINE = 2.4;
/** How many times more detail heads get than the rest, per level. */
const HEADS = [1, 1.7, 1.9, 1.6, 1.4, 1.4];

/** How far above solid hair stray strands lie, in metres, from the third level on: a skin that is mostly holes. */
const FUZZ = 0.005;
/** Single hairs per level: those that stand off the head, and short ones along the hairline; and the number of their shell. */
const WISPS = [[80, 220], [50, 130]];
const WISP = 3;
/** Who has the lashes of a doll, and nothing else that is cut out. */
const DOLL = 'Female_Adult_10';
/** Whose hair shows where his helmet sat; he wears something over it. */
const RINGED = 'Construction_Male_04';

const files = (dir, tag) => {
  const f = readdirSync(dir).find((n) => n.includes(tag) && !n.includes('glasses') && n.endsWith('.png'));
  return f ? join(dir, f) : null;
};
/** `hard`: the material of a hat, a belt or an apron, which has the third picture in place of cut-out hair. `capped`: on the head. */
function texturesOf(dir) {
  const set = (tag) => ({ color: files(dir, `${tag}_color`), normal: files(dir, `${tag}_normal`), gloss: files(dir, `${tag}_specular`) });
  const hard = ['hat', 'protection', 'equipment', 'tools', 'helmet'].find((tag) => files(dir, `_${tag}_color`)) ?? null;
  return { body: set('body'), head: set('head'), extra: hard ? set(hard) : { color: files(dir, 'opacity_color'), normal: null, gloss: null }, hard, capped: hard !== null && hard !== 'tools' };
}

export async function bakeBody(dir, name) {
  await MeshoptSimplifier.ready;
  const { root, bones } = loadFbx(join(dir, `${name}.fbx`));
  const tex = texturesOf(dir);
  if (name === DOLL) tex.extra.color = null;
  const at = new THREE.Vector3();
  const nv = new THREE.Vector3();
  const sum = new THREE.Vector3();
  const sumN = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const m3 = new THREE.Matrix3();

  // Weld corners that agree in everything.
  const seen = new Map();
  const V = { pos: [], nrm: [], uv: [], bone: [], weight: [], part: [] };
  const tris = [[], []];
  root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const g = mesh.geometry;
    const { position, normal, uv, skinIndex, skinWeight } = g.attributes;
    const mats = [].concat(mesh.material);
    const kept = mesh.skeleton.bones.map(keeper);
    const pose = mesh.skeleton.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix));
    const groups = g.groups.length ? g.groups : [{ start: 0, count: position.count, materialIndex: 0 }];
    for (const { start, count, materialIndex } of groups) {
      const mat = mats[materialIndex].name;
      if (/pistol|gun|holster|glass|stetoskop/.test(mat) || (/helmet/.test(mat) && tex.hard !== 'helmet') || (/opacity/.test(mat) && (tex.hard || !tex.extra.color))) continue;
      const part = /head/.test(mat) ? 1 : /body/.test(mat) ? 0 : 2;
      const cut = part === 2 && !tex.hard;
      for (let i = start; i < start + count; i++) {
        const w = new Map();
        sum.set(0, 0, 0);
        sumN.set(0, 0, 0);
        let total = 0;
        for (let k = 0; k < 4; k++) {
          const share = skinWeight.getComponent(i, k);
          if (share <= 0) continue;
          const b = skinIndex.getComponent(i, k);
          m.copy(pose[b]);
          sum.addScaledVector(at.fromBufferAttribute(position, i).applyMatrix4(m), share);
          sumN.addScaledVector(nv.fromBufferAttribute(normal, i).applyMatrix3(m3.setFromMatrix4(m)), share);
          w.set(kept[b], (w.get(kept[b]) ?? 0) + share);
          total += share;
        }
        sum.multiplyScalar(0.01 / total);
        sumN.normalize();
        const four = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const all = four.reduce((s, [, v]) => s + v, 0);
        const t = [uv.getX(i), 1 - uv.getY(i)];
        const key = [part, ...[sum.x, sum.y, sum.z].map((v) => Math.round(v * 2e4)), ...[sumN.x, sumN.y, sumN.z].map((v) => Math.round(v * 24)), ...t.map((v) => Math.round(v * 8192))].join();
        let id = seen.get(key);
        if (id === undefined) {
          seen.set(key, (id = V.part.length));
          V.pos.push(sum.x, sum.y, sum.z);
          V.nrm.push(sumN.x, sumN.y, sumN.z);
          V.uv.push(...t);
          for (let k = 0; k < 4; k++) {
            V.bone.push(four[k]?.[0] ?? 0);
            V.weight.push(four[k] ? four[k][1] / all : 0);
          }
          V.part.push(part);
        }
        tris[cut ? 1 : 0].push(id);
      }
    }
  });
  for (const k of [0, 1]) tris[k] = tris[k].filter((_, i, a) => { const t = i - (i % 3); return a[t] !== a[t + 1] && a[t + 1] !== a[t + 2] && a[t] !== a[t + 2]; });

  const veiled = AVATARS.find(([n]) => n === name)[3] === 'veiled';
  const region = classify({ name, pos: V.pos, uv: V.uv, V, tris, tex, count: V.part.length, veiled });
  const kit = OUTFITS[name];
  if (kit) {
    const joint = (n) => bones.get(n).getWorldPosition(new THREE.Vector3()).multiplyScalar(0.01).toArray();
    const made = redress({ name, raw: join(dir, '../..'), V, tris, of: Array.from(region.of), joint, skin: Region.skin, picture: tex.body });
    Object.assign(tex, { body: made.files });
    Object.assign(region, { of: Uint8Array.from(made.of) }, dyes([tex.body, tex.head].map((t) => pixels(t.color, 512)), { of: made.of, part: V.part, uv: V.uv, tris: tris[0] }));
    region.hair.above = Float32Array.from(made.of, (_, i) => region.hair.above[i] ?? -9);
  }
  const pos = Float32Array.from(V.pos);
  const nrm = Float32Array.from(V.nrm);
  const uv = Float32Array.from(V.uv);
  const count = V.part.length;
  const bvh = new Bvh(pos, tris[0]);
  // Slow to find, so kept beside the original.
  const kept = join(kit ? join(dir, '../../outfits', name) : dir, 'openness.f32');
  if (!existsSync(kept) || readFileSync(kept).length !== count * 4) writeFileSync(kept, occlusion(bvh, pos, nrm));
  const ao = new Float32Array(Uint8Array.from(readFileSync(kept)).buffer);

  // Locks are flat pieces; lit like one round head of hair they do not show it.
  const crown = bones.get('Head').getWorldPosition(new THREE.Vector3()).multiplyScalar(0.01).toArray();
  crown[1] += 0.07;
  for (let i = 0; i < count; i++) {
    if (region.of[i] !== Region.hair) continue;
    const from = [0, 1, 2].map((k) => pos[i * 3 + k] - crown[k]);
    const far = Math.hypot(...from) || 1;
    const share = 0.8 - 0.5 * Math.min(1, Math.max(0, (far - 0.13) / 0.1));
    const face = Math.sign([0, 1, 2].reduce((a, k) => a + nrm[i * 3 + k] * from[k], 0)) || 1;
    const n = [0, 1, 2].map((k) => nrm[i * 3 + k] * face * (1 - share) + (from[k] / far) * share);
    const l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) nrm[i * 3 + k] = n[k] / l;
  }

  // Simpler meshes have corners of their own, added after the original ones.
  const mesh = { pos: Array.from(pos), nrm: Array.from(nrm), uv: Array.from(uv), bone: V.bone.slice(), weight: V.weight.slice(), part: V.part.slice(), region: Array.from(region.of), ao: Array.from(ao) };
  const eyes = [1, -1].map((side) => {
    const own = Array.from(region.of, (r, i) => i).filter((i) => region.of[i] === Region.eye && pos[i * 3] * side > 0);
    return [0, 1, 2].map((k) => own.reduce((s, i) => s + pos[i * 3 + k], 0) / own.length);
  });
  // Lashes of a doll go, the fringe of the scarf stays.
  if (veiled) tris[1] = tris[1].filter((_, i, all) => ![0, 1, 2].every((k) => eyes.some((e) => Math.hypot(...e.map((c, a) => c - pos[all[i - (i % 3) + k] * 3 + a])) < 0.04)));
  const lamp = (v) => (V.part[v] !== 2 || region.of[v] < Region.coat ? 2 : region.of[v] === Region.glow ? 0 : 1);
  const [glows, holders, others] = [0, 1, 2].map((k) => tris[0].filter((_, i, all) => lamp(all[i - (i % 3)]) === k));
  const lods = LEVELS.map(([solid, hair, weights], l) => {
    const cards = simplify(tris[1], hair, pos, nrm, uv);
    if (!weights) return [Uint32Array.from(tris[0]), cards];
    const lights = [glows, holders].flatMap((list, k) => Array.from(simplify(list, LAMPS[l][k], pos, nrm, uv)));
    const s = settle({ pos, nrm, uv, part: V.part, kind: region.of, open: ao, shows: region.shows, eyes }, others, solid * (kit?.bare ? MACHINE : 1), weights, HEADS[l]);
    const base = mesh.part.length;
    for (const k of ['pos', 'nrm', 'uv']) for (const v of s[k]) mesh[k].push(v);
    for (const v of s.from) {
      for (const k of ['bone', 'weight']) mesh[k].push(...V[k].slice(v * 4, v * 4 + 4));
      for (const [k, from] of [['part', V.part], ['ao', ao]]) mesh[k].push(from[v]);
    }
    mesh.region.push(...s.kind);
    return [Uint32Array.from([...s.tris.map((v) => v + base), ...lights]), cards];
  });
  mesh.shell = new Array(mesh.part.length).fill(0);
  air(mesh, lods);
  if (!tex.capped) loosen(name, mesh, lods, tris, crown, eyes[0][1], tex.head.color);

  // Bind pose of the shared skeleton.
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const pelvis = new THREE.Vector3();
  const bind = BONES.map(([n]) => {
    const b = bones.get(n);
    if (b) {
      b.matrixWorld.decompose(p, q, s);
      p.multiplyScalar(0.01);
      if (n === 'Pelvis') pelvis.copy(p);
    } else {
      // Hem bones hang from the hips with no turn of their own.
      const i = HEM.findIndex(([h]) => h === n);
      if (i < 0) throw new Error(`${name}: no bone ${n}`);
      p.copy(pelvis).add(new THREE.Vector3([0, 0, 0.1, -0.1][i], -0.04, [0.09, -0.09, 0, 0][i]));
      q.identity();
    }
    return [...p.toArray(), ...q.toArray()].map((v) => +v.toFixed(5));
  });
  let top = 0;
  for (let i = 0; i < count; i++) top = Math.max(top, pos[i * 3 + 1]);
  tuck({ name, mesh, bvh, bind, tris: tris[0], region: region.of, lods });
  line({ name, mesh, bvh, bind, tris: tris[0], region: region.of, lods });
  return { name, mesh: { ...mesh, count: mesh.part.length }, count, pos, nrm, uv, bone: V.bone, weight: V.weight, part: V.part, region: region.of, hair: region.hair, tones: region.tones, skinTone: region.skin, ao, lods, bind, height: top, bvh, tris: tris[0], cards: tris[1], tex, hatted: tex.capped || region.hair.hats.length > 0 || !!kit?.hat, bald: name === RINGED };
}

const normal = (pos, corners) => {
  const [a, b, c] = Array.from(corners, (v) => new THREE.Vector3().fromArray(pos, v * 3));
  return b.sub(a).cross(c.sub(a)).normalize();
};
const facing = (bvh, tris, t, way) => normal(bvh.pos, [0, 1, 2].map((k) => tris[t * 3 + k])).dot(new THREE.Vector3(...way)) > 0;

/** Directions all round. */
const AROUND = Array.from({ length: 26 }, (_, i) => { const y = 1 - (2 * i + 1) / 26; const r = Math.sqrt(1 - y * y); return [Math.cos(i * 2.399963) * r, y, Math.sin(i * 2.399963) * r]; });
/** Which triangles show their back to somebody outside, and those beside them. */
function gaping(pos, list) {
  const bvh = new Bvh(pos, list);
  const near = new Set();
  for (let i = 0; i < list.length; i += 3) {
    const t = list.slice(i, i + 3);
    const n = normal(pos, t).toArray();
    const from = n.map((c, k) => (pos[t[0] * 3 + k] + pos[t[1] * 3 + k] + pos[t[2] * 3 + k]) / 3 - c * 0.001);
    if (AROUND.some((way) => way[0] * n[0] + way[1] * n[1] + way[2] * n[2] < -0.1 && !bvh.cast(from, way, 3, true).length)) for (const v of t) near.add(v);
  }
  return (t) => t.some((v) => near.has(v));
}

/** Lines clothes round the hips: they lift and part as one moves, and one would look through to the street. What others modelled is lined wherever it gapes. */
export function line({ name, mesh, bvh, bind, tris, region, lods }) {
  const hip = bind[INDEX.get('Pelvis')][1];
  const all = LINED.test(name) && !OUTFITS[name];
  const arm = all ? /Hand|Finger/ : /arm|Clav|Hand|Finger/i;
  // A scarf belongs to the head.
  const worn = (v) => (mesh.part[v] === 0 || (all && mesh.part[v] === 1)) && (mesh.region[v] === Region.upper || mesh.region[v] === Region.lower) && !arm.test(BONES[mesh.bone[v * 4]][0]);
  const height = (v) => mesh.pos[v * 3 + 1];
  let hem = hip;
  for (let v = 0; v < mesh.part.length; v++) if (worn(v) && mesh.region[v] === Region.upper) hem = Math.min(hem, height(v));
  // Some jackets come with a lining: it faces the body, and the jacket lies close behind all of it.
  const lining = (t) => {
    const way = normal(mesh.pos, t).negate().toArray();
    // From a little before it: a simpler one may already reach through the jacket.
    const at = [[1, 1, 1], [8, 1, 1], [1, 8, 1], [1, 1, 8]].map((w) => way.map((c, k) => w.reduce((sum, share, j) => sum + (share * mesh.pos[t[j] * 3 + k]) / (w[0] + w[1] + w[2]), c * -0.01)));
    if (SLIT.includes(name) || /arm|Clav/i.test(BONES[mesh.bone[t[0] * 4]][0]) || at[0][0] * way[0] + (at[0][2] - bind[INDEX.get('Pelvis')][2]) * way[2] < 0) return false;
    return at.every((from) => bvh.cast(from, way, 0.04).some(([, o]) => region[tris[o * 3]] === Region.upper && facing(bvh, tris, o, way)));
  };
  const inside = new Map();
  const turned = (v) => {
    if (!inside.has(v)) {
      inside.set(v, mesh.part.length);
      for (const [k, n] of [['pos', 3], ['uv', 2], ['bone', 4], ['weight', 4]]) mesh[k].push(...mesh[k].slice(v * n, v * n + n));
      mesh.nrm.push(...mesh.nrm.slice(v * 3, v * 3 + 3).map((c) => -c));
      for (const [k, value] of [['part', mesh.part[v]], ['region', mesh.region[v]], ['ao', INSIDE], ['shell', LINING]]) mesh[k].push(value);
    }
    return inside.get(v);
  };
  for (const [l, level] of lods.slice(0, 4).entries()) {
    const backs = [];
    const gapes = OUTFITS[name] && gaping(mesh.pos, level[0]);
    for (let i = 0; i < level[0].length; i += 3) {
      const t = level[0].slice(i, i + 3);
      if (gapes) {
        if (t.every((v) => mesh.part[v] === 0 && mesh.region[v] >= Region.upper && mesh.region[v] <= Region.shoe) && gapes(t)) backs.push(turned(t[0]), turned(t[2]), turned(t[1]));
      } else if (t.every(worn) && t.some((v) => height(v) > hem - 0.15) && ((all && l < 3) || t.some((v) => height(v) < hip + 0.25)) && !lining(t)) backs.push(turned(t[0]), turned(t[2]), turned(t[1]));
    }
    level[0] = Uint32Array.from([...level[0], ...backs]);
  }
}

/** Draws legs in where a jacket or skirt hangs over them, or they would come through it as they swing. Trousers that nobody can see are left out. */
export function tuck({ name, mesh, bvh, bind, tris, region, lods }) {
  const joint = (n) => bind[INDEX.get(n)];
  const corners = new Map();
  const hidden = new Set();
  for (let v = 0; v < mesh.part.length; v++) {
    if (mesh.part[v] !== 0 || (mesh.region[v] !== Region.lower && mesh.region[v] !== Region.skin) || mesh.pos[v * 3 + 1] > 1.15 || Math.abs(mesh.pos[v * 3]) > 0.3) continue;
    const key = [0, 1, 2].map((k) => Math.round(mesh.pos[v * 3 + k] * 1e4)).join();
    if (!corners.has(key)) corners.set(key, []);
    corners.get(key).push(v);
  }
  for (const all of corners.values()) {
    const at = mesh.pos.slice(all[0] * 3, all[0] * 3 + 3);
    const sum = [0, 1, 2].map((k) => all.reduce((s, v) => s + mesh.nrm[v * 3 + k], 0));
    const flat = Math.hypot(sum[0], sum[2]);
    // Where a cloth and its lining meet there is no outwards.
    if (flat < all.length * 0.2) continue;
    // Away from the bone of the thigh; most of what meets here may be lining.
    const [top, knee] = ['Thigh', 'Calf'].map((n) => joint(`${at[0] > 0 ? 'L' : 'R'}_${n}`));
    const [ax, az] = [0, 2].map((k) => at[k] - top[k] - ((knee[k] - top[k]) * (at[1] - top[1])) / (knee[1] - top[1]));
    const [x, z] = [sum[0], sum[2]].map((c) => (c / flat) * (sum[0] * ax + sum[2] * az < 0 ? -1 : 1));
    // Outwards, and up, down and to both sides of that.
    const ways = [[x, 0, z], [x, 0.7, z], [x, -0.7, z], [x - z * 0.7, 0, z + x * 0.7], [x + z * 0.7, 0, z - x * 0.7]];
    const cast = (from, way) => {
      const l = Math.hypot(...way);
      return bvh.cast(from, way.map((v) => v / l), 0.2).sort((p, q) => p[0] - q[0]).map(([far, t]) => [far, region[tris[t * 3]] === Region.upper || (name === GOWN && far > 0.025 && facing(bvh, tris, t, way))]);
    };
    // Linings have the jacket behind them.
    if (cast(at, [-x, 0, -z]).some(([far, jacket]) => jacket && far < 0.03) && cast(at, [x, 0, z]).find(([far]) => far > 5e-3)?.[1] === false) continue;
    // From a little inside: a simpler leg may already reach through.
    const from = [at[0] - x * 0.02, at[1], at[2] - z * 0.02];
    const under = ways.filter((way) => cast(from, way).some(([, jacket]) => jacket)).length;
    // Aprons and long skirts swing open below that.
    if (under === ways.length && at[1] > 0.6) for (const v of all) if (mesh.region[v] === Region.lower) hidden.add(v);
    // The far side of the leg stays where it is.
    const far = cast(from, [-x, 0, -z])[0]?.[0] ?? 0.2;
    const deep = (0.045 + 0.02 * Math.min(1, Math.max(0, (at[1] - 0.6) / 0.25))) * (under / ways.length) ** 1.5;
    for (const v of all) (mesh.pos[v * 3] -= x * Math.min(deep, far * 0.4)), (mesh.pos[v * 3 + 2] -= z * Math.min(deep, far * 0.4));
  }
  for (const level of lods) level[0] = level[0].filter((_, i, all) => ![0, 1, 2].every((k) => hidden.has(all[i - (i % 3) + k])));
}

/** Of a body at rest: half its width at the hips, at the waist, how far the chest lies before the neck, half the width at the hips in a raincoat, and how far the back lies behind the spine. */
export function girth({ mesh, lods, bind }, coat) {
  const at = (bone) => bind[BONES.findIndex(([n]) => n === bone)];
  const [pelvis, spine, neck] = [at('Pelvis'), at('Spine2'), at('Neck')];
  const trunk = new Set(BONES.flatMap(([n], i) => (/Pelvis|Spine|Neck|Thigh|Calf|Foot|Toe/.test(n) ? [i] : [])));
  const most = ({ pos, bone }, tris, axis, from, to, narrow) => {
    let out = -1;
    for (const v of tris) {
      const [x, y, z] = [Math.abs(pos[v * 3]), pos[v * 3 + 1], pos[v * 3 + 2]];
      if (y > from && y < to && x < narrow && trunk.has(bone[v * 4])) out = Math.max(out, axis ? axis * z : x);
    }
    return out;
  };
  const [own, low, high] = [lods[1][0], pelvis[1] - 0.06, pelvis[1] + 0.1];
  // Before and behind the hips the folds of a raincoat stand out further.
  return [most(mesh, own, 0, low, high, 1), most(mesh, own, 0, high - 0.03, high + 0.09, 1), most(mesh, own, 1, neck[1] - 0.27, neck[1] - 0.13, 0.18) - neck[2], coat ? most(coat, coat.lods[1], 0, low, high, 1) + 0.02 : 0, most(mesh, own, -1, spine[1] - 0.17, spine[1] + 0.03, 0.1) + spine[2]].map((v) => +v.toFixed(4));
}

/** No corner of cloth is much darker than those around it, or it would blacken whole triangles. */
export function air({ region, ao }, lods) {
  const near = new Map();
  for (const [solid] of lods)
    for (let i = 0; i < solid.length; i++) {
      const v = solid[i];
      if (region[v] < Region.upper || region[v] > Region.shoe) continue;
      if (!near.has(v)) near.set(v, new Set());
      for (const k of [1, 2]) near.get(v).add(solid[i - (i % 3) + ((i + k) % 3)]);
    }
  const was = ao.slice();
  for (const [v, set] of near) {
    const around = [...set].map((w) => was[w]).sort((a, b) => a - b);
    ao[v] = Math.max(was[v], around[around.length >> 1] * 0.5);
  }
}

/** Hair is no helmet: locks and single hairs make its outline, and what is solid lies deeper. */
export function loosen(name, mesh, lods, tris, crown, eye, picture) {
  const { pos, nrm, region, part } = mesh;
  const hair = (list, kind) => Array.from({ length: list.length / 3 }, (_, i) => Array.from(list.slice(i * 3, i * 3 + 3))).filter((t) => t.every((v) => region[v] === kind));
  // Not from beards, lashes and brows.
  const grows = (v) => region[v] === Region.scalp && (pos[v * 3 + 1] > eye + 0.035 || pos[v * 3 + 2] < crown[2]);
  const own = wisps(mesh, tris, crown);
  const { depth, levels } = locks(name, mesh, hair(tris[0], Region.scalp).filter((t) => grows(t[0])), hair(tris[1], Region.hair), crown, eye, pixels(picture, 1024));
  const skin = [...new Set(tris[0])].filter((v) => part[v] === 1 && region[v] !== Region.scalp);
  const fringe = [...new Set(tris[1])].filter((v) => region[v] === Region.hair && pos[v * 3 + 1] > eye && pos[v * 3 + 2] > crown[2] + 0.04);
  const far = (v, list) => Math.sqrt(list.reduce((m, s) => Math.min(m, (pos[s * 3] - pos[v * 3]) ** 2 + (pos[s * 3 + 1] - pos[v * 3 + 1]) ** 2 + (pos[s * 3 + 2] - pos[v * 3 + 2]) ** 2), 1));
  for (const v of new Set(lods.slice(0, 3).flatMap(([solid]) => [...solid]).filter(grows))) {
    // Nor does it sink where a fringe is sewn on.
    const bare = Math.min(far(v, skin), far(v, fringe) - 0.02);
    for (let k = 0; k < 3; k++) pos[v * 3 + k] -= nrm[v * 3 + k] * depth * smooth(0.002, 0.03, bare);
    mesh.ao[v] *= 1 - 0.5 * smooth(0, 0.02, bare);
  }
  [[], [], fuzz(mesh, lods[2][0], FUZZ, 1)].forEach((some, l) => (lods[l][1] = Uint32Array.from([...lods[l][1], ...some, ...(own[l] ?? []), ...levels[l]])));
}

/** A copy of the hair among some triangles, `off` above it. */
function fuzz(mesh, tris, off, shell) {
  const { pos, nrm, region, part } = mesh;
  const key = (v) => `${Math.round(pos[v * 3] * 5e3)},${Math.round(pos[v * 3 + 1] * 5e3)},${Math.round(pos[v * 3 + 2] * 5e3)}`;
  const own = [];
  for (let i = 0; i < tris.length; i += 3) if ([0, 1, 2].every((k) => region[tris[i + k]] === Region.scalp)) own.push(tris[i], tris[i + 1], tris[i + 2]);
  // Along the seams of the picture all copies of a corner go the same way.
  const up = new Map();
  for (const v of new Set(own)) {
    const n = up.get(key(v)) ?? [0, 0, 0];
    up.set(key(v), n.map((c, k) => c + nrm[v * 3 + k]));
  }
  const made = new Map();
  return own.map((v) => {
    if (!made.has(v)) {
      const n = up.get(key(v));
      const l = Math.hypot(...n) || 1;
      made.set(v, part.length);
      for (const [k, w] of Object.entries({ uv: 2, bone: 4, weight: 4, part: 1, region: 1, ao: 1 })) mesh[k].push(...mesh[k].slice(v * w, v * w + w));
      pos.push(...[0, 1, 2].map((k) => pos[v * 3 + k] + (n[k] / l) * off));
      nrm.push(nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]);
      mesh.shell.push(shell);
    }
    return made.get(v);
  });
}

/** Hairs that got loose: thin bent blades that start on the hair, lie along it and curl away, and short ones that blur its edge on the skin. Triangles per level, which share their corners. */
export function wisps(mesh, [solid, cards], crown) {
  const { pos, nrm, region } = mesh;
  const r = random(5);
  const at = (v, k) => pos[v * 3 + k];
  // Lashes and brows are hair as well, but none of these start there, nor in a beard.
  const eyes = region.flatMap((v, i) => (v === Region.eye ? [i] : []));
  const lash = (v) => eyes.some((e) => Math.hypot(at(v, 0) - at(e, 0), at(v, 1) - at(e, 1), at(v, 2) - at(e, 2)) < 0.03);
  const brow = Math.max(...eyes.map((e) => at(e, 1))) + 0.035;
  const hairy = (v) => region[v] === Region.scalp || region[v] === Region.hair;
  const faces = (list, fits) => {
    const own = [];
    for (let i = 0; i < list.length; i += 3) {
      const t = [list[i], list[i + 1], list[i + 2]];
      if (fits(t.filter(hairy).length, t) && !lash(t[0])) own.push(t);
    }
    return own;
  };
  const edge = faces(solid, (n, t) => n > 0 && n < 3 && t.every((v) => hairy(v) || region[v] === Region.skin) && (at(t[0], 1) > brow || at(t[0], 2) < crown[2])).map((t) => t.sort((a, b) => hairy(a) - hairy(b)));
  const strand = (t, w, up, way, bend, long, wide, steps) => {
    let p = [0, 1, 2].map((k) => w.reduce((s, x, j) => s + x * at(t[j], k), 0));
    const [side, first, out] = [unit(cross(way, up)), mesh.part.length, []];
    for (let s = 0; s <= steps; s++) {
      for (const off of s < steps ? [-1, 1] : [0]) {
        pos.push(...p.map((c, k) => c + side[k] * off * wide * (1 - s / (steps + 1))));
        nrm.push(...unit(up.map((c, k) => c + side[k] * off * 0.3)));
        for (const [k, size] of Object.entries({ uv: 2, bone: 4, weight: 4, part: 1, region: 1, ao: 1 })) mesh[k].push(...mesh[k].slice(t[2] * size, t[2] * size + size));
        mesh.shell.push(WISP);
      }
      p = p.map((c, k) => c + (way[k] * long) / steps);
      way = unit(way.map((c, k) => c + bend[k] / steps));
    }
    for (let s = 0; s < steps - 1; s++) out.push(first + s * 2, first + s * 2 + 1, first + s * 2 + 2, first + s * 2 + 1, first + s * 2 + 3, first + s * 2 + 2);
    return [...out, first + steps * 2 - 2, first + steps * 2 - 1, first + steps * 2];
  };
  const grow = (tris, count, make) => {
    if (!tris.length) return [];
    const area = tris.map(([a, b, c]) => Math.hypot(...cross([0, 1, 2].map((k) => at(b, k) - at(a, k)), [0, 1, 2].map((k) => at(c, k) - at(a, k)))) ** (tris === edge ? 0.5 : 1));
    const all = area.reduce((s, v) => s + v, 0);
    return Array.from({ length: count }, () => {
      let left = r() * all;
      const t = tris[Math.max(0, area.findIndex((v) => (left -= v) < 0))];
      const [u, v] = [r(), r()].sort((a, b) => a - b);
      return make(t, [u, v - u, 1 - v], unit([0, 1, 2].map((k) => (at(t[0], k) + at(t[1], k) + at(t[2], k)) / 3 - crown[k])));
    });
  };
  const along = (way, up, lift) => {
    const lie = way.reduce((s, c, k) => s + c * up[k], 0);
    return unit(way.map((c, k) => c - up[k] * (lie - lift)));
  };
  const curl = (up, by) => [0, 1, 2].map((k) => (r() - 0.5) * by - up[k] * 0.35 - (k === 1 ? 0.25 : 0));
  const loose = grow(faces([...solid, ...cards], (n) => n === 3), WISPS[0][0], (t, w, up) =>
    strand(t, w, up, along([up[0] * 0.5 + (r() - 0.5) * 1.6, -1, -0.45 + (r() - 0.5) * 1.6], up, 0.15 + 0.7 * r() ** 2), curl(up, 0.9), 0.014 + 0.036 * r() ** 2, 0.00055, 3));
  // Out over the skin, or along its edge.
  const short = grow(edge, WISPS[0][1], (t, w, up) => {
    const out = unit([0, 1, 2].map((k) => at(t[0], k) - at(t[2], k)));
    const [aside, over] = [(r() - 0.5) * 2.4, r() * 0.9];
    const round = cross(up, out);
    return strand(t, w.map((v, j) => v * 0.4 + (j === 2 ? 0.6 : 0)), up, along(out.map((c, k) => c * over + round[k] * aside - (k === 1 ? 0.35 : 0)), up, 0.12 + 0.2 * r()), curl(up, 1.2), 0.004 + 0.014 * r() ** 2, 0.0004, 2);
  });
  return WISPS.map(([a, b]) => [...loose.slice(0, a), ...short.slice(0, b)].flat());
}

/** Metres that the whole picture stands for on jacket, trousers and shoes. */
export function spans({ tris, pos, uv, region, part }) {
  const sums = [0, 1, 2].map(() => [0, 0]);
  for (let i = 0; i < tris.length; i += 3) {
    const r = region[tris[i]] - Region.upper;
    if (part[tris[i]] !== 0 || r < 0 || r > 2) continue;
    const [a, b, c] = [0, 1, 2].map((k) => tris[i + k]);
    const e = (p, q) => [0, 1, 2].map((k) => pos[q * 3 + k] - pos[p * 3 + k]);
    const [u, v] = [e(a, b), e(a, c)];
    sums[r][0] += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
    sums[r][1] += Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]));
  }
  return sums.map(([area, flat]) => +Math.sqrt(area / Math.max(flat, 1e-6)).toFixed(2));
}

function simplify(tris, target, pos, nrm, uv) {
  const from = Uint32Array.from(tris);
  if (!target || !from.length) return new Uint32Array(0);
  if (from.length / 3 <= target) return from;
  const attr = new Float32Array((pos.length / 3) * 5);
  for (let i = 0; i < pos.length / 3; i++) attr.set([nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]], i * 5);
  const [out] = MeshoptSimplifier.simplifyWithAttributes(from, pos, 3, attr, 5, [0.05, 0.05, 0.05, 0.4, 0.4], null, target * 3, 1, []);
  const n = out.length / 3;
  // Close by, a lock must show the hairs of its own place in the picture.
  return target > 100 || (n <= target * 1.4 && n >= target * 0.5) ? out : MeshoptSimplifier.simplifySloppy(from, pos, 3, null, target * 3, 1)[0];
}

const dist = (a, b) => {
  const sa = a[0] + a[1] + a[2] + 1e-4;
  const sb = b[0] + b[1] + b[2] + 1e-4;
  return Math.hypot(a[0] / sa - b[0] / sb, a[1] / sa - b[1] / sb, a[2] / sa - b[2] / sb) + 0.06 * Math.abs(Math.log(sa / sb));
};
/** How far a colour may sit from the skin tone and still be skin. */
const SKINNY = 0.085;

/** The mean colour within `r` texels of a place, but for the black between the islands. */
function smeared({ data, size }, r) {
  const sums = new Float64Array((size + 1) ** 2 * 4);
  for (let y = 0; y < size; y++) {
    const row = [0, 0, 0, 0];
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const own = data[k] + data[k + 1] + data[k + 2] > 4;
      for (let a = 0; a < 4; a++) {
        if (own) row[a] += a < 3 ? toLinear[data[k + a]] : 1;
        sums[((y + 1) * (size + 1) + x + 1) * 4 + a] = sums[(y * (size + 1) + x + 1) * 4 + a] + row[a];
      }
    }
  }
  return (u, v) => {
    const [x, y] = [u, v].map((c) => Math.floor((c - Math.floor(c)) * size));
    const [a, b, c, d] = [Math.max(0, x - r), Math.max(0, y - r), Math.min(size, x + r + 1), Math.min(size, y + r + 1)].map((q, i) => (i % 2 ? q * (size + 1) : q));
    const m = [0, 1, 2, 3].map((k) => sums[(d + c) * 4 + k] - sums[(d + a) * 4 + k] - sums[(b + c) * 4 + k] + sums[(b + a) * 4 + k]);
    return m.slice(0, 3).map((q) => q / Math.max(1, m[3]));
  };
}

/** Which material every vertex belongs to, decided per texture island; and the main colour of each piece of clothing. */
function classify({ name, pos, uv, V, tris, tex, count, veiled }) {
  const pic = [pixels(tex.body.color, 512), pixels(tex.head.color, 512)];
  const main = Array.from({ length: count }, (_, i) => BONES[V.bone[i * 4]][0]);
  // Skin tone from the cheeks.
  const cheek = [0, 0, 0, 0];
  const headBone = INDEX.get('Head');
  let low = Infinity;
  let high = -Infinity;
  let front = -Infinity;
  for (let i = 0; i < count; i++) if (V.bone[i * 4] === headBone && V.part[i] === 1) [low, high, front] = [Math.min(low, pos[i * 3 + 1]), Math.max(high, pos[i * 3 + 1]), Math.max(front, pos[i * 3 + 2])];
  for (let i = 0; i < count; i++) {
    const h = (pos[i * 3 + 1] - low) / (high - low);
    if (V.part[i] !== 1 || h < 0.3 || h > 0.55 || pos[i * 3 + 2] < front - 0.08 || Math.abs(pos[i * 3]) < 0.025) continue;
    const c = sample(pic[1], uv[i * 2], uv[i * 2 + 1]);
    for (let k = 0; k < 3; k++) cheek[k] += c[k];
    cheek[3]++;
  }
  const skin = cheek.slice(0, 3).map((v) => v / Math.max(1, cheek[3]));

  const parent = Uint32Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const same = new Map();
  for (let i = 0; i < count; i++) {
    const key = [V.part[i], ...[0, 1, 2].map((a) => Math.round(pos[i * 3 + a] * 5e3)), Math.round(uv[i * 2] * 1024), Math.round(uv[i * 2 + 1] * 1024)].join();
    if (same.has(key)) parent[find(i)] = find(same.get(key));
    else same.set(key, i);
  }
  for (const list of tris) for (let i = 0; i < list.length; i += 3) for (const k of [1, 2]) parent[find(list[i + k])] = find(list[i]);

  const islands = new Map();
  for (const list of tris)
    for (let i = 0; i < list.length; i += 3) {
      const r = find(list[i]);
      if (!islands.has(r)) islands.set(r, { tris: [], cut: list === tris[1] });
      islands.get(r).tris.push(list[i], list[i + 1], list[i + 2]);
    }
  const of = new Uint8Array(count);
  const eyes = [INDEX.get('LEye'), INDEX.get('REye')];
  const faceFrom = INDEX.get(FACE[0][0]);
  for (const { tris: t, cut } of islands.values()) {
    const ids = [...new Set(t)];
    const part = V.part[ids[0]];
    const mean = [0, 0, 0];
    for (const i of ids) sample(pic[part === 1 ? 1 : 0], uv[i * 2], uv[i * 2 + 1]).slice(0, 3).forEach((c, k) => (mean[k] += c / ids.length));
    let r = Region.upper;
    if (part === 2) r = cut ? Region.hair : Region.hard;
    else if (part === 1) {
      const eye = ids.filter((i) => eyes.includes(V.bone[i * 4])).length / ids.length;
      const jaw = ids.filter((i) => V.bone[i * 4] === faceFrom).length / ids.length;
      r = eye > 0.9 && ids.length < 400 ? Region.eye : jaw > 0.98 && ids.length < 400 ? Region.mouth : veiled && dist(mean, skin) > SKINNY * 1.5 ? Region.upper : Region.skin;
    } else {
      let skinny = 0;
      for (let i = 0; i < t.length; i += 3) {
        const u = (uv[t[i] * 2] + uv[t[i + 1] * 2] + uv[t[i + 2] * 2]) / 3;
        const v = (uv[t[i] * 2 + 1] + uv[t[i + 1] * 2 + 1] + uv[t[i + 2] * 2 + 1]) / 3;
        if (dist(sample(pic[0], u, v), skin) < SKINNY) skinny++;
      }
      const share = (re) => ids.filter((i) => re.test(main[i])).length / ids.length;
      const tone = (skinny * 3) / t.length;
      if (tone > 0.6 || (share(/Hand|Finger/) > 0.4 && dist(mean, skin) < 0.16) || (tone > 0.4 && share(/arm|Arm/) > 0.6 && dist(mean, skin) < 0.1)) r = Region.skin;
      else if (share(/Foot|Toe/) > 0.45) r = Region.shoe;
      else if (share(/Thigh|Calf|Foot|Toe/) > 0.5) r = Region.lower;
    }
    for (const i of ids) of[i] = r;
  }
  // The scalp shares its island with the face.
  const heads = [...islands.values()].map(({ tris: t }) => [...new Set(t)]).filter((l) => V.part[l[0]] === 1 && of[l[0]] === Region.skin).sort((a, b) => b.length - a.length);
  const hair = hairOn(veiled ? '' : name, { pos, uv, count }, [...of.keys()].filter((i) => of[i] === Region.eye), heads, pic[1]);
  if (!veiled) for (const l of heads) for (const i of l) if (hair.share(sample(pic[1], uv[i * 2], uv[i * 2 + 1]), hair.above[i]) > 0.5) of[i] = Region.scalp;
  for (const [list, r] of veiled ? [] : [[hair.hats, Region.upper], [hair.mouths, Region.mouth]]) for (const l of list) for (const i of l) of[i] = r;

  // The shaft of a boot is made of what the foot is.
  const looks = (r) => {
    const s = [0, 0, 0, 0];
    for (let i = 0; i < count; i++) if (of[i] === r && V.part[i] === 0) sample(pic[0], uv[i * 2], uv[i * 2 + 1]).slice(0, 3).forEach((c, k) => (s[k] += c, (s[3] += k ? 0 : 1)));
    return s.slice(0, 3).map((v) => v / Math.max(1, s[3]));
  };
  const [shoe, legs] = [looks(Region.shoe), looks(Region.lower)];
  for (const { tris: t } of islands.values()) {
    const ids = [...new Set(t)];
    if (V.part[ids[0]] !== 0 || of[ids[0]] !== Region.lower || ids.some((i) => /Thigh|Pelvis/.test(main[i])) || Math.max(...ids.map((i) => pos[i * 3 + 1])) > 0.5) continue;
    const mean = [0, 0, 0];
    for (const i of ids) sample(pic[0], uv[i * 2], uv[i * 2 + 1]).slice(0, 3).forEach((c, k) => (mean[k] += c / ids.length));
    if (dist(mean, shoe) < dist(mean, legs)) for (const i of ids) of[i] = Region.shoe;
  }

  return { of, hair, ...dyes(pic, { of, part: V.part, uv, tris: tris[0] }), skin: skin.map((v) => +v.toFixed(4)) };
}

/** The main colours of jacket, trousers and shoes, and what the pictures show at a place. */
function dyes(pic, { of, part, uv, tris }) {
  /** Commonest colour of a region, weighted by how much cloth shows it. */
  const tone = (r) => {
    const bins = new Map();
    for (let i = 0; i < tris.length; i += 3) {
      if (of[tris[i]] !== r || part[tris[i]] !== 0) continue;
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      const area = Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]));
      const c4 = sample(pic[0], (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3, (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3);
      const key = c4.slice(0, 3).map((v) => Math.round(Math.cbrt(v) * 9)).join();
      const bin = bins.get(key) ?? [0, 0, 0, 0];
      for (let k = 0; k < 3; k++) bin[k] += c4[k] * area;
      bin[3] += area;
      bins.set(key, bin);
    }
    const best = [...bins.values()].sort((a, b) => b[3] - a[3])[0];
    if (!best) return [0.05, 0.05, 0.05];
    const c0 = best.slice(0, 3).map((v) => v / best[3]);
    // Average of everything near the peak.
    const acc = [0, 0, 0, 0];
    for (const b of bins.values()) {
      const c = b.slice(0, 3).map((v) => v / b[3]);
      if (dist(c, c0) < 0.12) for (let k = 0; k < 4; k++) acc[k] += b[k];
    }
    return acc.slice(0, 3).map((v) => +(v / acc[3]).toFixed(4));
  };
  const cloth = smeared(pic[0], 3);
  /** What the pictures show at a place, linear; of cloth the colour, not the weave. */
  const shows = (part, u, v) => (part ? (part < 2 ? sample(pic[1], u, v) : [0.2, 0.2, 0.2]) : cloth(u, v));
  return { shows, tones: [tone(Region.upper), tone(Region.lower), tone(Region.shoe)] };
}
