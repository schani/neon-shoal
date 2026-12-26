// Machines as their makers draw them: links of MuJoCo descriptions, each a list of triangles in metres, put together at rest.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const nums = (s, d) => (s ? s.trim().split(/\s+/).map(Number) : d);

/** Just enough of XML: elements with attributes, no text. */
function xml(text) {
  const root = { tag: '', at: {}, kids: [] };
  const open = [root];
  for (const [, close, tag, inside, end] of text.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(\/?)([\w:]+)((?:\s+[\w:]+\s*=\s*"[^"]*")*)\s*(\/?)>/g)) {
    if (close) {
      open.pop();
      continue;
    }
    const node = { tag, at: Object.fromEntries([...inside.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map(([, k, v]) => [k, v])), kids: [] };
    open.at(-1).kids.push(node);
    if (!end) open.push(node);
  }
  return root;
}
const find = (node, tag) => node.kids.flatMap((k) => (k.tag === tag ? [k] : []));

/** Triangles of a file, nine numbers each. */
function triangles(file) {
  const data = readFileSync(file);
  if (/\.stl$/i.test(file)) {
    const n = data.readUInt32LE(80);
    const out = new Float64Array(n * 9);
    for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) out[i * 9 + k] = data.readFloatLE(84 + i * 50 + 12 + k * 4);
    return out;
  }
  const at = [];
  const out = [];
  for (const line of data.toString('latin1').split('\n')) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') at.push(rest.slice(0, 3).map(Number));
    if (kind === 'f') {
      const face = rest.map((s) => at[parseInt(s, 10) - 1]);
      for (let k = 2; k < face.length; k++) out.push(...face[0], ...face[k - 1], ...face[k]);
    }
  }
  return Float64Array.from(out);
}

const qmul = ([a, b, c, d], [e, f, g, h]) => [a * e - b * f - c * g - d * h, a * f + b * e + c * h - d * g, a * g - b * h + c * e + d * f, a * h + b * g - c * f + d * e];
const turn = ([w, x, y, z], v) => {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
};
const about = (axis, a) => {
  const l = Math.hypot(...axis) || 1;
  return [Math.cos(a / 2), ...axis.map((v) => (v / l) * Math.sin(a / 2))];
};
const rotation = (at) => {
  if (at.euler) return nums(at.euler).reduce((q, a, i) => qmul(q, about([+(i === 0), +(i === 1), +(i === 2)], a)), [1, 0, 0, 0]);
  const q = nums(at.quat, [1, 0, 0, 0]);
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
};

/**
 * Every body of a description: where its joint is, and its visible parts by the name of their mesh. `bent`: angles of joints by name.
 * Returns a Map from the name of a body to { at, turned, parts: [{ mesh, tris }] }.
 */
export function robot(file, bent = {}) {
  const doc = find(xml(readFileSync(file, 'utf8')), 'mujoco')[0];
  const dir = join(file, '..', find(doc, 'compiler')[0]?.at.meshdir ?? '');
  const kinds = new Map();
  const known = (node, from) => {
    const mine = { ...from };
    for (const k of node.kids) if (k.tag !== 'default') mine[k.tag] = { ...mine[k.tag], ...k.at };
    if (node.at.class) kinds.set(node.at.class, mine);
    for (const k of find(node, 'default')) known(k, mine);
  };
  for (const d of find(doc, 'default')) known(d, {});
  const meshes = new Map();
  for (const m of find(find(doc, 'asset')[0], 'mesh')) {
    const { file: name, scale } = { ...kinds.get(m.at.class)?.mesh, ...m.at };
    meshes.set(m.at.name ?? name.replace(/^.*\//, '').replace(/\.\w+$/, ''), { path: join(dir, name), scale: nums(scale, [1, 1, 1]) });
  }
  const out = new Map();
  const visit = (node, at, turned, childclass) => {
    const kind = node.at.childclass ?? childclass;
    let q = qmul(turned, rotation(node.at));
    const p = turn(turned, nums(node.at.pos, [0, 0, 0])).map((v, k) => v + at[k]);
    for (const j of find(node, 'joint')) {
      const axis = nums({ ...kinds.get(j.at.class ?? kind)?.joint, ...j.at }.axis, [0, 0, 1]);
      if (bent[j.at.name]) q = qmul(q, about(axis, bent[j.at.name]));
    }
    const parts = [];
    for (const g of find(node, 'geom')) {
      const { mesh, group } = { ...kinds.get(g.at.class ?? kind)?.geom, ...g.at };
      if (!mesh || group === '3' || !existsSync(meshes.get(mesh).path)) continue;
      const { path, scale } = meshes.get(mesh);
      const tris = triangles(path);
      const [gq, gp] = [qmul(q, rotation(g.at)), turn(q, nums(g.at.pos, [0, 0, 0])).map((v, k) => v + p[k])];
      for (let i = 0; i < tris.length; i += 3) {
        const v = turn(gq, [tris[i] * scale[0], tris[i + 1] * scale[1], tris[i + 2] * scale[2]]);
        for (let k = 0; k < 3; k++) tris[i + k] = v[k] + gp[k];
      }
      parts.push({ mesh, tris });
    }
    out.set(node.at.name, { at: p, turned: q, parts });
    for (const b of find(node, 'body')) visit(b, p, q, kind);
  };
  for (const b of find(find(doc, 'worldbody')[0], 'body')) visit(b, [0, 0, 0], [1, 0, 0, 0]);
  return out;
}
