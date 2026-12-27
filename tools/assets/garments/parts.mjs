// Small hard and sewn things from bands, turned pieces and boxes, by material, and the GLB they are written to.
import { writeFileSync } from 'node:fs';
import { Bvh } from '../people/bvh.mjs';
import { hull } from '../people/chrome.mjs';
import { cross, unit } from '../people/shell.mjs';

export const add = (a, b, s = 1) => a.map((v, k) => v + b[k] * s);
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
export const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export { cross, unit };

/** Something to lay things on: triangles of nine numbers with the normals of their corners. */
export class Ground {
  constructor(tris, nrm) {
    this.nrm = nrm;
    this.bvh = new Bvh(tris, Uint32Array.from({ length: tris.length / 3 }, (_, i) => i));
  }
  /** Where a ray first meets it: { p, n }, or null. */
  hit(o, d, reach = 2) {
    const way = unit(d);
    const [t, i, u, v] = this.bvh.cast(o, way, reach).reduce((a, b) => (b[0] < a[0] ? b : a), [Infinity]);
    if (t === Infinity) return null;
    const n = unit([0, 1, 2].map((k) => this.nrm[i * 9 + k] * (1 - u - v) + this.nrm[i * 9 + 3 + k] * u + this.nrm[i * 9 + 6 + k] * v));
    return { p: add(o, way, t), n: dot(n, way) > 0 ? n.map((c) => -c) : n };
  }
}

/** Points `step` metres apart along a line of { p, n }, its bumps evened out by some passes; it never sinks into `ground`. */
export function laid(line, step, passes = 2, ground = null) {
  const whole = [0];
  for (let i = 1; i < line.length; i++) whole.push(whole[i - 1] + far(line[i].p, line[i - 1].p));
  const n = Math.max(2, Math.round(whole.at(-1) / step));
  let k = 0;
  let out = range(n + 1, (i) => {
    const t = (whole.at(-1) * i) / n;
    while (k < line.length - 2 && whole[k + 1] < t) k++;
    const f = Math.min(1, Math.max(0, (t - whole[k]) / (whole[k + 1] - whole[k] || 1)));
    return { p: mix(line[k].p, line[k + 1].p, f), n: unit(mix(line[k].n, line[k + 1].n, f)), at: t };
  });
  for (let s = 0; s < passes; s++) out = out.map((q, i) => (i && i < n ? { ...q, p: mix(q.p, mix(out[i - 1].p, out[i + 1].p, 0.5), 0.5), n: unit(add(add(out[i - 1].n, out[i + 1].n), q.n, 2)) } : q));
  if (ground) out = out.map((q) => {
    const h = ground.hit(add(q.p, q.n, 0.02), q.n.map((v) => -v), 0.03);
    const under = h ? dot(add(h.p, q.p, -1), q.n) : 0;
    return under > 0 ? { ...q, p: add(q.p, q.n, under) } : q;
  });
  return out;
}

/** Collects triangles by the name of their material. */
export class Kit {
  parts = new Map();

  /** `pos`: points; `uv`, `color`: of each, or one colour for all; `crease`: cosine from which on an edge is seen. */
  put(material, { pos, uv, color = [1, 0, 0, 1], tris, crease = 0.6 }) {
    const part = this.parts.get(material) ?? this.parts.set(material, { pos: [], nrm: [], uv: [], color: [], tris: [] }).get(material);
    const at = new Map();
    const where = pos.map((p) => p.map((v) => Math.round(v * 5e4)).join());
    const faces = [];
    for (let i = 0; i < tris.length; i += 3) {
      const t = [tris[i], tris[i + 1], tris[i + 2]];
      const [a, b, c] = t.map((v) => pos[v]);
      const n = cross(add(b, a, -1), add(c, a, -1));
      if (Math.hypot(...n) < 1e-12) continue;
      const f = { t, n, u: unit(n) };
      faces.push(f);
      for (const v of new Set(t.map((v) => where[v]))) (at.get(v) ?? at.set(v, []).get(v)).push(f);
    }
    const made = new Map();
    for (const { t, u } of faces) for (const v of t) {
      const n = unit(at.get(where[v]).reduce((s, f) => (dot(f.u, u) > crease ? add(s, f.n) : s), [0, 0, 0]));
      const key = `${v},${n.map((c) => Math.round(c * 200))}`;
      if (!made.has(key)) {
        made.set(key, part.pos.length / 3);
        part.pos.push(...pos[v]);
        part.nrm.push(...n);
        part.uv.push(...(uv?.[v] ?? [0, 0]));
        part.color.push(...(Array.isArray(color[0]) ? color[v] : color));
      }
      part.tris.push(made.get(key));
    }
  }

  /** `section`, [out, across] by corners, along `path` of { p, n, at }. `color(at, i)`; `size(at)`: how much wider it is there. uv: metres round it and along. */
  band(material, path, section, { color, size = () => 1, round = false, caps = true, crease } = {}) {
    const n = section.length;
    const ring = [...section, section[0]];
    const girth = [0];
    for (let i = 1; i <= n; i++) girth.push(girth[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const [pos, uv, colors, tris] = [[], [], [], []];
    path.forEach(({ p, n: out, at = 0 }, i) => {
      const [a, b] = round ? [path.at(i - 1), path[(i + 1) % path.length]] : [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]];
      const t = unit(add(b.p, a.p, -1));
      const o = unit(add(out, t, -dot(out, t)));
      const s = cross(t, o);
      const k = size(at);
      ring.forEach(([x, y], j) => {
        pos.push(add(add(p, o, x * k), s, y * k));
        uv.push([girth[j], at]);
        colors.push(color ? color(at, i) : [1, 0, 0, 1]);
      });
    });
    const m = n + 1;
    const last = round ? path.length : path.length - 1;
    for (let i = 0; i < last; i++) for (let j = 0; j < n; j++) {
      const [a, b] = [i * m, ((i + 1) % path.length) * m];
      tris.push(a + j, b + j, b + j + 1, a + j, b + j + 1, a + j + 1);
    }
    if (caps && !round) for (const [i, way] of [[0, 1], [path.length - 1, -1]]) for (let j = 2; j < n; j++) tris.push(i * m, ...(way > 0 ? [i * m + j - 1, i * m + j] : [i * m + j, i * m + j - 1]));
    this.put(material, { pos, uv, color: colors, tris: turnedOut(pos, tris), crease });
  }

  /** Turned on a lathe from `a` towards `b`: [along, radius] by turns. */
  turn(material, a, b, profile, sides = 24, more = {}) {
    const x = unit(add(b, a, -1));
    const y = unit(cross(x, Math.abs(x[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const z = cross(x, y);
    const pos = profile.flatMap(([t, r]) => range(sides, (i) => add(add(add(a, x, t), y, Math.cos((i / sides) * Math.PI * 2) * r), z, Math.sin((i / sides) * Math.PI * 2) * r)));
    const uv = profile.flatMap(([t]) => range(sides, (i) => [i / sides, t]));
    const tris = [];
    for (let k = 1; k < profile.length; k++) for (let i = 0; i < sides; i++) {
      const [p, q, j] = [(k - 1) * sides, k * sides, (i + 1) % sides];
      tris.push(p + i, q + j, q + i, p + i, p + j, q + j);
    }
    this.put(material, { pos, uv, tris, ...more });
  }

  /** A box about `at` with axes `[x, y, z]`, half as big as `half`, its edges cut by `cut`. */
  box(material, at, [x, y, z], [w, h, d], cut, more = {}) {
    const corners = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].flatMap((c) => [[a * w, b * (h - cut), c * (d - cut)], [a * (w - cut), b * h, c * (d - cut)], [a * (w - cut), b * (h - cut), c * d]])));
    const flat = hull(corners);
    const pos = flat.flat().map(([a, b, c]) => add(add(add(at, x, a), y, b), z, c));
    const uv = flat.flat().map(([a, b]) => [a, b]);
    this.put(material, { pos, uv, tris: turnedOut(pos, range(pos.length, (i) => i)), crease: 0.5, ...more });
  }

  /** `materials`: more on each by name, as in glTF. `skin(pos)`: { bone, weight } of points, if they hang on bones. */
  write(file, name, materials = {}, skin = null) {
    write(file, name, [...this.parts].map(([material, p]) => ({ material, ...p, ...(skin ? skin(p.pos) : {}) })), materials);
  }
}

/** Triangles of something closed with their fronts out. */
function turnedOut(pos, tris) {
  let volume = 0;
  for (let i = 0; i < tris.length; i += 3) volume += dot(pos[tris[i]], cross(pos[tris[i + 1]], pos[tris[i + 2]]));
  if (volume < 0) for (let i = 0; i < tris.length; i += 3) [tris[i], tris[i + 1]] = [tris[i + 1], tris[i]];
  return tris;
}

const KINDS = { pos: ['POSITION', 'VEC3', 3, Float32Array, 5126], nrm: ['NORMAL', 'VEC3', 3, Float32Array, 5126], uv: ['TEXCOORD_0', 'VEC2', 2, Float32Array, 5126], color: ['COLOR_0', 'VEC4', 4, Uint8Array, 5121], bone: ['JOINTS_0', 'VEC4', 4, Uint8Array, 5121], weight: ['WEIGHTS_0', 'VEC4', 4, Float32Array, 5126] };
/** A binary glTF of one mesh. `parts`: { material, pos, nrm, uv, color, bone, weight, tris }; joints are numbers of BONES in ../people/rig.mjs. `pictures`: { data, mimeType }, each a texture of that number. */
export function write(file, name, parts, materials = {}, { pictures = [], copyright = 'CC0' } = {}) {
  const [accessors, bufferViews, chunks] = [[], [], []];
  let at = 0;
  const store = (data, about) => {
    bufferViews.push({ buffer: 0, byteOffset: at, byteLength: data.byteLength });
    const pad = (4 - (data.byteLength % 4)) % 4;
    chunks.push(Buffer.from(data.buffer, data.byteOffset, data.byteLength), Buffer.alloc(pad));
    at += data.byteLength + pad;
    accessors.push({ bufferView: bufferViews.length - 1, ...about });
    return accessors.length - 1;
  };
  const primitives = parts.map((p, material) => {
    const count = p.pos.length / 3;
    const attributes = {};
    for (const [key, [attribute, type, , Type, componentType]] of Object.entries(KINDS)) {
      if (!p[key]) continue;
      const about = { componentType, count, type };
      if (key === 'color') about.normalized = true;
      if (key === 'pos') for (const [k, f] of [['min', Math.min], ['max', Math.max]]) about[k] = [0, 1, 2].map((a) => p.pos.reduce((m, v, i) => (i % 3 === a ? f(m, Math.fround(v)) : m), k === 'min' ? Infinity : -Infinity));
      attributes[attribute] = store(key === 'color' ? Uint8Array.from(p.color, (c) => Math.round(255 * Math.min(1, Math.max(0, c)))) : Type.from(p[key]), about);
    }
    return { attributes, indices: store(Uint32Array.from(p.tris), { componentType: 5125, count: p.tris.length, type: 'SCALAR' }), material };
  });
  const images = pictures.map(({ data, mimeType }) => {
    store(data, {});
    accessors.pop();
    return { bufferView: bufferViews.length - 1, mimeType };
  });
  const doc = {
    asset: { version: '2.0', generator: 'tools/assets/garments', copyright }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }],
    materials: parts.map(({ material }) => ({ name: material, ...materials[material] })), meshes: [{ name, primitives }], accessors, bufferViews, buffers: [{ byteLength: at }],
    ...(images.length ? { images, textures: images.map((_, source) => ({ sampler: 0, source })), samplers: [{ magFilter: 9729, minFilter: 9987 }] } : {}),
  };
  let json = Buffer.from(JSON.stringify(doc));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20);
  head.write('glTF');
  [[2, 4], [28 + json.length + at, 8], [json.length, 12]].forEach(([v, o]) => head.writeUInt32LE(v, o));
  head.write('JSON', 16);
  const mid = Buffer.alloc(8);
  mid.writeUInt32LE(at, 0);
  mid.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([head, json, mid, ...chunks]));
}
