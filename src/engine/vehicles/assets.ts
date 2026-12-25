import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const ROOT = '/assets/vehicles/';

export const MODELS = ['sedan', 'taxi', 'police', 'van', 'bus', 'lifter', 'sampan', 'tug', 'waterTaxi', 'ferry', 'barge', 'courier', 'watcher', 'airship'] as const;
export type Model = (typeof MODELS)[number];

export type LampKind = 'head' | 'tail' | 'lift' | 'jet' | 'sign' | 'strobe' | 'search' | 'beacon' | 'work' | 'cabin' | 'lantern' | 'mast' | 'port' | 'starboard' | 'deck' | 'beam' | 'stern' | 'marker' | 'screen';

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

/** First index and index count. */
export type Range = readonly [number, number];

export interface ModelInfo {
  /** Width, height, length. */
  size: Vec;
  /** Metres that a stored position of 1 stands for. */
  scale: number;
  vertices: number;
  indices: number;
  /** Bytes of vertices, which come before the indices. */
  split: number;
  /** Finest first. */
  levels: readonly { solid: Range; glass: Range }[];
  lamps: readonly Lamp[];
  /** Two corners of the cabin that its lamps light. */
  room?: readonly [Vec, Vec];
}

/** Bytes per vertex; the layout is in tools/assets/vehicles/pack.mjs. */
export const STRIDE = 24;

const get = async (name: string): Promise<Response> => {
  const r = await fetch(ROOT + name);
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  return r;
};

export interface Shape {
  info: ModelInfo;
  vertices: ArrayBuffer;
  index: Uint32Array;
}

/** Reads a model file: the length of its numbers, the numbers as JSON, vertices, indices. */
export async function unpack(file: ArrayBuffer): Promise<Shape> {
  await MeshoptDecoder.ready;
  const body = 4 + new DataView(file).getUint32(0, true);
  const info = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, body - 4))) as ModelInfo;
  const vertices = new Uint8Array(info.vertices * STRIDE);
  MeshoptDecoder.decodeVertexBuffer(vertices, info.vertices, STRIDE, new Uint8Array(file, body, info.split));
  const index = new Uint8Array(info.indices * 4);
  MeshoptDecoder.decodeIndexBuffer(index, info.indices, 4, new Uint8Array(file, body + info.split));
  return { info, vertices: vertices.buffer, index: new Uint32Array(index.buffer) };
}

export const loadModel = async (name: Model): Promise<Shape> => unpack(await (await get(`${name}.craft`)).arrayBuffer());

/** Plates, liveries, signs and warning labels. */
export const ART = { small: `${ROOT}art.s.webp`, full: `${ROOT}art.webp` };
