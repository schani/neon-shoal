// Triangles of a binary glTF, in metres, by the name of their material, and its pictures.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const TYPES = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4], 5122: ['readInt16LE', 2], 5120: ['readInt8', 1] };
const times = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[(i % 4) + k * 4] * b[k + (i >> 2) * 4], 0));
const matrix = ({ matrix: m, translation: [x, y, z] = [0, 0, 0], rotation: [a, b, c, d] = [0, 0, 0, 1], scale: [p, q, r] = [1, 1, 1] }) =>
  m ?? [(1 - 2 * (b * b + c * c)) * p, 2 * (a * b + c * d) * p, 2 * (a * c - b * d) * p, 0, 2 * (a * b - c * d) * q, (1 - 2 * (a * a + c * c)) * q, 2 * (b * c + a * d) * q, 0, 2 * (a * c + b * d) * r, 2 * (b * c - a * d) * r, (1 - 2 * (a * a + b * b)) * r, 0, x, y, z, 1];

const open = (file) => {
  const data = readFileSync(file);
  const size = data.readUInt32LE(12);
  return { doc: JSON.parse(data.toString('utf8', 20, 20 + size)), bin: data.subarray(28 + size) };
};

/** A list of { mesh, material, tris, nrm, uv, bones } with nine, nine and six numbers for each triangle, and [bone, weight] for each corner if it has some. */
export function glb(file) {
  const { doc, bin } = open(file);
  const read = (i, n) => {
    const { bufferView, byteOffset = 0, componentType, count } = doc.accessors[i];
    const { byteOffset: from = 0, byteStride } = doc.bufferViews[bufferView];
    const [get, bytes] = TYPES[componentType];
    return Array.from({ length: count }, (_, k) => Array.from({ length: n }, (_, c) => bin[get](from + byteOffset + k * (byteStride ?? bytes * n) + c * bytes)));
  };
  const out = [];
  const visit = (id, above) => {
    const node = doc.nodes[id];
    const m = times(above, matrix(node));
    for (const { attributes, indices, material } of doc.meshes[node.mesh]?.primitives ?? []) {
      const at = read(attributes.POSITION, 3).map(([x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]));
      const list = indices === undefined ? at.map((_, i) => i) : read(indices, 1).flat();
      const [nrm, uv] = [['NORMAL', 3], ['TEXCOORD_0', 2]].map(([k, n]) => (attributes[k] === undefined ? at.map(() => Array(n).fill(0)) : read(attributes[k], n)));
      const [joints, shares] = ['JOINTS_0', 'WEIGHTS_0'].map((k) => attributes[k] !== undefined && read(attributes[k], 4));
      const turned = nrm.map(([x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z));
      out.push({ mesh: doc.meshes[node.mesh].name ?? node.name, material: doc.materials?.[material]?.name ?? '', tris: Float64Array.from(list.flatMap((v) => at[v])), nrm: Float64Array.from(list.flatMap((v) => turned[v])), uv: Float64Array.from(list.flatMap((v) => uv[v])), bones: joints && list.map((v) => joints[v].map((b, k) => [b, shares[v][k]])) });
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const n of doc.scenes[doc.scene ?? 0].nodes) visit(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}

/** What every material looks like: files in `dir` for { color, normal, rough, light }, or numbers for { tint, shine, metal }. */
export function materials(file, dir) {
  const { doc, bin } = open(file);
  const written = new Map();
  const picture = (t) => {
    if (!t) return null;
    const id = doc.textures[t.index].source;
    if (!written.has(id)) {
      const { bufferView, mimeType } = doc.images[id];
      const { byteOffset = 0, byteLength } = doc.bufferViews[bufferView];
      written.set(id, join(dir, `${id}.${mimeType.split('/')[1]}`));
      writeFileSync(written.get(id), bin.subarray(byteOffset, byteOffset + byteLength));
    }
    return written.get(id);
  };
  return Object.fromEntries((doc.materials ?? []).map(({ name = '', normalTexture, emissiveTexture, pbrMetallicRoughness: p = {} }) => [name, {
    color: picture(p.baseColorTexture), normal: picture(normalTexture), rough: picture(p.metallicRoughnessTexture), light: picture(emissiveTexture),
    tint: (p.baseColorFactor ?? [1, 1, 1]).slice(0, 3), shine: p.roughnessFactor ?? 1, metal: p.metallicFactor ?? 1,
  }]));
}
