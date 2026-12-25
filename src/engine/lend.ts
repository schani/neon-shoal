import type { BufferAttribute, WebGPURenderer } from 'three/webgpu';
import { gpuDevice } from './materials/bake';

/** Let a three.js attribute stand for `buffer`. Its own array stays empty, so the data takes no memory on the CPU. */
export function lend<T extends BufferAttribute>(renderer: WebGPURenderer, attribute: T, buffer: GPUBuffer): T {
  (renderer.backend as unknown as { get(o: object): { buffer?: GPUBuffer } }).get(attribute).buffer = buffer;
  return attribute;
}

/** Moves the data of a still attribute (or index) to the GPU and forgets it here. Not for plain 8 or 16 bit numbers, which three.js would widen. */
export function handOver(renderer: WebGPURenderer, attribute: BufferAttribute, label: string): void {
  const { array, count, itemSize } = attribute;
  const { VERTEX, INDEX, COPY_DST, COPY_SRC } = GPUBufferUsage;
  const buffer = gpuDevice(renderer).createBuffer({ label, size: Math.ceil(array.byteLength / 4) * 4, usage: VERTEX | INDEX | COPY_DST | COPY_SRC, mappedAtCreation: true });
  new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
  buffer.unmap();
  attribute.array = new (array.constructor as Uint32ArrayConstructor)(itemSize);
  // Draws still have to know how much there is.
  Object.assign(attribute, { count });
  lend(renderer, attribute, buffer);
}
