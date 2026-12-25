import type { BufferAttribute, WebGPURenderer } from 'three/webgpu';

/** Let a three.js attribute stand for `buffer`. Its own array stays empty, so the data takes no memory on the CPU. */
export function lend<T extends BufferAttribute>(renderer: WebGPURenderer, attribute: T, buffer: GPUBuffer): T {
  (renderer.backend as unknown as { get(o: object): { buffer?: GPUBuffer } }).get(attribute).buffer = buffer;
  return attribute;
}
