import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Coat } from './coats.ts';

/** The asset tools read this file without Vite. */
const ROOT = `${import.meta.env?.BASE_URL}assets/vehicles/`;

export const MODELS = ['sedan', 'taxi', 'police', 'van', 'bus', 'shuttle', 'tram', 'lifter', 'sampan', 'tourSampan', 'freightSampan', 'kitchenSampan', 'tug', 'waterTaxi', 'ferry', 'barge', 'courier', 'watcher', 'airship', 'scooter'] as const;
export type Model = (typeof MODELS)[number];
/** Loaded once the first picture is on the screen. */
export const LATE: ReadonlySet<Model> = new Set(['shuttle', 'tram', 'scooter', 'tourSampan', 'freightSampan', 'kitchenSampan']);

export type LampKind = 'head' | 'tail' | 'lift' | 'jet' | 'raft' | 'sign' | 'strobe' | 'search' | 'beacon' | 'work' | 'cabin' | 'lantern' | 'mast' | 'port' | 'starboard' | 'deck' | 'beam' | 'stern' | 'marker' | 'screen';

type Vec = readonly [number, number, number];

/** A lamp on a model, in its own frame: +z ahead, +y up, metres. */
export interface Lamp {
  kind: LampKind;
  at: Vec;
  dir: Vec;
  /** Radius of the lens; half the height of a screen `wide` metres wide. */
  r: number;
  wide?: number;
  colour?: Vec;
  /** Its cone, where it differs from that of its kind; see `Light`. */
  angle?: number;
  core?: number;
}

/** Where whoever steers a sampan of any kind sits, in its own frame: feet on the boards, the stern deck `seat` higher. */
export const HELM = { y: 0.135, z: -2.82, seat: 0.47 } as const;

/** Benches of the ferry, in its own frame: floors of both decks, middle and length of a bench to either side, its seat above the floor, and every row as [ahead, which way it faces]. */
export const BENCHES = { floors: [1.37, 4.06], across: 2.25, wide: 1.72, seat: 0.45, rows: Array.from({ length: 12 }, (_, i) => [(i - 5.5) * 1.32, i % 7 === 3 || i === 7 ? -1 : 1] as const) } as const;

/** The same on a scooter: feet on its floor, the saddle `seat` higher. */
export const RIDER = { y: 0.33, z: -0.28, seat: 0.46 } as const;

/** First index and index count. */
type Range = readonly [number, number];

export interface ModelInfo {
  /** Width, height, length. */
  size: Vec;
  /** Metres that a stored position of 1 stands for. */
  step: number;
  /** Which level the file starts with. */
  first: number;
  vertices: number;
  indices: number;
  /** Bytes of vertices, which come before the indices. */
  split: number;
  /** Of this file, finest first. `off`: metres by which a surface may be wrong. */
  levels: readonly { solid: Range; glass: Range; off: number }[];
  lamps: readonly Lamp[];
  /** Two corners of the cabin that its lamps light. */
  room?: readonly [Vec, Vec];
}

/** Bytes per vertex; the layout is in tools/assets/vehicles/pack.mjs. */
export const STRIDE = 20;
/** Steps from the middle to a corner of the square that normals are unfolded into. */
export const FOLD = 1023;

interface Shape {
  info: ModelInfo;
  vertices: ArrayBuffer;
  index: Uint32Array;
}

/** Reads a model file: zipped, the length of its numbers, the numbers as JSON, vertices, indices. */
export async function unpack(zipped: Blob): Promise<Shape> {
  await MeshoptDecoder.ready;
  const file = await new Response(zipped.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const body = 4 + new DataView(file).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, body - 4))) as ModelInfo;
  const vertices = new Uint8Array(info.vertices * STRIDE);
  MeshoptDecoder.decodeVertexBuffer(vertices, info.vertices, STRIDE, new Uint8Array(file, body, info.split));
  const index = new Uint8Array(info.indices * 4);
  MeshoptDecoder.decodeIndexBuffer(index, info.indices, 4, new Uint8Array(file, body + info.split));
  return { info, vertices: vertices.buffer, index: new Uint32Array(index.buffer) };
}

/** Triangles of which 16 bits an index are enough: first index, how many, and the vertex that they count from. */
export type Run = readonly [first: number, count: number, corner: number];

/** A level as the shaders read it (material.ts, `Craft`), 16 bytes a vertex. */
export interface Block {
  /** x, y | z, edge 5 bits, hollow 5, tone 6. */
  place: Uint32Array;
  /** uv | normal 11 and 11 bits, coat 5, openness 5. */
  look: Uint32Array;
  index: Uint16Array;
  /** Of the body, what has no holes and what has some; and the glass. */
  runs: Record<'firm' | 'holed' | 'glass', Run[]>;
}

export interface Parts {
  info: ModelInfo;
  levels: Block[];
}

/** What `vehicleMask` cuts holes into. */
const HOLED: ReadonlySet<number> = new Set([Coat.decal, Coat.spin]);

/** Appends triangles to `index`, in as few runs as possible. The highest number of 16 bits means something else to some chips. */
function cut(triangles: ArrayLike<number>, index: number[]): Run[] {
  const out: Run[] = [];
  let [from, low, high] = [0, Infinity, 0];
  const close = (to: number): void => {
    if (to > from) out.push([index.length, to - from, low]);
    for (let i = from; i < to; i++) index.push(triangles[i]! - low);
  };
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
    if (Math.max(high, a, b, c) - Math.min(low, a, b, c) >= 0xffff) {
      close(i);
      [from, low, high] = [i, Infinity, 0];
    }
    [low, high] = [Math.min(low, a, b, c), Math.max(high, a, b, c)];
  }
  close(triangles.length);
  return out;
}

export function spread({ info, vertices, index }: Shape): Parts {
  const [words, short, bytes] = [new Uint32Array(vertices), new Int16Array(vertices), new Uint8Array(vertices)];
  const place = new Uint32Array(info.vertices * 2);
  const look = new Uint32Array(info.vertices * 2);
  for (let i = 0; i < info.vertices; i++) {
    const [w, s, b] = [i * (STRIDE / 4), i * (STRIDE / 2), i * STRIDE];
    place[i * 2] = words[w]!;
    place[i * 2 + 1] = (short[s + 2]! & 0xffff) | (bytes[b + 13]! << 16) | (bytes[b + 14]! << 21) | (Math.round((bytes[b + 7]! / 127) * 63) << 26);
    look[i * 2] = words[w + 4]!;
    look[i * 2 + 1] = (short[s + 4]! + FOLD) | ((short[s + 5]! + FOLD) << 11) | (bytes[b + 6]! << 22) | (bytes[b + 12]! << 27);
  }
  // The vertices of a level follow each other.
  const levels = info.levels.map(({ solid, glass }): Block => {
    const used = index.subarray(solid[0], solid[0] + solid[1] + glass[1]);
    const first = used.reduce((a, b) => Math.min(a, b));
    const end = used.reduce((a, b) => Math.max(a, b)) + 1;
    const [firm, holed]: [number[], number[]] = [[], []];
    for (let i = 0; i < solid[1]; i += 3) (HOLED.has(bytes[used[i]! * STRIDE + 6]!) ? holed : firm).push(used[i]! - first, used[i + 1]! - first, used[i + 2]! - first);
    const own: number[] = [];
    const runs = { firm: cut(firm, own), holed: cut(holed, own), glass: cut(used.subarray(solid[1]).map((i) => i - first), own) };
    // Written four bytes at a time.
    if (own.length % 2) own.push(0);
    return { place: place.slice(first * 2, end * 2), look: look.slice(first * 2, end * 2), index: Uint16Array.from(own), runs };
  });
  return { info, levels };
}

/** The two coarse levels of a model, small and soon there, and the fine ones. */
export const TIERS = ['far', 'near'] as const;
export const modelFile = (name: Model, tier: (typeof TIERS)[number]): string => `${ROOT}${name}.${tier}.craft`;

/** Plates, liveries, signs and warning labels; where dirt gathers on what flies (grime.ts). */
export const ART = { small: `${ROOT}art.s.webp`, full: `${ROOT}art.webp` };
export const GRIME = { small: `${ROOT}grime.s.webp`, full: `${ROOT}grime.webp` };
