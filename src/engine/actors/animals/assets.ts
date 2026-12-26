import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { download } from '../../download';
import { type Levels, unpack } from '../people/assets';
import type { Joints } from './rig';
import joints from './joints.json';

export type Breed = keyof typeof joints;
export const JOINTS = joints as unknown as Readonly<Record<Breed, Joints>>;
export const BREEDS = Object.keys(joints) as Breed[];
/** Those that have a picture, in its order. */
export const PICTURED: readonly Breed[] = BREEDS.filter((b) => b !== 'robot');

/** What it may wear: a collar, a tag in its ear, a hind leg of metal from the knee down. */
export const GEAR = ['collar', 'tag', 'leg'] as const;
export type Gear = (typeof GEAR)[number];
/** Triangles of a body near by, further and far off; those the hairs above it stand on, and its whiskers; and what it wears. */
export type Part = 'near' | 'middle' | 'far' | 'shells' | 'whiskers' | Gear;

interface Model {
  /** First index and how many. */
  parts: Partial<Record<Part, readonly [number, number]>>;
  vertices: readonly [number, number];
  indices: readonly [number, number];
}

export interface AnimalAssets {
  /** Metres of hair that the largest stored length stands for. */
  hair: number;
  shapes: Readonly<Record<Breed, Partial<Record<Part, BufferGeometry>>>>;
}

const ROOT = `${import.meta.env.BASE_URL}assets/animals/`;
export const picture = (breed: Breed): { small: string; full: string } => ({ small: `${ROOT}${breed}.s.avif`, full: `${ROOT}${breed}.avif` });

export async function loadAnimals(): Promise<AnimalAssets> {
  const [info, bundle] = await Promise.all([download(`${ROOT}animals.json`, (r) => r.json()), download(`${ROOT}animals.bin`, (r) => r.arrayBuffer()), MeshoptDecoder.ready]);
  const stream = unpack(info.streams, bundle);
  const [position, normal, uv, bone, weight, flow] = [new Int16Array(stream('position').buffer), new Int8Array(stream('normal').buffer), new Uint16Array(stream('uv').buffer), stream('bone'), stream('weight'), new Int8Array(stream('flow').buffer)];
  const index = new Uint16Array(stream('index').buffer);
  const shapes = Object.fromEntries(
    Object.entries(info.models as Record<Breed, Model>).map(([breed, { parts, vertices: [first, count], indices: [from, all] }]) => {
      const cut = <A extends Int16Array | Int8Array | Uint16Array | Uint8Array>(a: A, size: number, normalized = true) => new BufferAttribute(a.slice(first * size, (first + count) * size), size, normalized);
      const attributes = { position: cut(position, 4), normal: cut(normal, 4), uv: cut(uv, 2), bone: cut(bone, 4, false), weight: cut(weight, 4), flow: cut(flow, 4) };
      const corners = new BufferAttribute(index.slice(from, from + all), 1);
      const shape = ([at, n]: readonly [number, number]): BufferGeometry => {
        const g = new BufferGeometry();
        for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
        g.setIndex(corners);
        g.setDrawRange(at, n);
        return g;
      };
      return [breed, Object.fromEntries(Object.entries(parts).map(([k, range]) => [k, shape(range!)]))];
    }),
  ) as AnimalAssets['shapes'];
  return { hair: info.hair, shapes };
}

export type Bird = 'gull' | 'pigeon';

/** `scale`: skeleton units that a stored position of 1 stands for. One geometry per level of detail. */
export async function loadBirds(): Promise<{ scale: number; shapes: Readonly<Record<Bird, readonly BufferGeometry[]>> }> {
  const [info, bundle] = await Promise.all([download(`${ROOT}birds.json`, (r) => r.json()), download(`${ROOT}birds.bin`, (r) => r.arrayBuffer()), MeshoptDecoder.ready]);
  const stream = unpack(info.streams, bundle);
  const index = new BufferAttribute(new Uint32Array(stream('index').buffer), 1);
  const shapes = Object.fromEntries(
    Object.entries(info.models as Record<Bird, Levels>).map(([name, levels]) => {
      const attributes = {
        position: new BufferAttribute(new Int16Array(stream(`${name}.position`).buffer), 4, true),
        normal: new BufferAttribute(new Int8Array(stream(`${name}.normal`).buffer), 4, true),
        uv: new BufferAttribute(new Uint16Array(stream(`${name}.uv`).buffer), 2, true),
        rig: new BufferAttribute(stream(`${name}.rig`), 4),
      };
      return [name, levels.map(([first, count]) => {
        const g = new BufferGeometry();
        for (const [k, a] of Object.entries(attributes)) g.setAttribute(k, a);
        g.setIndex(index);
        g.setDrawRange(first, count);
        return g;
      })];
    }),
  ) as Record<Bird, BufferGeometry[]>;
  return { scale: info.scale, shapes };
}
