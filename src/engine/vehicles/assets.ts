import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** The asset tools read this file without Vite. */
const ROOT = `${import.meta.env?.BASE_URL}assets/vehicles/`;

export const MODELS = ['sedan', 'taxi', 'police', 'van', 'bus', 'shuttle', 'tram', 'lifter', 'sampan', 'tug', 'waterTaxi', 'ferry', 'barge', 'courier', 'watcher', 'airship', 'scooter'] as const;
export type Model = (typeof MODELS)[number];
/** Loaded once the first picture is on the screen. */
export const LATE: ReadonlySet<Model> = new Set(['shuttle', 'tram', 'scooter']);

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

/** Where whoever steers a sampan sits, in its own frame: feet on the boards, the stern deck `seat` higher. */
export const HELM = { y: 0.135, z: -2.82, seat: 0.47 } as const;

/** The same on a scooter: feet on its floor, the saddle `seat` higher. */
export const RIDER = { y: 0.33, z: -0.28, seat: 0.46 } as const;

/** First index and index count. */
export type Range = readonly [number, number];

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
  /** Of this file, finest first. */
  levels: readonly { solid: Range; glass: Range }[];
  lamps: readonly Lamp[];
  /** Two corners of the cabin that its lamps light. */
  room?: readonly [Vec, Vec];
}

/** Bytes per vertex; the layout is in tools/assets/vehicles/pack.mjs. */
export const STRIDE = 20;

/** A normal, as signed shorts, from the two numbers of a file: the octahedron unfolded into a square of ±1023. */
export function unfold(a: number, b: number): [number, number, number] {
  const z = 1023 - Math.abs(a) - Math.abs(b);
  const over = Math.max(0, -z);
  const [x, y] = [a < 0 ? a + over : a - over, b < 0 ? b + over : b - over];
  const k = 32767 / Math.hypot(x, y, z);
  return [Math.round(x * k), Math.round(y * k), Math.round(z * k)];
}

export interface Shape {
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

/** A shape as the shaders read it. */
export interface Parts {
  info: ModelInfo;
  position: Float32Array;
  normal: Int16Array;
  facts: Uint32Array;
  uv: Uint16Array;
  index: Uint32Array;
}

export function spread({ info, vertices, index }: Shape): Parts {
  const n = info.vertices;
  const [short, bytes, uvs] = [new Int16Array(vertices), new Uint8Array(vertices), new Uint16Array(vertices)];
  const share = (v: number, from: number, to: number) => Math.round((v / from) * to);
  const position = new Float32Array(n * 3);
  const normal = new Int16Array(n * 4);
  const facts = new Uint32Array(n);
  const uv = new Uint16Array(n * 2);
  for (let i = 0; i < n; i++) {
    const [s, b] = [i * (STRIDE / 2), i * STRIDE];
    for (let c = 0; c < 3; c++) position[i * 3 + c] = short[s + c]! * info.step;
    normal.set(unfold(short[s + 4]!, short[s + 5]!), i * 4);
    facts[i] = (bytes[b + 6]! | (share(bytes[b + 12]!, 31, 127) << 5) | (share(bytes[b + 13]!, 31, 127) << 12) | (share(bytes[b + 14]!, 31, 63) << 19) | (bytes[b + 7]! << 25)) >>> 0;
    uv[i * 2] = uvs[s + 8]!;
    uv[i * 2 + 1] = uvs[s + 9]!;
  }
  return { info, position, normal, facts, uv, index };
}

/** The two coarse levels of a model, small and soon there, and the two fine ones. */
export const TIERS = ['far', 'near'] as const;
export const modelFile = (name: Model, tier: (typeof TIERS)[number]): string => `${ROOT}${name}.${tier}.craft`;

/** Plates, liveries, signs and warning labels; where dirt gathers on what flies (grime.ts). */
export const ART = { small: `${ROOT}art.s.webp`, full: `${ROOT}art.webp` };
export const GRIME = { small: `${ROOT}grime.s.webp`, full: `${ROOT}grime.webp` };
