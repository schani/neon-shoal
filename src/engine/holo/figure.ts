import { BufferAttribute, BufferGeometry, Color, Mesh, StorageBufferAttribute, type StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { attribute, Fn, mix, modelWorldMatrix, normalLocal, positionLocal, smoothstep, storage, texture, uniform, uv, varying, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { TextureArray } from '../textures/textureArray';
import { filmLight, projection, solidify } from './hologram';

const F = Fn as N;
const ROOT = '/assets/windows/figure';
/** The motion plays this much slower than life, as befits a giant. */
const PACE = 0.22;

interface Performer {
  geometry: BufferGeometry;
  pose: StorageBufferAttribute;
  frames: number;
  duration: number;
  bones: number;
  skin: TextureArray;
}

let performer: Promise<Performer> | null = null;

/** Reads figure.bin, see tools/assets/windows/figure.mjs. */
async function load(renderer: WebGPURenderer): Promise<Performer> {
  const skin = new TextureArray(renderer, { label: 'figure', kind: 'color', size: 1024, layers: 1 });
  const [file] = await Promise.all([fetch(`${ROOT}.bin`).then((r) => r.arrayBuffer()), skin.load(0, { small: `${ROOT}.s.webp`, full: `${ROOT}.webp` })]);
  const head = new DataView(file).getUint32(0, true);
  const { frames, duration, bones, far, parts } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Omit<Performer, 'geometry' | 'pose' | 'skin'> & { far: number; parts: Record<string, [number, number]> };
  const part = <T>(name: string, type: new (b: ArrayBuffer, at: number, n: number) => T): T => new type(file, 4 + head + parts[name]![0], parts[name]![1]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(part('position', Int16Array), (v) => (v / 32767) * far).filter((_, i) => i % 4 < 3), 3));
  geometry.setAttribute('normal', new BufferAttribute(part('normal', Int8Array), 4, true));
  geometry.setAttribute('uv', new BufferAttribute(part('uv', Uint16Array), 2, true));
  geometry.setAttribute('joints', new BufferAttribute(part('joints', Uint8Array), 4));
  geometry.setAttribute('weights', new BufferAttribute(part('weights', Uint8Array), 4, true));
  geometry.setIndex(new BufferAttribute(part('index', Uint16Array), 1));
  return { geometry, pose: new StorageBufferAttribute(part('pose', Float32Array), 4), frames, duration, bones, skin };
}

/** A person as tall as a house, filmed in slow motion and thrown over the roofs. Feet at the origin of its mesh. */
export class Figure {
  /** Null until its film is loaded. */
  mesh: Mesh | null = null;
  readonly presence: N = (uniform as N)(0);
  private readonly frame: N = (uniform as N)(0);
  private speed = 0;
  private frames = 1;

  constructor(renderer: WebGPURenderer, fog: Fog, noise: StorageTexture, height: number, hue: number, ready: (mesh: Mesh) => void) {
    performer ??= load(renderer);
    void performer.then((p) => {
      this.frames = p.frames;
      this.speed = (p.frames / p.duration) * PACE;
      this.mesh = this.build(p, fog, noise, height, hue);
      ready(this.mesh);
    });
  }

  private build(p: Performer, fog: Fog, noise: StorageTexture, height: number, hue: number): Mesh {
    const pose: N = (storage(p.pose, 'vec4') as N).toReadOnly();
    const joints: N = attribute('joints', 'uvec4');
    const weights: N = attribute('weights', 'vec4');
    /** The three rows of the blended bone matrix between two frames. */
    const rows = (): N[] => {
      const now: N = this.frame.floor().toVar();
      const t: N = this.frame.sub(now);
      const first: N = now.toUint().mul(p.bones * 3);
      const second: N = now.add(1).mod(p.frames).toUint().mul(p.bones * 3);
      return [0, 1, 2].map((r) => {
        const sum: N = vec4(0).toVar();
        for (const c of ['x', 'y', 'z', 'w']) {
          const at: N = joints[c].mul(3).add(r);
          sum.addAssign(mix(pose.element(first.add(at)), pose.element(second.add(at)), t).mul(weights[c]));
        }
        return sum;
      });
    };
    const normal: N = varying(
      F(() => {
        const n: N = vec4((normalLocal as N).xyz, 0);
        const [x, y, z] = rows() as [N, N, N];
        return (modelWorldMatrix as N).mul(vec4(x.dot(n), y.dot(n), z.dot(n), 0)).xyz.normalize();
      })(),
    );
    const position: N = F(() => {
      const v: N = vec4(positionLocal, 1);
      const [x, y, z] = rows() as [N, N, N];
      return vec3(x.dot(v), y.dot(v), z.dot(v)).mul(height);
    })();
    const tall: N = varying(position.y.div(height));
    const photo: N = (texture(p.skin.map, uv()) as N).depth(0).bias(1);
    const picture: N = F(() => {
      const n: N = normal.normalize().toVar();
      // One big soft lamp beside the camera, a cold one behind, darkness on the other side.
      const key: N = vec3(1, 0.9, 0.8).mul(filmLight(n, vec3(-0.9, 0.45, 0.35)).pow(2)).mul(2.6);
      const back: N = vec3(0.5, 0.66, 1).mul(filmLight(n, vec3(0.9, 0.3, -0.6)).pow(4)).mul(2.2);
      return photo.rgb.add(0.02).mul(key.add(back).add(0.04)).mul(smoothstep(0, 0.35, tall));
    })();
    const m = projection(fog, noise, { picture, solid: photo.a.greaterThan(0.45), tint: (uniform as N)(new Color(hue)), size: height, normal, position, presence: this.presence.mul(smoothstep(-0.02, 0.12, tall)), softness: 2, gain: 1.2, veil: 0.85 });
    const mesh = new Mesh(p.geometry, m);
    mesh.name = 'holo:figure';
    mesh.frustumCulled = false;
    mesh.layers.enable(LAYER_REFLECT);
    solidify(mesh);
    return mesh;
  }

  update(dt: number): void {
    this.frame.value = (this.frame.value + dt * this.speed) % this.frames;
  }

  dispose(): void {
    (this.mesh?.material as { dispose(): void } | undefined)?.dispose();
  }
}
