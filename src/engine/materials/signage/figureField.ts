import type { ExternalTexture } from 'three/webgpu';
import { createBaked, pipelines } from '../bake';
import { bend, NEON_DRAWINGS, NEON_SHEET } from './figures';

/** Texels across a drawing. It hangs high: from the closest one can stand, more would not show. */
export const NEON_TEXELS = 384;
/** Distance over which the stored value falls to 1/e, as a share of the square. */
export const NEON_FALL = 0.03;

const code = /* wgsl */ `
@group(0) @binding(0) var<storage, read> lines: array<vec4f>;
@group(0) @binding(1) var<storage, read> spans: array<vec2u>;
@group(0) @binding(2) var sheet: texture_storage_2d_array<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn draw(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec2f(id.xy) + 0.5) / ${NEON_TEXELS}.0; var v = vec4f(0);
  for (var c = 0u; c < 4u; c++) {
    let span = spans[id.z * 4u + c]; var best = 1e3;
    for (var i = span.x; i < span.y; i++) {
      let a = lines[i].xy; let d = lines[i].zw - a; let q = p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-12), 0.0, 1.0); best = min(best, dot(q, q));
    }
    v[c] = exp(-sqrt(best) / ${NEON_FALL});
  }
  textureStore(sheet, id.xy, id.z, v);
}
`;

/** How far the closest tube of each group is, for all drawings. */
export function neonField(device: GPUDevice): { map: ExternalTexture; ready: Promise<void> } {
  const { places, layers } = NEON_SHEET;
  const { gpu, map } = createBaked(device, 'neon figures', NEON_TEXELS, NEON_TEXELS, layers, true, false);
  const lines: number[] = [];
  const spans = new Uint32Array(layers * 8);
  NEON_DRAWINGS.forEach(({ kind, groups }, i) => {
    const { layer, first } = places[i]!;
    groups.forEach((g, k) => {
      const from = lines.length / 4;
      // A band goes on over the edges of its square.
      for (const by of kind === 'band' ? [-1, 0, 1] : [0]) for (const l of g.lines) lines.push(...bend(l).map((v, j) => v / 1000 + (j % 2 ? 0 : by)));
      spans.set([from, lines.length / 4], (layer * 4 + first + k) * 2);
    });
  });
  const buffer = (data: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>): GPUBuffer => {
    const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, data);
    return b;
  };
  const [drawn, where] = [buffer(new Float32Array(lines)), buffer(spans)];
  const ready = pipelines(device, code, ['draw']).then(([draw]) => {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(draw!);
    pass.setBindGroup(0, device.createBindGroup({ layout: draw!.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: drawn } }, { binding: 1, resource: { buffer: where } }, { binding: 2, resource: gpu.createView({ dimension: '2d-array', mipLevelCount: 1 }) }] }));
    pass.dispatchWorkgroups(NEON_TEXELS / 8, NEON_TEXELS / 8, layers);
    pass.end();
    device.queue.submit([encoder.finish()]);
    drawn.destroy();
    where.destroy();
  });
  return { map, ready };
}
