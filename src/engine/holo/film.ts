import { BufferAttribute, BufferGeometry, type WebGPURenderer } from 'three/webgpu';
import { download } from '../download';
import { TextureArray } from '../textures/textureArray';

const ROOT = `${import.meta.env.BASE_URL}assets/windows/giant`;

/** Scale of the packed numbers. */
interface Far {
  position: number;
  cloth: number;
  turn: number;
  travel: number;
}

/** A recorded scene: a skinned body and the dress simulated over it, one unit tall, feet on the floor. */
export interface Film {
  body: BufferGeometry;
  skin: TextureArray;
  /** The skin can be seen. */
  painted: Promise<void>;
  frames: number;
  fps: number;
  bones: number;
  /** Points of the dress round the waist, and from the waist down. */
  round: number;
  rows: number;
  far: Far;
  /** Three rows of a matrix for every bone of every frame. */
  pose: Int16Array;
  /** Every point of the dress in every frame. */
  cloth: Int16Array;
}

/** Reads giant.bin, see tools/assets/windows/giant.mjs. */
export async function loadFilm(renderer: WebGPURenderer): Promise<Film> {
  const skin = new TextureArray(renderer, { label: 'giant', kind: 'color', size: 1024, layers: 1 });
  const painted = skin.load(0, { small: `${ROOT}.s.webp`, full: `${ROOT}.webp` });
  const file = await download(`${ROOT}.bin`, (r) => r.arrayBuffer());
  const head = new DataView(file).getUint32(0, true);
  const { parts, ...facts } = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Pick<Film, 'frames' | 'fps' | 'bones' | 'round' | 'rows' | 'far'> & { parts: Record<string, [number, number]> };
  const part = <T>(name: string, type: new (b: ArrayBuffer, at: number, n: number) => T): T => new type(file, 4 + head + parts[name]![0], parts[name]![1]);
  const body = new BufferGeometry();
  body.setAttribute('position', new BufferAttribute(Float32Array.from(part('position', Int16Array), (v) => (v / 32767) * facts.far.position).filter((_, i) => i % 4 < 3), 3));
  const normal = part('normal', Int8Array);
  body.setAttribute('normal', new BufferAttribute(normal, 4, true));
  body.setAttribute('loose', new BufferAttribute(Float32Array.from({ length: normal.length / 4 }, (_, i) => normal[i * 4 + 3]! / 127), 1));
  body.setAttribute('uv', new BufferAttribute(part('uv', Uint16Array), 2, true));
  body.setAttribute('joints', new BufferAttribute(part('joints', Uint8Array), 4));
  body.setAttribute('weights', new BufferAttribute(part('weights', Uint8Array), 4, true));
  body.setIndex(new BufferAttribute(part('index', Uint16Array), 1));
  return { ...facts, body, skin, painted, pose: part('pose', Int16Array), cloth: part('cloth', Int16Array) };
}

/** One moment between two frames of `reel`, on a smooth curve through their neighbours. `scale` repeats every four numbers. `n`: numbers in a frame, of which `out` may take the first. */
export function moment(out: Float32Array, reel: Int16Array, frame: number, scale: readonly [number, number, number, number], n = out.length): void {
  const last = reel.length / n - 1;
  const at = Math.min(last, Math.max(0, frame));
  const f = Math.min(last - 1, Math.floor(at));
  const s = at - f;
  const [a, b, c, d] = [Math.max(0, f - 1) * n, f * n, (f + 1) * n, Math.min(last, f + 2) * n];
  const [s2, s3] = [s * s, s * s * s];
  const [wa, wb, wc, wd] = [(2 * s2 - s - s3) / 65534, (2 - 5 * s2 + 3 * s3) / 65534, (s + 4 * s2 - 3 * s3) / 65534, (s3 - s2) / 65534];
  for (let i = 0; i < out.length; i++) out[i] = (reel[a + i]! * wa + reel[b + i]! * wb + reel[c + i]! * wc + reel[d + i]! * wd) * scale[i & 3]!;
}

/** Normals of a tube of `rows` rings with `round` points each. */
export function tubeNormals(out: Float32Array, p: Float32Array, round: number, rows: number): void {
  for (let j = 0; j < rows; j++)
    for (let k = 0; k < round; k++) {
      const l = (j * round + ((k + round - 1) % round)) * 3;
      const r = (j * round + ((k + 1) % round)) * 3;
      const u = (Math.max(0, j - 1) * round + k) * 3;
      const d = (Math.min(rows - 1, j + 1) * round + k) * 3;
      const ax = p[r]! - p[l]!;
      const ay = p[r + 1]! - p[l + 1]!;
      const az = p[r + 2]! - p[l + 2]!;
      const bx = p[u]! - p[d]!;
      const by = p[u + 1]! - p[d + 1]!;
      const bz = p[u + 2]! - p[d + 2]!;
      const x = ay * bz - az * by;
      const y = az * bx - ax * bz;
      const z = ax * by - ay * bx;
      const i = (j * round + k) * 3;
      const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      out[i] = x * s;
      out[i + 1] = y * s;
      out[i + 2] = z * s;
    }
}
