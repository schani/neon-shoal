import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { download } from '../../download';
import type { BodyAnswer } from './bodies.worker';
import type { Fabric } from './material';

const ROOT = `${import.meta.env.BASE_URL}assets/people/`;

/** First index, index count, and the corner that index 0 stands for. */
export type Range = readonly [number, number, number];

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
  /** Leads from one state to another; the others go round and round. */
  once?: boolean;
}

/** Ranges per level of detail. */
export type Levels = readonly Range[];
/** Clothes fitted to a body, and things that hang on anybody. */
export const FITTED = ['raincoat', 'mask', 'straps', 'phones', 'sling', 'cap', 'beanie', 'glasses', 'visor', 'monocle', 'goggles', 'nightvision', 'respirator', 'rebreather', 'headset', 'collar', 'band', 'wrist', 'armL', 'armR', 'legL', 'legR', 'spine', 'frame', 'lightbar', 'dome', 'racer', 'barred', 'slits', 'temple', 'jaw', 'throat', 'nape', 'optic', 'poncho'] as const;
export const GEAR = ['umbrella', 'canopy', 'phone', 'pack', 'crate', 'bag', 'box', 'cup', 'smoke', 'tote', 'sack', 'guitar', 'parcel', 'tray', 'cart', 'broom', 'bowl', 'camera', 'cover', 'news', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans', 'purse', 'holdall', 'net', 'buns', 'beam'] as const;

export interface Avatar {
  name: string;
  sex: 'm' | 'f';
  role: string;
  /** Whether no hat fits over the hair, or one belongs to the head. */
  hat: boolean;
  /** Whether hair would come through a hood. */
  loose: boolean;
  /** Whether the raincoat has its hood up; otherwise it lies on the back. */
  hood: boolean;
  /** Whether something hangs round their knees. */
  skirt: boolean;
  /** Whether there is a picture of cut-out hair. */
  cards: boolean;
  height: number;
  /** How far above the ground their own jacket ends. */
  hem: number;
  /** Linear colour of jacket, trousers and shoes as photographed. */
  tones: readonly (readonly [number, number, number])[];
  /** The same of the skin, and of the hair, if there is any. */
  skin: readonly [number, number, number];
  tress: readonly [number, number, number] | null;
  /** Whether a hat has to hide the head. */
  bald: boolean;
  /** What jacket, trousers and shoes are made of, and how many metres of it the width of the picture shows. */
  cloth: readonly [Fabric, Fabric, Fabric];
  span: readonly [number, number, number];
  /** At rest: half the width at the hips, at the waist, how far the chest lies before the neck, half the width at the hips in a raincoat, how far the back lies behind the spine. */
  girth: readonly number[];
  /** Position and rotation of every bone at rest. */
  bind: readonly (readonly number[])[];
  lods: readonly { solid: Range; hair: Range }[];
  /** Machines that do not go with what they have on. */
  without?: readonly string[];
  /** Empty where it does not fit. */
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
  /** Total frames, then per frame one row for the pelvis position, one per moved bone, and one for the way of the body and what stands. */
  frames: number;
  motion: Uint32Array;
  /** How many avatars `mesh` holds besides what machines are worn, and their finest level in it. */
  soon: number;
  first: number;
  mesh: readonly BodyData[];
  /** How many corners and indices there are with those of finer levels and of the other avatars, and what they are. */
  size: { corners: number; indices: number };
  finer: () => Promise<BodyData>;
}
/** Position, normal, texture coordinates and bones of every corner, and the triangles. */
export interface BodyData {
  streams: readonly [Int16Array, Int8Array, Uint16Array, Uint32Array];
  /** First corner and number of those that lie together, in the order of the streams. */
  runs: readonly (readonly [number, number])[];
  index: Uint16Array;
  /** Where the index begins among all. */
  first: number;
}
/** What there is of `BodyData` in a file. */
export interface BodyFile {
  streams: Readonly<Record<string, Stream>>;
  runs: BodyData['runs'];
  first: number;
}

export interface BodyAsk {
  url: string;
  file: BodyFile;
}

interface Stream {
  at: number;
  bytes: number;
  count: number;
  size: number;
}

export const getJson = (name: string) => download(ROOT + name, (r) => r.json());
export const getBytes = (name: string) => download(ROOT + name, (r) => r.arrayBuffer());
export const getPacked = (url: string) => download(url, (r) => new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());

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

export function bodyData({ streams, runs, first }: BodyFile, bundle: ArrayBuffer): BodyData {
  const stream = unpack(streams, bundle);
  // Bones, weights and flags travel as one word each, unpacked in the shader.
  const rig = new Uint32Array(streams.position!.count * 3);
  (['bone', 'weight', 'flag'] as const).forEach((k, c) => new Uint32Array(stream(k).buffer).forEach((v, i) => (rig[i * 3 + c] = v)));
  return {
    streams: [new Int16Array(stream('position').buffer), new Int8Array(stream('normal').buffer), new Uint16Array(stream('uv').buffer).map((v) => (v * 65535) / 4095), rig],
    runs,
    index: new Uint16Array(stream('index').buffer),
    first,
  };
}

/** `bodyData` on another thread. */
function elsewhere(url: string, file: BodyFile): Promise<BodyData> {
  const worker = new Worker(new URL('./bodies.worker.ts', import.meta.url), { type: 'module' });
  worker.postMessage({ url: new URL(url, location.href).href, file } satisfies BodyAsk);
  return new Promise<BodyData>((done, fail) => {
    worker.onmessage = ({ data }: MessageEvent<BodyAnswer>) => ('error' in data ? fail(new Error(data.error)) : done(data));
  }).finally(() => worker.terminate());
}

const NONE: Levels = Array.from({ length: 6 }, () => [0, 0, 0]);
/** Machines that all of a sex wear alike, and the light in the pole of umbrellas; tools/assets/people/build.mjs writes this. */
interface Machines {
  streams: BodyFile['streams'];
  wear: Readonly<Record<Avatar['sex'], Readonly<Record<string, Levels>>>>;
  gear: Readonly<Record<string, Levels>>;
}
/** Every name with what there is of it. */
const whole = <K extends string>(names: readonly K[], some: Partial<Record<K, Levels>>): Record<K, Levels> => Object.fromEntries(names.map((k) => [k, some[k] ?? NONE])) as Record<K, Levels>;

/** What it takes to stand and move, without pictures. */
export async function loadPeople(): Promise<PeopleAssets> {
  const [info, bodies, machines, chrome, track, motion] = await Promise.all([getJson('cast/bodies.json'), getPacked(`${ROOT}cast/early.bin`), getJson('cast/chrome.json') as Promise<Machines>, getPacked(`${ROOT}cast/chrome.bin`), getJson('acts.json'), getBytes('acts.bin'), MeshoptDecoder.ready]);
  const early: BodyFile = { ...info.files.early, first: 0 };
  const late: BodyFile = { ...info.files.late, first: early.streams.index!.count };
  const [corner, first] = ['position', 'index'].map((name) => early.streams[name]!.count + late.streams[name]!.count) as [number, number];
  const { streams, wear, gear } = machines;
  const corners = streams.position!.count;
  /** After all bodies. */
  const moved = (pieces: Readonly<Record<string, Levels>>): Record<string, Levels> => Object.fromEntries(Object.entries(pieces).map(([k, l]) => [k, l.map(([at, n, base]) => [first + at, n, corner + base] as const)]));
  const rows = track.frames * track.rows;
  const frames = new Uint8Array(rows * 8);
  MeshoptDecoder.decodeVertexBuffer(frames, rows, 8, new Uint8Array(motion));
  return {
    avatars: (info.avatars as Avatar[]).map((a) => ({ ...a, wear: whole(FITTED, { ...a.wear, ...moved(wear[a.sex]), ...Object.fromEntries((a.without ?? []).map((k) => [k, NONE])) }) })),
    gear: whole(GEAR, { ...info.gear, ...moved(gear) }),
    clips: track.clips,
    parents: info.parents,
    moved: info.moved,
    scale: info.scale,
    reach: track.reach,
    frames: track.frames,
    motion: new Uint32Array(frames.buffer),
    soon: info.soon,
    first: info.first,
    mesh: [bodyData(early, bodies), bodyData({ streams, runs: [[corner, corners]], first }, chrome)],
    size: { corners: corner + corners, indices: first + streams.index!.count },
    finer: () => elsewhere(`${ROOT}cast/late.bin`, late),
  };
}

/** `large` exists for colours of heads. */
export const picture = (name: string): { small: string; full: string; large: string } => ({ small: `${ROOT}${name}.s.avif`, full: `${ROOT}${name}.avif`, large: `${ROOT}${name}.l.avif` });
