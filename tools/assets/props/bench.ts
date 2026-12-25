import { Euler, Mesh, PlaneGeometry, Quaternion, Vector3 } from 'three/webgpu';
import { CATALOG, type Engine, Mat, mergeChunks, MeshWriter, type PropName, type PropRef } from '../../../src/engine';

export interface BenchOptions {
  /** Regular expression over names and categories. */
  pick?: string;
  cols?: number;
  rows?: number;
  page?: number;
  /** Degrees each model is turned. */
  yaw?: number;
  glow?: number;
  tint?: number;
  wear?: number;
}

/** Dev only: models of the catalogue on a board in front of the camera, all scaled to one size, with names and true sizes. */
export async function show(engine: Engine, { pick = '.', cols = 12, rows = 6, page = 0, yaw = 28, glow = 0, tint = 0xffffff, wear = 0.2 }: BenchOptions = {}): Promise<string[]> {
  const { camera } = engine;
  camera.updateMatrixWorld();
  const names = (Object.keys(CATALOG) as PropName[]).filter((n) => new RegExp(pick).test(`${n} ${CATALOG[n].category}`)).slice(page * cols * rows, (page + 1) * cols * rows);
  const distance = 30;
  const height = 2 * distance * Math.tan((camera.fov * Math.PI) / 360);
  const width = height * camera.aspect;
  const [cw, ch] = [width / cols, height / rows];
  const world = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(camera.matrixWorld);
  const facing = camera.getWorldQuaternion(new Quaternion());

  const w = new MeshWriter();
  w.stream('core').frame(0, 0, 0).surface(Mat.plaster, 0x8a8a88).box(0, 0, 0, 1, 1, 1);
  const back = new Mesh(new PlaneGeometry(1, 1), engine.city.core);
  back.geometry = mergeChunks([w.finish().chunks.core!]);
  back.scale.set(width * 1.4, height * 1.4, 0.2);
  back.position.copy(world(-width * 0.7, -height * 0.7, -distance - ch));
  back.quaternion.copy(facing);
  back.frustumCulled = false;
  back.name = 'bench';
  engine.scene.getObjectByName('bench')?.removeFromParent();
  engine.scene.add(back);

  const refs: PropRef[] = [];
  document.querySelectorAll('.bench').forEach((e) => e.remove());
  names.forEach((name, i) => {
    const { size, mount } = CATALOG[name];
    const q = new Quaternion().setFromEuler(new Euler(0.32, (yaw * Math.PI) / 180, 0));
    const box = Math.max(Math.hypot(size[0], size[2]) * 0.9, size[1] + size[2] * 0.3);
    const scale = Math.min((cw * 0.86) / Math.max(size[0], size[2], box * 0.8), (ch * 0.72) / box);
    const mid = new Vector3(0, mount === 'floor' || mount === 'run' ? size[1] / 2 : mount === 'ceiling' ? -size[1] / 2 : 0, mount === 'wall' ? size[2] / 2 : 0).applyQuaternion(q).multiplyScalar(scale);
    const at = world((((i % cols) + 0.5) / cols - 0.5) * width - mid.x, (0.5 - (Math.floor(i / cols) + 0.44) / rows) * height - mid.y, -distance - mid.z);
    const turn = facing.clone().multiply(q);
    refs.push({ name, x: at.x, y: at.y, z: at.z, q: [turn.x, turn.y, turn.z, turn.w], scale, stretch: 1, tint, seed: 0.3, wear, glow, mode: 0, part: 0 });
    const label = document.createElement('div');
    label.className = 'bench';
    label.textContent = `${name}  ${size.join('×')}`;
    label.style.cssText = `position:fixed;z-index:99;left:${((i % cols) / cols) * 100}%;top:${((Math.floor(i / cols) + 0.86) / rows) * 100}%;width:${100 / cols}%;text-align:center;font:600 11px/1.1 system-ui;color:#fff;text-shadow:0 0 3px #000,0 0 3px #000`;
    document.body.append(label);
  });
  engine.props.set('bench', refs);
  engine.invalidateShadows();
  await engine.props.library.settle();
  await new Promise((done) => setTimeout(done, 2500));
  return names;
}
