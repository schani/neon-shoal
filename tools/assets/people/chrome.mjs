// Limbs that engineers made: parts of real robots, laid along the bones of a body at rest, hollowed out and simplified.
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { Region } from './bodies.mjs';
import { Bvh, occlusion } from './bvh.mjs';
import { BONES, INDEX } from './rig.mjs';
import { robot } from './robots.mjs';
import { cross, unit } from './shell.mjs';

const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);

/** Lays what runs from `a0` to `b0`, with `up0` across, along `a` to `b`; `wide`: how much thicker it gets. */
function along([a0, b0, up0], [a, b, up], wide) {
  const axes = (p, q, u) => {
    const x = unit(add(q, p, -1));
    const y = unit(add(u, x, -dot(u, x)));
    return [x, y, cross(x, y)];
  };
  const [from, to] = [axes(a0, b0, up0), axes(a, b, up)];
  const long = Math.hypot(...add(b, a, -1)) / Math.hypot(...add(b0, a0, -1));
  return (p) => {
    const d = add(p, a0, -1);
    return add(add(add(a, to[0], dot(d, from[0]) * long), to[1], dot(d, from[1]) * wide), to[2], dot(d, from[2]) * wide);
  };
}
const soup = (tris, place) => {
  const out = new Float64Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) out.set(place([tris[i], tris[i + 1], tris[i + 2]]), i);
  return out;
};

/** Something turned on a lathe about a line: [how far along, radius] by turns. */
function turned(a, b, profile, sides = 24) {
  const x = unit(add(b, a, -1));
  const y = unit(cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const z = cross(x, y);
  const ring = ([t, r]) => Array.from({ length: sides }, (_, i) => {
    const w = (i / sides) * Math.PI * 2;
    return add(add(add(a, x, t), y, Math.cos(w) * r), z, Math.sin(w) * r);
  });
  const out = [];
  for (let k = 1; k < profile.length; k++) {
    const [p, q] = [ring(profile[k - 1]), ring(profile[k])];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      out.push(...p[i], ...q[j], ...q[i], ...p[i], ...p[j], ...q[j]);
    }
  }
  return Float64Array.from(out);
}
/** Heads of screws around a line. */
function screws(a, b, t, radius, count, size, phase = 0) {
  const x = unit(add(b, a, -1));
  const y = unit(cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const z = cross(x, y);
  return Float64Array.from(Array.from({ length: count }, (_, i) => {
    const w = phase + (i / count) * Math.PI * 2;
    const out = add(y.map((v) => v * Math.cos(w)), z, Math.sin(w));
    const o = add(add(a, x, t), out, radius);
    return [...turned(o, add(o, out), [[-0.001, size], [0.0014, size], [0.002, size * 0.8], [0.002, size * 0.45], [0.0008, size * 0.4], [0.0008, 0]], 6)];
  }).flat());
}

/** How far below the elbow and the knee a limb ends, and how thick its cloth is gathered there; material.ts has the same. */
export const CUT = { arm: 0.062, leg: 0.1 };

/** Cuts away what lies above a plane through `o`. */
function below(tris, o, down) {
  const out = [];
  for (let i = 0; i < tris.length; i += 9) {
    const t = [0, 3, 6].map((k) => [tris[i + k], tris[i + k + 1], tris[i + k + 2]]);
    const d = t.map((p) => dot(add(p, o, -1), down));
    const kept = t.flatMap((p, k) => {
      const [q, e, f] = [t[(k + 1) % 3], d[k], d[(k + 1) % 3]];
      return [...(e >= 0 ? [p] : []), ...(e >= 0 !== f >= 0 ? [mix(p, q, e / (e - f))] : [])];
    });
    for (let k = 2; k < kept.length; k++) out.push(...kept[0], ...kept[k - 1], ...kept[k]);
  }
  return Float64Array.from(out);
}
/** Sorts the smooth faces of a machine, whole ones, by `region(middle, normal, area)`. */
function sorted(tris, region) {
  const n = tris.length / 9;
  const at = (i) => [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]];
  const normal = Array.from({ length: n }, (_, t) => cross(add(at(t * 3 + 1), at(t * 3), -1), add(at(t * 3 + 2), at(t * 3), -1)));
  const area = normal.map((v) => Math.hypot(...v));
  const up = Array.from({ length: n }, (_, t) => t);
  const find = (v) => {
    while (up[v] !== v) v = up[v] = up[up[v]];
    return v;
  };
  const key = (i) => at(i).map((v) => Math.round(v * 2e4)).join();
  const edges = new Map();
  for (let t = 0; t < n; t++) {
    const k = [0, 1, 2].map((c) => key(t * 3 + c));
    for (let c = 0; c < 3; c++) {
      const e = [k[c], k[(c + 1) % 3]].sort().join('|');
      const o = edges.get(e);
      if (o === undefined) edges.set(e, t);
      else if (dot(normal[t], normal[o]) > 0.8 * area[t] * area[o]) up[find(t)] = find(o);
    }
  }
  const faces = new Map();
  for (let t = 0; t < n; t++) {
    const f = faces.get(find(t)) ?? faces.set(find(t), { mid: [0, 0, 0], way: [0, 0, 0], area: 0 }).get(find(t));
    for (let c = 0; c < 3; c++) f.mid = add(f.mid, at(t * 3 + c), area[t] / 3);
    f.way = add(f.way, normal[t]);
    f.area += area[t];
  }
  const lists = new Map();
  for (let t = 0; t < n; t++) {
    const f = faces.get(find(t));
    f.region ??= region(f.mid.map((v) => v / (f.area || 1)), unit(f.way), f.area / 2);
    if (!lists.has(f.region)) lists.set(f.region, []);
    lists.get(f.region).push(...tris.subarray(t * 9, t * 9 + 9));
  }
  return [...lists].map(([r, list]) => ({ region: r, tris: Float64Array.from(list) }));
}

/** Every part of a forearm and hand of the right side: { tris, bone, region }. `tips`: how far the last bone of each finger reaches. */
export function arm(raw, bind, tips) {
  const at = (n) => bind[INDEX.get(n)].slice(0, 3);
  const [elbow, wrist] = [at('R_Forearm'), at('R_Hand')];
  const down = unit(add(wrist, elbow, -1));
  const [index, middle, pinky] = [at('R_Finger1'), at('R_Finger2'), at('R_Finger4')];
  const fingers = unit(add(middle, wrist, -1));
  const aside = unit(add(index, pinky, -1));
  const palm = unit(cross(aside, fingers));
  const parts = [];
  const put = (bone, region, tris) => parts.push({ bone: INDEX.get(bone), region, tris });

  const apollo = robot(join(raw, 'menagerie/apptronik_apollo/apptronik_apollo.xml'));
  const roll = apollo.get('r_wrist_roll_link');
  // Its cover on the outside of the arm, as on the robot.
  const fit = along([[-0.022, -0.25, 1.05], [-0.018, -0.262, 0.862], [0, -1, 0]], [add(elbow, down, CUT.arm + 0.008), add(wrist, down, -0.012), palm.map((v) => -v)], 0.7);
  const outer = (p) => dot(add(p, elbow, -1), palm);
  for (const { region, tris } of sorted(soup(roll.parts[0].tris, fit), (p, _, area) => (area > 0.0004 && outer(p) < -0.012 ? Region.shell : area > 0.0012 ? Region.alloy : Region.steel))) put('R_Forearm', region, tris);
  // The cup that holds the stump, with its screws, and a boot over the wrist.
  put('R_Forearm', Region.shell, turned(add(elbow, down, CUT.arm - 0.03), wrist, [[0.004, 0.0445], [0, 0.0465], [0.0015, 0.049], [0.004, 0.0498], [0.016, 0.0498], [0.0175, 0.0488], [0.0195, 0.0488], [0.021, 0.0498], [0.034, 0.0485], [0.046, 0.044], [0.0475, 0.041], [0.0475, 0.02]], 28));
  put('R_Forearm', Region.steel, screws(add(elbow, down, CUT.arm - 0.03), wrist, 0.0275, 0.0486, 8, 0.0034));
  put('R_Forearm', Region.rubber, turned(add(wrist, down, -0.035), wrist, [[0, 0.012], [0, 0.02], [0.005, 0.0225], [0.009, 0.019], [0.013, 0.0225], [0.017, 0.019], [0.021, 0.0225], [0.025, 0.019], [0.029, 0.0225], [0.034, 0.02], [0.034, 0.01]], 18));

  const hand = robot(join(raw, 'menagerie/sharpa_wave/right_hand.xml'));
  const kinds = { C_MC: Region.shell, pinky_MC: Region.shell, MCP: Region.steel, CMC: Region.steel, elastomer: Region.rubber };
  const of = (mesh) => Object.entries(kinds).find(([k]) => mesh.includes(k))?.[1] ?? Region.shell;
  const link = (name, bone, fit_) => {
    const { parts: list } = hand.get(`right_${name}`);
    for (const { mesh, tris } of list) put(bone, of(mesh), soup(tris, fit_));
  };
  const width = Math.hypot(...add(index, pinky, -1)) / 0.0615;
  const body = along([[0, 0.004, 0], [0, 0.01, 0.099], [1, 0, 0]], [wrist, middle, palm], width);
  for (const n of ['hand_C_MC', 'pinky_MC', 'thumb_CMC_VL']) link(n, 'R_Hand', body);
  for (const [name, digit] of [['index', 1], ['middle', 2], ['ring', 3], ['pinky', 4]]) {
    const [a, b] = [at(`R_Finger${digit}`), at(`R_Finger${digit}1`)];
    const [k, j, l] = ['PP', 'MP', 'DP'].map((n) => hand.get(`right_${name}_${n}`).at);
    link(`${name}_MCP_VL`, 'R_Hand', body);
    link(`${name}_PP`, `R_Finger${digit}`, along([k, j, [1, 0, 0]], [a, b, palm], 0.92 * width));
    // The last two are bent a little for good: there is one bone for both.
    const way = unit(add(b, a, -1));
    const far = tips[digit];
    const [mid, end] = [add(b, unit(add(way, palm, 0.12)), far * 0.5), add(add(b, unit(add(way, palm, 0.12)), far * 0.5), unit(add(way, palm, 0.45)), far * 0.5)];
    link(`${name}_MP`, `R_Finger${digit}1`, along([j, l, [1, 0, 0]], [b, mid, palm], 0.92 * width));
    link(`${name}_DP`, `R_Finger${digit}1`, along([l, add(l, [0, 0, 0.0295]), [1, 0, 0]], [mid, end, palm], 0.92 * width));
  }
  const [a, b] = [at('R_Finger0'), at('R_Finger01')];
  const [c, m, d] = ['MC', 'PP', 'DP'].map((n) => hand.get(`right_thumb_${n}`).at);
  const pad = unit(add(palm.map((v) => v * 0.6), aside, -0.8));
  const way = unit(add(b, a, -1));
  link('thumb_MC', 'R_Hand', along([c, m, [1, 0, 0]], [body(c), a, pad], 0.85 * width));
  link('thumb_MCP_VL', 'R_Hand', along([m, d, [1, 0, 0]], [a, b, pad], 0.85 * width));
  link('thumb_PP', 'R_Finger0', along([m, d, [1, 0, 0]], [a, b, pad], 0.85 * width));
  link('thumb_DP', 'R_Finger01', along([d, add(d, unit(add(d, m, -1)), 0.03), [1, 0, 0]], [b, add(b, unit(add(way, pad, 0.15)), tips[0]), pad], 0.85 * width));
  return parts;
}
/** Every part of a shin and foot of the right side; the sole gives way at the ball. */
export function leg(raw, bind) {
  const at = (n) => bind[INDEX.get(n)].slice(0, 3);
  const [knee, ankle, ball] = [at('R_Calf'), at('R_Foot'), at('R_Toe0')];
  const down = unit(add(ankle, knee, -1));
  const ahead = [0, 0, 1];
  const parts = [];
  const put = (bone, region, tris, weigh) => parts.push({ bone: INDEX.get(bone), region, tris, weigh });
  const apollo = robot(join(raw, 'menagerie/apptronik_apollo/apptronik_apollo.xml'));
  // The joint of the robot lies lower than that of a foot in a shoe.
  const low = [ankle[0], 0.082, ankle[2]];
  const shin = along([[-0.05, -0.11, 0.488], [-0.02, -0.11, 0.063], [1, 0, 0]], [knee, low, ahead], 0.86);
  const from = add(knee, down, CUT.leg - 0.012);
  const plate = (p, n, area) => (area > 0.0012 ? Region.shell : area > 0.0005 ? Region.alloy : Region.steel);
  for (const { region, tris } of sorted(below(soup(apollo.get('r_knee_fe_link').parts[0].tris, shin), from, down), plate)) put('R_Calf', region, tris);
  put('R_Calf', Region.shell, turned(add(knee, down, CUT.leg - 0.045), ankle, [[0.004, 0.06], [0, 0.062], [0.002, 0.0655], [0.005, 0.0665], [0.024, 0.0665], [0.026, 0.065], [0.0285, 0.065], [0.0305, 0.0665], [0.044, 0.0655], [0.05, 0.062], [0.05, 0.02]], 32));
  put('R_Calf', Region.steel, screws(add(knee, down, CUT.leg - 0.045), ankle, 0.0375, 0.0655, 10, 0.004));
  const sole = along([[-0.02, -0.11, 0.063], [-0.02, -0.11, 0], [1, 0, 0]], [low, [low[0], 0, low[2]], ahead], 1);
  const long = (p) => [low[0] + (p[0] - low[0]) * 1.1, p[1], low[2] + (p[2] - low[2]) * 1.06];
  const place = (p) => long(sole(p));
  put('R_Calf', Region.steel, soup(apollo.get('r_ankle_ie_link').parts[0].tris, place));
  const toe = INDEX.get('R_Toe0');
  const bend = (p) => {
    const t = Math.max(0, Math.min(1, (p[2] - ball[2] + 0.012) / 0.024));
    return [[INDEX.get('R_Foot'), 1 - t], [toe, t]];
  };
  for (const { region, tris } of sorted(soup(apollo.get('r_foot_link').parts[0].tris, place), (p, n, area) => (p[1] < 0.02 ? Region.rubber : area > 0.0006 ? Region.shell : Region.steel))) put('R_Foot', region, tris, bend);
  return parts;
}

const WAYS = Array.from({ length: 48 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 48;
  const r = Math.sqrt(1 - y * y);
  return [Math.cos(i * 2.399963) * r, y, Math.sin(i * 2.399963) * r];
});
/** Corners of a soup that lie together become one. */
function weld(parts) {
  const pos = [];
  const tris = [];
  const from = [];
  parts.forEach(({ tris: list }, part) => {
    const ids = new Map();
    const corner = (i) => {
      const key = [0, 1, 2].map((k) => Math.round(list[i + k] * 1e5)).join();
      if (!ids.has(key)) {
        ids.set(key, pos.length / 3);
        pos.push(list[i], list[i + 1], list[i + 2]);
        from.push(part);
      }
      return ids.get(key);
    };
    for (let i = 0; i < list.length; i += 9) {
      const t = [corner(i), corner(i + 3), corner(i + 6)];
      if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) tris.push(...t);
    }
  });
  return { pos: Float32Array.from(pos), tris: Uint32Array.from(tris), from };
}
/** Only what can be seen from outside, `reach` metres away. */
function seen({ pos, tris }, reach = 0.25) {
  const bvh = new Bvh(pos, tris);
  const at = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const out = [];
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [at(tris[i]), at(tris[i + 1]), at(tris[i + 2])];
    const n = cross(add(b, a, -1), add(c, a, -1));
    const l = Math.hypot(...n);
    if (l < 1e-12) continue;
    const mid = add(a.map((v, k) => (v + b[k] + c[k]) / 3), n, 2e-4 / l);
    if (WAYS.some((d) => dot(d, n) > 0.15 * l && !bvh.cast(mid, d, reach, true).length)) out.push(tris[i], tris[i + 1], tris[i + 2]);
  }
  return Uint32Array.from(out);
}
/** Normals that turn a corner where faces meet at more than 38 degrees, and a chart in metres seen along the nearest axis. */
function facets(pos, tris, base) {
  const at = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
  const faces = [];
  const round = new Map();
  for (let i = 0; i < tris.length; i += 3) {
    const p = [at(tris[i]), at(tris[i + 1]), at(tris[i + 2])];
    const n = cross(add(p[1], p[0], -1), add(p[2], p[0], -1));
    const face = { n, u: unit(n), big: Math.hypot(...n) };
    faces.push(face);
    for (let k = 0; k < 3; k++) (round.get(tris[i + k]) ?? round.set(tris[i + k], []).get(tris[i + k])).push(face);
  }
  const ids = new Map();
  const corners = [];
  const out = tris.map((v, i) => {
    const face = faces[Math.floor(i / 3)];
    const n = unit(round.get(v).reduce((sum, f) => (dot(f.u, face.u) > 0.79 ? add(sum, f.n) : sum), [0, 0, 0]));
    const axis = face.u.map(Math.abs).reduce((best, x, k, all) => (x > all[best] ? k : best), 0);
    const key = [v, axis, ...n.map((x) => Math.round(x * 12))].join();
    if (!ids.has(key)) {
      const [p, q] = [0, 1, 2].filter((k) => k !== axis).map((k) => at(v)[k] - base[k]);
      ids.set(key, corners.push({ v, n, uv: [(p + 0.62) / 1.25, (q + 0.7) / 2.2] }) - 1);
    }
    return ids.get(key);
  });
  return { corners, tris: out };
}
/** One thing in several levels of `counts` triangles, for each of `sides`: 1 as it is, -1 mirrored. */
export function machine(parts, layer, counts, sides = [1, -1]) {
  const whole = weld(parts);
  const fine = MeshoptSimplifier.simplify(whole.tris, whole.pos, 3, 0, 2e-4, ['ErrorAbsolute'])[0];
  const shown = seen({ pos: whole.pos, tris: fine });
  const bvh = new Bvh(whole.pos, shown);
  const made = sides.map(() => ({ pos: [], nrm: [], uv: [], bone: [], weight: [], flag: [], layer, lods: [], count: 0 }));
  const middle = [0, 1, 2].map((k) => shown.reduce((sum, v) => sum + whole.pos[v * 3 + k], 0) / shown.length);
  counts.forEach((n, level) => {
    const list = shown.length / 3 <= n ? shown : MeshoptSimplifier.simplify(shown, whole.pos, 3, n * 3, 1, level ? ['Prune'] : [])[0];
    const { corners, tris } = facets(whole.pos, list, middle);
    const [pos, nrm] = [corners.flatMap(({ v }) => [whole.pos[v * 3], whole.pos[v * 3 + 1], whole.pos[v * 3 + 2]]), corners.flatMap((c) => c.n)];
    const open = occlusion(bvh, pos, nrm);
    sides.forEach((s, i) => {
      const p = made[i];
      const first = p.count;
      corners.forEach(({ v, n: [x, y, z], uv }, c) => {
        const { bone, region, weigh } = parts[whole.from[v]];
        const at = pos.slice(c * 3, c * 3 + 3);
        const four = [...(weigh?.(at) ?? [[bone, 1]])].sort((a, b) => b[1] - a[1]);
        p.pos.push(at[0] * s, at[1], at[2]);
        p.nrm.push(x * s, y, z);
        p.uv.push(...uv);
        for (let k = 0; k < 4; k++) {
          const b = four[k]?.[0] ?? 0;
          p.bone.push(s < 0 && four[k] ? INDEX.get(BONES[b][0].replace(/^R_/, 'L_')) : b);
          p.weight.push(four[k]?.[1] ?? 0);
        }
        p.flag.push(layer, region, Math.round((0.15 + 0.85 * open[c]) * 255), 0);
        p.count++;
      });
      const l = Array.from(tris, (v) => v + first);
      if (s < 0) for (let k = 0; k < l.length; k += 3) [l[k + 1], l[k + 2]] = [l[k + 2], l[k + 1]];
      p.lods.push(l);
    });
  });
  return made;
}

/** How far the thumb and the fingers of a body reach beyond their last bone. */
export function reach({ bind, mesh }) {
  return [0, 1, 2, 3, 4].map((digit) => {
    const bone = INDEX.get(`R_Finger${digit}1`);
    let far = 0;
    for (let v = 0; v < mesh.count; v++) if (mesh.bone[v * 4] === bone) far = Math.max(far, Math.hypot(...[0, 1, 2].map((k) => mesh.pos[v * 3 + k] - bind[bone][k])));
    return far;
  });
}
