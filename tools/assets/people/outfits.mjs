// Clothes others have modelled, in place of those somebody was photographed in: brought into the pose of the skeleton, hung on its bones, their pictures packed into one.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { Bvh } from './bvh.mjs';
import { glb, materials } from './glb.mjs';
import { pixels, toLinear } from './pix.mjs';
import { BONES, INDEX, THREE } from './rig.mjs';

const [UPPER, LOWER, SHOE, GLOW, SHELL, RUBBER] = [1, 2, 3, 13, 24, 26];
/** A garment: which meshes of <raw>/scout/<file>.glb, what they count as (jacket, trousers, or leather, which nobody dyes; by place if a function), and how many triangles it keeps. */
const part = (file, mesh, as, count, more = {}) => ({ file, mesh, as: typeof as === 'function' ? as : () => as, count, ...more });
/** What does not bend, but is moved and grown a little to fit the head. */
const worn = (by, size = 1, turn = 0) => ({ bone: 'Head', by, size, turn });
/** What only hangs from hips and legs, though arms are near. */
const low = { on: /Pelvis|Spine$|Thigh|Calf|Foot/ };
/** Tubes of light sewn on a jacket, and what holds them: they have no picture and hang where the jacket hangs. */
const lamps = (file) => [part(file, file, GLOW, 1600, { made: /glow/ }), part(file, file, SHELL, 700, { made: /shell|dead/ }), part(file, file, RUBBER, 1200, { made: /tape|rubber|wire/ })];
/** What was made in one is jacket above the belt, trousers below, and boots below `shin`; sleeves hang lower than belts. */
const waist = (h, shin = 0) => ([x, y]) => (y > h || Math.abs(x) > 0.3 ? UPPER : y > shin ? LOWER : SHOE);
/** Trousers several wear. */
const tech = [part('techtrousers_m', 'techtrousers_m', LOWER, 3600)];
const techChart = { 'techtrousers_m.cloth': [0.5, 0, 0.375], 'techtrousers_m.cloth_dark': [0.5, 0.375, 0.25], 'techtrousers_m.cloth_trim': [0.75, 0.375, 0.25, 48] };
/**
 * By who wears them. Of `parts`, `where` tells the triangles meant by their middle, `aside` moves all along x, `foot` marks shoes, `collar` what is above a height
 * and how much of that is left, `top` where a hood is cut off. `chart`: where the picture of a material lies in the common one, and how bright it may be,
 * as left, top and size; `own`: the same for what is left of the skin; `keep`: which of their own clothes they keep, `inner` where, and `sunk` how much closer to the body; `arms`: how much lower than the skeleton's
 * those of the garments hang, in degrees, or of one part, `sleeve` for `hung`, where they touch the waist; `dark`: which of what they keep is black, `gloved`: hands too; `bare`: nothing is left of the body; `without`: pieces that do not go with it; `hat`: hair is covered.
 */
export const OUTFITS = {
  Male_Adult_01: {
    parts: [part('jacket_tech_m', 'jacket', UPPER, 4600), part('jacket_tech_m', 'epaulettes', UPPER, 300), part('jacket_tech_m', 'trousers', LOWER, 3000), part('jacket_tech_m', 'straps', SHOE, 1000, low), part('jacket_tech_m', 'shoes', SHOE, 1700, { foot: true }), part('jacket_tech_m', 'mask', SHOE, 1900, worn([0, -0.055, 0])), ...lamps('jacket_tech_m_lights')],
    chart: { 'jacket_tech_m.Chest2': [0, 0, 0.5], 'jacket_tech_m.Legs2': [0.5, 0, 0.5], 'jacket_tech_m.Mask1': [0, 0.5, 0.4] },
    own: [0.5, 0.5, 0.5],
    arms: -30,
    without: ['respirator', 'rebreather', 'mask', 'headset', 'phones', 'glasses'],
  },
  Male_Adult_14: {
    parts: [part('longcoat_m', 'longcoat_m', UPPER, 6200), ...lamps('longcoat_m_lights')],
    chart: { 'longcoat_m.wool': [0, 0, 0.5] },
    own: [0.5, 0, 0.5],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER, LOWER, SHOE],
  },
  Business_Male_07: {
    parts: [part('streetwear_m', 'suit', waist(0.93), 7400, { collar: [1.48, 0.35] }), part('streetwear_m', 'shoes', SHOE, 1900, { foot: true })],
    chart: { 'streetwear_m.cloth': [0, 0, 0.75] },
    own: [0.75, 0, 0.25],
    gloved: true,
  },
  Female_Adult_02: {
    parts: [part('soldier_f', 'jacket', UPPER, 3600), part('soldier_f', 'pads', SHOE, 3600), part('soldier_f', 'boots', LOWER, 1600, { where: ([, y]) => y > 0.13 }), part('soldier_f', 'backpack', SHOE, 1000), part('soldier_f', 'mask', SHOE, 800, worn([0, 0, 0])), part('soldier_f', 'visor', SHOE, 300, worn([0, 0, 0]))],
    chart: { 'soldier_f.lambert2SG': [0, 0, 0.625], 'soldier_f.lambert3SG': [0.625, 0, 0.375] },
    own: [0.625, 0.375, 0.375],
    keep: [SHOE],
    dark: [SHOE],
    gloved: true,
    without: ['respirator', 'rebreather', 'mask', 'visor', 'monocle', 'goggles', 'nightvision', 'glasses'],
  },
  Female_Adult_11: {
    parts: [part('streetset_f', 'jacket', UPPER, 4000), part('streetset_f', 'top', UPPER, 1000), part('streetset_f', 'scarf', UPPER, 900), part('streetset_f', 'shorts', LOWER, 2000), part('streetset_f', 'boots', SHOE, 2600), part('streetset_f', 'belt', SHOE, 2000, low)],
    chart: { 'streetset_f.leather': [0, 0, 0.5], 'streetset_f.leather_boots': [0.5, 0, 0.375], 'streetset_f.cloth_shorts': [0, 0.5, 0.3125], 'streetset_f.cloth_top': [0.3125, 0.5, 0.1875], 'streetset_f.cloth_scarf': [0.3125, 0.6875, 0.125], 'streetset_f.leather_pouch': [0.5, 0.375, 0.25], 'streetset_f.leather_belt': [0.875, 0, 0.125] },
    own: [0.625, 0.625, 0.375],
    keep: [UPPER, LOWER, SHOE],
    inner: ([x, y, z], what) => what !== UPPER || (Math.abs(x) < 0.1 && z > 0 && y > 1.1),
    dark: [UPPER, LOWER],
  },
  Female_Adult_09: {
    parts: [part('wideset_f', 'wideset_f', waist(1.02), 7800)],
    chart: { 'wideset_f.leather': [0, 0, 0.5], 'wideset_f.cloth': [0.5, 0, 0.25], 'wideset_f.metal': [0.75, 0, 0.0625] },
    own: [0, 0.5, 0.5],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER, LOWER, SHOE],
  },
  Female_Adult_14: {
    parts: [part('ninja_f', 'ninja_f', waist(0.98, 0.32), 11000, { top: 1.455 })],
    chart: { 'ninja_f.cloth': [0, 0, 0.75] },
    own: [0.75, 0, 0.25],
  },
  Female_Adult_05: {
    parts: [part('bikercrop_f', 'bikercrop_f', UPPER, 2200)],
    chart: { 'bikercrop_f.material_0': [0, 0, 0.375] },
    own: [0.375, 0, 0.625],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER, LOWER],
  },
  Female_Adult_01: {
    parts: [part('jumpsuit_f', 'jumpsuit_f', waist(0.98), 6800)],
    chart: { 'jumpsuit_f.patent': [0, 0, 0.5, 90], 'jumpsuit_f.metal': [0.5, 0.5, 0.0625] },
    own: [0.5, 0, 0.5],
    keep: [LOWER, SHOE],
    dark: [LOWER],
  },
  Business_Female_02: {
    parts: [part('leatherhood_f', 'leatherhood_f', UPPER, 5200), ...lamps('leatherhood_f_lights')],
    chart: { 'leatherhood_f.leather': [0, 0, 0.5] },
    own: [0.5, 0, 0.5],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER],
  },
  Male_Adult_13: {
    parts: [part('androidbody_a', 'androidbody_a', UPPER, 6500, { stiff: true, made: /painted/ }), part('androidbody_a', 'androidbody_a', SHOE, 5000, { stiff: true, made: /^(?!painted)/ })],
    chart: { 'androidbody_a.painted': [0, 0, 0.5], 'androidbody_a.chrome': [0.5, 0, 0.375], 'androidbody_a.plastic_dark': [0.5, 0.375, 0.375], 'androidbody_a.metal_dark': [0, 0.5, 0.0625], 'androidbody_a.lambert1': [0.0625, 0.5, 0.0625], 'androidbody_a.glass': [0.125, 0.5, 0.0625] },
    own: [0.875, 0.875, 0.125],
    bare: true,
  },
  Delivery_Male_01: {
    parts: [part('puffer_m', 'puffer_m', UPPER, 4400), ...lamps('puffer_m_lights'), ...tech],
    chart: { 'puffer_m.nylon': [0, 0, 0.5], 'puffer_m.metal': [0, 0.5, 0.125], ...techChart },
    own: [0.5, 0.625, 0.375],
    keep: [SHOE],
  },
  Male_Adult_02: {
    parts: [part('racerjacket_m', 'racerjacket_m', UPPER, 3900), ...tech],
    chart: { 'racerjacket_m.leather': [0, 0, 0.5], ...techChart },
    own: [0, 0.5, 0.5],
    keep: [UPPER, SHOE],
    dark: [UPPER, SHOE],
  },
  Construction_Male_01: {
    parts: [part('armorjacket_u', 'armorjacket_u', UPPER, 6800), ...tech],
    chart: { 'armorjacket_u.Cloth1_1': [0, 0, 0.5], 'armorjacket_u.Cloth1': [0, 0.5, 0.25], 'armorjacket_u.Cloth': [0, 0.75, 0.25], ...techChart },
    own: [0.5, 0.625, 0.375],
    keep: [UPPER, SHOE],
    dark: [UPPER],
  },
  Male_Adult_03: {
    parts: [part('bomber_m', 'bomber_m', UPPER, 4400), ...lamps('bomber_m_lights')],
    chart: { 'bomber_m.nylon': [0, 0, 0.5] },
    own: [0.5, 0, 0.5],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER, LOWER],
  },
  Male_Adult_12: {
    parts: [part('suedebomber_m', 'suedebomber_m', UPPER, 4200)],
    chart: { 'suedebomber_m.cloth': [0, 0, 0.5] },
    own: [0.5, 0, 0.5],
    keep: [LOWER, SHOE],
    dark: [LOWER, SHOE],
  },
  Male_Adult_20: {
    parts: [part('empire_gear', 'jacket', UPPER, 4600, { aside: -0.028 }), part('empire_gear', 'trousers', LOWER, 3400), part('empire_gear', 'backpack', SHOE, 2600, { made: /Backpack/, bone: 'Spine2', by: [0, 0, 0], size: 1, turn: 0 }), part('empire_gear', 'shoes', SHOE, 1700, { foot: true }), part('empire_gear', 'respirator', SHOE, 3000, worn([-0.02, 0.05, 0.01]))],
    chart: { 'empire_gear.material': [0, 0, 0.5], 'empire_gear.Bottom': [0.5, 0, 0.5], 'empire_gear.Helmet': [0, 0.5, 0.3125], 'empire_gear.Backpack': [0.3125, 0.5, 0.3125], 'empire_gear.Shoes': [0.625, 0.5, 0.1875] },
    own: [0.8125, 0.5, 0.1875],
    keep: [LOWER],
    inner: ([, y]) => y < 0.4 || y > 1.4,
    dark: [LOWER],
    arms: -41,
    sleeve: ([x, y]) => (y > 1.25 ? 0 : x < -0.206 || x > 0.137 + (1.15 - y) * 0.2 ? 2 : 1),
    gloved: true,
    without: ['respirator', 'rebreather', 'mask', 'headset', 'phones', 'visor', 'monocle', 'goggles', 'nightvision', 'glasses'],
  },
  Female_Adult_07: {
    parts: [part('parka_f', 'parka_f', UPPER, 5000), ...lamps('parka_f_lights')],
    chart: { 'parka_f.cloth': [0, 0, 0.5] },
    own: [0.5, 0, 0.5],
    keep: [UPPER, LOWER, SHOE],
    dark: [UPPER, LOWER, SHOE],
  },
  Business_Female_04: {
    parts: [part('opencoat_f', 'opencoat_f', UPPER, 4800)],
    chart: { 'opencoat_f.wool': [0, 0, 0.5], 'opencoat_f.plastic_dark': [0, 0.5, 0.0625] },
    own: [0.5, 0, 0.5],
    keep: [UPPER, LOWER, SHOE],
    inner: ([x, y, z]) => y < 0.8 || y > 1.35 || (Math.abs(x) < 0.08 && z > 0),
    sunk: 0.012,
    dark: [UPPER, LOWER, SHOE],
  },
  Construction_Male_04: {
    parts: [part('coverall_m', 'coverall_m', waist(0.98), 6800), part('exoskeleton', 'legs', SHOE, 3000, { stiff: true, arms: 45 }), part('exoskeleton', 'upper', SHOE, 3600, { bone: 'Spine2', by: [0, -0.1, 0], size: 0.94, turn: 0, where: ([x]) => Math.abs(x) < 0.34 })],
    chart: { 'coverall_m.cloth': [0, 0, 0.5], 'exoskeleton.Foot_brace1_1': [0.5, 0, 0.5], 'exoskeleton.Belt2_4': [0.5, 0.5, 0.25] },
    own: [0, 0.5, 0.5],
    keep: [SHOE],
  },
  Male_Adult_17: {
    parts: [part('platevest_b', 'platevest_b', SHOE, 2310, { on: /Spine|Clav/ }), ...tech],
    chart: { 'platevest_b.01_-_Default': [0, 0, 0.375], ...techChart },
    own: [0, 0.5, 0.5],
    keep: [UPPER, SHOE],
    inner: ([, y]) => y < 0.3 || y > 0.97,
    dark: [UPPER, SHOE],
  },
  Business_Female_03: {
    parts: [part('leathercoat_f', 'leathercoat_f', UPPER, 5000), part('ninja_f', 'ninja_f', waist(9, 0.32), 4200, { where: ([, y]) => y < 0.56, arms: 0 })],
    chart: { 'leathercoat_f.leather': [0, 0, 0.5], 'ninja_f.cloth': [0.5, 0, 0.5] },
    own: [0, 0.5, 0.5],
    keep: [UPPER],
    inner: ([x, y, z]) => Math.abs(x) > 0.3 || (Math.abs(x) < 0.06 && y > 1.2 && z > -0.03),
    dark: [UPPER],
    sunk: 0.03,
    arms: 45,
  },
};

const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const long = (a) => Math.hypot(...a);
const unit = (a) => a.map((v) => v / (long(a) || 1));

/** The middle of every triangle, its area and which way it faces. */
const facets = (tris) => {
  const out = [];
  for (let i = 0; i < tris.length; i += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => Array.from(tris.slice(i + k, i + k + 3)));
    const n = cross(sub(b, a), sub(c, a));
    if (long(n) > 1e-9) out.push({ at: a.map((v, k) => (v + b[k] + c[k]) / 3), n: unit(n), w: long(n) });
  }
  return out;
};

/** Which way a sleeve or trouser leg runs from a joint: a line through its middles, `first` to 1 of the length of the bone. Null where there is none. */
function along(list, from, way, length, reach, first) {
  const SLICES = 10;
  let d = unit(way);
  for (let pass = 0; pass < 14; pass++) {
    const sums = Array.from({ length: SLICES }, () => [0, 0, 0, 0]);
    for (const { at, n, w } of list) {
      const r = sub(at, from);
      const t = dot(r, d);
      const k = Math.floor(((t / length - first) / (1 - first)) * SLICES);
      if (k < 0 || k >= SLICES) continue;
      const off = r.map((v, i) => v - d[i] * t);
      const l = long(off);
      // What faces the bone belongs to something beside it.
      if (l > reach || dot(off, n) < 0.2 * l) continue;
      for (let i = 0; i < 3; i++) sums[k][i] += off[i] * w;
      sums[k][3] += w;
    }
    const turn = [0, 0, 0, 0];
    let seen = 0;
    sums.forEach((s, k) => {
      if (s[3] < 1e-4) return;
      const t = (first + ((k + 0.5) / SLICES) * (1 - first)) * length;
      for (let i = 0; i < 3; i++) turn[i] += (s[i] / s[3]) * t;
      (turn[3] += t * t), seen++;
    });
    if (seen < 3) return null;
    d = unit(d.map((v, i) => v + turn[i] / turn[3]));
  }
  return d;
}

/** How every bone of the skeleton is turned and moved into the pose of the clothes. `told`: arms hang just as `arms` says. */
function pose(joint, list, arms, told) {
  const moves = BONES.map(() => new THREE.Matrix4());
  const report = [];
  for (const [side, sign] of [['L', 1], ['R', -1]])
    for (const { chain, ends, reach, first, lower, told: sure } of [
      { chain: [['UpperArm'], ['Forearm', 'Hand', ...[0, 1, 2, 3, 4].flatMap((f) => [`Finger${f}`, `Finger${f}1`])]], ends: ['UpperArm', 'Forearm', 'Hand'], reach: [0.11, 0.09], first: [0.3, 0.1], lower: arms, told },
      { chain: [['Thigh'], ['Calf', 'Foot', 'Toe0']], ends: ['Thigh', 'Calf', 'Foot'], reach: [0.13, 0.12], first: [0.35, 0.05], lower: 0 },
    ]) {
      const at = ends.map((n) => joint(`${side}_${n}`));
      let from = at[0];
      let turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (sign * lower * Math.PI) / 180);
      chain.forEach((bones, k) => {
        const own = sub(at[k + 1], at[k]);
        const guess = new THREE.Vector3(...own).applyQuaternion(turn).toArray();
        const way = (!sure && along(list, from, guess, long(own), reach[k], first[k])) || guess;
        turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...unit(own)), new THREE.Vector3(...unit(way)));
        report.push(`${side} ${ends[k]} ${((2 * Math.acos(Math.min(1, Math.abs(turn.w))) * 180) / Math.PI).toFixed(0)}°`);
        const m = new THREE.Matrix4().makeTranslation(...from).multiply(new THREE.Matrix4().makeRotationFromQuaternion(turn)).multiply(new THREE.Matrix4().makeTranslation(...at[k].map((v) => -v)));
        for (const b of bones) moves[INDEX.get(`${side}_${b}`)] = m;
        from = new THREE.Vector3(...at[k + 1]).applyMatrix4(m).toArray();
      });
    }
  console.log(' ', report.join(', '));
  return moves;
}

/** One corner for all that agree in place, normal and chart. */
function welded({ tris, nrm, uv }) {
  const known = new Map();
  const out = { pos: [], nrm: [], uv: [], tris: [] };
  for (let i = 0; i < tris.length / 3; i++) {
    const [p, n, t] = [tris.slice(i * 3, i * 3 + 3), nrm.slice(i * 3, i * 3 + 3), uv.slice(i * 2, i * 2 + 2)];
    const key = [...Array.from(p, (v) => Math.round(v * 2e4)), ...Array.from(n, (v) => Math.round(v * 12)), ...Array.from(t, (v) => Math.round(v * 8192))].join();
    let id = known.get(key);
    if (id === undefined) {
      known.set(key, (id = out.pos.length / 3));
      out.pos.push(...p);
      out.nrm.push(...unit(Array.from(n)));
      out.uv.push(...t);
    }
    out.tris.push(id);
  }
  return out;
}
function thinner({ pos, nrm, uv, tris }, count) {
  if (tris.length / 3 <= count) return tris;
  const n = pos.length / 3;
  const attr = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) attr.set([...nrm.slice(i * 3, i * 3 + 3), ...uv.slice(i * 2, i * 2 + 2)], i * 5);
  return Array.from(MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(tris), Float32Array.from(pos), 3, attr, 5, [0.06, 0.06, 0.06, 0.3, 0.3], null, count * 3, 1, [])[0]);
}

/** Weights for corners from the nearest of a body in the same pose, made even over the cloth; `allowed`: which of the body, for a corner that counts as jacket, trousers or leather; `sleeve`: whether a corner is part of one (2), of what hangs beside it (1) or of either (0). */
function hung(piece, body, allowed, sleeve) {
  const { stiff, foot } = piece;
  const n = piece.pos.length / 3;
  const own = [UPPER, LOWER, SHOE].map((as) => body.filter((b) => allowed(b, as)));
  const used = new Set(piece.tris);
  // Corners that differ only in chart or normal move as one.
  const place = new Map();
  const of = Array.from({ length: n }, (_, i) => {
    const key = piece.pos.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 5e3)).join();
    return place.get(key) ?? place.set(key, place.size).get(key);
  });
  const kind = new Uint8Array(place.size);
  if (sleeve) of.forEach((k, i) => (kind[k] = sleeve(piece.pos.slice(i * 3, i * 3 + 3))));
  if (sleeve) piece.tris = piece.tris.filter((_, i, all) => { const kinds = [0, 1, 2].map((k) => kind[of[all[i - (i % 3) + k]]]); return !(kinds.includes(1) && kinds.includes(2)); });
  const all = Array.from({ length: n }, (_, i) => {
    if (!used.has(i)) return new Map();
    const [p, nrm] = [piece.pos.slice(i * 3, i * 3 + 3), piece.nrm.slice(i * 3, i * 3 + 3)];
    const near = [];
    for (const b of own[piece.as(p) - UPPER]) {
      if (kind[of[i]] && b.arm !== (kind[of[i]] === 2)) continue;
      if (foot && b.at[0] * p[0] < 0) continue;
      let d = (b.at[0] - p[0]) ** 2 + (b.at[1] - p[1]) ** 2 + (b.at[2] - p[2]) ** 2;
      if (near.length < 6 || d < near.at(-1)[0]) {
        // What faces away is the far side of something thin, or another limb.
        if (dot(nrm, b.n) < -0.2 && d > 1e-4) d *= 9;
        near.push([d, b]);
        near.sort((x, y) => x[0] - y[0]);
        near.length = Math.min(near.length, 6);
      }
    }
    const sum = new Map();
    for (const [d, b] of near) for (const [bone, w] of b.bones) sum.set(bone, (sum.get(bone) ?? 0) + w / (d + 1e-4));
    return sum;
  });
  let even = Array.from({ length: place.size }, () => new Map());
  all.forEach((sum, i) => {
    if (!sum.size) return;
    const total = [...sum.values()].reduce((a, b) => a + b, 0) || 1;
    for (const [b, w] of sum) even[of[i]].set(b, w / total);
  });
  const beside = Array.from({ length: place.size }, () => new Set());
  for (let i = 0; i < piece.tris.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) beside[of[piece.tris[i + a]]].add(of[piece.tris[i + b]]), beside[of[piece.tris[i + b]]].add(of[piece.tris[i + a]]);
  for (let pass = 0; pass < 8; pass++)
    even = even.map((mine, i) => {
      const sum = new Map();
      const add = (m, share) => { for (const [b, w] of m) sum.set(b, (sum.get(b) ?? 0) + w * share); };
      add(mine, beside[i].size ? 0.5 : 1);
      for (const j of beside[i]) add(even[j], 0.5 / beside[i].size);
      return sum;
    });
  if (stiff) {
    // Every shell of a machine moves with one bone.
    const shells = new Map();
    const seen = new Uint8Array(place.size);
    for (let i = 0; i < place.size; i++) {
      if (seen[i]) continue;
      const shell = [i];
      const sum = new Map();
      seen[i] = 1;
      for (const j of shell) {
        for (const [b, w] of even[j]) { const [name] = BONES[b]; const k = /Finger/.test(name) ? INDEX.get(`${name[0]}_Hand`) : b; sum.set(k, (sum.get(k) ?? 0) + w); }
        for (const k of beside[j]) if (!seen[k]) (seen[k] = 1), shell.push(k);
      }
      const [first] = [...sum].sort((a, b) => b[1] - a[1]);
      for (const j of shell) shells.set(j, new Map([[first?.[0] ?? 0, 1]]));
    }
    even = even.map((_, i) => shells.get(i));
  }
  return of.map((k) => {
    const four = [...even[k]].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = four.reduce((s, [, w]) => s + w, 0) || 1;
    return four.map(([b, w]) => [b, w / total]);
  });
}

const blend = (moves, bones) => {
  const m = new THREE.Matrix4();
  m.elements.fill(0);
  for (const [b, w] of bones) moves[b].elements.forEach((v, i) => (m.elements[i] += v * w));
  return m;
};

/** Turns and shifts a shoe to where a foot stands. */
function shod(piece, foot) {
  const measure = (pos) => {
    const [cx, cz] = [0, 2].map((k) => pos.reduce((s, p) => s + p[k], 0) / pos.length);
    let [xx, xz, zz] = [0, 0, 0];
    for (const p of pos) (xx += (p[0] - cx) ** 2), (xz += (p[0] - cx) * (p[2] - cz)), (zz += (p[2] - cz) ** 2);
    const angle = 0.5 * Math.atan2(2 * xz, zz - xx);
    const way = [Math.sin(angle), Math.cos(angle)];
    const far = pos.map((p) => (p[0] - cx) * way[0] + (p[2] - cz) * way[1]);
    const [lo, hi] = [Math.min(...far), Math.max(...far)];
    return { angle, mid: [cx + (way[0] * (lo + hi)) / 2, Math.min(...pos.map((p) => p[1])), cz + (way[1] * (lo + hi)) / 2] };
  };
  const low = piece.filter((p) => p[1] < 0.1);
  const [is, to] = [measure(low), measure(foot)];
  return new THREE.Matrix4().makeTranslation(...to.mid).multiply(new THREE.Matrix4().makeRotationY(to.angle - is.angle)).multiply(new THREE.Matrix4().makeTranslation(...is.mid.map((v) => -v)));
}

/**
 * `V`, `tris` and `of` (regions) are those of the body, changed in place: what is covered goes, the clothes come. Returns the pictures and the regions.
 * `joint`: where a bone starts at rest. Slow, so kept in <raw>/outfits.
 */
export function redress({ name, raw, V, tris, of, joint, skin, picture }) {
  const { parts, chart, own, arms = 0, gloved, dark = [], bare, keep = [], inner = () => true, sunk = 0, sleeve } = OUTFITS[name];
  const dir = join(raw, 'outfits', name);
  mkdirSync(dir, { recursive: true });
  const kept = join(dir, 'fitted.json');
  if (existsSync(kept)) {
    const was = JSON.parse(readFileSync(kept));
    Object.assign(V, was.V);
    tris.splice(0, 2, ...was.tris);
    return was;
  }
  const files = [...new Set(parts.map((q) => q.file))].map((file) => [file, join(raw, 'scout', `${file}.glb`)]);
  const meshes = files.flatMap(([file, at]) => glb(at).map((g) => ({ ...g, file })));
  const cloths = new Map();
  const pieces = parts.flatMap((q) => {
    const own = meshes.filter((g) => g.file === q.file && (!q.mesh || g.mesh === q.mesh) && (!q.made || q.made.test(g.material))).map((g) => ({ ...q, ...welded(g), material: `${q.file}.${g.material}` }));
    for (const p of own) {
      if (!chart[p.material]) continue;
      const fine = p.nrm;
      const soft = !q.stiff && !q.bone && !q.foot;
      if (soft) p.nrm = calmed(p);
      const size = Math.round(chart[p.material][2] * SIZE);
      if (!cloths.has(p.material)) cloths.set(p.material, { size, slopes: new Float32Array(size * size * 2), crease: new Float32Array(size * size), near: new Int32Array(size * size).fill(-1) });
      relief(p, fine, cloths.get(p.material));
      const flat = (list, n) => p.tris.flatMap((v) => list.slice(v * n, v * n + n));
      if (soft) Object.assign(p, welded({ tris: flat(p.pos, 3), nrm: flat(p.nrm, 3), uv: flat(p.uv, 2) }));
    }
    for (const p of own) p.uncut = p.tris;
    for (const { pos } of own) if (q.aside) for (let i = 0; i < pos.length; i += 3) pos[i] += q.aside;
    for (const p of own) if (q.where) p.tris = p.tris.filter((_, i, all) => { const t = i - (i % 3); return q.where([0, 1, 2].map((k) => (p.pos[all[t] * 3 + k] + p.pos[all[t + 1] * 3 + k] + p.pos[all[t + 2] * 3 + k]) / 3)); });
    for (const p of own) if (q.top) {
      p.tris = p.tris.filter((_, i, all) => { const t = i - (i % 3); return [0, 1, 2].some((k) => p.pos[all[t + k] * 3 + 1] < q.top); });
      for (let i = 1; i < p.pos.length; i += 3) p.pos[i] = Math.min(p.pos[i], q.top);
    }
    for (const { pos } of own) if (q.collar) for (let i = 1; i < pos.length; i += 3) pos[i] = Math.min(pos[i], q.collar[0] + (pos[i] - q.collar[0]) * q.collar[1]);
    const total = own.reduce((n, p) => n + p.tris.length / 3, 0);
    for (const p of own) p.tris = thinner(p, Math.floor(((p.tris.length / 3) * q.count) / total));
    return own;
  });

  const count = V.part.length;
  const p = new THREE.Vector3();
  const rigid = new THREE.Matrix3();
  const main = (b) => BONES[b.bones[0]?.[0] ?? 0][0];
  // The body in the pose of the clothes; what was made with its arms elsewhere has its own.
  const stances = new Map();
  for (const lower of new Set(pieces.filter(({ bone }) => !bone).map((q) => q.arms ?? arms))) {
    const soft = pieces.filter((q) => !q.bone && !q.foot && (q.arms ?? arms) === lower);
    const moves = pose(joint, facets(soft.flatMap(({ pos, uncut: t }) => t.flatMap((v) => pos.slice(v * 3, v * 3 + 3)))), lower, !!sleeve);
    const body = Array.from({ length: count }, (_, i) => {
      const bones = [0, 1, 2, 3].map((k) => [V.bone[i * 4 + k], V.weight[i * 4 + k]]).filter(([, w]) => w > 0);
      const m = blend(moves, bones);
      return { i, bones, arm: /Arm|arm/.test(BONES[bones[0][0]][0]), rest: V.pos.slice(i * 3, i * 3 + 3), at: p.fromArray(V.pos, i * 3).applyMatrix4(m).toArray(), n: unit(p.fromArray(V.nrm, i * 3).applyMatrix3(rigid.setFromMatrix4(m)).toArray()) };
    });
    stances.set(lower, { moves, body, cloth: body.filter((b) => bare || V.part[b.i] === 0 || /Neck|Spine/.test(main(b))) });
  }

  // Corners of jackets, for what is sewn on them.
  const sewn = [];
  for (const piece of pieces) {
    const { as, bone, foot, by, size, turn, on } = piece;
    const { moves, body, cloth } = stances.get(piece.arms ?? arms) ?? {};
    const n = piece.pos.length / 3;
    const used = new Set(piece.tris);
    const counts = piece.tris.map((_, i, all) => as([0, 1, 2].map((k) => [0, 1, 2].reduce((sum, c) => sum + piece.pos[all[i - (i % 3) + c] * 3 + k] / 3, 0))));
    let weights;
    let back;
    if (bone) {
      weights = Array(n).fill([[INDEX.get(bone), 1]]);
      const from = joint(bone);
      const m = new THREE.Matrix4().makeTranslation(...from.map((v, k) => v + by[k])).multiply(new THREE.Matrix4().makeRotationY((turn * Math.PI) / 180)).multiply(new THREE.Matrix4().makeScale(size, size, size)).multiply(new THREE.Matrix4().makeTranslation(...from.map((v) => -v)));
      back = () => m;
    } else if (foot) {
      const feet = [1, -1].map((side) => {
        const theirs = body.filter((b) => /Foot|Toe/.test(main(b)) && b.rest[0] * side > 0 && V.part[b.i] === 0);
        const mine = [...used].filter((v) => piece.pos[v * 3] * side > 0).map((v) => piece.pos.slice(v * 3, v * 3 + 3));
        return shod(mine, theirs.map((b) => b.rest).filter((q) => q[1] < 0.1));
      });
      for (const v of used) {
        const m = feet[piece.pos[v * 3] > 0 ? 0 : 1];
        p.fromArray(piece.pos, v * 3).applyMatrix4(m).toArray(piece.pos, v * 3);
        p.fromArray(piece.nrm, v * 3).applyMatrix3(rigid.setFromMatrix4(m)).toArray(piece.nrm, v * 3);
      }
      weights = hung(piece, body.map((b) => ({ ...b, at: b.rest, n: V.nrm.slice(b.i * 3, b.i * 3 + 3) })), (b) => V.part[b.i] === 0 && /Foot|Toe|Calf/.test(main(b)));
      back = () => new THREE.Matrix4();
    } else if (!chart[piece.material]) {
      weights = hung({ ...piece, as: () => UPPER }, sewn, () => true);
      back = (w) => blend(moves, w).invert();
    } else {
      weights = hung(piece, cloth, (b, as) => (bare ? true : on ? on.test(main(b)) : as === LOWER ? !/Arm|arm|Clav|Hand|Finger|Toe/.test(main(b)) : !/Hand|Finger|Toe/.test(main(b))), as([0, 9, 0]) === UPPER ? sleeve : undefined);
      back = (w) => blend(moves, w).invert();
    }
    if (as([0, 9, 0]) === UPPER) for (const v of used) sewn.push({ at: piece.pos.slice(v * 3, v * 3 + 3), n: piece.nrm.slice(v * 3, v * 3 + 3), bones: weights[v] });
    const at = new Map();
    const [x, y, wide] = chart[piece.material] ?? [];
    const edge = 1 / (SIZE * wide);
    // Every triangle counts as one thing.
    piece.made = piece.tris.map((v, i) => {
      const id = v * 4 + counts[i];
      if (at.has(id)) return at.get(id);
      const m = back(weights[v]);
      const nrm = unit(p.fromArray(piece.nrm, v * 3).applyMatrix3(rigid.setFromMatrix4(m)).toArray());
      at.set(id, V.part.length);
      V.pos.push(...p.fromArray(piece.pos, v * 3).applyMatrix4(m).toArray());
      V.nrm.push(...nrm);
      V.uv.push(...[0, 1].map((k) => (wide ? [x, y][k] + Math.min(1 - edge, Math.max(edge, piece.uv[v * 2 + k])) * wide : piece.uv[v * 2 + k])));
      for (let k = 0; k < 4; k++) V.bone.push(weights[v][k]?.[0] ?? 0), V.weight.push(weights[v][k]?.[1] ?? 0);
      V.part.push(wide ? 0 : 2);
      of.push(counts[i]);
      return at.get(id);
    });
  }

  // Of the body only skin that shows stays; what lies just under the clothes sinks a little.
  const dressed = pieces.flatMap((q) => q.made);
  const bvh = new Bvh(V.pos, dressed);
  const shell = (t) => { const [a, b, c] = [0, 1, 2].map((k) => V.pos.slice(dressed[t * 3 + k] * 3, dressed[t * 3 + k] * 3 + 3)); return unit(cross(sub(b, a), sub(c, a))); };
  const hidden = new Uint8Array(count);
  const worn = new Set([...tris[0], ...tris[1]]);
  for (const v of worn) {
    if (v >= count) continue;
    const [at, n] = [V.pos.slice(v * 3, v * 3 + 3), V.nrm.slice(v * 3, v * 3 + 3)];
    const hand = /Hand|Finger/.test(BONES[V.bone[v * 4]][0]);
    if (bare || (V.part[v] === 0 && !hand && !((of[v] === skin || keep.includes(of[v])) && inner(at, of[v])))) hidden[v] = 2;
    else if (hand && V.weight[v * 4] > 0.9) continue;
    // Covered, or it has come through.
    else if (bvh.cast(at, n, 0.07).length || bvh.cast(at, n.map((c) => -c), 0.08).some(([, t]) => dot(shell(t), n) > 0.3)) hidden[v] = 1;
  }
  const near = Array.from({ length: count }, () => []);
  const key = new Map();
  const same = Array.from({ length: count }, (_, i) => { const k = V.pos.slice(i * 3, i * 3 + 3).map((c) => Math.round(c * 1e4)).join(); return key.get(k) ?? key.set(k, i).get(k); });
  for (const list of tris) for (let i = 0; i < list.length; i++) near[same[list[i]]].push(same[list[i - (i % 3) + ((i + 1) % 3)]], same[list[i - (i % 3) + ((i + 2) % 3)]]);
  // A rim under the clothes stays, two triangles wide.
  let open = Uint8Array.from(hidden, (h, i) => (hidden[same[i]] || h ? 0 : 1));
  for (let pass = 0; pass < 2; pass++) open = open.map((o, i) => (o || near[same[i]].some((j) => open[j]) ? 1 : 0));
  for (const k of [0, 1]) tris[k] = tris[k].filter((_, i, all) => [0, 1, 2].every((j) => { const v = all[i - (i % 3) + j]; return hidden[v] !== 2 && open[same[v]]; }));
  if (sunk) for (const v of worn) if (v < count && !hidden[v] && keep.includes(of[v])) for (let k = 0; k < 3; k++) V.pos[v * 3 + k] -= V.nrm[v * 3 + k] * sunk;
  for (let v = 0; v < count; v++) if (hidden[v] === 1) {
    const [at, n] = [V.pos.slice(v * 3, v * 3 + 3), V.nrm.slice(v * 3, v * 3 + 3)];
    const through = bvh.cast(at, n.map((c) => -c), 0.08).filter(([, t]) => dot(shell(t), n) > 0.3).map(([d]) => d);
    const above = bvh.cast(at, n, 0.07).map(([d]) => d);
    const deep = through.length ? Math.max(...through) + 0.012 : Math.max(0, 0.012 - Math.min(...above));
    for (let k = 0; k < 3; k++) V.pos[v * 3 + k] -= n[k] * deep;
  }
  tris[0].push(...dressed);

  // What is left of the body's own picture.
  const isles = islands(tris[0].filter((_, i, all) => { const v = all[i - (i % 3)]; return v < count && V.part[v] === 0; }), V.uv);
  const { scale, places } = packed(isles, own[2]);
  isles.forEach(({ ids, lo }, k) => { for (const v of ids) for (const a of [0, 1]) V.uv[v * 2 + a] = own[a] + places[k][a] + (V.uv[v * 2 + a] - lo[a]) * scale; });
  console.log(`  ${tris[0].length / 3} triangles, ${dressed.length / 3} of them clothes; skin at ${scale.toFixed(2)} of its size`);
  const patches = isles.map(({ ids, lo, hi }, k) => ({ black: ids.filter((v) => (of[v] === skin ? gloved || /Foot|Toe/.test(BONES[V.bone[v * 4]][0]) : dark.includes(of[v]) || !keep.includes(of[v]))).length > ids.length / 2, from: lo, size: [0, 1].map((a) => hi[a] - lo[a]), to: [0, 1].map((a) => own[a] + places[k][a]) }));
  // Black is not dyed.
  isles.forEach(({ ids }, k) => { if (patches[k].black) for (const v of ids) of[v] = SHOE; });
  const made = paint({ dir, files, chart, patches, scale, picture, cloths });
  writeFileSync(kept, JSON.stringify({ files: made, of, V, tris }));
  return { files: made, of };
}

/** Parts of a picture whose triangles hang together, with a little room around them. */
function islands(list, uv) {
  const parent = new Map(list.map((v) => [v, v]));
  const find = (v) => {
    while (parent.get(v) !== v) v = parent.set(v, parent.get(parent.get(v))).get(v);
    return v;
  };
  const same = new Map();
  for (const v of new Set(list)) {
    const key = [0, 1].map((k) => Math.round(uv[v * 2 + k] * 2048)).join();
    if (same.has(key)) parent.set(find(v), find(same.get(key)));
    else same.set(key, v);
  }
  for (let i = 0; i < list.length; i += 3) for (const k of [1, 2]) parent.set(find(list[i + k]), find(list[i]));
  const out = new Map();
  for (const v of new Set(list)) {
    const g = out.get(find(v)) ?? out.set(find(v), { ids: [], lo: [1, 1], hi: [0, 0] }).get(find(v));
    g.ids.push(v);
    for (const k of [0, 1]) (g.lo[k] = Math.min(g.lo[k], uv[v * 2 + k] - 0.004)), (g.hi[k] = Math.max(g.hi[k], uv[v * 2 + k] + 0.004));
  }
  return [...out.values()];
}
/** Lays islands in rows into a square, as large as they fit but no larger than they were. */
function packed(isles, side) {
  const order = isles.map((_, i) => i).sort((a, b) => isles[b].hi[1] - isles[b].lo[1] - isles[a].hi[1] + isles[a].lo[1]);
  for (let scale = 1; ; scale *= 0.97) {
    const places = [];
    let [x, y, row] = [0, 0, 0];
    for (const i of order) {
      const [w, h] = [0, 1].map((k) => (isles[i].hi[k] - isles[i].lo[k]) * scale);
      if (x + w > side) [x, y, row] = [0, y + row, 0];
      places[i] = [x, y];
      x += w;
      row = Math.max(row, h);
      if (x > side || y + row > side) places.length = 0;
      if (!places.length) break;
    }
    if (places.length === isles.length) return { scale, places };
  }
}

const SIZE = 2048;
/** How far wrinkles reach that go into the picture rather than the shape, in metres. */
const WRINKLE = 0.025;
/** Boxes of points, to find those near. */
function boxes(pos, size) {
  const all = new Map();
  const key = (x, y, z) => (Math.floor(x / size) + 512) * 1048576 + (Math.floor(y / size) + 512) * 1024 + Math.floor(z / size) + 512;
  for (let i = 0; i < pos.length; i += 3) {
    const k = key(pos[i], pos[i + 1], pos[i + 2]);
    (all.get(k) ?? all.set(k, []).get(k)).push(i / 3);
  }
  return function* (x, y, z) { for (const a of [-size, 0, size]) for (const b of [-size, 0, size]) for (const c of [-size, 0, size]) yield* all.get(key(x + a, y + b, z + c)) ?? []; };
}
/** Normals without the wrinkles. */
function calmed({ pos, nrm, tris }) {
  const share = new Float64Array(pos.length / 3);
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => pos.slice(tris[i + k] * 3, tris[i + k] * 3 + 3));
    const w = long(cross(sub(b, a), sub(c, a)));
    for (let k = 0; k < 3; k++) share[tris[i + k]] += w;
  }
  const near = boxes(pos, WRINKLE);
  const out = [];
  for (let i = 0; i < pos.length; i += 3) {
    const [x, y, z, a, b, c] = [pos[i], pos[i + 1], pos[i + 2], nrm[i], nrm[i + 1], nrm[i + 2]];
    const n = [a * 1e-9, b * 1e-9, c * 1e-9];
    for (const j of near(x, y, z)) {
      const o = j * 3;
      const d = ((pos[o] - x) ** 2 + (pos[o + 1] - y) ** 2 + (pos[o + 2] - z) ** 2) / WRINKLE ** 2;
      if (d >= 1 || nrm[o] * a + nrm[o + 1] * b + nrm[o + 2] * c < 0.1) continue;
      const w = (1 - d) ** 2 * share[j];
      for (let k = 0; k < 3; k++) n[k] += nrm[o + k] * w;
    }
    out.push(...unit(n));
  }
  return out;
}
/** What simpler shapes lose, drawn into the picture of a material: the slope of the fine cloth against `piece.nrm`, the shade in its creases, and in `near` which texels are worn. */
function relief(piece, fine, { size, slopes, crease, near }) {
  const { pos, nrm, uv, tris } = piece;
  const bvh = new Bvh(pos, tris);
  const rays = Array.from({ length: 14 }, (_, i) => { const z = 1 - (i + 0.5) / 14; const a = i * 2.39996; return [Math.cos(a) * Math.sqrt(1 - z * z), Math.sin(a) * Math.sqrt(1 - z * z), z]; });
  const shade = new Map();
  const shaded = (v) => {
    const at = pos.slice(v * 3, v * 3 + 3);
    const key = at.map((c) => Math.round(c * 1e3)).join();
    if (!shade.has(key)) {
      const n = fine.slice(v * 3, v * 3 + 3);
      const t = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const b = cross(n, t);
      const from = at.map((c, k) => c + n[k] * 0.0015);
      shade.set(key, rays.reduce((sum, [x, y, z]) => { const hit = bvh.cast(from, n.map((c, k) => c * z + t[k] * x + b[k] * y), 0.03).reduce((d, h) => Math.min(d, h[0]), 0.03); return sum + (1 - hit / 0.03) * z; }, 0) / rays.reduce((sum, r) => sum + r[2], 0));
    }
    return shade.get(key);
  };
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const [a, b, c] = t.map((v) => [uv[v * 2] * size, uv[v * 2 + 1] * size]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const [p, q, r] = t.map((v) => pos.slice(v * 3, v * 3 + 3));
    const [e, f] = [sub(q, p), sub(r, p)];
    // Which way the picture's columns and rows run over the cloth.
    const across = e.map((v, k) => (v * (c[1] - a[1]) - f[k] * (b[1] - a[1])) / area);
    const down = e.map((v, k) => (f[k] * (b[0] - a[0]) - v * (c[0] - a[0])) / area);
    const shades = t.map(shaded);
    const off = 1.2 / Math.sqrt(Math.abs(area));
    for (let y = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])) - 1); y <= Math.min(size - 1, Math.max(a[1], b[1], c[1]) + 1); y++)
      for (let x = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])) - 1); x <= Math.min(size - 1, Math.max(a[0], b[0], c[0]) + 1); x++) {
        const v = ((x + 0.5 - a[0]) * (c[1] - a[1]) - (y + 0.5 - a[1]) * (c[0] - a[0])) / area;
        const w = ((b[0] - a[0]) * (y + 0.5 - a[1]) - (b[1] - a[1]) * (x + 0.5 - a[0])) / area;
        if (v < -off || w < -off || v + w > 1 + off) continue;
        const o = y * size + x;
        if (near[o] === o && (v < 0 || w < 0 || v + w > 1)) continue;
        near[o] = o;
        const mix = [Math.max(0, 1 - v - w), Math.max(0, v), Math.max(0, w)];
        const of = (list) => unit([0, 1, 2].map((k) => t.reduce((s, id, j) => s + list[id * 3 + k] * mix[j], 0)));
        const [is, base] = [of(fine), of(nrm)];
        const tx = unit(across.map((c2, k) => c2 - base[k] * dot(across, base)));
        const ty = unit(down.map((c2, k) => c2 - base[k] * dot(down, base)));
        const up = Math.max(0.35, dot(is, base));
        slopes[o * 2] = dot(is, tx) / up;
        slopes[o * 2 + 1] = -dot(is, ty) / up;
        crease[o] = Math.min(1, t.reduce((s, _, j) => s + shades[j] * mix[j], 0));
      }
  }
}
/** The nearest worn texel to each. */
function spread({ near, size }) {
  let edge = [];
  near.forEach((v, k) => { if (v >= 0) edge.push(k); });
  while (edge.length) {
    const next = [];
    for (const k of edge) for (const n of [k % size ? k - 1 : k, (k + 1) % size ? k + 1 : k, k - size, k + size]) if (near[n] === -1) (near[n] = near[k]), next.push(n);
    edge = next;
  }
  return near;
}
/** Lays the pictures of all materials into one, for colour, slopes and gloss. */
function paint({ dir, files, chart, patches, scale, picture, cloths }) {
  const made = Object.fromEntries(['color', 'normal', 'gloss'].map((k) => [k, join(dir, `body_${k}.png`)]));
  const look = Object.assign({}, ...files.map(([file, at]) => {
    const own = join(dir, file);
    mkdirSync(own, { recursive: true });
    return Object.fromEntries(Object.entries(materials(at, own)).map(([k, m]) => [`${file}.${k}`, m]));
  }));
  const sheets = { color: new Uint8Array(SIZE * SIZE * 4).fill(255), normal: new Uint8Array(SIZE * SIZE * 4).fill(255), gloss: new Uint8Array(SIZE * SIZE * 4).fill(255) };
  for (let i = 0; i < SIZE * SIZE; i++) sheets.color.set([0, 0, 0], i * 4), sheets.normal.set([128, 128, 255], i * 4), sheets.gloss.set([40, 40, 40], i * 4);
  const fill = ([x, y, wide, high], texel) => {
    const [x0, y0, w, h] = [x, y, wide, high].map((v) => Math.round(v * SIZE));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const to = ((y0 + j) * SIZE + x0 + i) * 4;
      const t = texel(j * w + i, i / SIZE, j / SIZE);
      for (const k of ['color', 'normal', 'gloss']) sheets[k].set(t[k], to);
    }
  };
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (const [material, [x, y, size, most = 255]] of Object.entries(chart)) {
    const m = look[material];
    const { slopes, crease } = cloths.get(material);
    const near = spread(cloths.get(material));
    const [color, normal, rough] = ['color', 'normal', 'rough'].map((k) => (m[k] ? pixels(m[k], Math.round(size * SIZE)).data : null));
    const tint = m.tint.map((v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
    fill([x, y, size, size], (at) => {
      const i = near[at];
      const metal = (rough ? rough[i * 4 + 2] / 255 : 1) * m.metal;
      const smooth = 1 - (rough ? rough[i * 4 + 1] / 255 : 1) * m.shine;
      // Bare metal has no colour but what it mirrors.
      const c = [0, 1, 2].map((k) => (color ? color[i * 4 + k] : 255) * tint[k]);
      const dim = Math.min(1, most / Math.max(1, ...c)) * (1 - 0.5 * crease[i]) * (1 - metal * 0.45);
      const n = normal ? [0, 1, 2].map((k) => normal[i * 4 + k] / 127.5 - 1) : [0, 0, 1];
      const slope = unit([n[0] / Math.max(0.2, n[2]) + slopes[i * 2], n[1] / Math.max(0.2, n[2]) + slopes[i * 2 + 1], 1]);
      const g = 255 * Math.min(0.85, Math.max(0.02, smooth ** 2 * 0.8 + metal * 0.35));
      return { color: c.map((v) => byte(v * dim)), normal: slope.map((v) => byte(v * 127.5 + 127.5)), gloss: [g, g, g].map(byte) };
    });
  }
  const [color, normal, gloss] = ['color', 'normal', 'gloss'].map((k) => (picture[k] ? pixels(picture[k], SIZE).data : null));
  for (const { from, size, to, black } of patches)
    fill([...to, ...size.map((v) => v * scale)], (_, u, v) => {
      const [x, y] = [from[0] + u / scale, from[1] + v / scale].map((c) => Math.min(SIZE - 1, Math.max(0, Math.floor(c * SIZE))));
      const k = (y * SIZE + x) * 4;
      const of = (data, d) => (data ? [data[k], data[k + 1], data[k + 2]] : d);
      const c = of(color);
      const l = toLinear[c[0]] * 0.21 + toLinear[c[1]] * 0.72 + toLinear[c[2]] * 0.07;
      return { color: black ? [1, 1.02, 1.08].map((t) => byte((18 + 60 * l) * t)) : c, normal: of(normal, [128, 128, 255]), gloss: of(gloss, [90, 90, 90]) };
    });
  for (const [k, data] of Object.entries(sheets)) {
    const flat = join(dir, `${k}.raw`);
    writeFileSync(flat, data);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${SIZE}x${SIZE}`, '-i', flat, '-pix_fmt', 'rgb24', made[k]]);
    rmSync(flat);
  }
  return made;
}
