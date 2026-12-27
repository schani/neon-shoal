// What people wear and carry over the scanned clothes: raincoats and masks fitted to each body, and things that hang on a hand, a head or a back.
import { Region } from './bodies.mjs';
import { Bvh } from './bvh.mjs';
import { crease, fallen, NECK, three } from './folds.mjs';
import { glb } from './glb.mjs';
import { smooth } from './pix.mjs';
import { BONES, INDEX } from './rig.mjs';
import { cross, dress, grid, join, levels, normalsOf, relax, settle, tidy, trim, unit } from './shell.mjs';

const { around, drape, alter, blur, value, surface } = grid({ H: 0.0125, LO: [-0.66, 0.2, -0.36], N: [106, 142, 62], FAR: 0.07 });

/** Attachment points follow the bones; poser.ts places them. */
const SOCKET = Object.fromEntries(['umbrella', 'right', 'left', 'phone', 'head', 'back', 'bag', 'drip', 'drop', 'ground', 'tool', 'front', 'bowl'].map((name, i) => [name, BONES.length + i]));
const boneOf = (body, v) => BONES[body.bone[v * 4]][0];
const joint = (body, name) => body.bind[INDEX.get(name)];

/** Texture layer, region, openness; `cover`: 1 for what lies under a raincoat, 2 for its sleeves, 8 for webbing. */
const piece = (layer) => ({ pos: [], nrm: [], uv: [], bone: [], weight: [], flag: [], layer, lods: [[], [], [], []], count: 0 });
function push(p, [x, y, z], n, [u, v], weights, region, open, cover = 0) {
  if ([x, y, z, ...[...weights].flat()].some((c) => !Number.isFinite(c))) throw new Error('A vertex without a place or a bone');
  p.pos.push(x, y, z);
  p.nrm.push(...n);
  p.uv.push(u, v);
  const four = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = four.reduce((s, [, w]) => s + w, 0);
  for (let k = 0; k < 4; k++) {
    p.bone.push(four[k]?.[0] ?? 0);
    p.weight.push(four[k] ? four[k][1] / sum : 0);
  }
  p.flag.push(p.layer, region, Math.round(open * 255), cover);
  return p.count++;
}

/**
 * Cuts of raincoats, by the number material.ts draws their seams, pockets and belts by. `slim`: how much closer they lie than the loosest, `waist`: how fast
 * they narrow towards it, per metre, `flare`: how fast they widen below; `brim`: how far the hood reaches out before the brow, `face`: half its opening; or
 * `roll`: how thick it lies on the back, how high for that, and how far of that from the neck.
 */
export const CUTS = [
  { name: 'parka', slim: 0.003, waist: 0.05, flare: 0.02, brim: 0.05, face: [0.088, 0.13] },
  { name: 'trench', slim: 0.006, waist: 0.7, flare: 0.15, roll: [0.02, 1.7, 0.2] },
  { name: 'anorak', slim: 0.005, waist: 0.25, flare: 0.03, brim: 0.03, peak: 0.05, face: [0.08, 0.12] },
  { name: 'slicker', slim: 0.003, waist: 0.02, flare: 0.04, roll: [0.045, 1.6, 0.75] },
  { name: 'cagoule', slim: 0.003, waist: 0, flare: 0.1, brim: 0.026, point: 0.1, face: [0.08, 0.125] },
  { name: 'belted', slim: 0.006, waist: 0.7, flare: 0.11, brim: 0.008, face: [0.072, 0.108] },
];
/** Where they are belted, in metres up. */
const BELT = 1.075;
/** The hooded jacket that lends all of them its folds. */
const MODEL = { waist: 0, flare: 0.045, brim: 0.038, face: [0.083, 0.125] };

/** The surface of a raincoat as it is cut, and where its corners lie on the chart. */
function tailor(body, hem, { waist, flare, brim = 0, peak = 0, point = 0, roll, face }) {
  const { pos } = body;
  const neck = joint(body, 'Neck');
  const pelvis = joint(body, 'Pelvis');
  const eye = joint(body, 'LEye');
  const head = joint(body, 'Head');
  const hand = ['L_Hand', 'R_Hand'].map((n) => joint(body, n));
  const fore = ['L_Forearm', 'R_Forearm'].map((n) => joint(body, n));
  const trunk = [];
  const arms = [];
  for (let i = 0; i < body.tris.length; i += 3) {
    const t = [body.tris[i], body.tris[i + 1], body.tris[i + 2]];
    const b = boneOf(body, t[0]);
    if (/Hand|Finger|Foot|Toe|Calf/.test(b) || body.region[t[0]] === Region.hard || (roll && (b === 'Head' || body.part[t[0]] === 1))) continue;
    (/UpperArm|Forearm/.test(b) ? arms : trunk).push(...t);
    if (/Clavicle/.test(b)) arms.push(...t);
  }

  const d = around(pos, roll ? trunk : [...trunk, ...body.cards], (x, y) => 0.016 + (roll ? 0.01 : 0.004) * smooth(neck[1] - 0.06, neck[1], y));
  drape(d, neck[1] - 0.27, () => -waist);
  drape(d, BELT, () => flare);
  if (roll) {
    // Round the nape, down to both collarbones.
    const [thick, tall, off] = roll;
    let far = 0.25;
    while (far > 0.05 && value(d, 0, neck[1] - 0.02, neck[2] - far) > 0) far -= 0.002;
    far += thick * off;
    alter(d, (v, x, y, z) => {
      const round = Math.abs(Math.atan2(x, neck[2] - z));
      const a = Math.min(2, round);
      const r = Math.hypot(x, z - neck[2]);
      const less = 1 - 0.6 * smooth(0.7, 2, a);
      return join(v, Math.hypot(r - far * (0.8 + 0.2 * Math.cos(a)), (y - neck[1] - 0.045 + thick * tall * less + 0.02 * smooth(0.8, 2, a)) / tall, (round - a) * r) - thick * less, 0.015);
    });
  } else {
    // The hood lies wet on the hair, and stands off only as a brim before the brow.
    const still = d.slice();
    alter(d, (v, x, y, z) => {
      if (y < neck[1] + 0.02) return v;
      const out = 0.008 + brim * smooth(eye[1], eye[1] + 0.06, y) + peak * smooth(eye[1] + 0.05, eye[1] + 0.075, y) * smooth(0.09, 0.03, Math.abs(x));
      return Math.min(v, value(still, x, y, z - out * smooth(head[2], head[2] + 0.07, z)));
    });
    if (point) {
      const [from, way] = [[0, head[1] + 0.12, head[2] - 0.03], [0, 0.2, -0.98]];
      alter(d, (v, x, y, z) => {
        const along = Math.max(0, Math.min(1, ((y - from[1]) * way[1] + (z - from[2]) * way[2]) / point));
        return join(v, Math.hypot(x, y - from[1] - way[1] * along * point, z - from[2] - way[2] * along * point) - 0.09 * (1 - along * 0.62), 0.09);
      });
    }
    // From the temples it falls to the collar; behind it follows the nape.
    drape(d, eye[1] + 0.02, (x, z) => -0.42 - 0.35 * smooth(head[2] + 0.02, head[2] - 0.06, z), neck[1] - 0.03);
  }
  const sleeve = around(pos, arms, (x) => 0.015 + 0.009 * smooth(0.2, 0.4, Math.abs(x)));
  const trunkOnly = d.slice();
  alter(d, (v, x, y, z, k) => join(v, sleeve[k], 0.024));
  const soft = d.slice();
  blur(soft, 9);
  blur(d, 2);
  // Cloth bridges the hollow between shoulder and head.
  if (!roll) alter(d, (v, x, y, z, k) => v + Math.min(0, soft[k] - v) * 0.6 * smooth(neck[1] - 0.06, neck[1] - 0.01, y) * smooth(neck[1] + 0.09, neck[1] + 0.03, y));

  const whole = surface(d);
  relax(whole, 4);
  let cut = trim(whole, (x, y) => y - hem);
  cut = trim(cut, (x, y, z) => {
    const s = x > 0 ? 0 : 1;
    if (Math.abs(x) < 0.3 || value(trunkOnly, x, y, z) < value(sleeve, x, y, z)) return 1;
    const along = [0, 1, 2].map((k) => hand[s][k] - fore[s][k]);
    const l = Math.hypot(...along);
    return along.reduce((sum, v, k) => sum + (hand[s][k] - [x, y, z][k]) * (v / l), 0) - 0.004;
  });
  // Without a hood it ends in a collar, open at the throat.
  cut = trim(cut, (x, y, z) => (roll ? Math.min(neck[1] + 0.05 - 0.45 * Math.max(0, z - neck[2]) - y, z > neck[2] ? Math.abs(x) - Math.max(0, y - neck[1] + 0.055) * 0.55 : 1) : z > head[2] + 0.03 ? Math.hypot(x / face[0], (y - eye[1] + 0.03) / face[1]) - 1 : 1));
  // Sleeves are sewn in at 0.1.
  const shoulder = Math.abs(joint(body, 'L_UpperArm')[0]) + 0.02;
  /** Middle of the coat at a height: the hollow of a back comes close to a plumb line through the neck. */
  const middle = (y) => neck[2] + (pelvis[2] + 0.02 - neck[2]) * smooth(neck[1] - 0.08, neck[1] - 0.35, y);
  /** One chart round the trunk with its seam at the back, one round each sleeve. All necks are as high there. */
  const chart = ([x, y, z], arm) => {
    // A collar has none of the folds of a hood.
    if (!arm) return [(Math.atan2(x, z - middle(y)) / (Math.PI * 2) + 0.5) * 0.96, (y + (NECK - neck[1]) * smooth(neck[1] - 0.3, neck[1] - 0.1, y) - (roll ? 0.7 * Math.max(0, y - neck[1] + 0.15) : 0)) / 2.2];
    const s = x > 0 ? 0 : 1;
    return [((Math.atan2(z - fore[s][2], y - (fore[s][1] - (Math.abs(x) - Math.abs(fore[s][0])) * 0.95)) / (Math.PI * 2)) + 0.5) * 0.48, (Math.abs(x) - shoulder) / 1.7 + 0.1];
  };
  return { m: tidy(cut), d, trunk: trunkOnly, neck, eye, pelvis, hand, shoulder, chart, skin: [...trunk, ...arms] };
}

let folds;
/** Sees to the folds of all raincoats, before the first is made: down to the hip those of a hooded jacket, below those of a long dress. */
export function sew(jacket, dress) {
  const model = (body, share) => {
    const cut = tailor(body, 0.36, MODEL);
    const sleeve = Array.from({ length: cut.m.pos.length / 3 }, (_, v) => Math.abs(cut.m.pos[v * 3]) > cut.shoulder - 0.02 && value(cut.trunk, ...three(cut.m.pos, v)) > 0.02);
    return { cut, sleeve, body, share: (q, arm) => share(q, arm, cut) };
  };
  return (folds ??= crease([
    // Without its buttons and what looks out of its hood; and without what hangs from the hips of the other.
    model(jacket, ([x, y, z], arm, { neck, eye }) => (arm ? 1 : smooth(1.08, 1.15, y) * (z < neck[2] ? 1 : y < neck[1] + 0.06 ? smooth(0.035, 0.06, Math.abs(x)) : smooth(1.35, 1.8, Math.hypot(x / 0.083, (y - eye[1] + 0.03) / 0.125))))),
    model(dress, ([x, y, z], arm, { neck }) => (arm ? 0 : smooth(1.15, 1.08, y) * (Math.abs(y - 0.86) < 0.07 && Math.abs(z - neck[2]) < Math.abs(x) * 0.3 ? 0 : 1))),
  ]));
}

/** A long raincoat with its hood up. */
export function raincoat(body, layer, cut) {
  const hem = 0.52;
  const { m, d, neck, pelvis, hand, shoulder, chart, skin } = tailor(body, hem, CUTS[cut]);
  const nrm = normalsOf(m.pos, m.tris);
  const weights = dress(m.pos, m.tris, body, skin, 7);
  const legs = new Set(['L_Thigh', 'R_Thigh', 'L_Calf', 'R_Calf'].map((n) => INDEX.get(n)));
  const armBones = new Set(BONES.flatMap(([n], i) => (/UpperArm|Forearm|Hand|Finger/.test(n) ? [i] : [])));
  const inArm = weights.map((w) => [...w].reduce((s, [b, v]) => s + (armBones.has(b) ? v : 0), 0));
  weights.forEach((w, i) => {
    const [x, y, z] = three(m.pos, i);
    for (const b of legs)
      if (w.has(b)) {
        w.set(0, (w.get(0) ?? 0) + w.get(b));
        w.delete(b);
      }
    swung(w, [x, y, z], pelvis, 0.45);
  });

  const out = piece(layer);
  const made = new Map();
  const open = (i) => {
    const [x, y, z] = three(m.pos, i);
    const n = three(nrm, i);
    return [0.03, 0.06, 0.12].reduce((s, t) => s + Math.min(1, Math.max(0, value(d, x + n[0] * t, y + n[1] * t, z + n[2] * t)) / t), 0) / 3;
  };
  const tris = [];
  const armed = (t) => t.reduce((s, v) => s + inArm[v], 0) > 0.6 && t.reduce((s, v) => s + Math.abs(m.pos[v * 3]), 0) / 3 - shoulder > -0.02;
  // How far out it lies: as far on both sides of the seam round an arm.
  const stands = Array.from({ length: m.pos.length / 3 }, () => []);
  for (let i = 0; i < m.tris.length; i += 3) {
    const t = [m.tris[i], m.tris[i + 1], m.tris[i + 2]];
    const arm = armed(t);
    for (const v of t) stands[v][+arm] ??= fallen(folds, chart(three(m.pos, v), arm), arm);
  }
  const fall = stands.map(([a, b], v) => {
    const [x, y] = [Math.abs(m.pos[v * 3]), m.pos[v * 3 + 1]];
    // Shoulders are no broader than they must be, but elbows need room.
    const slim = CUTS[cut].slim * smooth(neck[1], neck[1] - 0.06, y) * smooth(shoulder + 0.04, shoulder - 0.02, x) + 0.006 * smooth(0.1, 0.15, x) * smooth(shoulder + 0.16, shoulder + 0.06, x);
    return (((a ?? b) + (b ?? a)) / 2) * 0.75 - slim;
  });
  for (let i = 0; i < m.tris.length; i += 3) {
    const t = [m.tris[i], m.tris[i + 1], m.tris[i + 2]];
    const arm = armed(t);
    const uvs = t.map((v) => chart(three(m.pos, v), arm));
    const [span, turn] = arm ? [0.24, 0.48] : [0.48, 0.96];
    const wraps = Math.max(...uvs.map((u) => u[0])) - Math.min(...uvs.map((u) => u[0])) > span;
    t.forEach((v, k) => {
      const shift = wraps && uvs[k][0] < span;
      const key = `${v},${arm},${shift}`;
      if (!made.has(key)) made.set(key, push(out, add(three(m.pos, v), three(nrm, v), fall[v]), three(nrm, v), [uvs[k][0] + (shift ? turn : 0), uvs[k][1]], weights[v], Region.coat, open(v), (arm ? 2 : 0) + cut * 16));
      tris.push(made.get(key));
    });
  }
  // Linings where one can look inside: up a sleeve as far as the elbow and beyond.
  const shown = (i) => {
    const [x, y] = three(out.pos, i);
    return y > neck[1] - 0.03 || y < hem + 0.3 || Math.abs(x) > shoulder + 0.06;
  };
  const lining = new Map();
  out.lods = coarser(out, tris, [5000, 1200, 480, 200], 1.7).map((list) => {
    const both = list.slice();
    for (let i = 0; i < list.length; i += 3) {
      if (!shown(list[i]) && !shown(list[i + 1]) && !shown(list[i + 2])) continue;
      for (const v of [list[i], list[i + 2], list[i + 1]]) {
        if (!lining.has(v)) {
          const w = [0, 1, 2, 3].map((k) => [out.bone[v * 4 + k], out.weight[v * 4 + k]]);
          lining.set(v, push(out, three(out.pos, v), three(out.nrm, v).map((c) => -c), out.uv.slice(v * 2, v * 2 + 2), w, Region.coat, 0.5, out.flag[v * 4 + 3]));
        }
        both.push(lining.get(v));
      }
    }
    return both;
  });
  // The picture goes on a little beyond the seam; what is stored are fractions, which start again at 1.
  for (let v = 0; v < out.count; v++) out.uv[v * 2] = Math.min(out.flag[v * 4 + 3] & 2 ? 0.495 : 0.99, Math.max(0, out.uv[v * 2]));
  return out;
}

/** Hem bones take over from the hips down; `reach`: how far from the middle that goes. */
function swung(w, [x, y, z], pelvis, reach) {
  const low = smooth(pelvis[1] + 0.03, pelvis[1] - 0.17, y) * (Math.abs(x) < reach ? 1 : 0);
  if (low <= 0) return;
  for (const [b, v] of w) w.set(b, v * (1 - low));
  const r = Math.hypot(x, z - pelvis[2]) || 1;
  const [nx, nz] = [x / r, (z - pelvis[2]) / r];
  w.set(INDEX.get(nz > 0 ? 'HemF' : 'HemB'), low * nz * nz);
  w.set(INDEX.get(nx > 0 ? 'HemL' : 'HemR'), low * nx * nx);
}
/** The number of a cut without seams and pockets, for material.ts. */
const PLAIN = 6;
/** What somebody draped over one body of each sex. It stands off so far that it fits the others, whose clothes are drawn in under it. */
export function draped(file, bind, layer) {
  const out = piece(layer);
  const known = new Map();
  const tris = [];
  for (const g of glb(file))
    g.bones.forEach((bones, i) => {
      const [p, n, uv] = [three(g.tris, i), three(g.nrm, i), [g.uv[i * 2], g.uv[i * 2 + 1]]].map((v) => Array.from(v));
      const key = [...p.map((v) => Math.round(v * 1e4)), ...uv.map((v) => Math.round(v * 1e4))].join();
      if (!known.has(key)) {
        const w = new Map(bones.filter(([, v]) => v > 0));
        swung(w, p, bind[INDEX.get('Pelvis')], 0.3);
        known.set(key, push(out, p, unit(n), uv, w, Region.coat, 0.9, PLAIN * 16));
      }
      tris.push(known.get(key));
    });
  const lining = new Map();
  out.lods = coarser(out, tris, [5000, 1300, 480, 200]).map((list, l) => {
    if (l === 3) return list;
    const inside = (v) => {
      if (!lining.has(v)) lining.set(v, push(out, three(out.pos, v), three(out.nrm, v).map((c) => -c), out.uv.slice(v * 2, v * 2 + 2), [0, 1, 2, 3].map((k) => [out.bone[v * 4 + k], out.weight[v * 4 + k]]), Region.coat, 0.45, PLAIN * 16));
      return lining.get(v);
    };
    return [...list, ...Array.from({ length: list.length / 3 }, (_, i) => [list[i * 3], list[i * 3 + 2], list[i * 3 + 1]]).filter((t) => t.some((v) => out.pos[v * 3 + 1] < 1.3)).flatMap((t) => t.map(inside))];
  });
  return [out];
}

/** A piece at several triangle counts, with so many times more detail round the head; simpler ones get corners of their own. */
function coarser(p, tris, counts, head = 1) {
  const { pos, nrm, uv } = p;
  const own = { pos: pos.slice(), nrm: nrm.slice(), uv: uv.slice() };
  return counts.map((n) => {
    if (tris.length / 3 <= n) return tris;
    const s = settle(own, tris, n, [0.05, 0.05], head);
    const base = p.count;
    for (const k of ['pos', 'nrm', 'uv']) p[k].push(...s[k]);
    for (const v of s.from) for (const k of ['bone', 'weight', 'flag']) p[k].push(...p[k].slice(v * 4, v * 4 + 4));
    p.count += s.from.length;
    return s.tris.map((v) => v + base);
  });
}
/** Marks the clothes under a raincoat, so that they can be drawn in under it, but for what shows at an open collar. */
export function covered(body, cut) {
  const neck = joint(body, 'Neck');
  return Array.from({ length: body.count }, (_, v) => {
    const b = boneOf(body, v);
    const p = three(body.pos, v);
    if (CUTS[cut].roll && p[1] > neck[1] - 0.05 && Math.abs(p[0]) < 0.1) return 0;
    if (body.part[v] === 1 || (body.part[v] === 2 && b === 'Head') || p[1] < 0.56 || /Hand|Finger|Foot|Toe|Calf/.test(b)) return 0;
    if (!/Forearm/.test(b)) return 1;
    const s = p[0] > 0 ? 'L' : 'R';
    const [h, f] = [joint(body, `${s}_Hand`), joint(body, `${s}_Forearm`)];
    const l = Math.hypot(h[0] - f[0], h[1] - f[1], h[2] - f[2]);
    return p.reduce((sum, c, k) => sum + (h[k] - c) * (h[k] - f[k]), 0) / l > 0.012 ? 1 : 0;
  });
}
/** Whether hair would bulge a hood. */
export function loose(body) {
  const eye = joint(body, 'LEye');
  const head = joint(body, 'Head');
  const d = around(body.pos, body.tris, () => 0.03);
  const out = [...new Set(body.cards)].filter((v) => {
    const [x, y, z] = three(body.pos, v);
    return !(z > head[2] + 0.03 && Math.hypot(x / 0.083, (y - eye[1] + 0.03) / 0.125) < 1) && value(d, x, y, z) > 0.002;
  });
  return out.length > 0.01 * body.cards.length;
}

/** Pleated cloth over nose, mouth and chin, with loops round the ears: the furthest the face reaches in each direction, without its hollows. */
export function mask(body, layer) {
  const eye = joint(body, 'LEye');
  const head = joint(body, 'Head');
  const axis = head[2] + 0.02;
  let front = -1;
  let chin = 9;
  for (let v = 0; v < body.count; v++) if (body.region[v] === Region.skin && /Head|MJaw/.test(boneOf(body, v))) front = Math.max(front, body.pos[v * 3 + 2]);
  for (let v = 0; v < body.count; v++) if (/Head|MJaw/.test(boneOf(body, v)) && body.pos[v * 3 + 2] > front - 0.045) chin = Math.min(chin, body.pos[v * 3 + 1]);
  const [cols, rows] = [18, 18];
  const top = (a) => eye[1] - 0.022 - 0.02 * Math.sin(a) ** 2;
  const low = (a) => chin - 0.004 + 0.045 * Math.sin(Math.abs(a)) ** 2;
  const turn = (i) => (i / cols - 0.5) * 2.3;
  const face = (a, y) => {
    const hits = [-0.004, 0, 0.004].flatMap((up) => [-0.05, 0, 0.05].flatMap((aside) => body.bvh.cast([Math.sin(a + aside) * 0.3, y + up, axis + Math.cos(a + aside) * 0.3], [-Math.sin(a + aside), 0, -Math.cos(a + aside)], 0.3)));
    return hits.length ? 0.3 - Math.min(...hits.map((h) => h[0])) : 0.05;
  };
  const grid = Array.from({ length: cols + 1 }, (_, i) => {
    const a = turn(i);
    const reach = Array.from({ length: rows + 1 }, (_, j) => face(a, top(a) + (low(a) - top(a)) * (j / rows)));
    return reach.map((r, j) => {
      let out = r;
      for (let lo = 0; lo <= j; lo++) for (let hi = j + 1; hi <= rows; hi++) out = Math.max(out, reach[lo] + ((reach[hi] - reach[lo]) * (j - lo)) / (hi - lo));
      return out;
    });
  });
  for (let p = 0; p < 2; p++) {
    const from = grid.map((c) => c.slice());
    for (let i = 1; i < cols; i++) for (let j = 1; j < rows; j++) grid[i][j] = Math.max(from[i][j] * 0.999, (from[i - 1][j] + from[i + 1][j] + from[i][j - 1] + from[i][j + 1]) / 4);
  }
  const pos = [];
  const tris = [];
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j <= rows; j++) {
      const a = turn(i);
      // Three folds, stitched flat at the sides.
      const fold = j > 4 && j < 14 ? ((j - 5) % 3) * 0.0011 * Math.min(1, 1.6 * Math.cos(a) - 0.4) : 0;
      const r = grid[i][j] + 0.0035 + fold;
      pos.push(Math.sin(a) * r, top(a) + (low(a) - top(a)) * (j / rows), axis + Math.cos(a) * r);
      if (!i || !j) continue;
      const k = i * (rows + 1) + j;
      tris.push(k, k - 1, k - rows - 2, k, k - rows - 2, k - rows - 1);
    }
  const nrm = normalsOf(pos, tris);
  const out = piece(layer);
  for (let v = 0; v < pos.length / 3; v++) push(out, three(pos, v), three(nrm, v), [pos[v * 3] + 0.5, pos[v * 3 + 1] / 2.2], [[INDEX.get('Head'), 1]], Region.gear, 0.95);
  out.lods = levels(pos, nrm, tris, [648, 150, 50, 0]).map((l) => Array.from(l));
  const loops = rigid(out, INDEX.get('Head'), Region.gear);
  for (const s of [-1, 1])
    for (const [from, to] of [[top, eye[1] - 0.012], [low, eye[1] - 0.05]]) {
      const [a0, y0] = [turn(cols), from(turn(cols)) + (from === top ? -0.003 : 0.003)];
      const line = Array.from({ length: 6 }, (_, k) => {
        const [a, y] = [a0 + (1.8 - a0) * (k / 5), y0 + (to - y0) * (k / 5)];
        const r = (k ? face(s * a, y) : grid[s > 0 ? cols : 0][from === top ? 0 : rows]) + 0.002;
        return [Math.sin(s * a) * r, y, axis + Math.cos(a) * r];
      });
      tube(loops, line, line.map(() => 0.0013), 4, false);
    }
  loops.into(0);
  return out;
}

/** Straps of a pack, each in one piece: from its top over the shoulder, padded, down the chest and as webbing under the arm to its lower corner. */
export function straps(body, layer) {
  const [neck, back] = [joint(body, 'Neck'), joint(body, 'Spine2')];
  const { tris, bvh } = torso(body);
  const out = piece(layer);
  // Where the pack lies against the back; the ends go into it and move with it.
  const lies = back[2] - Math.max(...[-0.14, -0.07, 0, 0.03].flatMap((y) => [0.02, 0.06, 0.09].map((x) => reach(bvh, [x, back[1] + y, back[2]], [0, 0, -1]))));
  const lines = [1, -1].map((s) => {
    const line = [[s * 0.07, back[1] + 0.1, lies - 0.065]];
    const over = [0, neck[1] - 0.13, neck[2] - 0.01];
    for (let k = 0; k <= 11; k++) {
      const [a, x] = [-0.95 + (k / 11) * 2.75, 0.078 + 0.047 * (k / 11)];
      const [o, d] = [[s * x, over[1], over[2]], [0, Math.cos(a), Math.sin(a)]];
      line.push(add(o, d, reach(bvh, o, d) + 0.006));
    }
    for (let k = 1; k <= 9; k++) {
      const [a, y] = [0.85 + (k / 9) * 1.6, neck[1] - 0.2 - 0.14 * (k / 9) ** 0.8];
      const [o, d] = [[0, y, back[2]], [Math.sin(a) * s, 0, Math.cos(a)]];
      line.push(add(o, d, reach(bvh, o, d) + 0.006));
    }
    line.push([s * 0.095, back[1] - 0.11, lies - 0.065]);
    for (let p = 0; p < 3; p++)
      for (let i = 2; i < line.length - 2; i++) {
        const q = line[i].map((v, k) => v * 0.5 + (line[i - 1][k] + line[i + 1][k]) * 0.25);
        // Never under the cloth.
        const o = [0, Math.min(q[1], over[1]), back[2] + 0.02];
        const d = add(q, o, -1);
        line[i] = add(o, unit(d), Math.max(Math.hypot(...d), reach(bvh, o, unit(d)) + 0.009));
      }
    return line;
  });
  for (const [lods, every] of [[[0, 1], 1], [[2], 2], [[3], 3]]) {
    const cloth = rigid(out, INDEX.get('Spine2'), Region.gear, 0.9);
    const from = out.count;
    for (const all of lines) {
      const line = all.filter((_, i) => i % every === 0 || i === all.length - 1);
      const at = line.map((_, i) => smooth(0.42, 0.56, i / (line.length - 1)));
      ribbon(cloth, line, line.map((q, i) => unit(add(q, [q[0] * (at[i] ? 0.2 : 0.7), at[i] ? q[1] : neck[1] - 0.13, back[2]], -1))), at.map((t) => 0.05 - 0.027 * t), at.map((t) => 0.011 - 0.008 * t));
    }
    dress(out.pos, cloth.tris, body, tris, 1).forEach((w, i) => i >= from && carry(out, i, out.pos[i * 3 + 2] < lies - 0.02 ? [[INDEX.get('Spine2'), 1]] : w));
    cloth.into(...lods);
  }
  return out;
}
/** Gives a vertex its bones. */
function carry(p, i, weights) {
  const four = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = four.reduce((s, [, v]) => s + v, 0);
  for (let k = 0; k < 4; k++) [p.bone[i * 4 + k], p.weight[i * 4 + k]] = [four[k]?.[0] ?? 0, four[k] ? four[k][1] / sum : 0];
}

const torsos = new WeakMap();
/** The trunk without limbs, head and hood, for things that are strapped round it. */
function torso(body) {
  if (!torsos.has(body)) {
    const tris = [];
    const [, chin] = joint(body, 'Neck');
    for (let i = 0; i < body.tris.length; i += 3) {
      const t = [body.tris[i], body.tris[i + 1], body.tris[i + 2]];
      if (t.every((v) => body.part[v] === 0 && !/Arm|arm|Hand|Finger|Calf|Foot|Toe/.test(boneOf(body, v)) && !(/Neck|Head/.test(boneOf(body, v)) && body.pos[v * 3 + 1] > chin + 0.03))) tris.push(...t);
    }
    torsos.set(body, { tris, bvh: new Bvh(body.pos, tris) });
  }
  return torsos.get(body);
}
/** How far out the surface lies from `o` along `d`. */
function reach(bvh, o, d) {
  const hits = bvh.cast(add(o, d, 0.6), d.map((v) => -v), 0.58);
  return hits.length ? 0.6 - Math.min(...hits.map((h) => h[0])) : 0.14;
}
/** Webbing along points: flat, `w` wide and `h` thick, each one number or one per point, its back to the body. */
function ribbon(r, points, normals, w, h, closed = false) {
  const n = points.length;
  const rings = points.map((q, i) => {
    const [wide, thick] = [w[i] ?? w, h[i] ?? h];
    const [a, b] = closed ? [points[(i + n - 1) % n], points[(i + 1) % n]] : [points[Math.max(i - 1, 0)], points[Math.min(i + 1, n - 1)]];
    const along = unit(add(b, a, -1));
    const side = unit(cross(along, normals[i]));
    const out = cross(side, along);
    return [[1, 0], [1, 1], [-1, 1], [-1, 0]].map(([s, o]) => r.at(add(add(q, side, (s * wide) / 2), out, o * thick), unit(add(side.map((v) => v * s * 0.5), out, o ? 1 : -0.3)), [0.5 + (s * wide) / 2, (i * 0.02) % 1]));
  });
  for (let i = closed ? 0 : 1; i < n; i++) for (let k = 0; k < 4; k++) {
    const [p, q] = [rings[(i + n - 1) % n], rings[i]];
    r.face(p[k], q[k], q[(k + 1) % 4], p[(k + 1) % 4]);
  }
}
/** Points around a loop, pulled tight, evenly spaced. */
function taut(points, count) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  const hull = [...half(sorted), ...half(sorted.reverse())];
  const steps = hull.map((q, i) => Math.hypot(hull[(i + 1) % hull.length][0] - q[0], hull[(i + 1) % hull.length][1] - q[1]));
  const all = steps.reduce((a, b) => a + b, 0);
  return Array.from({ length: count }, (_, k) => {
    let at = (k / count) * all;
    let i = 0;
    while (at > steps[i]) at -= steps[i++];
    const [a, b, t] = [hull[i], hull[(i + 1) % hull.length], at / steps[i]];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
}
/** A messenger bag: its strap runs from the left shoulder to the right hip, where the bag hangs a little to the back. */
export function sling(body, layer) {
  const [neck, pelvis] = [joint(body, 'Neck'), joint(body, 'Pelvis')];
  const { tris, bvh } = torso(body);
  const top = [0.088, neck[1] - 0.05, neck[2] - 0.01];
  const low = [-0.13, pelvis[1] + 0.03, pelvis[2]];
  const mid = top.map((v, k) => (v + low[k]) / 2);
  const up = unit(add(top, low, -1));
  const ahead = unit(add([0, 0, 1], up, -up[2]));
  const loop = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const d = add(up.map((v) => v * Math.cos(a)), ahead, Math.sin(a));
    const l = reach(bvh, mid, d) + 0.007;
    return [Math.cos(a) * l, Math.sin(a) * l];
  });
  const line = taut(loop, 40).map(([u, v]) => add(add(mid, up, u), ahead, v));
  const out = piece(layer);
  const strap = rigid(out, INDEX.get('Spine1'), Region.gear, 0.9);
  ribbon(strap, line, line.map((q) => unit(add(q, mid, -1))), 0.034, 0.004, true);
  dress(out.pos, strap.tris, body, tris, 1).forEach((w, i) => carry(out, i, w));
  strap.into(0, 1);
  const turn = -Math.PI / 2 - 0.62;
  const [d, side] = [[Math.sin(turn), 0, Math.cos(turn)], [Math.cos(turn), 0, -Math.sin(turn)]];
  const o = [0, pelvis[1] - 0.02, pelvis[2]];
  const hip = add(o, d, reach(bvh, o, d) + 0.05);
  const place = (f) => (a, t) => {
    const [x, y, z] = f(a, t);
    return add(add(add(hip, side, x), [0, 1, 0], y), d, z);
  };
  const bag = rigid(out, INDEX.get('Pelvis'), Region.gear);
  loft(bag, place(pillow([0.33, 0.24, 0.1], { square: 0.45, ends: 8, sag: 0.25, folds: 0.025 })), 20, 8);
  const flap = pillow([0.335, 0.17, 0.112], { square: 0.45, ends: 8, folds: 0.02 });
  loft(bag, place((a, t) => add(flap(a, t), [0, 0.04, 0.006])), 20, 6);
  bag.into(0, 1);
  const far = rigid(out, INDEX.get('Pelvis'), Region.gear);
  loft(far, place(pillow([0.33, 0.25, 0.11], { square: 0.45, ends: 8 })), 6, 2);
  far.into(2, 3);
  const steel = rigid(out, INDEX.get('Pelvis'), Region.steel);
  for (const s of [-0.09, 0.09]) block(steel, add(add(add(hip, side, s), [0, -0.035, 0]), d, 0.064), [0.022, 0.028, 0.022], 0.004, 1);
  steel.into(0, 1);
  return out;
}

/** Where a cap or a beanie ends: higher over the brow than at the neck. */
const brim = (body) => {
  const [eye, head] = [joint(body, 'LEye'), joint(body, 'Head')];
  return (z) => eye[1] + 0.03 + 0.16 * (z - head[2]);
};
/** Hair no hat goes over. */
export function bushy(body) {
  const line = brim(body);
  const back = joint(body, 'Head')[2] - 0.15;
  return body.part.some((part, v) => {
    const [x, y, z] = three(body.pos, v);
    if (part !== 1) return false;
    return y > line(z) ? Math.abs(x) > 0.112 || z < back : body.region[v] === Region.scalp && z < back - 0.02;
  });
}
/** Hair that still shows under a hat. */
export function under(body, tris) {
  const line = brim(body);
  const out = [];
  for (let i = 0; i < tris.length; i += 3) if ([0, 1, 2].every((k) => body.pos[tris[i + k] * 3 + 1] < line(body.pos[tris[i + k] * 3 + 2]) + 0.012)) out.push(tris[i], tris[i + 1], tris[i + 2]);
  return Uint32Array.from(out);
}
/** The skull and the hair that lies on it, wrapped; a tail or a bun stays outside. */
function shell(body, gap, line) {
  const tris = [];
  const [, y0, z0] = joint(body, 'Head');
  const nose = Math.max(...body.bvh.cast([0, joint(body, 'LEye')[1], z0], [0, 0, 1], 0.4).map((h) => h[0]));
  const back = z0 + nose - 0.235;
  for (const [list, hair] of [[body.tris, false], [body.cards, true]])
    for (let i = 0; i < list.length; i += 3) {
      const t = [list[i], list[i + 1], list[i + 2]];
      if (hair || !t.every((v) => body.part[v] === 1 && body.pos[v * 3 + 1] > line(body.pos[v * 3 + 2]) - 0.05 && body.pos[v * 3 + 2] > back)) continue;
      tris.push(...t);
    }
  const d = around(body.pos, tris, gap);
  const still = d.slice();
  blur(d, 4);
  alter(d, (v, x, y, z, k) => Math.min(v, still[k] + 0.004));
  const whole = surface(d);
  relax(whole, 3);
  // Facets of the skull must not come through those of the hat.
  const skull = new Bvh(body.pos, tris);
  for (let i = 0; i < whole.pos.length; i += 3) {
    const v = [whole.pos[i], whole.pos[i + 1] - y0 - 0.06, whole.pos[i + 2] - z0];
    const r = Math.hypot(...v);
    const n = v.map((c) => c / r);
    const far = Math.max(0, ...skull.cast([0, y0 + 0.06, z0], n, 0.3).map((h) => h[0]));
    const k = Math.max(1, (far + gap(...three(whole.pos, i / 3)) * 0.8) / r);
    [whole.pos[i], whole.pos[i + 1], whole.pos[i + 2]] = [v[0] * k, v[1] * k + y0 + 0.06, v[2] * k + z0];
  }
  return trim(whole, (x, y, z) => y - line(z));
}
function hat(body, layer, m, counts, region) {
  const out = piece(layer);
  const shape = tidy(m);
  const nrm = normalsOf(shape.pos, shape.tris);
  const head = joint(body, 'Head');
  for (let i = 0; i < shape.pos.length / 3; i++) {
    const [x, y, z] = three(shape.pos, i);
    push(out, [x, y, z], three(nrm, i), [Math.atan2(x, z - head[2]) * 0.09 + 0.5, (y - head[1]) * 0.8 + 0.2], [[INDEX.get('Head'), 1]], region, 1);
  }
  out.lods = coarser(out, shape.tris, counts);
  return out;
}
/** A baseball cap: six stitched panels, a button, a bent peak. */
export function cap(body, layer) {
  const head = joint(body, 'Head');
  const line = brim(body);
  const out = hat(body, layer, shell(body, () => 0.018, line), [900, 260, 90, 40], Region.cap);
  const edge = (a) => {
    // The rim of the crown, looked for along a ray at its height.
    let r = 0;
    for (let i = 0; i < out.count; i++) {
      const [x, y, z] = three(out.pos, i);
      if (y < line(z) + 0.012 && Math.abs(Math.atan2(x, z - head[2]) - a) < 0.14) r = Math.max(r, Math.hypot(x, z - head[2]));
    }
    return r || 0.1;
  };
  const peak = rigid(out, INDEX.get('Head'), Region.gear);
  const [n, rows] = [14, 4];
  const angles = Array.from({ length: n + 1 }, (_, i) => (i / n - 0.5) * 2.05);
  const rims = angles.map(edge);
  const at = (i, j) => {
    const a = angles[i];
    const out_ = (j / rows) * 0.078 * Math.max(0, 1 - Math.abs(a / 1.03) ** 3.2);
    const r = rims[i] - 0.004;
    const x = Math.sin(a) * r;
    const z = head[2] + Math.cos(a) * r + out_;
    return [x * (1 + out_ * 0.6), line(head[2] + Math.cos(a) * r) + 0.004 - 5.2 * x * x - out_ * 0.16, z];
  };
  for (const s of [1, -1]) {
    const grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: rows + 1 }, (_, j) => peak.at(add(at(i, j), [0, s * 0.0014, 0]), unit([at(i, j)[0] * 6 * s, s, 0.15 * s]))));
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const f = [grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]];
      peak.face(...(s > 0 ? f : f.reverse()));
    }
  }
  peak.into(0, 1, 2);
  return out;
}
/** A knitted hat with its rim turned up. */
export function beanie(body, layer) {
  const head = joint(body, 'Head');
  const line = brim(body);
  const crown = shell(body, (x, y) => 0.015 + 0.012 * smooth(head[1] + 0.12, head[1] + 0.22, y), line);
  const out = hat(body, layer, crown, [900, 260, 110, 40], Region.rib);
  const n = 26;
  const cuff = rigid(out, INDEX.get('Head'), Region.rib);
  const ring = (y0, push_) => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n * 2 - 1) * Math.PI;
    let r = 0;
    for (let v = 0; v < crown.pos.length / 3; v++) {
      const [x, y, z] = three(crown.pos, v);
      if (Math.abs(y - line(z) - y0) > 0.014) continue;
      const off = Math.atan2(x, z - head[2]) - a;
      if (Math.abs(off - Math.round(off / (Math.PI * 2)) * Math.PI * 2) < 0.2) r = Math.max(r, Math.hypot(x, z - head[2]));
    }
    const z = head[2] + Math.cos(a) * (r + push_);
    return [Math.sin(a) * (r + push_), line(z) + y0, z];
  });
  const rings = [ring(0.002, 0), ring(0.001, 0.003), ring(0.018, 0.0055), ring(0.036, 0.0045), ring(0.04, 0.0005)];
  const made = rings.map((r) => r.map((q, i) => cuff.at(q, unit([q[0], 0, q[2] - head[2]]), [(i / n * 2 - 1) * Math.PI * 0.09 + 0.5, (q[1] - head[1]) * 0.8 + 0.2])));
  for (let j = 1; j < rings.length; j++) for (let i = 0; i < n; i++) cuff.face(made[j - 1][i], made[j - 1][i + 1], made[j][i + 1], made[j][i]);
  cuff.into(0, 1, 2);
  return out;
}
/** Spectacles: rims, bridge, temples to the ears. */
export function glasses(body, layer) {
  const [l, head] = [joint(body, 'LEye'), joint(body, 'Head')];
  const face = (x, y) => {
    const hits = body.bvh.cast([x, y, head[2] + 0.4], [0, 0, -1], 0.4);
    return head[2] + 0.4 - (hits.length ? Math.min(...hits.map((h) => h[0])) : 0.3);
  };
  const y = l[1] - 0.004;
  const z = Math.max(face(0.012, y), face(-0.012, y), face(l[0], y) + 0.012, face(l[0], y + 0.018) - 0.002) + 0.003;
  let side = 0;
  for (let v = 0; v < body.count; v++) if (body.part[v] === 1 && body.region[v] === Region.skin && Math.abs(body.pos[v * 3 + 1] - y) < 0.02 && Math.abs(body.pos[v * 3 + 2] - head[2] - 0.05) < 0.03) side = Math.max(side, Math.abs(body.pos[v * 3]));
  const p = piece(layer);
  const r = rigid(p, INDEX.get('Head'), Region.steel);
  const bend = (x) => z - 1.6 * x * x;
  for (const s of [1, -1]) {
    const c = s * Math.max(l[0], 0.031);
    const rim = Array.from({ length: 15 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      const q = (v) => Math.sign(v) * Math.abs(v) ** 0.75;
      const x = c + q(Math.cos(a)) * 0.0255;
      return [x, y + q(Math.sin(a)) * 0.0195, bend(x)];
    });
    tube(r, rim, rim.map(() => 0.0014), 4, false);
    const outer = c + s * 0.026;
    const [w, ear] = [side + 0.002, head[2] + 0.005];
    const arm = [[outer, y + 0.008, bend(outer)], [s * w, y + 0.008, bend(outer) - 0.012], [s * w, y + 0.006, ear + 0.02], [s * (w - 0.004), y - 0.012, ear - 0.005]];
    tube(r, arm, arm.map(() => 0.0014), 4, false);
  }
  tube(r, [[-0.0075, y + 0.004, bend(0) + 0.001], [0, y + 0.007, bend(0) + 0.002], [0.0075, y + 0.004, bend(0) + 0.001]], [0.0014, 0.0014, 0.0014], 4, false);
  r.into(0, 1);
  return p;
}

// Plain shapes, for things made in a factory.
const rigid = (p, bone, region, open = 1) => ({
  p, tris: [],
  at(pos, n, uv = [pos[0] + 0.5, pos[1] / 2.2 + 0.5]) {
    return push(p, pos, n, uv, [[bone, 1]], region, open);
  },
  face(...v) {
    for (let k = 2; k < v.length; k++) this.tris.push(v[0], v[k - 1], v[k]);
  },
  into(...lods) {
    for (const l of lods) p.lods[l].push(...this.tris);
  },
});
const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);

/** Tube along points, with a radius each. */
function tube(r, points, radii, sides, cap = true) {
  let ref = [0, 0, 1];
  const rings = points.map((p, i) => {
    const t = unit(add(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)], -1));
    if (Math.abs(t[2]) > 0.9) ref = [1, 0, 0];
    const u = unit(cross(ref, t));
    const w = cross(t, u);
    // Leans with the outline.
    const [i0, i1] = [Math.max(i - 1, 0), Math.min(i + 1, points.length - 1)];
    const lean = (radii[i0] - radii[i1]) / (Math.hypot(...add(points[i1], points[i0], -1)) || 1);
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const n = add(u.map((v) => v * Math.cos(a)), w, Math.sin(a));
      return r.at(add(p, n, radii[i]), unit(add(n, t, lean)));
    });
  });
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < sides; k++) r.face(rings[i - 1][k], rings[i - 1][(k + 1) % sides], rings[i][(k + 1) % sides], rings[i][k]);
  if (cap) (r.face(...[...rings[0]].reverse()), r.face(...rings.at(-1)));
}

/** Box with rounded edges. */
function block(r, [cx, cy, cz], [w, h, d], round, cells = 3) {
  const half = [w / 2 - round, h / 2 - round, d / 2 - round];
  for (let axis = 0; axis < 3; axis++)
    for (const side of [1, -1]) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      const grid = [];
      for (let j = 0; j <= cells; j++)
        for (let i = 0; i <= cells; i++) {
          // Cells crowd at the edges, where the bend is.
          const s = (t) => (cells === 1 ? t * 2 - 1 : t === 0 ? -1 : t === cells ? 1 : null);
          const q = [0, 0, 0];
          const pick = (t, k) => s(t) ?? (t - 1 < (cells - 2) / 2 ? -1 : 1) * (half[k] / (half[k] + round));
          q[axis] = side;
          q[u] = pick(i, u);
          q[v] = pick(j, v);
          const at = q.map((c, k) => c * (half[k] + round));
          const core = at.map((c, k) => Math.min(half[k], Math.max(-half[k], c)));
          const n = unit(add(at, core, -1));
          grid.push(r.at(add([cx, cy, cz], add(core, n, round)), n));
        }
      for (let j = 0; j < cells; j++)
        for (let i = 0; i < cells; i++) {
          const k = j * (cells + 1) + i;
          const f = [grid[k], grid[k + 1], grid[k + cells + 2], grid[k + cells + 1]];
          r.face(...(side > 0 ? f : f.reverse()));
        }
    }
}

/** Skin over closed curves one below the other: `f(turn, down)` gives a point, turning from +z over +x. */
function loft(r, f, around, rings, uv = (a, t) => [a / 6.3 + 0.001, t * 0.3 + 0.05]) {
  const normal = (a, t) => {
    const [t0, t1] = [Math.max(0, t - 1e-3), Math.min(1, t + 1e-3)];
    const n = cross(add(f(a, t1), f(a, t0), -1), add(f(a + 1e-3, t), f(a - 1e-3, t), -1));
    return Math.hypot(...n) > 1e-12 ? unit(n) : unit(add(f(0, Math.round(t)), f(0, 1 - Math.round(t)), -1));
  };
  const ring = Array.from({ length: rings + 1 }, (_, j) => Array.from({ length: around + 1 }, (_, i) => {
    const [a, t] = [(i / around) * Math.PI * 2, j / rings];
    return r.at(f(a, t), normal(a, t), uv(a, t));
  }));
  for (let j = 0; j < rings; j++) for (let i = 0; i < around; i++) r.face(ring[j][i], ring[j + 1][i], ring[j + 1][i + 1], ring[j][i + 1]);
}
/** A box with soft sides: superellipse across, shut at both ends. */
const pillow = ([w, h, d], { square = 0.5, ends = 6, sag = 0, folds = 0 } = {}) => (a, t) => {
  const s = (v) => Math.sign(v) * Math.abs(v) ** square;
  const shut = (1 - Math.abs(2 * t - 1) ** ends) ** 0.5;
  const full = shut * (1 + sag * (t - 0.4) + folds * (Math.sin(a * 5 + t * 9) * 0.6 + Math.sin(a * 3 - t * 17) * 0.4));
  return [(s(Math.sin(a)) * w * full) / 2, h * (0.5 - t), (s(Math.cos(a)) * d * full) / 2];
};
/** For lofts of three rings: two of them close to the ends. */
const blunt = (f) => (a, t) => f(a, t < 1 / 3 ? 0.36 * t : t < 2 / 3 ? 0.12 + 2.28 * (t - 1 / 3) : 0.88 + 0.36 * (t - 2 / 3));
/** For lofts of many rings: closer together at the ends, where they bend. */
const eased = (f) => (a, t) => f(a, 0.5 - 0.5 * Math.cos(Math.PI * t));
const moved = (f, [x, y, z]) => (a, t) => add(f(a, t), [x, y, z]);

const RIBS = 8;
const REACH = 0.54;
const TOP = 0.88;
const DEPTH = 0.27;
/** Half the opening angle of the dome. */
const BEND = 1.12;
/** A rib from the pole to its tip, bent by the cloth. */
function rib(a, t) {
  const s = BEND * t;
  const r = (REACH * Math.sin(s)) / Math.sin(BEND);
  return [Math.cos(a) * r, TOP - (DEPTH * (1 - Math.cos(s))) / (1 - Math.cos(BEND)), Math.sin(a) * r];
}
/** One of eight panels, taut between two ribs: it dips a little below the straight line from rib to rib, and its hem is drawn up from tip to tip. */
function panel(k, u, t) {
  const across = 4 * u * (1 - u);
  const down = t * (1 - (0.062 + 0.012 * Math.sin(k * 2.4)) * across * t * t);
  const [p, q] = [rib((k / RIBS) * Math.PI * 2, down), rib(((k + 1) / RIBS) * Math.PI * 2, down)];
  const mid = ((k + 0.5) / RIBS) * Math.PI * 2;
  const dip = across * (0.017 + 0.005 * Math.sin(k * 3.7)) * Math.sin(Math.min(1, down * 1.1) * Math.PI * 0.62);
  // Creases run in from the tips.
  const crease = 0.0035 * down ** 3 * Math.sin(u * Math.PI * 7) * (1 - across);
  return p.map((v, i) => v * (1 - u) + q[i] * u - [Math.cos(mid) * 0.45, 0.9, Math.sin(mid) * 0.45][i] * (dip + crease));
}
export function canopy() {
  const p = piece(0);
  for (const [lods, across, rings] of [[[0], 8, 9], [[1], 4, 5], [[2], 2, 3], [[3], 1, 2]])
    for (const side of [1, -1]) {
      const r = rigid(p, SOCKET.umbrella, Region.canopy, side > 0 ? 1 : 0.55);
      for (let k = 0; k < RIBS; k++) {
        const point = (j, i) => {
          const [t, u] = [j / rings, i / across];
          const e = 2e-3;
          const n = unit(cross(add(panel(k, u + e, Math.max(t, 0.02)), panel(k, u - e, Math.max(t, 0.02)), -1), add(panel(k, u, t + e), panel(k, u, t - e), -1)));
          return r.at(panel(k, u, t), n.map((v) => v * Math.sign(n[1] || 1) * side), [(k + 0.001 + u * 0.998) / 8.01, t * 0.99]);
        };
        const ring = Array.from({ length: rings + 1 }, (_, j) => Array.from({ length: across + 1 }, (_, i) => point(j, i)));
        for (let j = 0; j < rings; j++)
          for (let i = 0; i < across; i++) {
            const f = j ? [ring[j][i], ring[j][i + 1], ring[j + 1][i + 1], ring[j + 1][i]] : [ring[0][i], ring[1][i + 1], ring[1][i]];
            r.face(...(side > 0 ? f : f.reverse()));
          }
      }
      r.into(...lods);
    }
  return p;
}
/** Shaft, ribs, stretchers, caps on the tips, a hooked grip, and water: beads along the hem and drops on their way down. */
export function umbrella() {
  const p = piece(0);
  const steel = rigid(p, SOCKET.umbrella, Region.steel);
  tube(steel, [[0, -0.02, 0], [0, TOP - 0.3, 0], [0, TOP - 0.3, 0], [0, TOP + 0.02, 0], [0, TOP + 0.055, 0]], [0.0052, 0.0052, 0.0042, 0.004, 0.0025], 7);
  tube(steel, [[0, TOP - 0.325, 0], [0, TOP - 0.275, 0]], [0.0095, 0.0085], 8);
  tube(steel, [[0, TOP - 0.004, 0], [0, TOP + 0.012, 0]], [0.016, 0.007], 8);
  steel.into(0, 1);
  const far = rigid(p, SOCKET.umbrella, Region.steel);
  tube(far, [[0, -0.12, 0], [0, TOP, 0]], [0.007, 0.006], 3, false);
  far.into(2, 3);
  const ribs = rigid(p, SOCKET.umbrella, Region.steel, 0.7);
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2;
    const under = (t) => add(rib(a, t), [0, -0.005, 0]);
    tube(ribs, [0.03, 0.25, 0.5, 0.75, 0.985].map(under), [0.0022, 0.0022, 0.0021, 0.002, 0.002], 3, false);
    tube(ribs, [[Math.cos(a) * 0.012, TOP - 0.3, Math.sin(a) * 0.012], under(0.5)], [0.0018, 0.0018], 3, false);
    // The cloth is sewn to small caps that stand out past it.
    tube(ribs, [rib(a, 0.975), rib(a, 1), rib(a, 1.022)], [0.0032, 0.0036, 0.0024], 5);
  }
  ribs.into(0, 1);
  const beads = rigid(p, SOCKET.umbrella, Region.drop);
  for (let i = 0; i < RIBS * 5; i++) {
    const [k, tip] = [Math.floor(i / 5), i % 5 === 0];
    const u = tip ? 0 : (i % 5) / 5 + 0.06 * Math.sin(i * 7.3);
    const size = tip ? 0.0042 : 0.0022 + 0.0014 * Math.abs(Math.sin(i * 3.7));
    const top = add(panel(k, u, 1), [0, 0.001, 0]);
    tube(beads, [top, add(top, [0, -size * 1.6, 0]), add(top, [0, -size * 2.6, 0])], [0.0004, size, 0.0003], 4, false);
  }
  beads.into(0, 1);
  for (const [socket, turns] of [[SOCKET.drip, [0, 3, 5.4]], [SOCKET.drop, [1, 4.5, 6]]]) {
    const falling = rigid(p, socket, Region.drop);
    turns.forEach((k, i) => {
      const [x, , z] = rib((k / RIBS) * Math.PI * 2, 1);
      const y = -0.05 * i * i;
      tube(falling, [[x, y + 0.016, z], [x, y + 0.002, z], [x, y - 0.003, z]], [0.0004, 0.0026, 0.0004], 4, false);
    });
    falling.into(0, 1);
  }
  const grip = rigid(p, SOCKET.umbrella, Region.gear);
  const hook = Array.from({ length: 8 }, (_, i) => [0, -0.13 - Math.sin((i / 7) * Math.PI) * 0.03, 0.03 - Math.cos((i / 7) * Math.PI) * 0.03]);
  tube(grip, [[0, 0.045, 0], [0, 0.03, 0], ...hook], [0.006, 0.0115, ...hook.map(() => 0.0105)], 8);
  grip.into(0, 1);
  return p;
}

export function phone() {
  const p = piece(0);
  const shell = rigid(p, SOCKET.phone, Region.steel);
  block(shell, [0, 0.025, 0], [0.074, 0.152, 0.009], 0.004, 3);
  shell.into(0, 1);
  const glass = rigid(p, SOCKET.phone, Region.screen);
  glass.face(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => glass.at([x * 0.034, 0.025 + y * 0.072, 0.0049], [0, 0, 1], [(x + 1) / 2.02, (y + 1) / 2.02])));
  glass.into(0, 1, 2);
  return p;
}

/** A day pack: body, front pocket, side pockets, zips, a loop to hang it by. */
export const pack = () => {
  const body = moved(pillow([0.31, 0.47, 0.19], { square: 0.55, ends: 5, sag: 0.32, folds: 0.028 }), [0, -0.03, -0.205]);
  const pocket = moved(pillow([0.235, 0.25, 0.075], { square: 0.5, ends: 5, sag: 0.15, folds: 0.04 }), [0, -0.12, -0.31]);
  const cloth = (fine) => (r) => {
    loft(r, eased(body), 13 * fine, 7 * fine);
    loft(r, eased(pocket), 9 * fine, 4 * fine);
    webbing(r, () => {
      loft(r, foot(body, 0.8), 13 * fine, 1 + fine);
      band(r, body, (u) => [Math.PI + u * 1.3, 0.13 + 0.42 * Math.abs(u) ** 2.5], 9 * fine, 0.017);
      band(r, pocket, (u) => [Math.PI + u * 1.2, 0.18 + 0.08 * u ** 4], 6 * fine, 0.013);
      for (const s of [1, -1]) {
        loft(r, eased(moved(pillow([0.05, 0.17, 0.12], { square: 0.6, ends: 5, folds: 0.05 }), [s * 0.158, -0.16, -0.2])), 6 * fine, 3 * fine);
        band(r, body, (u) => [s * (2.05 + u * 0.55), 0.36 + 0.03 * u], 3 * fine, 0.02);
      }
      tube(r, [[-0.035, 0.195, -0.17], [-0.025, 0.235, -0.165], [0.025, 0.235, -0.165], [0.035, 0.195, -0.17]], [0.007, 0.006, 0.006, 0.007], 5, false);
    });
  };
  return worn(cloth(2), cloth(1), (r) => (loft(r, blunt(body), 8, 3), loft(r, blunt(pocket), 6, 3)), only('back', Region.glow, (r) => tube(r, Array.from({ length: 5 }, (_, i) => add(pocket(Math.PI - 0.7 + i * 0.35, 0.42), [0, 0, -0.002])), new Array(5).fill(0.0028), 4), 0, 1, 2));
};

export function crate() {
  const p = piece(0);
  const box = rigid(p, SOCKET.back, Region.gear);
  block(box, [0, 0.0, -0.345], [0.44, 0.46, 0.4], 0.018, 3);
  block(box, [0, 0.235, -0.345], [0.455, 0.035, 0.415], 0.012, 3);
  box.into(0, 1);
  const far = rigid(p, SOCKET.back, Region.gear);
  block(far, [0, 0.01, -0.345], [0.445, 0.48, 0.405], 0.01, 1);
  far.into(2, 3);
  const line = rigid(p, SOCKET.back, Region.glow);
  tube(line, [[-0.221, -0.12, -0.14], [-0.221, -0.12, -0.546], [0.221, -0.12, -0.546], [0.221, -0.12, -0.14]], [0.004, 0.004, 0.004, 0.004], 4);
  line.into(0, 1, 2);
  return p;
}

/** Webbing, zips, mesh, and what a bag stands on: black, whatever its colour. */
const webbing = (r, make) => {
  const from = r.p.count;
  make(r);
  for (let v = from; v < r.p.count; v++) r.p.flag[v * 4 + 3] |= 8;
};
/** A zip or belt on a loft: `line` gives turn and depth from -1 to 1. */
const band = (r, f, line, n, w) => {
  const at = Array.from({ length: n + 1 }, (_, i) => line((i / n) * 2 - 1));
  ribbon(r, at.map(([a, t]) => f(a, t)), at.map(([a, t]) => unit(cross(add(f(a, t + 1e-3), f(a, t - 1e-3), -1), add(f(a + 1e-3, t), f(a - 1e-3, t), -1)))), w, 0.003);
};
/** What of a loft lies below `from`, a little wider. */
const foot = (f, from) => (a, t) => {
  const [p, q] = [f(a, from + (1 - from) * t), f(0, 1)];
  return [p[0] * 1.012, p[1] - 0.002, q[2] + (p[2] - q[2]) * 1.012];
};
const only = (socket, region, make, ...lods) => (p) => {
  const r = rigid(p, SOCKET[socket], region);
  make(r);
  r.into(...lods);
};
const made = (...parts) => {
  const p = piece(0);
  for (const f of parts) f(p);
  return p;
};
/** What is left of handles from afar. */
const loop = (r, y, z) => tube(r, [[0, y, z], [0, 0, 0], [0, y, -z]], [0.008, 0.007, 0.008], 3, false);
/** A canvas bag on two long handles. */
export const tote = () => {
  const body = moved(pillow([0.09, 0.4, 0.37], { square: 0.6, ends: 14, sag: 0.5, folds: 0.05 }), [0, -0.47, 0]);
  return made(
    only('bag', Region.gear, (r) => {
      loft(r, body, 22, 9);
      for (const s of [1, -1]) {
        const line = [[s * 0.025, -0.29, 0.085], [s * 0.02, -0.12, 0.055], [s * 0.006, -0.01, 0.02], [s * 0.004, 0.004, 0], [s * 0.006, -0.01, -0.02], [s * 0.02, -0.12, -0.055], [s * 0.025, -0.29, -0.085]];
        ribbon(r, line, line.map(() => [s, 0, 0]), 0.022, 0.003);
      }
    }, 0, 1),
    only('bag', Region.gear, (r) => (loft(r, blunt(body), 6, 3), loop(r, -0.29, 0.085)), 2, 3),
  );
};
/** A paper carrier from a shop: sharp edges, cord handles. */
export const sack = () => made(
  only('bag', Region.bag, (r) => {
    block(r, [0, -0.36, 0], [0.11, 0.34, 0.27], 0.002, 1);
    for (const s of [1, -1]) tube(r, [[s * 0.05, -0.19, 0.06], [s * 0.02, -0.07, 0.035], [0, 0, 0], [s * 0.02, -0.07, -0.035], [s * 0.05, -0.19, -0.06]], [0.0028, 0.0026, 0.0026, 0.0026, 0.0028], 4, false);
  }, 0, 1),
  only('bag', Region.bag, (r) => (block(r, [0, -0.36, 0], [0.11, 0.34, 0.27], 0.002, 1), loop(r, -0.19, 0.06)), 2, 3),
);
/** A soft case for a guitar, worn on the back. */
export const guitar = () => {
  const wide = (t) => {
    const at = [[0, 0.06], [0.015, 0.125], [0.1, 0.15], [0.36, 0.13], [0.46, 0.2], [0.56, 0.3], [0.63, 0.3], [0.72, 0.275], [0.84, 0.385], [0.93, 0.37], [0.985, 0.24], [1, 0.03]];
    const i = Math.max(1, at.findIndex(([x]) => x >= t));
    const [[a, p], [b, q]] = [at[i - 1], at[i]];
    return p + (q - p) * smooth(a, b, t);
  };
  const f = (a, t) => {
    const s = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
    const [x, y, z] = [(s(Math.sin(a)) * wide(t)) / 2, 0.56 - t * 1.1, s(Math.cos(a)) * (0.045 + 0.025 * smooth(0.4, 0.6, t)) * Math.min(1, wide(t) * 6)];
    return [x * 0.985 - y * 0.17, y * 0.985 + x * 0.17, z - 0.225 - y * 0.06];
  };
  // Rings lie closer towards the ends, which keeps them blunt.
  const blunt = (a, t) => f(a, 0.5 - 0.5 * Math.cos(Math.PI * t));
  return made(
    only('back', Region.gear, (r) => loft(r, blunt, 18, 26), 0, 1),
    only('back', Region.steel, (r) => tube(r, Array.from({ length: 24 }, (_, i) => f(Math.PI * 0.62, 0.05 + (i / 23) * 0.9)), new Array(24).fill(0.003), 4, false), 0, 1),
    only('back', Region.gear, (r) => loft(r, blunt, 6, 9), 2, 3),
  );
};
/** Something soft or hard on the back: what it is made of up close, and simply from afar. */
/** On the back, at three finenesses. */
const worn = (near, mid, far, ...rest) => made(only('back', Region.gear, near, 0), only('back', Region.gear, mid, 1), only('back', Region.gear, far, 2, 3), ...rest);
/** A walker's rucksack: tall, a lid with two belts, a mat rolled up under it. */
export const rucksack = () => {
  const [body, lid] = [moved(pillow([0.3, 0.5, 0.19], { square: 0.7, ends: 7, sag: 0.22, folds: 0.04 }), [0, -0.02, -0.205]), moved(pillow([0.32, 0.13, 0.225], { square: 0.75, ends: 3, folds: 0.05 }), [0, 0.225, -0.215])];
  const pocket = moved(pillow([0.2, 0.23, 0.07], { square: 0.6, ends: 5, sag: 0.2, folds: 0.05 }), [0, -0.09, -0.305]);
  const mat = (a, t) => [0.21 - 0.42 * t, -0.315 + Math.cos(a) * 0.062, -0.215 + Math.sin(a) * 0.062];
  const cloth = (fine) => (r) => {
    loft(r, eased(body), 10 * fine, 6 * fine);
    loft(r, eased(lid), 10 * fine, 4 * fine);
    loft(r, eased(pocket), 8 * fine, 4 * fine);
    tube(r, [0, 0.03, 0.97, 1].map((t) => [mat(0, t)[0], -0.315, -0.215]), [0.05, 0.062, 0.062, 0.05], 4 + 4 * fine);
    webbing(r, () => {
      loft(r, foot(body, 0.82), 10 * fine, 1 + fine);
      band(r, lid, (u) => [Math.PI + u * 1.2, 0.62], 6 * fine, 0.014);
      band(r, pocket, (u) => [Math.PI + u * 1.1, 0.2], 5 * fine, 0.013);
      for (const s of [1, -1]) {
        ribbon(r, [[s * 0.118, 0.245, -0.322], [s * 0.118, 0.18, -0.33], [s * 0.118, 0.03, -0.312], [s * 0.118, -0.16, -0.318], [s * 0.118, -0.27, -0.295]], [[0, 0.5, -1], [0, 0, -1], [0, 0, -1], [0, 0, -1], [0, -0.3, -1]].map(unit), 0.022, 0.004);
        band(r, body, (u) => [s * (2 + u * 0.5), 0.3], 3 * fine, 0.02);
        const round = Array.from({ length: 9 }, (_, i) => (i / 4) * Math.PI);
        ribbon(r, round.map((a) => [s * 0.12, -0.315 + Math.cos(a) * 0.065, -0.215 + Math.sin(a) * 0.065]), round.map((a) => [0, Math.cos(a), Math.sin(a)]), 0.02, 0.004);
        loft(r, eased(moved(pillow([0.06, 0.2, 0.12], { square: 0.7, ends: 5, folds: 0.06 }), [s * 0.16, -0.14, -0.2])), 5 * fine, 3 * fine);
      }
    });
  };
  return worn(
    cloth(2), cloth(1),
    (r) => (loft(r, blunt(body), 7, 3), loft(r, blunt(lid), 7, 3), tube(r, [[0.21, -0.315, -0.215], [-0.21, -0.315, -0.215]], [0.062, 0.062], 6)),
    only('back', Region.steel, (r) => [1, -1].forEach((s) => block(r, [s * 0.118, 0.1, -0.325], [0.03, 0.034, 0.008], 0.003, 1)), 0),
  );
};
/** A small round one, as schoolchildren have. */
export const daypack = () => {
  const [body, pocket] = [moved(pillow([0.27, 0.36, 0.16], { square: 0.85, ends: 3.2, sag: 0.2, folds: 0.035 }), [0, 0.0, -0.195]), moved(pillow([0.21, 0.16, 0.06], { square: 0.85, ends: 3, folds: 0.05 }), [0, -0.08, -0.283])];
  const cloth = (fine) => (r) => {
    loft(r, eased(body), 11 * fine, 6 * fine);
    loft(r, eased(pocket), 7 * fine, 3 * fine);
    webbing(r, () => {
      loft(r, foot(body, 0.86), 11 * fine, 1 + fine);
      band(r, body, (u) => [Math.PI + u * 1.35, 0.17 + 0.4 * Math.abs(u) ** 2.5], 8 * fine, 0.016);
      band(r, pocket, (u) => [Math.PI + u * 1.1, 0.26], 5 * fine, 0.012);
      tube(r, [[-0.03, 0.165, -0.17], [-0.024, 0.2, -0.165], [0.024, 0.2, -0.165], [0.03, 0.165, -0.17]], [0.006, 0.0055, 0.0055, 0.006], 5, false);
    });
  };
  return worn(cloth(2), cloth(1), (r) => (loft(r, blunt(body), 8, 3), loft(r, blunt(pocket), 6, 3)));
};
/** A sack drawn shut with a cord. */
export const gymsack = () => {
  const body = (a, t) => {
    const drawn = t < 0.13 ? 0.42 + 0.58 * smooth(0.04, 0.13, t) + 0.3 * smooth(0.05, 0, t) : 1;
    const [x, y, z] = pillow([0.33, 0.46, 0.14], { square: 0.95, ends: 9, sag: 0.35, folds: 0.05 })(a, t);
    const pleat = 1 + 0.06 * Math.sin(a * 11) * smooth(0.5, 0.1, t);
    return [x * drawn * pleat, y - 0.02, z * drawn * pleat - 0.185];
  };
  const cloth = (fine) => (r) => {
    loft(r, body, 17 * fine, 7 * fine);
    webbing(r, () => [1, -1].forEach((s) => tube(r, [[s * 0.02, 0.165, -0.2], [s * 0.045, 0.12, -0.265], [s * 0.05, 0.06, -0.27]], [0.004, 0.004, 0.005], 4)));
  };
  return worn(cloth(2), cloth(1), (r) => loft(r, body, 8, 5));
};
/** A flat, stiff case for a computer. */
export const slab = () => {
  const cloth = (cells) => (r) => {
    block(r, [0, -0.02, -0.18], [0.3, 0.44, 0.115], 0.032, cells);
    block(r, [0, -0.1, -0.244], [0.22, 0.2, 0.022], 0.01, cells - 1);
    webbing(r, () => {
      block(r, [0, -0.215, -0.18], [0.304, 0.055, 0.119], 0.025, cells - 1);
      ribbon(r, [[0.151, 0.09, -0.13], [0.153, 0.09, -0.236], [0.11, 0.09, -0.24], [-0.11, 0.09, -0.24], [-0.153, 0.09, -0.236], [-0.151, 0.09, -0.13]], [[1, 0, 0], [1, 0, -1], [0, 0, -1], [0, 0, -1], [-1, 0, -1], [-1, 0, 0]].map(unit), 0.03, 0.003);
      ribbon(r, [[0.1, -0.02, -0.256], [-0.1, -0.02, -0.256]], [[0, 0, -1], [0, 0, -1]], 0.012, 0.002);
      tube(r, [[-0.04, 0.195, -0.18], [-0.032, 0.232, -0.18], [0.032, 0.232, -0.18], [0.04, 0.195, -0.18]], [0.007, 0.006, 0.006, 0.007], 5, false);
    });
  };
  return worn(cloth(4), cloth(3), (r) => block(r, [0, -0.02, -0.185], [0.3, 0.44, 0.125], 0.03, 1));
};
/** Rolled plans or a poster in a tube, slung aslant. */
export const plans = () => {
  const line = [[0.24, 0.3, -0.185], [0.225, 0.275, -0.185], [0.225, 0.275, -0.185], [-0.2, -0.36, -0.175], [-0.2, -0.36, -0.175], [-0.215, -0.385, -0.175]];
  const cloth = (sides) => (r) => {
    tube(r, line, [0.05, 0.053, 0.047, 0.047, 0.053, 0.05], sides);
    webbing(r, () => [0.12, 0.88].forEach((t) => tube(r, [t - 0.015, t + 0.015].map((u) => line[2].map((v, k) => v + (line[3][k] - v) * u)), [0.0485, 0.0485], sides, false)));
  };
  return worn(cloth(14), cloth(8), (r) => tube(r, [line[0], line[5]], [0.05, 0.05], 6));
};
/** Handles of a bag: two bands from its sides up into the hand. */
const handles = (r, { x, y, z, w = 0.02 }) => {
  for (const s of [1, -1]) {
    const line = [[s * x, y, z], [s * x * 0.7, y * 0.45, z * 0.75], [s * 0.006, -0.012, z * 0.3], [s * 0.004, 0.004, 0], [s * 0.006, -0.012, -z * 0.3], [s * x * 0.7, y * 0.45, -z * 0.75], [s * x, y, -z]];
    ribbon(r, line, line.map(() => [s, 0, 0]), w, 0.004);
  }
};
/** A leather handbag with a flap and a clasp. */
export const purse = () => {
  const [body, flap] = [moved(pillow([0.085, 0.2, 0.27], { square: 0.6, ends: 9, sag: 0.35, folds: 0.025 }), [0, -0.225, 0]), moved(pillow([0.1, 0.12, 0.275], { square: 0.6, ends: 7, folds: 0.015 }), [0, -0.18, 0])];
  return made(
    only('bag', Region.gear, (r) => (loft(r, body, 20, 8), loft(r, flap, 20, 5), handles(r, { x: 0.03, y: -0.135, z: 0.07, w: 0.014 })), 0, 1),
    only('bag', Region.steel, (r) => [1, -1].forEach((s) => block(r, [s * 0.052, -0.225, 0], [0.008, 0.02, 0.03], 0.003, 1)), 0),
    only('bag', Region.gear, (r) => (loft(r, blunt(body), 7, 3), loop(r, -0.135, 0.07)), 2, 3),
  );
};
/** A sports bag, round and long, with a pocket at each end. */
export const holdall = () => {
  const body = (a, t) => {
    const shut = (1 - Math.abs(2 * t - 1) ** 7) ** 0.5;
    const sag = 1 + 0.04 * Math.sin(t * 11) * Math.cos(a) + 0.03 * Math.sin(a * 4 + t * 6);
    return [-Math.sin(a) * 0.082 * shut * sag, -0.255 + Math.cos(a) * 0.12 * shut * sag - 0.012 * Math.sin(t * Math.PI), 0.24 - 0.48 * t];
  };
  return made(
    only('bag', Region.gear, (r) => {
      loft(r, body, 18, 14);
      webbing(r, () => {
        handles(r, { x: 0.045, y: -0.16, z: 0.1, w: 0.026 });
        ribbon(r, [0.19, 0.1, 0, -0.1, -0.19].map((z) => add(body(0, 0.5 - z / 0.48), [0, 1, 0], 0.001)), Array(5).fill([0, 1, 0]), 0.02, 0.003);
        for (const s of [1, -1]) for (const z of [0.1, -0.1]) ribbon(r, [[s * 0.045, -0.155, z], [s * 0.079, -0.215, z], [s * 0.086, -0.27, z], [s * 0.06, -0.345, z]], [[s, 1, 0], [s, 0.4, 0], [s, 0, 0], [s, -0.8, 0]].map(unit), 0.026, 0.004);
      });
    }, 0, 1),
    only('bag', Region.gear, (r) => (loft(r, blunt(body), 7, 3), loop(r, -0.16, 0.1)), 2, 3),
  );
};
/** Fruit in a net. */
export const net = () => {
  const fruit = Array.from({ length: 11 }, (_, i) => {
    const [a, k] = [i * 2.4, i / 10];
    const r = 0.052 * Math.sin(Math.PI * (0.16 + 0.74 * k)) ** 0.8;
    return [Math.sin(a) * r, -0.21 - 0.2 * k, Math.cos(a) * r];
  });
  const ball = ([x, y, z], q) => (a, t) => [x + Math.sin(a) * Math.sin(t * Math.PI) * q, y + Math.cos(t * Math.PI) * q, z + Math.cos(a) * Math.sin(t * Math.PI) * q];
  return made(
    only('bag', Region.gear, (r) => fruit.forEach((f) => loft(r, ball(f, 0.038), 8, 5)), 0, 1),
    only('bag', Region.gear, (r) => loft(r, ball([0, -0.31, 0], 0.095), 7, 4), 2, 3),
    only('bag', Region.card, (r) => tube(r, [[0, 0.004, 0.012], [0, 0.006, -0.012], [0, -0.03, 0], [0, -0.15, 0], [0, -0.19, 0]], [0.004, 0.004, 0.006, 0.008, 0.024], 6), 0, 1),
    only('bag', Region.card, (r) => tube(r, [[0, 0.004, 0], [0, -0.23, 0]], [0.007, 0.012], 3, false), 2, 3),
  );
};
const carton = (r, [x, y, z], [w, h, d], cells) => block(r, [x, y, z], [w, h, d], 0.006, cells);
const tape = (r, [x, y, z], [w, h, d]) => {
  block(r, [x, y + h / 2, z], [0.05, 0.002, d + 0.002], 0.0008, 1);
  for (const s of [1, -1]) block(r, [x, y + h / 2 - 0.045, z + (s * d) / 2], [0.05, 0.09, 0.002], 0.0008, 1);
};
/** A cardboard box held before the belly. */
export const parcel = () => made(
  only('front', Region.card, (r) => carton(r, [0, 0.05, 0.02], [0.4, 0.29, 0.31], 3), 0, 1),
  only('front', Region.paper, (r) => tape(r, [0, 0.05, 0.02], [0.4, 0.29, 0.31]), 0, 1),
  only('front', Region.card, (r) => carton(r, [0, 0.05, 0.02], [0.4, 0.29, 0.31], 1), 2, 3),
);
/** Rails and posts of a plastic crate, open at the top. */
function lattice(r, [cx, cy, cz], [w, h, d]) {
  for (const s of [1, -1]) {
    for (let k = 0; k < 4; k++) {
      const y = cy - h / 2 + 0.02 + (k / 3) * (h - 0.04);
      const thick = k === 3 ? 0.042 : 0.03;
      block(r, [cx, y, cz + (s * d) / 2], [w, thick, 0.012], 0.003, 1);
      block(r, [cx + (s * w) / 2, y, cz], [0.012, thick, d], 0.003, 1);
    }
    for (const x of [-1, -0.34, 0.34, 1]) block(r, [cx + (x * w) / 2, cy, cz + (s * d) / 2], [0.028, h, 0.018], 0.003, 1);
    for (const z of [-0.4, 0.4]) block(r, [cx + (s * w) / 2, cy, cz + (z * d) / 2], [0.018, h, 0.028], 0.003, 1);
  }
  block(r, [cx, cy - h / 2 + 0.008, cz], [w, 0.012, d], 0.003, 1);
}
const bottles = (r, [cx, cy, cz], [w, , d], sides = 8) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
    const [x, z] = [cx + (i - 1.5) * (w / 4.4), cz + (j - 1) * (d / 3.4)];
    tube(r, [[x, cy - 0.1, z], [x, cy + 0.06, z], [x, cy + 0.1, z], [x, cy + 0.16, z], [x, cy + 0.175, z]], [0.036, 0.036, 0.016, 0.013, 0.015], sides);
  }
};
export const tray = () => made(
  only('front', Region.gear, (r) => lattice(r, [0, 0.04, 0.02], [0.42, 0.24, 0.31]), 0, 1),
  only('front', Region.steel, (r) => bottles(r, [0, 0.01, 0.02], [0.42, 0.24, 0.31]), 0),
  only('front', Region.steel, (r) => bottles(r, [0, 0.01, 0.02], [0.42, 0.24, 0.31], 4), 1),
  only('front', Region.gear, (r) => block(r, [0, 0.04, 0.02], [0.43, 0.24, 0.32], 0.004, 1), 2, 3),
);
/** Buns in a foam box. */
export const buns = () => {
  const box = (r, cells) => {
    for (const s of [1, -1]) (block(r, [0, 0.01, 0.02 + s * 0.15], [0.42, 0.18, 0.025], 0.006, cells), block(r, [s * 0.2, 0.01, 0.02], [0.025, 0.18, 0.3], 0.006, cells));
    block(r, [0, -0.07, 0.02], [0.42, 0.02, 0.32], 0.004, 1);
  };
  const heads = Array.from({ length: 8 }, (_, i) => [(i % 4 - 1.5) * 0.095 + 0.012 * Math.sin(i * 5), 0.06 + 0.018 * Math.sin(i * 3.1), 0.02 + (i < 4 ? 0.07 : -0.07)]);
  const head = ([x, y, z], i) => (a, t) => {
    const r = 0.058 * Math.sin(Math.PI * Math.min(0.97, t * 0.94 + 0.03)) ** 0.7 * (1 + 0.03 * Math.sin(a * 2 + i * 2));
    return [x + Math.sin(a + i) * r, y + 0.06 - 0.13 * t, z + Math.cos(a + i) * r];
  };
  return made(
    only('front', Region.paper, (r) => box(r, 2), 0),
    only('front', Region.paper, (r) => box(r, 1), 1, 2, 3),
    only('front', Region.card, (r) => heads.forEach((h, i) => loft(r, head(h, i), 16, 7)), 0),
    only('front', Region.card, (r) => heads.forEach((h, i) => loft(r, head(h, i), 8, 4)), 1),
    only('front', Region.card, (r) => heads.forEach((h, i) => loft(r, head(h, i), 5, 2)), 2, 3),
  );
};
/** A flat trolley with goods on it, pushed by its bar. */
export const cart = () => {
  const load = [[[0.14, 0.355, 0.98], [0.42, 0.32, 0.36]], [[-0.16, 0.325, 1.0], [0.3, 0.26, 0.44]], [[0.04, 0.66, 0.96], [0.46, 0.28, 0.34]], [[-0.02, 0.335, 1.33], [0.5, 0.28, 0.26]]];
  return made(
    only('ground', Region.steel, (r) => {
      block(r, [0, 0.18, 1.0], [0.6, 0.03, 0.96], 0.008, 1);
      for (const s of [1, -1]) {
        tube(r, [[s * 0.26, 0.18, 0.55], [s * 0.26, 0.86, 0.47], [s * 0.255, 0.95, 0.42]], [0.014, 0.014, 0.014], 7);
        for (const z of [0.62, 1.38]) {
          tube(r, [[s * 0.235, 0.07, z], [s * 0.275, 0.07, z]], [0.068, 0.068], 14);
          block(r, [s * 0.255, 0.13, z], [0.05, 0.08, 0.03], 0.004, 1);
        }
      }
      tube(r, [[-0.262, 0.95, 0.42], [0.262, 0.95, 0.42]], [0.015, 0.015], 8);
      tube(r, [[-0.26, 0.5, 0.512], [0.26, 0.5, 0.512]], [0.01, 0.01], 6);
    }, 0, 1, 2, 3),
    only('ground', Region.card, (r) => [0, 2].forEach((k) => carton(r, ...load[k], 3)), 0, 1),
    only('ground', Region.card, (r) => [0, 2].forEach((k) => carton(r, ...load[k], 1)), 2, 3),
    only('ground', Region.paper, (r) => [0, 2].forEach((k) => tape(r, ...load[k])), 0, 1),
    only('ground', Region.gear, (r) => (lattice(r, ...load[3]), lattice(r, ...load[1])), 0, 1),
    only('ground', Region.steel, (r) => bottles(r, ...load[3]), 0),
    only('ground', Region.steel, (r) => bottles(r, ...load[3], 4), 1),
    only('ground', Region.gear, (r) => (block(r, ...load[3], 0.006, 1), block(r, ...load[1], 0.006, 1)), 2, 3),
  );
};
/** A broom; its stick runs through both hands. */
export const broom = () => made(
  only('tool', Region.wood, (r) => {
    tube(r, [[0, -0.72, 0], [0, 0.66, 0]], [0.0125, 0.0115], 8);
    block(r, [0, -0.74, 0], [0.27, 0.05, 0.045], 0.012, 1);
  }, 0, 1, 2),
  only('tool', Region.card, (r) => loft(r, (a, t) => {
    const s = (v) => Math.sign(v) * Math.abs(v) ** 0.6;
    return [s(Math.sin(a)) * (0.13 + 0.045 * t) + 0.002 * Math.sin(a * 23), -0.75 - 0.13 * t, s(Math.cos(a)) * (0.02 + 0.03 * t) + 0.002 * Math.sin(a * 17)];
  }, 36, 3), 0, 1, 2),
);
/** Noodles in the left hand, chopsticks in the right. */
export const bowl = () => made(
  only('bowl', Region.paper, (r) => {
    const side = [[0.03, 0], [0.036, 0.004], [0.052, 0.022], [0.066, 0.046], [0.0715, 0.066], [0.069, 0.066], [0.06, 0.044]];
    loft(r, (a, t) => {
      const [i, k] = [Math.min(5, Math.floor(t * 6)), t * 6 - Math.min(5, Math.floor(t * 6))];
      const [r0, y] = [0, 1].map((c) => side[6 - i][c] * (1 - k) + side[5 - i][c] * k);
      return [Math.sin(a) * r0, y + 0.012, Math.cos(a) * r0];
    }, 20, 6);
    r.face(...Array.from({ length: 12 }, (_, i) => r.at([Math.sin((i / 12) * -6.2832) * 0.03, 0.012, Math.cos((i / 12) * -6.2832) * 0.03], [0, -1, 0])));
  }, 0, 1),
  only('bowl', Region.card, (r) => {
    r.face(...Array.from({ length: 16 }, (_, i) => r.at([Math.sin((i / 16) * 6.2832) * 0.063, 0.06, Math.cos((i / 16) * 6.2832) * 0.063], [0, 1, 0])));
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      tube(r, [[Math.sin(a) * 0.05, 0.06, Math.cos(a) * 0.05], [Math.sin(a + 0.8) * 0.022, 0.071, Math.cos(a + 0.8) * 0.022], [Math.sin(a + 2.4) * 0.045, 0.06, Math.cos(a + 2.4) * 0.045]], [0.0028, 0.0032, 0.0028], 4, false);
    }
  }, 0, 1),
  only('right', Region.wood, (r) => [0, 1].forEach((k) => tube(r, [[-0.055, 0.004 + k * 0.006, 0.055], [0.165, 0.028 + k * 0.004, -0.028 + k * 0.007]], [0.0034, 0.0018], 5)), 0, 1),
);
/** A camera held up to the eye: grip, prism and dials, a lens of rings, and glass. */
export const camera = () => {
  const LENS = -0.004;
  const flat = (r, z, radius) => r.face(...Array.from({ length: 20 }, (_, k) => r.at([Math.cos((k / 20) * Math.PI * 2) * radius, LENS + Math.sin((k / 20) * Math.PI * 2) * radius, z], [0, 0, 1])));
  const barrel = (r, from, to, radius) => {
    tube(r, [[0, LENS, from], [0, LENS, to]], [radius, radius], 20, false);
    flat(r, to, radius);
  };
  return made(
    only('front', Region.steel, (r) => {
      block(r, [0, -0.002, 0.008], [0.132, 0.074, 0.036], 0.007, 3);
      block(r, [-0.052, -0.004, 0.028], [0.028, 0.07, 0.03], 0.01, 3);
      block(r, [0, 0.045, 0.012], [0.046, 0.026, 0.044], 0.006, 3);
      block(r, [0, 0.0605, 0.006], [0.02, 0.005, 0.02], 0.001, 1);
      for (const x of [-0.05, 0.047]) tube(r, [[x, 0.034, 0.008], [x, 0.043, 0.008], [x, 0.0435, 0.008]], [0.009, 0.009, 0.0075], 10);
      barrel(r, 0.02, 0.05, 0.031);
      barrel(r, 0.05, 0.078, 0.034);
      barrel(r, 0.078, 0.084, 0.031);
      barrel(r, 0.084, 0.112, 0.034);
    }, 0, 1),
    only('front', Region.drop, (r) => flat(r, 0.1125, 0.027), 0, 1),
  );
};
const leaf = (r, at, [w, h], bow, n = 6) => {
  for (const s of [1, -1]) {
    const grid = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: 4 }, (_, j) => {
      const [u, v] = [i / n - 0.5, j / 3 - 0.5];
      return r.at(at(u * w, v * h, bow(u, v)), [0, 0, 0], [u + 0.5, v + 0.5]);
    }));
    const from = r.tris.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
      const f = [grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]];
      r.face(...(s > 0 ? f : f.reverse()));
    }
    const own = normalsOf(r.p.pos, r.tris.slice(from));
    for (const v of grid.flat()) for (let k = 0; k < 3; k++) r.p.nrm[v * 3 + k] = own[v * 3 + k];
  }
};
/** Yesterday's paper held over the head against the rain. */
export const cover = () => made(only('head', Region.news, (r) => {
  leaf(r, (x, y, z) => [x - 0.02, 0.292 + z - 0.12 * y, y + 0.02], [0.36, 0.42], (u, v) => -0.32 * u * u - 0.05 * v * v + 0.012 * Math.sin(u * 14 + v * 5));
  leaf(r, (x, y, z) => [x - 0.026, 0.285 + z - 0.12 * y, y + 0.012], [0.37, 0.43], (u, v) => -0.34 * u * u - 0.07 * v * v + 0.01 * Math.sin(u * 11 + 2));
}, 0, 1, 2));
/** An open newspaper between both hands. */
export const news = () => made(only('front', Region.news, (r) => leaf(r, (x, y, z) => [x, y + 0.07, z], [0.58, 0.4], (u, v) => 0.09 * Math.abs(u) ** 0.8 * 2 - 0.05 + 0.012 * Math.sin(v * 7 + u * 5), 12), 0, 1, 2));
/** A full carrier bag that hangs from its two loops. */
export function bag() {
  const p = piece(0);
  const [w, h, d] = [0.135, 0.3, 0.075];
  // Slack at the top, heavy at the bottom.
  const at = (a, t) => {
    const square = (v) => Math.sign(v) * Math.abs(v) ** 0.55;
    const full = 0.82 + 0.3 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.62) + 0.035 * Math.sin(a * 5 + t * 7);
    return [square(Math.sin(a)) * d * full * (0.35 + 0.65 * Math.min(1, t * 2.2)), -0.15 - h * t, square(Math.cos(a)) * w * full];
  };
  for (const [lods, n, rings] of [[[0], 20, 8], [[1], 12, 5], [[2], 8, 2], [[3], 5, 1]]) {
    const r = rigid(p, SOCKET.bag, Region.bag, 1);
    const ring = Array.from({ length: rings + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => {
      const [a, t] = [(i / n) * Math.PI * 2, j / rings];
      const nrm = unit(cross(add(at(a, t + 1e-3), at(a, t - 1e-3), -1), add(at(a + 1e-3, t), at(a - 1e-3, t), -1)));
      return r.at(at(a, t), nrm, [i / n, t * 0.3 + 0.1]);
    }));
    for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) r.face(ring[j][i], ring[j + 1][i], ring[j + 1][i + 1], ring[j][i + 1]);
    r.face(...ring[rings].slice(0, n).map((v, i) => r.at(at((i / n) * Math.PI * 2, 1), [0, -1, 0], [i / n, 0.42])).reverse());
    r.into(...lods);
  }
  const loops = rigid(p, SOCKET.bag, Region.bag);
  for (const s of [1, -1]) tube(loops, [[s * 0.03, -0.17, 0.075], [s * 0.016, -0.08, 0.045], [0, -0.004, 0.022], [0, 0.002, 0], [0, -0.004, -0.022], [s * 0.016, -0.08, -0.045], [s * 0.03, -0.17, -0.075]], [0.005, 0.0045, 0.004, 0.004, 0.004, 0.0045, 0.005], 5, false);
  loops.into(0, 1, 2);
  return p;
}
/** A briefcase or a tool case. */
export function box() {
  const p = piece(0);
  const shell = rigid(p, SOCKET.bag, Region.gear);
  block(shell, [0, -0.22, 0], [0.1, 0.29, 0.42], 0.018, 3);
  tube(shell, [[0, -0.075, 0.075], [0, -0.012, 0.055], [0, -0.004, 0], [0, -0.012, -0.055], [0, -0.075, -0.075]], [0.007, 0.0075, 0.009, 0.0075, 0.007], 6);
  shell.into(0, 1);
  const far = rigid(p, SOCKET.bag, Region.gear);
  block(far, [0, -0.215, 0], [0.095, 0.3, 0.41], 0.012, 1);
  far.into(2, 3);
  return p;
}
/** A paper cup with a lid; the hand's thumb side is up. */
export function cup() {
  const p = piece(0);
  const wall = rigid(p, SOCKET.right, Region.paper);
  tube(wall, [[0, 0.012, -0.05], [0, 0.012, 0.05]], [0.027, 0.036], 14);
  const lid = rigid(p, SOCKET.right, Region.steel);
  tube(lid, [[0, 0.012, 0.048], [0, 0.012, 0.055], [0, 0.012, 0.063]], [0.038, 0.038, 0.032], 14);
  wall.into(0, 1);
  lid.into(0, 1);
  return p;
}
/** A cigarette between two fingers. */
export function smoke() {
  const p = piece(0);
  const at = (y) => [0.045, y, 0.018];
  const paper = rigid(p, SOCKET.right, Region.paper);
  tube(paper, [at(0.012), at(-0.056)], [0.004, 0.004], 6);
  paper.into(0, 1);
  const ember = rigid(p, SOCKET.right, Region.ember);
  tube(ember, [at(-0.056), at(-0.061), at(-0.064)], [0.0043, 0.0043, 0.002], 6);
  ember.into(0, 1, 2);
  return p;
}

/** Cups on the ears and a band over the hair. */
export function phones(body, layer) {
  const eye = joint(body, 'LEye');
  const head = joint(body, 'Head');
  const p = piece(layer);
  let side = 0;
  let top = 0;
  for (let v = 0; v < body.count; v++) {
    const [x, y, z] = three(body.pos, v);
    if (body.part[v] === 1 && Math.abs(y - eye[1] + 0.01) < 0.03 && z < head[2] + 0.05) side = Math.max(side, Math.abs(x));
    if (body.part[v] === 1 || body.region[v] === Region.hair) top = Math.max(top, y);
  }
  const at = [side * 0.84, eye[1] - 0.012, head[2] + 0.022];
  const shell = rigid(p, INDEX.get('Head'), Region.steel);
  const glow = rigid(p, INDEX.get('Head'), Region.glow);
  for (const s of [1, -1]) {
    const out = (t) => [s * (at[0] + t), at[1], at[2]];
    const cup = [[-0.012, 0.029], [-0.006, 0.034], [0.004, 0.0355], [0.011, 0.0325], [0.017, 0.026], [0.0205, 0.016], [0.0215, 0.002]];
    if (s < 0) cup.reverse();
    tube(shell, cup.map(([t]) => out(t)), cup.map(([, r]) => r), 18, false);
    tube(glow, s > 0 ? [out(0.0205), out(0.0225)] : [out(0.0225), out(0.0205)], [0.007, 0.007], 10);
  }
  const arc = Array.from({ length: 15 }, (_, i) => {
    const a = (i / 14) * Math.PI;
    return [Math.cos(a) * (at[0] + 0.012), at[1] + Math.sin(a) ** 0.8 * (top - 0.012 - at[1]), at[2] - 0.004];
  });
  tube(shell, arc, arc.map(() => 0.0065), 6);
  shell.into(0, 1);
  glow.into(0, 1, 2);
  return p;
}
