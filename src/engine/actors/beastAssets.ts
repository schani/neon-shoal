import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { get, type Levels, unpack } from './people/assets';

export type Animal = 'dog' | 'cat' | 'gull' | 'pigeon';

export interface BeastAssets {
  /** Skeleton units that a stored position of 1 stands for. */
  scale: number;
  /** One geometry per level of detail. */
  shapes: Readonly<Record<Animal, readonly BufferGeometry[]>>;
}

let pending: Promise<BeastAssets> | null = null;

export function loadBeasts(): Promise<BeastAssets> {
  pending ??= Promise.all([get('beasts.json').then((r) => r.json()), get('beasts.bin').then((r) => r.arrayBuffer()), MeshoptDecoder.ready]).then(([info, bundle]) => {
    const stream = unpack(info.streams, bundle);
    const index = new BufferAttribute(new Uint32Array(stream('index').buffer), 1);
    const shapes = {} as Record<Animal, BufferGeometry[]>;
    for (const [name, levels] of Object.entries(info.models as Record<Animal, Levels>)) {
      const position = new BufferAttribute(new Int16Array(stream(`${name}.position`).buffer), 4, true);
      const normal = new BufferAttribute(new Int8Array(stream(`${name}.normal`).buffer), 4, true);
      const chart = new BufferAttribute(new Uint16Array(stream(`${name}.uv`).buffer), 2, true);
      const rig = new BufferAttribute(stream(`${name}.rig`), 4);
      shapes[name as Animal] = levels.map(([first, count]) => {
        const g = new BufferGeometry();
        g.setAttribute('position', position);
        g.setAttribute('normal', normal);
        g.setAttribute('uv', chart);
        g.setAttribute('rig', rig);
        g.setIndex(index);
        g.setDrawRange(first, count);
        return g;
      });
    }
    return { scale: info.scale, shapes };
  });
  return pending;
}
