// Models as they were downloaded, turned and scaled, with their picture.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFbx, THREE } from '../people/rig.mjs';
import { readGlb } from './glb.mjs';
import { finer, settle } from './shape.mjs';

function shepherd(raw, file) {
  const [pos, nrm, uv, tris] = [[], [], [], []];
  const [at, n, seen] = [new THREE.Vector3(), new THREE.Vector3(), new Map()];
  loadFbx(join(raw, 'shepherd', file)).root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const { position, normal, uv: chart } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(0.01);
      n.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld);
      const t = [chart.getX(i), 1 - chart.getY(i)];
      const key = [...at.toArray().map((v) => Math.round(v * 5e4)), ...t.map((v) => Math.round(v * 4096))].join();
      if (!seen.has(key)) {
        seen.set(key, pos.length / 3);
        pos.push(...at.toArray());
        nrm.push(...n.toArray());
        uv.push(...t);
      }
      tris.push(seen.get(key));
    }
  });
  return { ...finer({ pos, nrm, uv, tris }), picture: readFileSync(join(raw, 'shepherd', 'shepherd_dog_color.png')) };
}

export function readModel(raw, { source, withers }) {
  if (source.fbx) return shepherd(raw, source.fbx);
  const glb = readGlb(join(raw, source.set, 'm.glb'), source.loose);
  const parts = glb.meshes.filter((m) => ![m.name, m.material.name].some((n) => source.skip?.test(n)));
  return { ...settle(parts, source, withers), picture: glb.picture(parts[0].material.pbrMetallicRoughness.baseColorTexture.index).bytes };
}
