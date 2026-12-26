// Reads a binary glTF: every mesh as triangles in the model's own space, skinned at rest, and its pictures.
import { readFileSync } from 'node:fs';

const SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TAKE = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

/** Column-major product. */
export const mul = (a, b) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[k * 4 + (i % 4)] * b[(i >> 2) * 4 + k], 0));
const local = ({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) =>
  matrix ?? [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    ...t, 1,
  ];
export const along = (m, [x, y, z], w = 1) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r] * w);

/** `loose`: the meshes as they were modelled, before any skeleton. */
export function readGlb(file, loose = false) {
  const raw = readFileSync(file);
  if (raw.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} is no binary glTF`);
  const length = raw.readUInt32LE(12);
  const json = JSON.parse(raw.toString('utf8', 20, 20 + length));
  const bin = raw.subarray(20 + length + 8);

  const read = (i) => {
    const a = json.accessors[i];
    const v = json.bufferViews[a.bufferView];
    const n = PARTS[a.type];
    const size = SIZES[a.componentType];
    const step = v.byteStride ?? n * size;
    const from = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const view = new DataView(bin.buffer);
    const out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = view[TAKE[a.componentType]](from + k * step + c * size, true) / (a.normalized ? FULL[a.componentType] : 1);
    return out;
  };

  const world = [];
  const parent = [];
  json.nodes.forEach((n, i) => n.children?.forEach((c) => (parent[c] = i)));
  const place = (i) => (world[i] ??= parent[i] === undefined ? local(json.nodes[i]) : mul(place(parent[i]), local(json.nodes[i])));

  const meshes = [];
  json.nodes.forEach((node, i) => {
    if (node.mesh === undefined) return;
    const skin = loose ? null : json.skins?.[node.skin];
    const joints = skin && (() => {
      const inverse = read(skin.inverseBindMatrices);
      return skin.joints.map((j, k) => mul(place(j), [...inverse.subarray(k * 16, k * 16 + 16)]));
    })();
    for (const p of json.meshes[node.mesh].primitives) {
      const pos = read(p.attributes.POSITION);
      const nrm = p.attributes.NORMAL === undefined ? null : read(p.attributes.NORMAL);
      const [bones, weights] = joints ? [read(p.attributes.JOINTS_0), read(p.attributes.WEIGHTS_0)] : [];
      const own = loose ? local({}) : place(i);
      const out = { name: json.meshes[node.mesh].name ?? node.name, material: json.materials?.[p.material] ?? {}, pos: [], nrm: [], uv: p.attributes.TEXCOORD_0 === undefined ? null : read(p.attributes.TEXCOORD_0), tris: p.indices === undefined ? [...Array(pos.length / 3).keys()] : [...read(p.indices)], joint: [] };
      for (let v = 0; v < pos.length / 3; v++) {
        const at = pos.subarray(v * 3, v * 3 + 3);
        const n = nrm?.subarray(v * 3, v * 3 + 3) ?? [0, 0, 0];
        let [q, m] = [[0, 0, 0], [0, 0, 0]];
        if (joints) {
          const sum = weights.subarray(v * 4, v * 4 + 4).reduce((a, b) => a + b, 0) || 1;
          let most = 0;
          for (let k = 0; k < 4; k++) {
            const w = weights[v * 4 + k] / sum;
            if (!w) continue;
            const j = joints[bones[v * 4 + k]];
            const [a, b] = [along(j, at), along(j, n, 0)];
            for (let c = 0; c < 3; c++) (q[c] += a[c] * w), (m[c] += b[c] * w);
            if (w > most) (most = w), (out.joint[v] = bones[v * 4 + k]);
          }
        } else [q, m] = [along(own, at), along(own, n, 0)];
        const l = Math.hypot(...m) || 1;
        out.pos.push(...q);
        out.nrm.push(...m.map((c) => c / l));
      }
      meshes.push(out);
    }
  });
  const picture = (k) => {
    const image = json.images[json.textures[k].source];
    const v = json.bufferViews[image.bufferView];
    return { name: image.name, type: image.mimeType, bytes: bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength) };
  };
  const joints = json.skins?.[0]?.joints.map((j) => ({ name: json.nodes[j].name, at: place(j).slice(12, 15) })) ?? [];
  return { json, meshes, picture, joints };
}
