import type { NodeMaterial, Scene, WebGPURenderer } from 'three/webgpu';
import { beforeEach, expect, it, vi } from 'vitest';
import type { MeshChunk } from '../src/engine';
import { type Stream, STREAMS } from '../src/engine/geometry/meshWriter';
import { CityGeometry } from '../src/engine/scene-gpu/cityGeometry';
import type { Draw } from '../src/engine/scene-gpu/clusters';
import { GrowBuffer } from '../src/engine/scene-gpu/growBuffer';

const MiB = 2 ** 20;

/** A graphics chip that refuses what a real one would. */
function chip(limit: number) {
  const sizes = new Map<string, number>();
  const device = {
    limits: { maxBufferSize: 256 * MiB, maxStorageBufferBindingSize: limit },
    createBuffer: ({ label, size, usage }: { label: string; size: number; usage: number }) => {
      if (size > (usage & GPUBufferUsage.STORAGE ? limit : 256 * MiB)) throw new Error(`${label}: ${size / MiB} MiB cannot be bound`);
      sizes.set(label, size);
      return { size, usage, destroy() {} };
    },
    createCommandEncoder: () => ({ copyBufferToBuffer() {}, clearBuffer() {}, beginComputePass: () => ({ setPipeline() {}, setBindGroup() {}, dispatchWorkgroups() {}, dispatchWorkgroupsIndirect() {}, end() {} }), finish() {} }),
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBindGroup: () => ({}),
    queue: { submit() {}, writeBuffer() {} },
  };
  return { device: device as unknown as GPUDevice, sizes };
}

beforeEach(() => {
  vi.stubGlobal('GPUBufferUsage', { MAP_READ: 1, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256 });
  vi.stubGlobal('Worker', class { postMessage() {} });
});

it('grows a buffer up to what the chip can bind, and no further', () => {
  const { device } = chip(128 * MiB);
  const b = new GrowBuffer(device, 'Indices', GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, 4 * MiB);
  for (let need = 100_000 * 12; need <= 128 * MiB; need += 10_000 * 12) {
    b.reserve(need);
    expect(b.buffer.size).toBeGreaterThanOrEqual(need);
  }
  expect(b.limit).toBe(128 * MiB);
});

it('leaves out houses that the chip cannot hold and draws the rest', () => {
  const { device, sizes } = chip(8 * MiB);
  const renderer = { backend: { device, get: () => ({}) } } as unknown as WebGPURenderer;
  let look = () => {};
  const views = { each: (fn: (v: unknown) => void) => (look = () => fn(view)) };
  const depths = { forget() {}, buffer: {}, lens: { toArray() {} }, was: { toArray() {} } };
  const city = new CityGeometry(renderer, { add() {} } as unknown as Scene, {} as Record<Draw, NodeMaterial>, views as never, depths as never, { still: true } as never);
  const at = { elements: Array(16).fill(0) };
  const matrix = { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] };
  const view = { kind: 'main', width: 1, height: 1, zoom: 1, scale: 1, ortho: false, camera: { projectionMatrix: matrix, matrixWorldInverse: matrix, matrixWorld: at } };
  /** 20,000 triangles, 234 KiB of indices when drawn. */
  const house = (seed: number): Partial<Record<Stream, MeshChunk>> => {
    const [vertices, corners] = [3000, 60_000];
    return {
      [STREAMS[0]!]: {
        vertices,
        position: Float32Array.from({ length: vertices * 3 }, (_, i) => ((i * 7 + seed) % 97) / 10),
        uv: new Float32Array(vertices * 2),
        normal: new Int8Array(vertices * 4),
        tint: new Uint8Array(vertices * 4),
        data: new Uint32Array(vertices),
        part: new Uint32Array(vertices),
        index: Uint16Array.from({ length: corners }, (_, i) => (i * 13) % vertices),
      } as unknown as MeshChunk,
    };
  };
  // One that 16-bit indices cannot reach is refused and takes no room, however often it is tried.
  const huge = { [STREAMS[0]!]: { ...house(0)[STREAMS[0]!]!, vertices: 65_537 } };
  const before = new Map(sizes);
  for (let i = 0; i < 100; i++) expect(() => city.set(1000, huge)).toThrow('65537 vertices');
  expect(sizes).toEqual(before);
  let held = 0;
  while (!city.full && held < 100) {
    city.set(held, house(held));
    look();
    if (!city.full) held++;
  }
  expect(held).toBe(Math.floor((8 * MiB) / (20_000 * 12)));
  expect(sizes.get('City indices')).toBeLessThanOrEqual(8 * MiB);
  // The one that found no place goes, and with another gone there is room again.
  city.set(held, null);
  city.set(0, null);
  expect(city.full).toBe(false);
  city.set(held, house(held));
  look();
  expect(city.full).toBe(false);
});
