// Triangles of a binary glTF, in metres, by the name of their material.
import { readFileSync } from 'node:fs';

const TYPES = { 5121: ['readUInt8', 1], 5123: ['readUInt16LE', 2], 5125: ['readUInt32LE', 4], 5126: ['readFloatLE', 4], 5122: ['readInt16LE', 2], 5120: ['readInt8', 1] };
const times = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[(i % 4) + k * 4] * b[k + (i >> 2) * 4], 0));
const matrix = ({ matrix: m, translation: [x, y, z] = [0, 0, 0], rotation: [a, b, c, d] = [0, 0, 0, 1], scale: [p, q, r] = [1, 1, 1] }) =>
  m ?? [(1 - 2 * (b * b + c * c)) * p, 2 * (a * b + c * d) * p, 2 * (a * c - b * d) * p, 0, 2 * (a * b - c * d) * q, (1 - 2 * (a * a + c * c)) * q, 2 * (b * c + a * d) * q, 0, 2 * (a * c + b * d) * r, 2 * (b * c - a * d) * r, (1 - 2 * (a * a + b * b)) * r, 0, x, y, z, 1];

/** A list of { mesh, material, tris } with nine numbers for each triangle. */
export function glb(file) {
  const data = readFileSync(file);
  const size = data.readUInt32LE(12);
  const doc = JSON.parse(data.toString('utf8', 20, 20 + size));
  const bin = data.subarray(28 + size);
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
      out.push({ mesh: doc.meshes[node.mesh].name ?? node.name, material: doc.materials?.[material]?.name ?? '', tris: Float64Array.from(list.flatMap((v) => at[v])) });
    }
    for (const c of node.children ?? []) visit(c, m);
  };
  for (const n of doc.scenes[doc.scene ?? 0].nodes) visit(n, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  return out;
}
