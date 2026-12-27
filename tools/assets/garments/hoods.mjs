// node hoods.mjs <raw people> <cache> <garments> <out> [name,…]   Jackets whose hood lies on the back, with the hood on the head: the old one is cut off at the neck and a new one draped from there.
// Read from <garments>/<name>/<name>.glb, written as <out>/<name>_up/<name>_up.glb in the same place. Materials: the jacket's own, hood (cut from its pictures), cord, steel.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { glb, materials } from '../people/glb.mjs';
import { BONES } from '../people/rig.mjs';
import { smooth } from '../people/pix.mjs';
import { GAP } from './body.mjs';
import { Cloth, finer, Skin } from './cloth.mjs';
import { figure } from './drape.mjs';
import { hoodCloth, place } from './hoodcloth.mjs';
import { add, cross, dot, far, Ground, Kit, mix, range, unit, write } from './parts.mjs';
import { along, curve, mesh } from './pattern.mjs';

/** The middle of the neck. */
const AXIS = -0.05;
/**
 * `seam`: where a hood begins, by the angle about the neck in degrees from ahead: metres from its middle, height, and how steep outward, in degrees, what lies above still belongs to it.
 * `from`: the angle its edge begins at; `loose`: boxes whose small parts go with it; `half`: half as thick as it is; `eyelet`: metres up its edge.
 */
const JACKETS = {
  leatherhood_f: {
    from: 9, half: 0.0017, tie: 0.17, eyelet: 0.05, cloth: { weight: 0.9, bend: 9e-5 }, cord: [0.012, 0.012, 0.013],
    loose: [[[-0.13, 1.36, -0.06], [-0.09, 1.48, 0.04]], [[0.09, 1.36, -0.06], [0.13, 1.48, 0.04]]],
    seam: [[0, 0.135, 1.313, -53], [8, 0.108, 1.353, -53], [15, 0.09, 1.382, -52], [22, 0.0776, 1.402, -50], [30, 0.069, 1.418, -48], [45, 0.0633, 1.433, -40], [60, 0.065, 1.443, -25], [75, 0.0724, 1.447, 10], [90, 0.082, 1.458, 5], [105, 0.0986, 1.466, 5], [120, 0.113, 1.464, -2], [135, 0.113, 1.4586, -43], [150, 0.1, 1.457, -58], [165, 0.088, 1.462, -65], [180, 0.0824, 1.4657, -65]],
    copyright: '“Leather Jacket” by KendellRummage, CC BY 4.0; hood up: own work, CC0',
  },
  parka_f: {
    from: 26, half: 0.0021, tie: 0.2, eyelet: 0.045, cloth: { weight: 0.55, bend: 4.5e-5 }, cord: [0.09, 0.066, 0.04],
    loose: [[[-0.14, 1.25, -0.02], [-0.08, 1.52, 0.145]], [[0.1, 1.25, 0], [0.16, 1.53, 0.12]], [[0.07, 1.46, 0.04], [0.1, 1.49, 0.075]], [[-0.12, 1.49, -0.02], [-0.11, 1.51, 0]]],
    seam: [[0, 0.121, 1.408, 0], [15, 0.121, 1.408, 0], [22, 0.112, 1.431, 0], [30, 0.1057, 1.4438, 0], [45, 0.0895, 1.4705, 0], [60, 0.0838, 1.487, 0], [75, 0.0862, 1.501, 3], [90, 0.088, 1.51, 2], [105, 0.0895, 1.515, 1], [120, 0.0895, 1.51, -10], [135, 0.0967, 1.4895, -30], [150, 0.105, 1.4455, -40], [165, 0.104, 1.392, -35], [180, 0.104, 1.392, -35]],
    copyright: '“Jacket” by nancythompson, CC BY 4.0; hood up: own work, CC0',
  },
};
const [HALF, LEVELS] = [0.115, [[0.022, 12], [0.012, 14], [0.0068, 18]]];

const angle = (p) => (Math.abs(Math.atan2(p[0], p[2] - AXIS)) * 180) / Math.PI;
const row = (seam, a) => {
  const i = Math.min(seam.length - 2, Math.max(0, seam.findIndex((r) => r[0] > a) - 1));
  return mix(seam[i], seam[i + 1], Math.min(1, (a - seam[i][0]) / (seam[i + 1][0] - seam[i][0])));
};
/** How far a point lies above where the hood is cut off. */
const above = (seam, p) => {
  const [, r, y, steep] = row(seam, angle(p));
  const out = Math.hypot(p[0], p[2] - AXIS) - r;
  const t = (steep * Math.PI) / 180;
  return out < 0 ? p[1] - y : (p[1] - y) * Math.cos(t) - out * Math.sin(t);
};

/** Corners { p, n, uv } by threes without what hangs in the boxes `loose`, cut at the seam; and where the cut went. */
function cut(part, { seam, loose }) {
  const corners = range(part.tris.length / 3, (i) => ({ p: Array.from(part.tris.slice(i * 3, i * 3 + 3)), n: Array.from(part.nrm.slice(i * 3, i * 3 + 3)), uv: Array.from(part.uv.slice(i * 2, i * 2 + 2)) }));
  const [at, up] = [new Map(), []];
  const find = (v) => {
    while (up[v] !== v) v = up[v] = up[up[v]];
    return v;
  };
  const id = corners.map(({ p }) => {
    const key = p.map((v) => Math.round(v * 1e5)).join();
    if (!at.has(key)) up.push(at.size), at.set(key, at.size);
    return at.get(key);
  });
  for (let i = 0; i < id.length; i += 3) for (const k of [1, 2]) up[find(id[i + k])] = find(id[i]);
  const boxes = new Map();
  corners.forEach(({ p }, i) => {
    const b = boxes.get(find(id[i])) ?? boxes.set(find(id[i]), { lo: [9, 9, 9], hi: [-9, -9, -9] }).get(find(id[i]));
    p.forEach((v, k) => ((b.lo[k] = Math.min(b.lo[k], v)), (b.hi[k] = Math.max(b.hi[k], v))));
  });
  const [kept, rim] = [[], []];
  for (let i = 0; i < corners.length; i += 3) {
    const { lo, hi } = boxes.get(find(id[i]));
    if (loose.some(([a, b]) => a.every((v, k) => lo[k] >= v && hi[k] <= b[k]))) continue;
    const t = corners.slice(i, i + 3);
    const h = t.map(({ p }) => above(seam, p));
    const poly = [];
    t.forEach((a, k) => {
      const [b, ha, hb] = [t[(k + 1) % 3], h[k], h[(k + 1) % 3]];
      if (ha <= 0) poly.push(a);
      if (ha > 0 === hb > 0) return;
      const f = ha / (ha - hb);
      const c = { p: mix(a.p, b.p, f), n: unit(mix(a.n, b.n, f)), uv: mix(a.uv, b.uv, f) };
      poly.push(c);
      rim.push(c);
    });
    for (let k = 2; k < poly.length; k++) kept.push(poly[0], poly[k - 1], poly[k]);
  }
  return { kept, rim };
}

/** The line a hood is sewn to on one side, from the front to the nape: the outside of what is left there, as { p, n }. */
function neckline(rim, seam, from, side) {
  const own = rim.filter(({ p }) => p[0] * side > -0.004).map((c) => ({ ...c, a: angle(c.p), r: Math.hypot(c.p[0], c.p[2] - AXIS) }));
  const n = 60;
  let line = range(n + 1, (i) => {
    const a = from + ((180 - from) * i) / n;
    const [, r, y] = row(seam, a);
    const near = own.filter((c) => Math.abs(c.a - a) < 5 && Math.abs(c.r - r) < 0.014 && Math.abs(c.p[1] - y) < 0.014);
    const out = Math.max(...near.map((c) => c.r));
    const few = near.filter((c) => c.r > out - 0.004);
    return few.length ? [few.reduce((s, c) => s + c.r, 0) / few.length, few.reduce((s, c) => s + c.p[1], 0) / few.length] : [r, y];
  });
  for (let s = 0; s < 6; s++) line = line.map((q, i) => (i && i < n ? mix(q, mix(line[i - 1], line[i + 1], 0.5), 0.5) : q));
  return line.map(([r, y], i) => {
    const a = ((from + ((180 - from) * i) / n) * Math.PI) / 180;
    return [Math.sin(a) * r * side, y, AXIS + Math.cos(a) * r];
  });
}

/** Half a hood from the side, ahead and up: its lower edge is as long as the line it is sewn to. */
function half(line, eye) {
  const low = [];
  for (let i = line.length - 1, s = line.at(-1)[2]; i >= 0; i--) {
    if (i < line.length - 1) s += Math.hypot(line[i][0] - line[i + 1][0], line[i][2] - line[i + 1][2]);
    low.unshift([s, line[i][1]]);
  }
  const [z, y] = low.at(-1);
  const top = eye[1] + 0.158;
  const brim = [eye[2] + 0.036, top - 0.026];
  const crown = curve([[z, y], [z - 0.034, y + 0.05], [eye[2] - 0.222, eye[1] + 0.02], [eye[2] - 0.2, top - 0.055], [eye[2] - 0.13, top], [eye[2] - 0.05, top - 0.002], brim]);
  const face = curve([brim, [eye[2] + 0.022, eye[1] + 0.05], [eye[2] + 0.03, eye[1] - 0.06], [mix(low[0], brim, 0.3)[0] - 0.006, low[0][1] + 0.075], low[0]]);
  return { low, crown, face };
}
const pieces = (cap) => [['hl', 1], ['hr', -1]].map(([name, s]) => ({ name, flip: s > 0, edges: [{ seam: `neck${s}`, pts: cap[s].low }, { seam: 'crown', pts: cap[s].crown }, { seam: `face${s}`, pts: cap[s].face }] }));

/** What a hood lies on: the head, and the shoulders of the jacket. */
function ground(b, kept) {
  const head = new Set(BONES.flatMap(([n], i) => (/Head|Neck|Jaw|Eye/.test(n) ? [i] : [])));
  const pos = Array.from(b.pos);
  const thick = Array.from(b.pos.slice(0, b.pos.length / 3), () => 0.012 - GAP);
  const tris = [];
  for (let i = 0; i < b.tris.length; i += 3) if (head.has(b.bone[b.tris[i] * 4])) tris.push(b.tris[i], b.tris[i + 1], b.tris[i + 2]);
  for (let i = 0; i < kept.length; i += 3) {
    const t = kept.slice(i, i + 3);
    const [m, n] = [mix(mix(t[0].p, t[1].p, 0.5), t[2].p, 1 / 3), unit(cross(add(t[1].p, t[0].p, -1), add(t[2].p, t[0].p, -1)))];
    if (m[1] < 1.3 || Math.abs(m[0]) > 0.25 || dot(n, unit([m[0], 0.08, m[2] - AXIS])) < 0.3) continue;
    for (const { p } of t) tris.push(pos.length / 3), pos.push(...p), thick.push(0.003);
  }
  const skin = new Skin(tris, pos.length / 3, thick);
  skin.moved(Float64Array.from(pos));
  return skin;
}

function draped(cap, lines, skin, about, on) {
  let [sewn, x, cloth] = [];
  const cuts = pieces(cap);
  const pins = (t, start) => {
    const out = new Map();
    for (const s of [1, -1]) {
      const ids = sewn.seams.get(`neck${s}`);
      const at = [0];
      lines[s].forEach((p, i) => i && at.push(at[i - 1] + far(p, lines[s][i - 1])));
      ids.forEach((v, i) => {
        const l = (at.at(-1) * i) / (ids.length - 1);
        const k = Math.min(at.length - 2, Math.max(0, at.findIndex((q) => q > l) - 1 + (l >= at.at(-1) ? at.length : 0)));
        const goal = mix(lines[s][k], lines[s][k + 1], Math.min(1, (l - at[k]) / (at[k + 1] - at[k])));
        out.set(v, t < 1 ? mix(Array.from(start.slice(v * 3, v * 3 + 3)), goal, t) : goal);
      });
    }
    return out;
  };
  const weave = (h) => {
    const next = mesh(cuts, h);
    if (sewn) x = finer(sewn, x, next);
    else {
      x = new Float64Array(next.count * 3);
      const n = new Float64Array(next.count);
      next.flat.forEach(([u, v], c) => {
        const s = next.piece[c] ? -1 : 1;
        const [off, o] = [Math.min(HALF, along(cap[s].crown, u, v)), next.of[c]];
        n[o]++;
        [Math.sqrt(off * (2 * HALF - off)) * s, v + 0.02, u].forEach((q, k) => (x[o * 3 + k] += q));
      });
      for (let i = 0; i < x.length; i++) x[i] /= n[Math.floor(i / 3)];
    }
    sewn = next;
    const edge = (c) => along(cap[sewn.piece[c] ? -1 : 1].face, ...sewn.flat[c]);
    cloth = new Cloth(sewn, x, { apart: Math.min(0.006, h * 0.6), friction: 0.7, stiff: (p, q) => (Math.min(edge(p), edge(q)) < 0.024 ? 2 : 1), gather: (p, q) => (Math.max(edge(p), edge(q)) < 0.012 ? 0.95 : 1), ...about });
  };
  weave(LEVELS[0][0]);
  const start = cloth.x.slice();
  for (let f = 1; f <= 120; f++) {
    cloth.hold(pins(smooth(0, 1, f / 100), start));
    cloth.frame(skin, 1 / 240, 4, { drag: 1e-3, gravity: 0.1, soft: 200 * (1 - f / 120) ** 2 + 1 });
  }
  for (const [i, [h, steps]] of LEVELS.entries()) {
    if (i) weave(h), cloth.hold(pins(1));
    for (let f = 0; f < [120, 50, 45][i]; f++) cloth.frame(skin, 1 / 60, steps, { drag: f < [80, 30, 20][i] ? 0.15 : 0.02 });
    x = cloth.x;
    on(h, cloth);
  }
  return { sewn, x };
}

/** A hood of two layers from one: fewer triangles, its edge rolled, its foot laid over the jacket. */
function sewnUp({ sewn, x }, cap, half, count, shoulders) {
  const at = (c) => Array.from(x.slice(sewn.of[c] * 3, sewn.of[c] * 3 + 3));
  const nrm = range(sewn.count, () => [0, 0, 0]);
  for (let i = 0; i < sewn.tris.length; i += 3) {
    const t = [0, 1, 2].map((k) => sewn.tris[i + k]);
    const [a, b, c] = t.map(at);
    const n = cross(add(b, a, -1), add(c, a, -1));
    for (const v of t) nrm[sewn.of[v]] = add(nrm[sewn.of[v]], n);
  }
  const middle = [0, 1.62, -0.06];
  const way = Math.sign(nrm.reduce((s, n, i) => s + dot(n, add(Array.from(x.slice(i * 3, i * 3 + 3)), middle, -1)), 0));
  const n = nrm.map((v) => unit(v).map((q) => q * way));
  const parts = { pos: [], nrm: [], uv: [], tris: [] };
  const put = (p, m, uv) => (parts.pos.push(...p), parts.nrm.push(...m), parts.uv.push(...uv), parts.pos.length / 3 - 1);
  const flat = Float32Array.from(sewn.flat.flatMap((_, c) => at(c)));
  for (const side of [1, -1]) {
    const own = [];
    for (let i = 0; i < sewn.tris.length; i += 3) if ((sewn.piece[sewn.tris[i]] ? -1 : 1) === side) own.push(sewn.tris[i], ...(way > 0 ? [sewn.tris[i + 1], sewn.tris[i + 2]] : [sewn.tris[i + 2], sewn.tris[i + 1]]));
    const [few] = MeshoptSimplifier.simplify(Uint32Array.from(own), flat, 3, Math.floor(count / 2) * 3, 0.02, ['LockBorder']);
    const { face, low } = cap[side];
    const swell = (c) => half * (1 + 0.9 * Math.sin(Math.PI * Math.min(1, along(face, ...sewn.flat[c]) / 0.022)) ** 0.7);
    const [outer, inner] = [new Map(), new Map()];
    const point = (c, inside) => {
      const list = inside ? inner : outer;
      if (!list.has(c)) {
        const m = n[sewn.of[c]];
        list.set(c, put(add(at(c), m, inside ? -swell(c) : swell(c)), inside ? m.map((v) => -v) : m, place(sewn.flat[c], side, inside)));
      }
      return list.get(c);
    };
    for (let i = 0; i < few.length; i += 3) {
      parts.tris.push(...[0, 1, 2].map((k) => point(few[i + k], false)));
      parts.tris.push(...[0, 2, 1].map((k) => point(few[i + k], true)));
    }
    // The open edge of these triangles, in their direction.
    const open = new Map();
    for (let i = 0; i < few.length; i += 3) for (let k = 0; k < 3; k++) open.set(`${few[i + k]},${few[i + ((k + 1) % 3)]}`, [few[i + k], few[i + ((k + 1) % 3)]]);
    for (const [key, [a, b]] of [...open]) {
      if (open.has(`${b},${a}`)) continue;
      const near = (pts) => along(pts, ...sewn.flat[a]) < 1e-3 && along(pts, ...sewn.flat[b]) < 1e-3;
      if (near(face)) {
        const round = [a, b].map((c) => {
          const m = n[sewn.of[c]];
          const e = unit(cross(add(at(b), at(a), -1), m));
          return put(add(at(c), e, swell(c) * 0.9), e, place(sewn.flat[c], side, false));
        });
        const [oa, ob, ia, ib] = [point(a, false), point(b, false), point(a, true), point(b, true)];
        parts.tris.push(oa, round[0], ob, ob, round[0], round[1], ia, ib, round[0], ib, round[1], round[0]);
      } else if (near(low)) {
        for (const inside of [false, true]) {
          const foot = [a, b].map((c) => {
            const m = n[sewn.of[c]];
            const e = unit(cross(add(at(b), at(a), -1), m));
            const p = add(add(at(c), e, 0.009), m, inside ? -0.0025 : 0.0008);
            const hit = inside ? null : shoulders.hit(add(p, m, 0.012), m.map((v) => -v), 0.024);
            const [u, v] = sewn.flat[c];
            return put(hit ? add(hit.p, hit.n, 0.0009) : p, inside ? m.map((q) => -q) : m, place([u, v - 0.009], side, inside));
          });
          const [pa, pb] = [point(a, inside), point(b, inside)];
          parts.tris.push(...(inside ? [pa, pb, foot[0], pb, foot[1], foot[0]] : [pa, foot[0], pb, pb, foot[0], foot[1]]));
        }
      }
    }
  }
  return parts;
}

/** Corners by threes as points and triangles. */
function indexed(corners) {
  const [at, out] = [new Map(), { pos: [], nrm: [], uv: [], tris: [] }];
  for (const { p, n, uv } of corners) {
    const key = [...p, ...n, ...uv].map((v) => Math.round(v * 1e5)).join();
    if (!at.has(key)) at.set(key, at.size), out.pos.push(...p), out.nrm.push(...n), out.uv.push(...uv);
    out.tris.push(at.get(key));
  }
  return out;
}

/** Cords out of the edge of the hood, hanging down the front, with an eyelet, a knot and a tip. */
function cords(kit, { sewn, x }, cap, shell, jacket, { tie, eyelet }) {
  const over = new Ground([...shell.flatMap((v) => v.p), ...jacket.flatMap((v) => v.p)], [...shell.flatMap((v) => v.n), ...jacket.flatMap((v) => v.n)]);
  for (const side of [1, -1]) {
    const { face } = cap[side];
    const [fu, fv] = face.at(-1);
    const want = [fu, fv + eyelet];
    let [best, c] = [Infinity, 0];
    sewn.flat.forEach(([u, v], i) => {
      if ((sewn.piece[i] ? -1 : 1) !== side) return;
      const d = Math.abs(v - want[1]) + Math.abs(along(face, u, v) - 0.011) * 4;
      if (d < best) (best = d), (c = i);
    });
    const p = Array.from(x.slice(sewn.of[c] * 3, sewn.of[c] * 3 + 3));
    const h = over.hit(add(p, unit([side * 0.7, 0, 0.7]), 0.05), unit([-side * 0.7, 0, -0.7]), 0.08) ?? { p, n: unit([side, 0, 1]) };
    kit.turn('steel', add(h.p, h.n, -0.0012), add(h.p, h.n, 0.002), [[0, 0.0062], [0.0016, 0.0062], [0.0024, 0.0052], [0.0022, 0.0038], [0.0008, 0.0032]], 18);
    const long = tie * (side > 0 ? 1 : 0.87);
    const line = [{ p: add(h.p, h.n, -0.003), n: [0, 1, 0] }, { p: add(h.p, h.n, 0.0035), n: [0, 1, 0] }, { p: add(add(h.p, h.n, 0.006), [0, -1, 0], 0.005), n: h.n }];
    let z = line[2].p[2];
    for (let d = 0.012; d < long; d += 0.006) {
      const [px, py] = [h.p[0] + side * 0.006 * Math.sin(d * 34) + side * d * 0.1, h.p[1] - d];
      const on = over.hit([px, py, 0.2], [0, 0, -1], 0.26);
      z = Math.max(on ? on.p[2] + 0.0032 : -1, z - 0.0022);
      line.push({ p: [px, py, z], n: [0, 0, 1] });
    }
    for (let s = 0; s < 3; s++) for (let i = 3; i < line.length - 1; i++) line[i].p = mix(line[i].p, mix(line[i - 1].p, line[i + 1].p, 0.5), 0.5);
    let at = 0;
    line.forEach((q, i) => (q.at = at += i ? far(q.p, line[i - 1].p) : 0));
    kit.band('cord', line, range(7, (i) => [Math.cos((i / 7) * Math.PI * 2) * 0.0021, Math.sin((i / 7) * Math.PI * 2) * 0.0021]), { crease: 0.2 });
    const [e, d] = [line.at(-1).p, unit(add(line.at(-1).p, line.at(-4).p, -1))];
    kit.turn('cord', add(e, d, -0.004), add(e, d, 0.006), [[0, 0.002], [0.0015, 0.0046], [0.005, 0.0055], [0.0085, 0.0046], [0.01, 0.002]], 10, { crease: 0.2 });
    kit.turn('steel', add(e, d, 0.006), add(e, d, 0.026), [[0, 0.0012], [0.0002, 0.0026], [0.003, 0.0028], [0.0034, 0.0024], [0.014, 0.0023], [0.0175, 0.0018], [0.018, 0]], 12);
  }
}

const [raw, cache, garments, out, only] = process.argv.slice(2);
await MeshoptSimplifier.ready;
const b = await figure(raw, cache, 'f');
for (const name of only ? only.split(',') : Object.keys(JACKETS)) {
  const about = JACKETS[name];
  const file = join(garments, name, `${name}.glb`);
  const [part] = glb(file);
  const { kept, rim } = cut(part, about);
  const lines = { 1: neckline(rim, about.seam, about.from, 1), '-1': neckline(rim, about.seam, about.from, -1) };
  const cap = { 1: half(lines[1], b.m.eye), '-1': half(lines[-1], b.m.eye) };
  const drape = join(cache, `${name}_up.json`);
  if (!existsSync(drape)) writeFileSync(drape, JSON.stringify(draped(cap, lines, ground(b, kept), about.cloth, (h, c) => console.log(name, h, JSON.stringify(c.state()))), (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v instanceof Map ? undefined : v)));
  const got = JSON.parse(readFileSync(drape));
  const shoulders = new Ground(kept.flatMap((v) => v.p), kept.flatMap((v) => v.n));
  const pics = join(cache, name);
  mkdirSync(pics, { recursive: true });
  const { color, normal, rough } = Object.values(materials(file, pics))[0];
  const pictures = [color, normal, rough, ...hoodCloth(name, [color, normal, rough], cap, pics)].map((f) => ({ data: readFileSync(f), mimeType: extname(f) === '.png' ? 'image/png' : 'image/jpeg' }));
  for (const [suffix, count] of [['_fine', got.sewn.tris.length / 3], ['', 2600]]) {
    const parts = sewnUp(got, cap, about.half, count, shoulders);
    const shell = parts.tris.map((v) => ({ p: parts.pos.slice(v * 3, v * 3 + 3), n: parts.nrm.slice(v * 3, v * 3 + 3) }));
    const kit = new Kit();
    cords(kit, got, cap, shell, kept, about);
    const id = `${name}_up`;
    mkdirSync(join(out, id), { recursive: true });
    const list = [{ material: part.material, ...indexed(kept) }, { material: 'hood', ...parts }, ...[...kit.parts].map(([material, p]) => ({ material, ...p }))];
    const looks = (k) => ({ doubleSided: true, normalTexture: { index: k + 1 }, occlusionTexture: { index: k + 2 }, pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicRoughnessTexture: { index: k + 2 } } });
    write(join(out, id, `${id}${suffix}.glb`), id, list, {
      [part.material]: looks(0), hood: looks(3), cord: { pbrMetallicRoughness: { baseColorFactor: [...about.cord, 1], metallicFactor: 0, roughnessFactor: 0.85 } }, steel: { pbrMetallicRoughness: { baseColorFactor: [0.42, 0.4, 0.37, 1], metallicFactor: 1, roughnessFactor: 0.38 } },
    }, { pictures, copyright: about.copyright });
    console.log(id + suffix, list.map((p) => `${p.material} ${p.tris.length / 3}`).join(', '));
  }
}
