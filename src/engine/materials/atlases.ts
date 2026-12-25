import type { ExternalTexture, WebGPURenderer } from 'three/webgpu';
import { bakeMips, createBaked, gpuDevice, pipelines } from './bake';
import { drawInteriors, INTERIOR_SIZE } from './interiorArt';
import { drawSignAtlas } from './signArt';
import { loadSignFonts } from './signFonts';
import { ATLAS_SIZE, SIGN_RECTS } from './signs';
import { MIP_WGSL } from './wgsl/patterns';
import { SIGN_BAKE_WGSL, SIGN_MIP_WGSL } from './wgsl/signBake';

const upload = (device: GPUDevice, source: OffscreenCanvas, texture: GPUTexture) =>
  device.queue.copyExternalImageToTexture({ source, flipY: true }, { texture, premultipliedAlpha: true }, [source.width, source.height]);

/** Hand-drawn artwork: signs (tint tube, companion tube, lit panel, halo) and the insides of rooms. */
export class ArtAtlases {
  readonly signs: ExternalTexture;
  readonly interiors: ExternalTexture;
  readonly ready: Promise<void>;

  constructor(renderer: WebGPURenderer) {
    const device = gpuDevice(renderer);
    const signs = createBaked(device, 'signs', ATLAS_SIZE, ATLAS_SIZE);
    const interiors = createBaked(device, 'interiors', INTERIOR_SIZE, INTERIOR_SIZE);
    this.signs = signs.map;
    this.interiors = interiors.map;
    this.ready = Promise.all([bakeSigns(device, signs.gpu), bakeInteriors(device, interiors.gpu)]).then(() => {});
  }
}

async function bakeInteriors(device: GPUDevice, target: GPUTexture): Promise<void> {
  const [mip] = await pipelines(device, MIP_WGSL, ['averageMip']);
  upload(device, drawInteriors(), target);
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  bakeMips(device, pass, mip!, target);
  pass.end();
  device.queue.submit([encoder.finish()]);
}

async function bakeSigns(device: GPUDevice, target: GPUTexture): Promise<void> {
  const [stages, [mip]] = await Promise.all([
    pipelines(device, SIGN_BAKE_WGSL, ['gather', 'blurX', 'blurY', 'compose']),
    pipelines(device, SIGN_MIP_WGSL, ['signMip']),
    loadSignFonts(),
  ]);
  const art = device.createTexture({
    size: [ATLAS_SIZE, ATLAS_SIZE],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  upload(device, drawSignAtlas(), art);
  const quarter = (ATLAS_SIZE / 4) ** 2 * 4;
  const [a, b] = [0, 1].map(() => device.createBuffer({ size: quarter, usage: GPUBufferUsage.STORAGE })) as [GPUBuffer, GPUBuffer];
  const slots = SIGN_RECTS.map((r) => {
    const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM, mappedAtCreation: true });
    new Uint32Array(buffer.getMappedRange()).set([r.x, ATLAS_SIZE - r.y - r.h, r.w, r.h]);
    buffer.unmap();
    return { buffer, r };
  });
  const uses = [[0, 1, 2], [0, 2, 3], [0, 2, 3], [0, 1, 2, 4]] as const;
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginComputePass();
  stages.forEach((pipeline, i) => {
    pass.setPipeline(pipeline);
    const px = i < 3 ? 32 : 8;
    for (const { buffer, r } of slots) {
      const all: GPUBindingResource[] = [{ buffer }, art.createView(), { buffer: a }, { buffer: b }, target.createView({ mipLevelCount: 1 })];
      pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: uses[i]!.map((binding) => ({ binding, resource: all[binding]! })) }));
      pass.dispatchWorkgroups(Math.ceil(r.w / px), Math.ceil(r.h / px));
    }
  });
  bakeMips(device, pass, mip!, target);
  pass.end();
  device.queue.submit([encoder.finish()]);
  await device.queue.onSubmittedWorkDone();
  art.destroy();
  for (const x of [a, b, ...slots.map((s) => s.buffer)]) x.destroy();
}
