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
}

/** Where whoever steers a sampan of any kind sits, in its own frame: feet on the boards, the stern deck `seat` higher. */
export const HELM = { y: 0.135, z: -2.82, seat: 0.47 } as const;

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

/** A level as the shaders read it (material.ts, `Craft`), 16 bytes a vertex. */
interface Block {
  /** x, y | z, edge 5 bits, hollow 5, tone 6. */
  place: Uint32Array;
  /** uv | normal 11 and 11 bits, coat 5, openness 5. */
  look: Uint32Array;
  /** Of the body, what has holes last, then of the glass, counted from the level's first vertex. */
  index: Uint16Array | Uint32Array;
  /** How many of them belong to what has no holes. */
  firm: number;
}

export interface Parts {
  info: ModelInfo;
  levels: Block[];
}

/** What `vehicleMask` cuts holes into. */
const HOLED: ReadonlySet<number> = new Set([Coat.decal, Coat.spin]);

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
  // The vertices of a level follow each other, so 16 bits an index do for most. Their highest value means something else to some chips.
  const levels = info.levels.map(({ solid, glass }): Block => {
    const [firm, holed]: [number[], number[]] = [[], []];
    for (let i = solid[0]; i < solid[0] + solid[1]; i += 3) (HOLED.has(bytes[index[i]! * STRIDE + 6]!) ? holed : firm).push(index[i]!, index[i + 1]!, index[i + 2]!);
    const used = index.subarray(solid[0], solid[0] + solid[1] + glass[1]);
    used.set(firm);
    used.set(holed, firm.length);
    const first = used.reduce((a, b) => Math.min(a, b));
    const end = used.reduce((a, b) => Math.max(a, b)) + 1;
    const own = used.map((i) => i - first);
    return { place: place.slice(first * 2, end * 2), look: look.slice(first * 2, end * 2), index: end - first < 0x10000 ? Uint16Array.from(own) : own, firm: firm.length };
  });
  return { info, levels };
}

/** The two coarse levels of a model, small and soon there, and the fine ones. */
export const TIERS = ['far', 'near'] as const;
export const modelFile = (name: Model, tier: (typeof TIERS)[number]): string => `${ROOT}${name}.${tier}.craft`;

/** Plates, liveries, signs and warning labels; where dirt gathers on what flies (grime.ts). */
export const ART = { small: `${ROOT}art.s.webp`, full: `${ROOT}art.webp` };
export const GRIME = { small: `${ROOT}grime.s.webp`, full: `${ROOT}grime.webp` };
