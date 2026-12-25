import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const ROOT = '/assets/people/';

/** First index and index count. */
type Range = readonly [number, number];

export interface Clip {
  name: string;
  /** Frames, laid end to end. */
  first: number;
  count: number;
  fps: number;
  /** Metres per second the feet are made for, with a leg this long. */
  speed: number;
  leg: number;
  /** Mean height of the pelvis. */
  hip: number;
}

export interface Avatar {
  name: string;
  sex: 'm' | 'f';
  role: string;
  hat: boolean;
  height: number;
  /** Linear colour of jacket, trousers and shoes as photographed. */
  tones: readonly (readonly [number, number, number])[];
  /** Position and rotation of every bone at rest. */
  bind: readonly (readonly number[])[];
  lods: readonly { solid: Range; hair: Range }[];
}

export interface PeopleAssets {
  avatars: readonly Avatar[];
  clips: readonly Clip[];
  parents: readonly number[];
  /** Bones with recorded motion; the others follow rules. */
  moved: number;
  /** Metres that a stored position of 1 stands for, and for the pelvis track. */
  scale: number;
  reach: number;
  /** Total frames, then per frame one row for the pelvis position and one per moved bone. */
  frames: number;
  motion: Uint32Array;
  vertices: { count: number; position: Int16Array; normal: Int8Array; uv: Uint16Array; rig: Uint32Array };
  index: Uint32Array;
}

interface Stream {
  at: number;
  bytes: number;
  count: number;
  size: number;
}

const get = async (name: string): Promise<Response> => {
  const r = await fetch(ROOT + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r;
};

/** Everything but the pictures: about 2.5 MB. */
export async function loadPeople(): Promise<PeopleAssets> {
  const [info, bodies, track, motion] = await Promise.all([get('people.json').then((r) => r.json()), get('bodies.bin').then((r) => r.arrayBuffer()), get('motion.json').then((r) => r.json()), get('motion.bin').then((r) => r.arrayBuffer()), MeshoptDecoder.ready]);
  const stream = (name: string): Uint8Array => {
    const { at, bytes, count, size } = info.streams[name] as Stream;
    const out = new Uint8Array(count * size);
    const data = new Uint8Array(bodies, at, bytes);
    if (name === 'index') MeshoptDecoder.decodeIndexBuffer(out, count, size, data);
    else MeshoptDecoder.decodeVertexBuffer(out, count, size, data);
    return out;
  };
  const count = info.streams.position.count as number;
  // Bones, weights and flags travel as one word each, unpacked in the shader.
  const rig = new Uint32Array(count * 3);
  (['bone', 'weight', 'flag'] as const).forEach((k, c) => new Uint32Array(stream(k).buffer).forEach((v, i) => (rig[i * 3 + c] = v)));
  const rows = track.frames * track.rows;
  const frames = new Uint8Array(rows * 8);
  MeshoptDecoder.decodeVertexBuffer(frames, rows, 8, new Uint8Array(motion));
  return {
    avatars: info.avatars,
    clips: track.clips,
    parents: info.parents,
    moved: info.moved,
    scale: info.scale,
    reach: track.reach,
    frames: track.frames,
    motion: new Uint32Array(frames.buffer),
    vertices: {
      count,
      position: new Int16Array(stream('position').buffer),
      normal: new Int8Array(stream('normal').buffer),
      uv: new Uint16Array(stream('uv').buffer),
      rig,
    },
    index: new Uint32Array(stream('index').buffer),
  };
}

export const picture = (name: string, what: string): { small: string; full: string } => ({ small: `${ROOT}${name}.${what}.s.webp`, full: `${ROOT}${name}.${what}.webp` });
