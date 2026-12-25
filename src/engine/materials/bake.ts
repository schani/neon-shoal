import { ExternalTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, type WebGPURenderer } from 'three/webgpu';

/** Next mip level as the average of four texels. */
export const MIP_WGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn averageMip(@builtin(global_invocation_id) id: vec3u) {
  var s = vec4f(0);
  for (var i = 0u; i < 4u; i++) { s += textureLoad(src, id.xy * 2u + vec2u(i & 1u, i >> 1u), 0) * 0.25; }
  textureStore(dst, id.xy, s);
}
`;
export const HALF_FLOAT_MIP_WGSL = MIP_WGSL.replace('rgba8unorm', 'rgba16float');

export const gpuDevice = (renderer: WebGPURenderer): GPUDevice => (renderer.backend as unknown as { device: GPUDevice }).device;

/** An empty RGBA8 texture, optionally layered, by default with a full mip chain, that both compute passes and materials can use. */
export function createBaked(device: GPUDevice, label: string, width: number, height: number, layers = 1, wrap = false, mips = true): { gpu: GPUTexture; map: ExternalTexture } {
  const gpu = device.createTexture({
    label,
    size: [width, height, layers],
    format: 'rgba8unorm',
    mipLevelCount: mips ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  const map = new ExternalTexture(gpu as never);
  Object.assign(map, { isArrayTexture: layers > 1 });
  map.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  map.magFilter = LinearFilter;
  if (mips) map.anisotropy = 8;
  if (wrap) map.wrapS = map.wrapT = RepeatWrapping;
  return { gpu, map };
}

/** Show another texture through a map, and give the old one up. */
export function swap(renderer: WebGPURenderer, map: ExternalTexture, gpu: GPUTexture): void {
  const old = map.sourceTexture as unknown as GPUTexture;
  // three.js keeps the views of a texture until it forgets the texture.
  (renderer.backend as unknown as { destroyTexture(t: ExternalTexture): void }).destroyTexture(map);
  map.sourceTexture = gpu as never;
  map.needsUpdate = true;
  old.destroy();
}

const layerView = (t: GPUTexture, layer: number, level: number) =>
  t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: level, mipLevelCount: 1 });

/** Prepares to fill the mip chain of every layer, as often as needed, with a compute pipeline that reads one level and writes the next. */
export function mipFiller(device: GPUDevice, pipeline: GPUComputePipeline, t: GPUTexture): (pass: GPUComputePassEncoder) => void {
  const steps: [GPUBindGroup, number, number][] = [];
  for (let layer = 0; layer < t.depthOrArrayLayers; layer++)
    for (let level = 1; level < t.mipLevelCount; level++) {
      const group = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: layerView(t, layer, level - 1) },
          { binding: 1, resource: layerView(t, layer, level) },
        ],
      });
      steps.push([group, Math.ceil(Math.max(1, t.width >> level) / 8), Math.ceil(Math.max(1, t.height >> level) / 8)]);
    }
  return (pass) => {
    pass.setPipeline(pipeline);
    for (const [group, x, y] of steps) {
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(x, y);
    }
  };
}

export const bakeMips = (device: GPUDevice, pass: GPUComputePassEncoder, pipeline: GPUComputePipeline, t: GPUTexture): void => mipFiller(device, pipeline, t)(pass);

/** Compile entry points of one shader without blocking the main thread. */
export function pipelines(device: GPUDevice, code: string, entries: readonly string[], constants: Record<string, number> = {}): Promise<GPUComputePipeline[]> {
  const module = device.createShaderModule({ code });
  return Promise.all(entries.map((entryPoint) => device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint, constants } })));
}
