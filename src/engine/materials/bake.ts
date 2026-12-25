import { ExternalTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type WebGPURenderer } from 'three/webgpu';
import { LAYERS, MIP_WGSL, PATTERN_WGSL } from './wgsl/patterns';

const SURFACE_SIZE = 1024;
const TONE_SIZE = 512;

export const gpuDevice = (renderer: WebGPURenderer): GPUDevice => (renderer.backend as unknown as { device: GPUDevice }).device;

/** An empty RGBA8 texture, optionally layered, with a full mip chain, that both compute passes and materials can use. */
export function createBaked(device: GPUDevice, label: string, width: number, height: number, layers = 1, wrap = false): { gpu: GPUTexture; map: ExternalTexture } {
  const gpu = device.createTexture({
    label,
    size: [width, height, layers],
    format: 'rgba8unorm',
    mipLevelCount: Math.floor(Math.log2(Math.max(width, height))) + 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const map = new ExternalTexture(gpu as never);
  Object.assign(map, { isArrayTexture: layers > 1 });
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 8;
  if (wrap) map.wrapS = map.wrapT = RepeatWrapping;
  return { gpu, map };
}

const layerView = (t: GPUTexture, layer: number, level: number) =>
  t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: level, mipLevelCount: 1 });

/** Fill the mip chain of every layer with a compute pipeline that reads one level and writes the next. */
export function bakeMips(device: GPUDevice, pass: GPUComputePassEncoder, pipeline: GPUComputePipeline, t: GPUTexture): void {
  pass.setPipeline(pipeline);
  for (let layer = 0; layer < t.depthOrArrayLayers; layer++)
    for (let level = 1; level < t.mipLevelCount; level++) {
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: layerView(t, layer, level - 1) },
            { binding: 1, resource: layerView(t, layer, level) },
          ],
        }),
      );
      pass.dispatchWorkgroups(Math.ceil(Math.max(1, t.width >> level) / 8), Math.ceil(Math.max(1, t.height >> level) / 8));
    }
}

/** Compile entry points of one shader without blocking the main thread. */
export function pipelines(device: GPUDevice, code: string, entries: readonly string[], constants: Record<string, number> = {}): Promise<GPUComputePipeline[]> {
  const module = device.createShaderModule({ code });
  return Promise.all(entries.map((entryPoint) => device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint, constants } })));
}

/** Procedural PBR arrays. `surface`: normal.xy, roughness, height. `tone`: value, hue shift, occlusion, wear order. */
export class SurfaceTextures {
  readonly surface: ExternalTexture;
  readonly tone: ExternalTexture;
  /** Resolves once every layer is baked. */
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const device = gpuDevice(renderer);
    const surface = createBaked(device, 'surface', SURFACE_SIZE, SURFACE_SIZE, LAYERS.length, true);
    const tone = createBaked(device, 'tone', TONE_SIZE, TONE_SIZE, LAYERS.length, true);
    this.surface = surface.map;
    this.tone = tone.map;
    this.ready = bake(device, surface.gpu, tone.gpu);
  }
}

async function bake(device: GPUDevice, surface: GPUTexture, tone: GPUTexture): Promise<void> {
  const [[evaluate, resolve, resolveTone], [surfaceMip, averageMip]] = await Promise.all([
    pipelines(device, PATTERN_WGSL, ['evaluate', 'resolve', 'resolveTone']),
    pipelines(device, MIP_WGSL, ['surfaceMip', 'averageMip']),
  ]);
  const texels = SURFACE_SIZE * SURFACE_SIZE;
  const height = device.createBuffer({ size: texels * 4, usage: GPUBufferUsage.STORAGE });
  const masks = device.createBuffer({ size: texels * 8, usage: GPUBufferUsage.STORAGE });
  const jobs = LAYERS.map((l, i) => {
    const job = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    const map = job.getMappedRange();
    new Uint32Array(map).set([i, SURFACE_SIZE]);
    new Float32Array(map).set([l.size, l.relief], 2);
    job.unmap();
    return job;
  });
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  const run = (pipeline: GPUComputePipeline, resources: Record<number, GPUBuffer | GPUTextureView>, size: number) => {
    pass.setPipeline(pipeline);
    const entries = Object.entries(resources).map(([binding, r]) => ({ binding: Number(binding), resource: r instanceof GPUBuffer ? { buffer: r } : r }));
    pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries }));
    pass.dispatchWorkgroups(size / 8, size / 8);
  };
  jobs.forEach((job, layer) => {
    run(evaluate!, { 0: job, 1: height, 2: masks }, SURFACE_SIZE);
    run(resolve!, { 0: job, 1: height, 2: masks, 3: layerView(surface, layer, 0) }, SURFACE_SIZE);
    run(resolveTone!, { 0: job, 1: height, 2: masks, 4: layerView(tone, layer, 0) }, TONE_SIZE);
  });
  bakeMips(device, pass, surfaceMip!, surface);
  bakeMips(device, pass, averageMip!, tone);
  pass.end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  for (const b of [height, masks, ...jobs]) b.destroy();
}
