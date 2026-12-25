import type { Quality } from './quality';

const LOOPS = 4096;
const GROUPS = 4096;
/** Eight operations a loop. */
const WORK = GROUPS * 64 * LOOPS * 8;
/** Milliseconds to go on for: a GPU that slept takes a while to reach its speed. */
const LONG = 100;
/** Operations per second that High takes: an M2 Max does 2.2e12, an M1 about a fifth of that. */
const ENOUGH = 0.9e12;

const WGSL = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> kept: vec4f;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  var a = vec4f(0.1, 0.2, 0.3, 0.4) + f32(id.x) * 1e-7; let b = a.wzyx;
  for (var i = 0; i < ${LOOPS}; i++) { a = a * b + a.yzwx; a = fract(a); }
  if (a.x == 7.0) { kept = a; }
}`;

/** The quality for somebody who has not chosen one, by how fast this GPU does a known amount of arithmetic. */
export async function gauge(device: GPUDevice): Promise<Quality> {
  if (((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4) return 'performance';
  const pipeline = await device.createComputePipelineAsync({ layout: 'auto', compute: { module: device.createShaderModule({ label: 'Gauge', code: WGSL }) } });
  const kept = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: kept } }] });
  let best = Infinity;
  for (const end = performance.now() + LONG; performance.now() < end; ) {
    const encoder = device.createCommandEncoder({ label: 'Gauge' });
    const pass = encoder.beginComputePass({ label: 'Gauge' });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.dispatchWorkgroups(GROUPS);
    pass.end();
    const start = performance.now();
    device.queue.submit([encoder.finish()]);
    await device.queue.onSubmittedWorkDone();
    best = Math.min(best, performance.now() - start);
  }
  kept.destroy();
  return WORK / (best / 1000) < ENOUGH ? 'performance' : 'high';
}
