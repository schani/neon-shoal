// What people wear and carry over the scanned clothes: coats and masks fitted to each body, and things that hang on a hand, a head or a back.
import { Region } from './bodies.mjs';
import { BONES, INDEX } from './rig.mjs';
import { dress, grid, join, levels, normalsOf, relax, tidy, trim } from './shell.mjs';

const { around, drape, alter, blur, value, surface } = grid({ H: 0.0125, LO: [-0.66, 0.2, -0.36], N: [106, 142, 62], FAR: 0.07 });

/** Attachment points follow the bones; poser.ts places them. */
const SOCKET = { umbrella: BONES.length, right: BONES.length + 1, left: BONES.length + 2, phone: BONES.length + 3, head: BONES.length + 4, back: BONES.length + 5, bag: BONES.length + 6 };
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const boneOf = (body, v) => BONES[body.bone[v * 4]][0];
const joint = (body, name) => body.bind[INDEX.get(name)];

/** Texture layer, region, openness, cover. */
const piece = (layer) => ({ pos: [], nrm: [], uv: [], bone: [], weight: [], flag: [], layer, lods: [[], [], [], []], count: 0 });
function push(p, [x, y, z], n, [u, v], weights, region, open) {
  p.pos.push(x, y, z);
  p.nrm.push(...n);
  p.uv.push(u, v);
  const four = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = four.reduce((s, [, w]) => s + w, 0);
  for (let k = 0; k < 4; k++) {
    p.bone.push(four[k]?.[0] ?? 0);
    p.weight.push(four[k] ? four[k][1] / sum : 0);
  }
  p.flag.push(p.layer, region, Math.round(open * 255), 0);
  return p.count++;
}
const three = (a, v) => [a[v * 3], a[v * 3 + 1], a[v * 3 + 2]];

/** The same for both coats of a body. */
const sleeves = new WeakMap();
/** A long raincoat: with the hood up, or open at the collar. */
export function coat(body, layer, hooded) {
  const { pos } = body;
  const neck = joint(body, 'Neck');
  const pelvis = joint(body, 'Pelvis');
  const eye = joint(body, 'LEye');
  const hand = ['L_Hand', 'R_Hand'].map((n) => joint(body, n));
  const fore = ['L_Forearm', 'R_Forearm'].map((n) => joint(body, n));
  const hem = hooded ? 0.52 : 0.36;
  const trunk = [];
  const arms = [];
  const sort = (list, hair) => {
    for (let i = 0; i < list.length; i += 3) {
      const t = [list[i], list[i + 1], list[i + 2]];
      const b = boneOf(body, t[0]);
      const y = pos[t[0] * 3 + 1];
      if (/Hand|Finger|Foot|Toe|Calf/.test(b)) continue;
      if (/UpperArm|Forearm/.test(b)) arms.push(...t);
      else if (hooded || !(hair || (body.part[t[0]] === 1 && y > neck[1] + 0.06) || body.region[t[0]] === Region.hard)) trunk.push(...t);
      if (/Clavicle/.test(b)) arms.push(...t);
    }
  };
  sort(body.tris, false);
  // A hood closes over the head; hair is not drawn under it.
  if (!hooded) sort(body.cards, true);

  const folds = (x, z) => {
    const a = Math.atan2(x, z);
    return 0.55 * Math.sin(a * 5 + 0.6) + 0.35 * Math.sin(a * 9 + 2.1) + 0.3 * Math.sin(a * 14 + 4.0);
  };
  const d = around(pos, trunk, (x, y) => 0.022 + (hooded ? 0.016 : 0.008) * step(neck[1] - 0.02, neck[1] + 0.06, y));
  drape(d, neck[1] - 0.27, hooded ? 0.13 : 0.1);
  alter(d, (v, x, y, z) => v + folds(x, z - neck[2]) * 0.03 * step(pelvis[1] + 0.12, hem, y) + 0.004 * Math.sin(y * 38 + Math.sin(x * 21) * 2) * step(neck[1], pelvis[1], y));
  if (hooded) {
    // The hood stands forward of the brow, and away from the crown.
    const still = d.slice();
    alter(d, (v, x, y, z) => (y > neck[1] + 0.04 ? Math.min(v, value(still, x, y, z - 0.034), value(still, x, y - 0.012, z + 0.02)) : v));
    // From the temples it falls to the shoulders.
    drape(d, eye[1] + 0.02, -0.16, neck[1] - 0.06);
  }
  const sleeve = sleeves.get(body) ?? around(pos, arms, (x) => 0.018 + 0.016 * step(0.2, 0.55, Math.abs(x)));
  sleeves.set(body, sleeve);
  const trunkOnly = d.slice();
  alter(d, (v, x, y, z, k) => join(v, sleeve[k], 0.05));
  const soft = d.slice();
  blur(soft, 9);
  blur(d, 2);
  // Cloth bridges the hollow between shoulder and head.
  alter(d, (v, x, y, z, k) => v + (soft[k] - v) * step(neck[1] - 0.08, neck[1] - 0.01, y) * step(neck[1] + 0.14, neck[1] + 0.05, y) * (hooded ? 1 : 0.4));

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
  if (hooded) cut = trim(cut, (x, y, z) => (z > joint(body, 'Head')[2] + 0.03 ? Math.hypot(x / 0.083, (y - eye[1] + 0.03) / 0.125) - 1 : 1));
  else {
    cut = trim(cut, (x, y, z) => neck[1] + 0.075 - 0.3 * (z - neck[2]) - y);
    cut = trim(cut, (x, y, z) => (z > neck[2] ? Math.abs(x) - 0.42 * (y - neck[1] + 0.1) : 1));
  }
  const m = tidy(cut);
  const nrm = normalsOf(m.pos, m.tris);
  const weights = dress(m.pos, m.tris, body, [...trunk, ...arms], 7);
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
    const low = step(pelvis[1] + 0.03, pelvis[1] - 0.17, y) * (Math.abs(x) < 0.45 ? 1 : 0);
    if (low <= 0) return;
    for (const [b, v] of w) w.set(b, v * (1 - low));
    const r = Math.hypot(x, z - pelvis[2]) || 1;
    const [nx, nz] = [x / r, (z - pelvis[2]) / r];
    w.set(INDEX.get(nz > 0 ? 'HemF' : 'HemB'), low * nz * nz);
    w.set(INDEX.get(nx > 0 ? 'HemL' : 'HemR'), low * nx * nx);
  });

  // One chart round the trunk with its seam at the back, one round each sleeve.
  const out = piece(layer);
  const made = new Map();
  const open = (i) => {
    const [x, y, z] = three(m.pos, i);
    const n = three(nrm, i);
    return [0.03, 0.06, 0.12].reduce((s, t) => s + Math.min(1, Math.max(0, value(d, x + n[0] * t, y + n[1] * t, z + n[2] * t)) / t), 0) / 3;
  };
  const chart = (i, arm) => {
    const [x, y, z] = three(m.pos, i);
    if (!arm) return [(Math.atan2(x, z - neck[2]) / (Math.PI * 2) + 0.5) * 0.96, y / 2.2];
    const s = x > 0 ? 0 : 1;
    return [((Math.atan2(z - fore[s][2], y - (fore[s][1] - (Math.abs(x) - Math.abs(fore[s][0])) * 0.95)) / (Math.PI * 2)) + 0.5) * 0.48, Math.abs(x) / 1.7];
  };
  const tris = [];
  for (let i = 0; i < m.tris.length; i += 3) {
    const t = [m.tris[i], m.tris[i + 1], m.tris[i + 2]];
    const arm = t.reduce((s, v) => s + inArm[v], 0) > 1.5;
    const uvs = t.map((v) => chart(v, arm));
    const [span, turn] = arm ? [0.24, 0.48] : [0.48, 0.96];
    const wraps = Math.max(...uvs.map((u) => u[0])) - Math.min(...uvs.map((u) => u[0])) > span;
    t.forEach((v, k) => {
      const shift = wraps && uvs[k][0] < span;
      const key = `${v},${arm},${shift}`;
      if (!made.has(key)) made.set(key, push(out, three(m.pos, v), three(nrm, v), [uvs[k][0] + (shift ? turn : 0), uvs[k][1]], weights[v], Region.coat, open(v)));
      tris.push(made.get(key));
    });
  }
  // Linings where one can look inside.
  const shown = Array.from({ length: out.count }, (_, i) => {
    const [x, y] = three(out.pos, i);
    return y > neck[1] - (hooded ? 0.02 : 0.1) || y < hem + 0.3 || Math.abs(x) > Math.abs(hand[0][0]) - 0.1;
  });
  const lining = new Map();
  out.lods = levels(out.pos, Float32Array.from(out.nrm), tris, [2600, 1050, 360, 130]).map((list) => {
    const both = Array.from(list);
    for (let i = 0; i < list.length; i += 3) {
      if (!shown[list[i]] && !shown[list[i + 1]] && !shown[list[i + 2]]) continue;
      for (const v of [list[i], list[i + 2], list[i + 1]]) {
        if (!lining.has(v)) {
          const w = [0, 1, 2, 3].map((k) => [out.bone[v * 4 + k], out.weight[v * 4 + k]]);
          lining.set(v, push(out, three(out.pos, v), three(out.nrm, v).map((c) => -c), out.uv.slice(v * 2, v * 2 + 2), w, Region.coat, 0.5));
        }
        both.push(lining.get(v));
      }
    }
    return both;
  });
  return out;
}

/** Marks body vertices that a coat hides, so that they can be drawn in under it. */
export function covered(body) {
  const neck = joint(body, 'Neck');
  return Array.from({ length: body.count }, (_, v) => {
    const b = boneOf(body, v);
    const [x, y, z] = three(body.pos, v);
    if (body.part[v] !== 0 || y > neck[1] - 0.11 || y < 0.56 || /Hand|Finger|Foot|Toe|Calf|Neck|Head/.test(b)) return 0;
    if (!/Forearm/.test(b)) return 1;
    const s = x > 0 ? 'L' : 'R';
    const [h, f] = [joint(body, `${s}_Hand`), joint(body, `${s}_Forearm`)];
    const l = Math.hypot(h[0] - f[0], h[1] - f[1], h[2] - f[2]);
    return ([x, y, z].reduce((sum, c, k) => sum + (h[k] - c) * (h[k] - f[k]), 0) / l > 0.06) ? 1 : 0;
  });
}

/** Pleated cloth over nose, mouth and chin, with loops round the ears: the furthest the face reaches in each direction, without its hollows. */
export function mask(body, layer) {
  const eye = joint(body, 'LEye');
  const head = joint(body, 'Head');
  const axis = head[2] + 0.02;
  let front = -1;
  let chin = 9;
  for (let v = 0; v < body.count; v++) if (body.part[v] === 1 && body.region[v] === Region.skin) front = Math.max(front, body.pos[v * 3 + 2]);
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
  const loops = rigid(out, 'Head', Region.gear);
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

/** Two straps over the shoulders, lifted off the jacket. */
export function straps(body, layer) {
  const neck = joint(body, 'Neck');
  const chest = neck[1] - 0.29;
  const tris = [];
  for (let i = 0; i < body.tris.length; i += 3)
    if ([0, 1, 2].every((k) => {
      const v = body.tris[i + k];
      return body.part[v] === 0 && body.pos[v * 3 + 1] > chest - 0.05 && Math.abs(body.pos[v * 3]) < 0.24 && !/Forearm|Hand/.test(boneOf(body, v));
    })) tris.push(body.tris[i], body.tris[i + 1], body.tris[i + 2]);
  let m = tidy({ pos: Array.from(body.pos), tris });
  relax(m, 3);
  const n = normalsOf(m.pos, m.tris);
  m.pos = m.pos.map((v, i) => v + n[i] * 0.008);
  m = tidy(trim(m, (x, y) => Math.min(0.02 - Math.abs(Math.abs(x) - 0.105 - 0.16 * Math.max(0, neck[1] - 0.12 - y)), y - chest)));
  const nrm = normalsOf(m.pos, m.tris);
  const weights = dress(m.pos, m.tris, body, tris, 1);
  const out = piece(layer);
  for (let i = 0; i < m.pos.length / 3; i++) push(out, three(m.pos, i), three(nrm, i), [m.pos[i * 3] + 0.5, m.pos[i * 3 + 1] / 2.2], weights[i], Region.gear, 0.9);
  out.lods = levels(out.pos, nrm, m.tris, [260, 130, 50, 0]).map((l) => Array.from(l));
  return out;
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
const unit = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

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

const RIBS = 8;
const REACH = 0.54;
const TOP = 0.88;
const DEPTH = 0.27;
/** Half the opening angle of the dome. */
const BEND = 1.12;
/** Canopy stretched over bent ribs: flat between them, its hem drawn up from tip to tip. */
function canopyAt(a, t) {
  const between = Math.sin((a * RIBS) / 2) ** 2;
  const s = BEND * t * (1 - 0.045 * between * t * t);
  const r = ((REACH * Math.sin(s)) / Math.sin(BEND)) * (1 - 0.035 * between * Math.min(1, t * 3));
  return [Math.cos(a) * r, TOP - (DEPTH * (1 - Math.cos(s))) / (1 - Math.cos(BEND)), Math.sin(a) * r];
}
export function canopy() {
  const p = piece(0);
  for (const [lods, around_, rings] of [[[0], 6, 8], [[1], 4, 5], [[2], 2, 3], [[3], 1, 2]])
    for (const side of [1, -1]) {
      const r = rigid(p, SOCKET.umbrella, Region.canopy, side > 0 ? 1 : 0.55);
      const n = RIBS * around_;
      const point = (j, i) => {
        const [a, t] = [(i / n) * Math.PI * 2, j / rings];
        const e = 1e-3;
        const nrm = t ? unit(cross(add(canopyAt(a + e, t), canopyAt(a - e, t), -1), add(canopyAt(a, t), canopyAt(a, t - e), -1))) : [0, 1, 0];
        const up = nrm[1] < 0 ? -1 : 1;
        return r.at(canopyAt(a, t), nrm.map((v) => v * up * side), [((i / n) * RIBS) / 8.01, t * 0.99]);
      };
      const ring = Array.from({ length: rings + 1 }, (_, j) => Array.from({ length: n + 1 }, (_, i) => point(j, i)));
      for (let j = 0; j < rings; j++)
        for (let i = 0; i < n; i++) {
          const f = j ? [ring[j][i], ring[j][i + 1], ring[j + 1][i + 1], ring[j + 1][i]] : [ring[0][i], ring[1][i + 1], ring[1][i]];
          r.face(...(side > 0 ? f : f.reverse()));
        }
      r.into(...lods);
    }
  return p;
}
export function umbrella() {
  const p = piece(0);
  const steel = rigid(p, SOCKET.umbrella, Region.steel);
  tube(steel, [[0, -0.02, 0], [0, TOP + 0.055, 0]], [0.0045, 0.003], 6);
  steel.into(0, 1);
  const far = rigid(p, SOCKET.umbrella, Region.steel);
  tube(far, [[0, -0.12, 0], [0, TOP, 0]], [0.007, 0.006], 3, false);
  far.into(2, 3);
  const ribs = rigid(p, SOCKET.umbrella, Region.steel, 0.7);
  for (let i = 0; i < RIBS; i++) {
    const a = (i / RIBS) * Math.PI * 2;
    const under = (t) => add(canopyAt(a, t), [0, -0.005, 0]);
    tube(ribs, [0.03, 0.25, 0.5, 0.75, 1.012].map(under), [0.0022, 0.0022, 0.0021, 0.002, 0.0026], 3, false);
    tube(ribs, [[Math.cos(a) * 0.012, TOP - 0.3, Math.sin(a) * 0.012], under(0.5)], [0.0018, 0.0018], 3, false);
  }
  ribs.into(0, 1);
  // Water gathers along the hem and hangs from the tips.
  const beads = rigid(p, SOCKET.umbrella, Region.drop);
  for (let i = 0; i < RIBS * 5; i++) {
    const a = ((i + (i % 5 ? 0.3 * Math.sin(i * 7.3) : 0)) / (RIBS * 5)) * Math.PI * 2;
    const size = i % 5 ? 0.0022 + 0.0014 * Math.abs(Math.sin(i * 3.7)) : 0.0042;
    const top = add(canopyAt(a, 1), [0, 0.001, 0]);
    tube(beads, [top, add(top, [0, -size * 1.6, 0]), add(top, [0, -size * 2.6, 0])], [0.0004, size, 0.0003], 4, false);
  }
  beads.into(0, 1);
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

export function pack() {
  const p = piece(0);
  const bag = rigid(p, SOCKET.back, Region.gear);
  block(bag, [0, -0.02, -0.215], [0.3, 0.44, 0.15], 0.045, 3);
  block(bag, [0, -0.1, -0.3], [0.22, 0.2, 0.05], 0.02, 3);
  bag.into(0, 1);
  const far = rigid(p, SOCKET.back, Region.gear);
  block(far, [0, -0.02, -0.225], [0.29, 0.43, 0.17], 0.03, 1);
  far.into(2, 3);
  const line = rigid(p, SOCKET.back, Region.glow);
  tube(line, [[-0.1, 0.085, -0.291], [0.1, 0.085, -0.291]], [0.0028, 0.0028], 4);
  line.into(0, 1, 2);
  return p;
}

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
