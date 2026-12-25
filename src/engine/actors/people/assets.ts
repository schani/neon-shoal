import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Fabric } from './material';

const ROOT = `${import.meta.env.BASE_URL}assets/people/`;

/** First index and index count. */
export type Range = readonly [number, number];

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

/** Ranges per level of detail. */
export type Levels = readonly Range[];
/** Clothes fitted to a body, and things that hang on anybody. */
export const FITTED = ['hood', 'coat', 'mask', 'straps', 'phones', 'sling', 'cap', 'beanie', 'glasses'] as const;
export const GEAR = ['umbrella', 'canopy', 'phone', 'pack', 'crate', 'bag', 'box', 'cup', 'smoke', 'tote', 'sack', 'guitar', 'parcel', 'tray', 'cart', 'broom', 'bowl', 'camera', 'cover', 'news', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans', 'purse', 'holdall', 'net', 'buns'] as const;

export interface Avatar {
  name: string;
  sex: 'm' | 'f';
  role: string;
  /** Whether no hat fits over the hair, or one belongs to the head. */
  hat: boolean;
  /** Whether there is a picture of cut-out hair. */
  cards: boolean;
  height: number;
  /** Linear colour of jacket, trousers and shoes as photographed. */
  tones: readonly (readonly [number, number, number])[];
  /** The same of the skin. */
  skin: readonly [number, number, number];
  /** What jacket, trousers and shoes are made of, and how many metres of it the width of the picture shows. */
  cloth: readonly [Fabric, Fabric, Fabric];
  span: readonly [number, number, number];
  /** Position and rotation of every bone at rest. */
  bind: readonly (readonly number[])[];
  /** `coated`: how much of `solid` is drawn under a coat. */
  lods: readonly { solid: Range; coated: number; hair: Range }[];
  wear: Readonly<Record<(typeof FITTED)[number], Levels>>;
  /** What shows of the cut-out hair below a hat. */
  under: Levels;
}

/** Length of a leg at rest. */
export const legOf = ({ bind }: Avatar): number => {
  const d = (a: number, b: number): number => Math.hypot(...[0, 1, 2].map((k) => bind[a]![k]! - bind[b]![k]!));
  return d(14, 15) + d(15, 16);
};

export interface PeopleAssets {
  avatars: readonly Avatar[];
  clips: readonly Clip[];
  gear: Readonly<Record<(typeof GEAR)[number], Levels>>;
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

export interface Stream {
  at: number;
  bytes: number;
  count: number;
  size: number;
}

export const get = async (name: string): Promise<Response> => {
  const r = await fetch(ROOT + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r;
};

/** Reads streams out of a bundle by name. */
export function unpack(table: Readonly<Record<string, Stream>>, bundle: ArrayBuffer): (name: string) => Uint8Array {
  return (name) => {
    const { at, bytes, count, size } = table[name]!;
    const out = new Uint8Array(count * size);
    const data = new Uint8Array(bundle, at, bytes);
    if (name === 'index') MeshoptDecoder.decodeIndexBuffer(out, count, size, data);
    else MeshoptDecoder.decodeVertexBuffer(out, count, size, data);
    return out;
  };
}

/** Everything but the pictures: about 2.5 MB. */
export async function loadPeople(): Promise<PeopleAssets> {
  const [info, bodies, track, motion] = await Promise.all([get('bodies.json').then((r) => r.json()), get('bodies.bin').then((r) => r.arrayBuffer()), get('acts.json').then((r) => r.json()), get('acts.bin').then((r) => r.arrayBuffer()), MeshoptDecoder.ready]);
  const stream = unpack(info.streams, bodies);
  const count = info.streams.position.count as number;
  // Bones, weights and flags travel as one word each, unpacked in the shader.
  const rig = new Uint32Array(count * 3);
  (['bone', 'weight', 'flag'] as const).forEach((k, c) => new Uint32Array(stream(k).buffer).forEach((v, i) => (rig[i * 3 + c] = v)));
  const rows = track.frames * track.rows;
  const frames = new Uint8Array(rows * 8);
  MeshoptDecoder.decodeVertexBuffer(frames, rows, 8, new Uint8Array(motion));
  return {
    avatars: info.avatars,
    gear: info.gear,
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
      uv: new Uint16Array(stream('uv').buffer).map((v) => (v * 65535) / 4095),
      rig,
    },
    index: new Uint32Array(stream('index').buffer),
  };
}

/** `large` exists for colours of bodies and heads. */
export const picture = (name: string): { small: string; full: string; large: string } => ({ small: `${ROOT}${name}.s.avif`, full: `${ROOT}${name}.avif`, large: `${ROOT}${name}.l.avif` });
