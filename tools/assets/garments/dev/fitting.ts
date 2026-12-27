import { Color, CustomBlending, DoubleSide, type Material, Mesh, type MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, Vector3 } from 'three/webgpu';
import { attribute, cameraPosition, cameraWorldMatrix, Fn, normalMap, normalGeometry, normalLocal, normalWorldGeometry, output, positionGeometry, positionPrevious, positionWorld, property, texture, uv, vec3, vec4 } from 'three/tsl';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Engine } from '../../../../src/engine';
import { BodyMaterial, bodyVars, surfaceVars } from '../../../../src/engine/actors/people/lighting';
import type { N } from '../../../../src/engine/nodes';
import { show as stage } from '../../../stage';

type Look = { clear?: boolean; tint?: [number, number, number]; cover?: number };
/** Things in metres on wet asphalt under the lamps of tools/stage.ts: [file in dev/fit, x, z, yaw, look]. */
export async function show(engine: Engine, list: [string, number, number, number, Look?][], y = 6): Promise<number> {
  await stage(engine, [], { y });
  const own = engine as unknown as { fog: { transparent(a: N, b: N): N }; gi: never };
  const loader = new GLTFLoader();
  const files = import.meta.glob('./fit/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
  let n = 0;
  for (const [name, x, z, yaw, look = {}] of list) {
    const { scene } = await loader.loadAsync(files[`./fit/${name}.glb`]!);
    scene.position.set(x, y, z);
    scene.rotation.y = yaw;
    scene.updateMatrixWorld(true);
    const meshes: Mesh[] = [];
    scene.traverse((o) => (o as Mesh).isMesh && meshes.push(o as Mesh));
    for (const m of meshes) {
      const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
      const mesh = new Mesh(g, material(own, m.material as Material as MeshStandardMaterial, look, !!g.attributes.color));
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.castShadow = !look.clear;
      engine.scene.add(mesh);
      n++;
    }
  }
  engine.invalidateShadows();
  return n;
}

function material({ fog, gi }: { fog: { transparent(a: N, b: N): N }; gi: never }, from: MeshStandardMaterial, { clear = false, tint = [0.42, 0.45, 0.47], cover: base = 0.1 }: Look, painted: boolean): BodyMaterial {
  const s = surfaceVars();
  const body = bodyVars();
  const cover: N = property('float', 'pCover');
  const m = new BodyMaterial(s, body, gi);
  m.side = DoubleSide;
  m.positionNode = Fn(() => {
    (normalLocal as N).assign(normalGeometry);
    (positionPrevious as N).assign(positionGeometry);
    return positionGeometry;
  })();
  const marks: N = painted ? attribute('color', 'vec4') : vec4(1, 0, 0, 1);
  const c = from.color ?? new Color(1, 1, 1);
  m.colorNode = Fn(() => {
    const n: N = (normalWorldGeometry as N).toVar();
    const view: N = (cameraPosition as N).sub(positionWorld).normalize().toVar();
    n.assign(n.mul(n.dot(view).lessThan(0).select(-1, 1)));
    s.metal.assign(0);
    s.soft.assign(clear ? 0.8 : 0.35);
    s.ao.assign(marks.x);
    body.flesh.assign(vec3(0));
    body.strand.assign(0);
    body.along.assign(vec3(0, 1, 0));
    const albedo: N = vec3(c.r, c.g, c.b).toVar();
    if (from.map) albedo.mulAssign(texture(from.map, uv()).rgb);
    s.rough.assign(from.roughnessMap ? texture(from.roughnessMap, uv()).g.mul(from.roughness) : from.roughness ?? 0.6);
    s.metal.assign(from.metalnessMap ? texture(from.metalnessMap, uv()).b.mul(from.metalness) : from.metalness ?? 0);
    s.f0.assign(vec3(clear ? 0.05 : 0.04).mix(albedo, s.metal));
    if (from.normalMap) n.assign((normalMap(texture(from.normalMap, uv())) as N).transformDirection(cameraWorldMatrix).normalize());
    cover.assign(1);
    if (clear) {
      const graze: N = n.dot(view).abs().clamp().oneMinus().toVar();
      // Milky in creases and where it lies double.
      const milk: N = marks.z.mul(0.16).add(marks.y.mul(0.12)).toVar();
      cover.assign(graze.pow(2).mul(0.25).add(base).add(milk).min(0.95));
      albedo.assign(vec3(...tint).mul(float3(cover)).mul(1.1).add(milk.mul(0.25)));
      s.rough.assign(marks.z.mul(0.12).add(0.11));
    }
    s.albedo.assign(albedo.max(0.002).min(0.85));
    s.normal.assign(n);
    return vec4(s.albedo, 1);
  })();
  const lit = from.emissive;
  if (lit && lit.r + lit.g + lit.b > 0) m.emissiveNode = vec3(lit.r, lit.g, lit.b).mul(marks.x).mul(6);
  if (clear) {
    m.transparent = true;
    m.depthWrite = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    const air: N = fog.transparent(vec3(1), positionWorld).sub(fog.transparent(vec3(0), positionWorld)).x.clamp(0, 1);
    m.outputNode = vec4((output as N).rgb.mul(air), cover);
  }
  return m;
}
const float3 = (v: N): N => vec3(v, v, v);
export const middle = new Vector3();
