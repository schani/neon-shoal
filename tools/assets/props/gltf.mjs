/** Minimal glTF reader: every mesh node flattened to world space, one group per material. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };

const mul = (m, n) => Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((s, k) => s + m[k * 4 + (i % 4)] * n[(i >> 2) * 4 + k], 0));
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [a, b, c] = n.scale ?? [1, 1, 1];
  const t = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0,
    2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0,
    ...t, 1,
  ];
}

/** → { materials, parts: [{ name, material, position, normal, uv, index }] } */
export function readGltf(file, wanted = /./) {
  const g = JSON.parse(readFileSync(file, 'utf8'));
  const bins = g.buffers.map((b) => readFileSync(join(dirname(file), b.uri)));
  const read = (i) => {
    const a = g.accessors[i];
    const v = g.bufferViews[a.bufferView];
    const T = TYPE[a.componentType];
    const n = SIZE[a.type];
    const out = new (T === Float32Array ? T : Uint32Array)(a.count * n);
    const bin = bins[v.buffer];
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = v.byteStride ?? n * T.BYTES_PER_ELEMENT;
    const view = new DataView(bin.buffer);
    for (let k = 0; k < a.count; k++)
      for (let c = 0; c < n; c++) {
        const o = at + k * stride + c * T.BYTES_PER_ELEMENT;
        out[k * n + c] = T === Float32Array ? view.getFloat32(o, true) : T === Uint32Array ? view.getUint32(o, true) : T === Uint16Array ? view.getUint16(o, true) : view.getUint8(o);
      }
    return out;
  };
  const parts = [];
  const walk = (i, parent) => {
    const node = g.nodes[i];
    const m = mul(parent, local(node));
    if (node.mesh !== undefined && wanted.test(node.name)) {
      const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
      for (const pr of g.meshes[node.mesh].primitives) {
        const p = read(pr.attributes.POSITION);
        const nr = read(pr.attributes.NORMAL);
        const mat = g.materials[pr.material];
        const tex = mat.pbrMetallicRoughness?.baseColorTexture;
        const uv = read(pr.attributes[`TEXCOORD_${tex?.texCoord ?? 0}`] ?? pr.attributes.TEXCOORD_0);
        const tf = tex?.extensions?.KHR_texture_transform;
        const position = new Float32Array(p.length);
        const normal = new Float32Array(p.length);
        for (let k = 0; k < p.length; k += 3)
          for (let c = 0; c < 3; c++) {
            position[k + c] = m[c] * p[k] + m[4 + c] * p[k + 1] + m[8 + c] * p[k + 2] + m[12 + c];
            normal[k + c] = m[c] * nr[k] + m[4 + c] * nr[k + 1] + m[8 + c] * nr[k + 2];
          }
        if (tf)
          for (let k = 0; k < uv.length; k += 2) {
            uv[k] = uv[k] * (tf.scale?.[0] ?? 1) + (tf.offset?.[0] ?? 0);
            uv[k + 1] = uv[k + 1] * (tf.scale?.[1] ?? 1) + (tf.offset?.[1] ?? 0);
          }
        const index = read(pr.indices);
        if (flip) for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
        parts.push({ name: node.name, material: pr.material, position, normal, uv, index });
      }
    }
    for (const c of node.children ?? []) walk(c, m);
  };
  for (const i of g.scenes[g.scene ?? 0].nodes) walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const uri = (t) => (t ? g.images[g.textures[t.index].source].uri : null);
  const materials = g.materials.map((m) => ({
    name: m.name,
    alpha: m.alphaMode ?? 'OPAQUE',
    color: uri(m.pbrMetallicRoughness?.baseColorTexture),
    normal: uri(m.normalTexture),
    arm: uri(m.pbrMetallicRoughness?.metallicRoughnessTexture),
    emissive: uri(m.emissiveTexture),
    factor: m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1],
    metal: m.pbrMetallicRoughness?.metallicFactor ?? 1,
    rough: m.pbrMetallicRoughness?.roughnessFactor ?? 1,
  }));
  return { materials, parts };
}
