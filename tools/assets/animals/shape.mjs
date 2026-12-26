// From somebody's model to a body of ours: turned, scaled, welded, thinned out, hung on our bones, with the lie and the length of its hair.
import { BONE, BONES } from './models.mjs';

const len = Math.hypot;
export const sub = (a, b) => a.map((v, k) => v - b[k]);
export const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = len(...a) || 1; return a.map((v) => v / l); };
export const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Meshes put together, looking along +z on y = 0, their backs `withers` high. */
export function settle(meshes, { flip, yaw, head }, withers) {
  const [pos, nrm, uv, tris] = [[], [], [], []];
  for (const m of meshes) {
    const first = pos.length / 3;
    for (const [to, from] of [[pos, m.pos], [nrm, m.nrm], [uv, m.uv]]) for (const v of from) to.push(v);
    for (const t of m.tris) tris.push(t + first);
  }
  const each = (f) => { for (const a of [pos, nrm]) for (let i = 0; i < a.length; i += 3) f(a, i); };
  if (flip) each((a, i) => ((a[i + 1] *= -1), (a[i + 2] *= -1)));
  const n = pos.length / 3;
  let turn = (yaw * Math.PI) / 180;
  if (yaw === 'long') {
    // Along its longest side, `head` telling the sign of x where the head was.
    const mid = [0, 2].map((k) => { let s = 0; for (let i = 0; i < n; i++) s += pos[i * 3 + k]; return s / n; });
    let [xx, xz, zz] = [0, 0, 0];
    for (let i = 0; i < n; i++) { const [x, z] = [pos[i * 3] - mid[0], pos[i * 3 + 2] - mid[1]]; xx += x * x; xz += x * z; zz += z * z; }
    const a = 0.5 * Math.atan2(2 * xz, xx - zz);
    const s = Math.sign(Math.cos(a)) === head ? 1 : -1;
    turn = -Math.atan2(Math.cos(a) * s, Math.sin(a) * s);
  }
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  each((a, i) => { const [x, z] = [a[i], a[i + 2]]; a[i] = x * c + z * s; a[i + 2] = z * c - x * s; });
  const box = [0, 1, 2].map((k) => { let [l, h] = [Infinity, -Infinity]; for (let i = k; i < pos.length; i += 3) { l = Math.min(l, pos[i]); h = Math.max(h, pos[i]); } return [l, h]; });
  const scale = withers / ((box[1][1] - box[1][0]) * 0.7);
  for (let i = 0; i < pos.length; i += 3) { pos[i] = (pos[i] - (box[0][0] + box[0][1]) / 2) * scale; pos[i + 1] = (pos[i + 1] - box[1][0]) * scale; pos[i + 2] = (pos[i + 2] - (box[2][0] + box[2][1]) / 2) * scale; }
  return { pos, nrm, uv, tris };
}

/** Which place each vertex is at: those that a seam of the picture splits are at one. Returns the place of each, one vertex per place, and the places around each with their distance. */
export function weld(pos, tris) {
  const ids = new Map();
  const first = [];
  const at = Uint32Array.from({ length: pos.length / 3 }, (_, v) => {
    const key = [0, 1, 2].map((k) => Math.round(pos[v * 3 + k] * 5e4)).join();
    if (!ids.has(key)) ids.set(key, first.push(v) - 1);
    return ids.get(key);
  });
  const near = Array.from({ length: first.length }, () => new Map());
  for (let i = 0; i < tris.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [at[tris[i + k]], at[tris[i + ((k + 1) % 3)]]];
      if (a === b) continue;
      const l = len(...[0, 1, 2].map((c) => pos[tris[i + k] * 3 + c] - pos[tris[i + ((k + 1) % 3)] * 3 + c]));
      near[a].set(b, l);
      near[b].set(a, l);
    }
  return { at, first, near };
}

/** One normal per place, from the faces around it. */
export function smooth(pos, tris, at, count) {
  const n = new Float64Array(count * 3);
  for (let i = 0; i < tris.length; i += 3) {
    const p = [0, 1, 2].map((k) => [pos[tris[i + k] * 3], pos[tris[i + k] * 3 + 1], pos[tris[i + k] * 3 + 2]]);
    const [u, v] = [sub(p[1], p[0]), sub(p[2], p[0])];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) n[at[tris[i + k]] * 3 + c] += f[c];
  }
  const out = new Float32Array(pos.length);
  for (let v = 0; v < at.length; v++) out.set(unit([...n.subarray(at[v] * 3, at[v] * 3 + 3)]), v * 3);
  return out;
}

/** The line each bone runs along, by its number. */
export function lines({ spine, fore, hind, tail, ears }) {
  const out = [];
  const run = (names, points) => names.forEach((n, i) => (out[BONE[n]] = [points[i], points[i + 1]]));
  run(['pelvis'], [tail[0], spine[1]]);
  run(['loin', 'chest', 'neck', 'head'], spine.slice(1));
  ['L', 'R'].forEach((s, i) => {
    run([`arm${s}`, `forearm${s}`, `hand${s}`, `fingers${s}`], fore[i]);
    run([`thigh${s}`, `shin${s}`, `foot${s}`, `toes${s}`], hind[i]);
    run([`ear${s}`], ears[i]);
  });
  run(['tail1', 'tail2', 'tail3', 'tail4'], tail);
  return out;
}

/** Where a bone starts and turns. */
export const jointsOf = (model) => {
  const at = lines(model).map(([a]) => a);
  at[BONE.pelvis] = model.spine[0];
  return at;
};

/** Metres from a line; `deep`: a trunk is deeper below its line than it is wide. */
const apart = (p, [a, b], deep = 1) => {
  const u = sub(b, a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), u) / (dot(u, u) || 1)));
  const d = sub(p, add(a, u, t));
  return len(d[0], d[1] < 0 ? d[1] * deep : d[1], d[2]);
};
const median = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const LEG = /^(arm|forearm|hand|fingers|thigh|shin|foot|toes)/;

/** Four bones and their shares for each place: the nearest for its girth, then evened out over the skin, the further the thicker the limb. A skull stays whole. */
export function skin(model, at, near, bvh) {
  const runs = lines(model);
  const midline = (z) => {
    const s = [...model.spine].sort((a, b) => a[2] - b[2]);
    const k = s.findIndex((p) => p[2] > z);
    if (k <= 0) return k < 0 ? s.at(-1)[0] : s[0][0];
    const t = (z - s[k - 1][2]) / (s[k][2] - s[k - 1][2] || 1);
    return s[k - 1][0] + (s[k][0] - s[k - 1][0]) * t;
  };
  const [sx, sy, sz, skull] = model.skull;
  const outside = (name, p) => (p[0] - midline(p[2])) * (name.endsWith('L') ? 1 : -1);
  const girth = BONES.map(([name], b) => {
    const [from, to] = runs[b];
    const ahead = unit(sub(to, from));
    const paired = /[LR]$/.test(name);
    const aside = paired ? [name.endsWith('L') ? 1 : -1, 0, 0] : [1, 0, 0];
    const up = unit(cross(ahead, aside));
    const seen = [];
    for (const t of [0.25, 0.5, 0.75])
      for (let a = 0; a < 12; a++) {
        const [c, s] = [Math.cos((a * Math.PI) / 6), Math.sin((a * Math.PI) / 6)];
        if (paired && c < -0.1) continue;
        const d = unit(add(aside.map((v) => v * c), up, s));
        const hit = bvh.cast(add(from, sub(to, from), t), d, 0.5).map(([l]) => l);
        if (hit.length) seen.push(Math.min(...hit));
      }
    return median(seen);
  });
  girth[BONE.neck] = Math.max(girth[BONE.neck], 0.8 * skull);
  for (const t of ['tail2', 'tail3', 'tail4']) girth[BONE[t]] = girth[BONE.tail2];
  const owner = at.map((p) => {
    for (const s of ['L', 'R']) {
      const [root, tip] = runs[BONE[`ear${s}`]];
      const u = sub(tip, root);
      if (dot(sub(p, root), u) > 0 && apart(p, [root, tip]) < len(...u)) return BONE[`ear${s}`];
    }
    let [best, least] = [0, Infinity];
    BONES.forEach(([name], b) => {
      if (name.startsWith('ear') || (LEG.test(name) && outside(name, p) < 0)) return;
      const d = Math.min(apart(p, runs[b], b <= BONE.chest ? 0.7 : 1) / girth[b], b === BONE.head ? len(p[0] - sx, p[1] - sy, p[2] - sz) / skull : Infinity);
      if (d < least) [best, least] = [b, d];
    });
    return best;
  });
  const n = at.length;
  const w0 = at.map((_, v) => { const a = new Float32Array(BONES.length); a[owner[v]] = 1; return a; });
  const w = w0.map((a) => a.slice());
  const pull = near.map((m, v) => {
    const reach = girth[owner[v]] * (owner[v] === BONE.head ? 0.25 : 0.42);
    const mean = [...m.values()].reduce((s, l) => s + l, 0) / m.size;
    return [...m].map(([o, l]) => [o, (4 * reach * reach * mean) / (l * mean * mean * m.size)]);
  });
  for (let pass = 0; pass < 120; pass++)
    for (let i = 0; i < n; i++) {
      const v = pass & 1 ? n - 1 - i : i;
      const own = w[v];
      let sum = 1;
      const next = Float32Array.from(w0[v]);
      for (const [o, k] of pull[v]) {
        sum += k;
        const from = w[o];
        for (let b = 0; b < next.length; b++) next[b] += from[b] * k;
      }
      for (let b = 0; b < next.length; b++) own[b] = next[b] / sum;
    }
  const [bone, weight] = [new Uint8Array(n * 4), new Float32Array(n * 4)];
  w.forEach((a, v) => {
    const top = [...a.keys()].sort((x, y) => a[y] - a[x]).slice(0, 4);
    const sum = top.reduce((s, b) => s + a[b], 0);
    top.forEach((b, k) => ((bone[v * 4 + k] = b), (weight[v * 4 + k] = a[b] / sum)));
  });
  return { bone, weight, girth, owner };
}

/** Four triangles for each, bulging the way the normals say. */
export function finer({ pos, nrm, uv, tris }) {
  const { at, first } = weld(pos, tris);
  const soft = smooth(pos, tris, at, first.length);
  const [p, n, t] = [[...pos], [...nrm], [...uv]];
  const made = new Map();
  const of = (a, v, w) => [...a.slice(v * w, v * w + w)];
  const middle = (a, b) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    if (!made.has(key)) {
      const [pa, pb, na, nb] = [of(pos, a, 3), of(pos, b, 3), of(soft, a, 3), of(soft, b, 3)];
      const mid = pa.map((v, k) => (v + pb[k]) / 2);
      const [ga, gb] = [dot(sub(pa, mid), na), dot(sub(pb, mid), nb)];
      made.set(key, p.length / 3);
      p.push(...mid.map((v, k) => v + ((na[k] * ga + nb[k] * gb) / 2) * 0.75));
      n.push(...unit(add(of(nrm, a, 3), of(nrm, b, 3))));
      t.push((uv[a * 2] + uv[b * 2]) / 2, (uv[a * 2 + 1] + uv[b * 2 + 1]) / 2);
    }
    return made.get(key);
  };
  const list = [];
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
    const [d, e, f] = [middle(a, b), middle(b, c), middle(c, a)];
    list.push(a, d, f, d, b, e, f, e, c, d, e, f);
  }
  return { pos: p, nrm: n, uv: t, tris: list };
}
