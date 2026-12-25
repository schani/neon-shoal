import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { bakeMips, createBaked, gpuDevice, pipelines } from './bake';
import { LEAF_BAKE_WGSL } from './wgsl/leaf';
import { MIP_WGSL } from './wgsl/patterns';

const SIZE = 512;

/** What a leaf card shows. cluster: a ragged bush. grass: blades or reeds from the stem edge. frond: one leaf along v. blossom: ivy and flowers. */
export const LEAF_KINDS = ['cluster', 'grass', 'frond', 'blossom'] as const;
export type LeafKind = (typeof LEAF_KINDS)[number];

/** `seed` for Mat.leaf: the kind sits in the quarter, `rnd` (0..1) picks the species and its variation. */
export const leafSeed = (kind: LeafKind, rnd: number): number => (LEAF_KINDS.indexOf(kind) + 0.02 + rnd * 0.96) / 4;

/** Twelve cut-outs: distance to the edge, value, accent (petals, berries), lean. */
export class LeafTextures {
  readonly map: ExternalTexture;
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const device = gpuDevice(renderer);
    const { gpu, map } = createBaked(device, 'leaves', SIZE, SIZE, 12);
    this.map = map;
    this.ready = Promise.all([pipelines(device, LEAF_BAKE_WGSL, ['leafCard']), pipelines(device, MIP_WGSL, ['averageMip'])]).then(([[card], [mip]]) => {
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(card!);
      pass.setBindGroup(0, device.createBindGroup({ layout: card!.getBindGroupLayout(0), entries: [{ binding: 0, resource: gpu.createView({ dimension: '2d-array', mipLevelCount: 1 }) }] }));
      pass.dispatchWorkgroups(SIZE / 8, SIZE / 8, 12);
      bakeMips(device, pass, mip!, gpu);
      pass.end();
      device.queue.submit([encoder.finish()]);
    });
  }
}
