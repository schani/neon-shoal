import { pipelines } from '../materials/bake';

/** color: sRGB colour with a linear fourth channel. mask: up to four linear channels. normal: xy of a tangent normal. gray: one linear channel. */
export type TextureKind = 'color' | 'mask' | 'normal' | 'gray';
const KINDS: readonly TextureKind[] = ['color', 'mask', 'normal', 'gray'];

const FORMATS: Record<TextureKind, { block: GPUTextureFormat; plain: GPUTextureFormat; bytes: number }> = {
  color: { block: 'bc7-rgba-unorm-srgb', plain: 'rgba8unorm-srgb', bytes: 16 },
  mask: { block: 'bc7-rgba-unorm', plain: 'rgba8unorm', bytes: 16 },
  normal: { block: 'bc5-rg-unorm', plain: 'rgba8unorm', bytes: 16 },
  gray: { block: 'bc4-r-unorm', plain: 'rgba8unorm', bytes: 8 },
};

const canCompress = (device: GPUDevice): boolean => device.features.has('texture-compression-bc');
export const arrayFormat = (device: GPUDevice, kind: TextureKind): GPUTextureFormat => FORMATS[kind][canCompress(device) ? 'block' : 'plain'];

/** Bytes one layer takes on the GPU, mips included. */
export const layerBytes = (device: GPUDevice, kind: TextureKind, size: number): number => ((canCompress(device) ? FORMATS[kind].bytes / 16 : 4) * size * size * 4) / 3;

const COMMON = /* wgsl */ `
override KIND: u32 = 0u;
override PLAIN: bool = false;
fn toLinear(c: vec3f) -> vec3f { return select(pow((max(c, vec3f(0)) + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(1e-6)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
`;

/** Picture to working copy at the array's size, and the mip chain, both in linear light. */
const LEVELS_WGSL = /* wgsl */ `
${COMMON}
struct Job { planes: f32, flip: f32, cutout: f32, glow: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> job: Job;
@group(0) @binding(3) var smooth_: sampler;

@compute @workgroup_size(8, 8) fn unpack(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2f(textureDimensions(dst)); if (any(vec2f(id.xy) >= size)) { return; }
  var uv = (vec2f(id.xy) + 0.5) / size; if (job.flip > 0.5) { uv.y = 1.0 - uv.y; }
  var c: vec4f;
  if (job.planes > 1.5) {
    c = vec4f(0.0, 0.0, 0.0, 1.0); let half_ = 0.5 / f32(textureDimensions(src).x);
    for (var i = 0; i < i32(job.planes); i++) { let x = clamp(uv.x / job.planes, half_, 1.0 / job.planes - half_) + f32(i) / job.planes; c[i] = textureSampleLevel(src, smooth_, vec2f(x, uv.y), 0.0).g; }
  } else { c = textureSampleLevel(src, smooth_, uv, 0.0); }
  if (KIND == 0u) { c = vec4f(toLinear(c.rgb), c.a); }
  textureStore(dst, id.xy, c);
}

@compute @workgroup_size(8, 8) fn halve(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let last = textureDimensions(src) - 1u; let p = id.xy * 2u;
  let a = textureLoad(src, min(p, last), 0); let b = textureLoad(src, min(p + vec2u(1, 0), last), 0); let c = textureLoad(src, min(p + vec2u(0, 1), last), 0); let d = textureLoad(src, min(p + 1u, last), 0);
  var m = (a + b + c + d) * 0.25;
  if (job.cutout > 0.5) {
    // Colour from the opaque texels only, and edges kept firm so that thin shapes survive minification.
    let w = max(vec4f(a.a, b.a, c.a, d.a), vec4f(1e-3)); m = vec4f((a.rgb * w.x + b.rgb * w.y + c.rgb * w.z + d.rgb * w.w) / dot(w, vec4f(1)), clamp((m.a - 0.5) * 1.18 + 0.54, 0.0, 1.0));
  }
  if (job.glow > 0.5) {
    let e = vec4f(a.a, b.a, c.a, d.a) * vec4f(a.a, b.a, c.a, d.a); let w = e + 0.004; m = vec4f((a.rgb * w.x + b.rgb * w.y + c.rgb * w.z + d.rgb * w.w) / dot(w, vec4f(1)), sqrt(dot(e, vec4f(0.25))));
  }
  textureStore(dst, id.xy, m);
}`;

const ENCODE_WGSL = /* wgsl */ `
${COMMON}
struct Level { size: u32, offset: u32, stride: u32, pad: u32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@group(0) @binding(2) var<uniform> level: Level;

fn texel(p: vec2u) -> vec4f {
  let c = clamp(textureLoad(src, min(p, vec2u(level.size - 1u)), 0), vec4f(0), vec4f(1));
  if (KIND == 0u) { return vec4f(toSrgb(c.rgb), c.a); }
  return c;
}

var<private> bits: array<u32, 4>;
var<private> cursor: u32;
fn put(v: u32, n: u32) {
  let w = cursor >> 5u; let s = cursor & 31u; bits[w] |= v << s;
  if (s + n > 32u) { bits[w + 1u] |= v >> (32u - s); }
  cursor += n;
}

struct Line { a: vec4f, b: vec4f }
var<private> px: array<vec4f, 16>;

/** Longest axis through the block's colours, clipped to their extent. */
fn axisFit(m: vec4f) -> Line {
  var mean = vec4f(0); var lo = vec4f(1); var hi = vec4f(0);
  for (var i = 0; i < 16; i++) { mean += px[i]; lo = min(lo, px[i]); hi = max(hi, px[i]); }
  mean /= 16.0;
  var c0 = vec4f(0); var c1 = vec4f(0); var c2 = vec4f(0); var c3 = vec4f(0);
  for (var i = 0; i < 16; i++) { let d = (px[i] - mean) * m; c0 += d * d.x; c1 += d * d.y; c2 += d * d.z; c3 += d * d.w; }
  var v = (hi - lo) * m + vec4f(1e-5, 2e-5, 1e-5, 0.0) * m;
  // The box diagonal has the wrong sign for channels that fall while others rise.
  if (c1.x < 0.0) { v.x = -v.x; } if (c1.z < 0.0) { v.z = -v.z; } if (c1.w < 0.0) { v.w = -v.w; }
  for (var k = 0; k < 4; k++) { let n = c0 * v.x + c1 * v.y + c2 * v.z + c3 * v.w; let l = length(n); if (l < 1e-9) { break; } v = n / l; }
  v = v / max(length(v), 1e-6);
  var t0 = 1e3; var t1 = -1e3;
  for (var i = 0; i < 16; i++) { let t = dot((px[i] - mean) * m, v); t0 = min(t0, t); t1 = max(t1, t); }
  return Line(clamp(mean + v * t0, vec4f(0), vec4f(1)), clamp(mean + v * t1, vec4f(0), vec4f(1)));
}

/** Best end points for given positions along the line. */
fn refit(l: Line, w: ptr<function, array<f32, 16>>) -> Line {
  var aa = 0.0; var ab = 0.0; var bb = 0.0; var pa = vec4f(0); var pb = vec4f(0);
  for (var i = 0; i < 16; i++) { let t = (*w)[i]; let s = 1.0 - t; aa += s * s; ab += s * t; bb += t * t; pa += px[i] * s; pb += px[i] * t; }
  let det = aa * bb - ab * ab; if (det < 1e-4) { return l; }
  return Line(clamp((pa * bb - pb * ab) / det, vec4f(0), vec4f(1)), clamp((pb * aa - pa * ab) / det, vec4f(0), vec4f(1)));
}

struct End { q: vec4u, p: u32, v: vec4f }
/** Seven bits per channel and one shared low bit. */
fn endPoint(c: vec4f) -> End {
  var best: End; var e = 1e9;
  for (var p = 0u; p < 2u; p++) {
    let q = vec4u(clamp(round((c * 255.0 - f32(p)) * 0.5), vec4f(0), vec4f(127))); let v = vec4f(q * 2u + p) / 255.0; let d = v - c; let k = dot(d, d);
    if (k < e) { e = k; best = End(q, p, v); }
  }
  return best;
}

var<private> idx6: array<u32, 16>;
var<private> e0: End;
var<private> e1: End;
fn mode6(tries: i32) -> f32 {
  var l = axisFit(vec4f(1)); var err = 0.0; var w: array<f32, 16>;
  for (var k = 0; k < tries; k++) {
    e0 = endPoint(l.a); e1 = endPoint(l.b); let d = e1.v - e0.v; let s = 1.0 / max(dot(d, d), 1e-7); err = 0.0;
    for (var i = 0; i < 16; i++) { let j = round(clamp(dot(px[i] - e0.v, d) * s, 0.0, 1.0) * 15.0); idx6[i] = u32(j); w[i] = round(j * 64.0 / 15.0) / 64.0; let x = e0.v + d * w[i] - px[i]; err += dot(x, x); }
    if (k + 1 < tries) { l = refit(l, &w); }
  }
  return err;
}

var<private> idx5: array<u32, 16>;
var<private> idxA: array<u32, 16>;
var<private> c0: vec3u;
var<private> c1: vec3u;
var<private> a0: u32;
var<private> a1: u32;
const W2 = array<f32, 4>(0.0, 21.0 / 64.0, 43.0 / 64.0, 1.0);
fn mode5() -> f32 {
  let rgb = vec4f(1, 1, 1, 0); var l = axisFit(rgb); var err = 0.0; var w: array<f32, 16>;
  for (var k = 0; k < 2; k++) {
    c0 = vec3u(round(l.a.rgb * 127.0)); c1 = vec3u(round(l.b.rgb * 127.0)); let u = vec3f((c0 << vec3u(1)) | (c0 >> vec3u(6))) / 255.0; let v = vec3f((c1 << vec3u(1)) | (c1 >> vec3u(6))) / 255.0;
    let d = v - u; let s = 1.0 / max(dot(d, d), 1e-7); err = 0.0;
    for (var i = 0; i < 16; i++) { let j = u32(round(clamp(dot(px[i].rgb - u, d) * s, 0.0, 1.0) * 3.0)); idx5[i] = j; w[i] = W2[j]; let x = u + d * w[i] - px[i].rgb; err += dot(x, x); }
    if (k == 0) { l = refit(l, &w); }
  }
  var lo = 1.0; var hi = 0.0; for (var i = 0; i < 16; i++) { lo = min(lo, px[i].a); hi = max(hi, px[i].a); }
  let inset = (hi - lo) / 24.0; a0 = u32(round((lo + inset) * 255.0)); a1 = u32(round((hi - inset) * 255.0)); let u = f32(a0) / 255.0; let v = f32(a1) / 255.0;
  for (var i = 0; i < 16; i++) { let j = u32(round(clamp((px[i].a - u) / max(v - u, 1e-4), 0.0, 1.0) * 3.0)); idxA[i] = j; let x = mix(u, v, W2[j]) - px[i].a; err += x * x; }
  return err;
}

fn bc7() {
  let six = mode6(3); let five = mode5();
  if (six <= five) {
    if (idx6[0] > 7u) { let t = e0; e0 = e1; e1 = t; for (var i = 0; i < 16; i++) { idx6[i] = 15u - idx6[i]; } }
    put(64u, 7u); for (var c = 0; c < 4; c++) { put(e0.q[c], 7u); put(e1.q[c], 7u); }
    put(e0.p, 1u); put(e1.p, 1u); put(idx6[0], 3u); for (var i = 1; i < 16; i++) { put(idx6[i], 4u); }
  } else {
    if (idx5[0] > 1u) { let t = c0; c0 = c1; c1 = t; for (var i = 0; i < 16; i++) { idx5[i] = 3u - idx5[i]; } }
    if (idxA[0] > 1u) { let t = a0; a0 = a1; a1 = t; for (var i = 0; i < 16; i++) { idxA[i] = 3u - idxA[i]; } }
    put(32u, 6u); put(0u, 2u); for (var c = 0; c < 3; c++) { put(c0[c], 7u); put(c1[c], 7u); }
    put(a0, 8u); put(a1, 8u); put(idx5[0], 1u); for (var i = 1; i < 16; i++) { put(idx5[i], 2u); } put(idxA[0], 1u); for (var i = 1; i < 16; i++) { put(idxA[i], 2u); }
  }
}

/** One channel, eight steps between two 8-bit ends. */
fn bc4(ch: i32) {
  var lo = 1.0; var hi = 0.0; for (var i = 0; i < 16; i++) { lo = min(lo, px[i][ch]); hi = max(hi, px[i][ch]); }
  let inset = (hi - lo) / 48.0; let b = u32(round((lo + inset) * 255.0)); let a = u32(round((hi - inset) * 255.0));
  put(a, 8u); put(b, 8u); if (a <= b) { cursor += 48u; return; }
  for (var i = 0; i < 16; i++) { let j = u32(round(clamp((f32(a) / 255.0 - px[i][ch]) / (f32(a - b) / 255.0), 0.0, 1.0) * 7.0)); put(select(select(j + 1u, 1u, j == 7u), 0u, j == 0u), 3u); }
}

@compute @workgroup_size(8, 8) fn encode(@builtin(global_invocation_id) id: vec3u) {
  if (PLAIN) {
    if (any(id.xy >= vec2u(level.size))) { return; }
    out[level.offset + id.y * level.stride + id.x] = pack4x8unorm(texel(id.xy)); return;
  }
  if (any(id.xy >= vec2u((level.size + 3u) / 4u))) { return; }
  for (var y = 0u; y < 4u; y++) { for (var x = 0u; x < 4u; x++) { px[y * 4u + x] = texel(id.xy * 4u + vec2u(x, y)); } }
  let words = select(4u, 2u, KIND == 3u); let at = level.offset + id.y * level.stride + id.x * words;
  if (KIND <= 1u) { bc7(); } else { bc4(0); if (KIND == 2u) { bc4(1); } }
  for (var i = 0u; i < words; i++) { out[at + i] = bits[i]; }
}`;

export interface UploadOptions {
  /** The picture holds this many greyscale channels side by side. */
  planes: number;
  flipY: boolean;
  /** The fourth channel is a cut-out. */
  cutout: boolean;
  /** The fourth channel is the square root of the colour's emission; mips keep the light. */
  glow: boolean;
}

interface Scratch {
  size: number;
  work: GPUTexture;
  blocks: GPUBuffer;
}

/** Turns decoded pictures into block-compressed, mip-mapped layers, entirely on the GPU. */
export class BlockEncoder {
  private readonly sampler: GPUSampler;
  private readonly ready = new Map<TextureKind, Promise<readonly [GPUComputePipeline, GPUComputePipeline, GPUComputePipeline]>>();
  private scratch?: Scratch;

  constructor(private readonly device: GPUDevice) {
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }

  prepare(kind: TextureKind): Promise<readonly [GPUComputePipeline, GPUComputePipeline, GPUComputePipeline]> {
    let p = this.ready.get(kind);
    if (!p) {
      const KIND = KINDS.indexOf(kind);
      p = Promise.all([pipelines(this.device, LEVELS_WGSL, ['unpack'], { KIND }), pipelines(this.device, LEVELS_WGSL, ['halve']), pipelines(this.device, ENCODE_WGSL, ['encode'], { KIND, PLAIN: canCompress(this.device) ? 0 : 1 })]).then(
        ([[a], [b], [c]]) => [a!, b!, c!] as const,
      );
      this.ready.set(kind, p);
    }
    return p;
  }

  /** Fill every mip of one layer. A picture smaller than the layer is enlarged. Returns the pixels written. */
  async write(target: GPUTexture, layer: number, kind: TextureKind, picture: ImageBitmap, { planes, flipY, cutout, glow }: UploadOptions): Promise<number> {
    const { device } = this;
    const [unpack, halve, encode] = await this.prepare(kind);
    const size = target.width;
    const { work, blocks, first } = this.scratchFor(size);
    const src = device.createTexture({ size: [picture.width, picture.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: picture }, { texture: src, premultipliedAlpha: false }, [picture.width, picture.height]);

    const plain = !canCompress(device);
    const words = plain ? 1 : FORMATS[kind].bytes / 4;
    const levels = Array.from({ length: target.mipLevelCount }, (_, i) => {
      const w = Math.max(1, size >> i);
      const across = plain ? w : Math.ceil(w / 4);
      return { w, across, stride: Math.ceil((across * words) / 64) * 64 };
    });
    let offset = 0;
    const step = 256;
    const table = new Uint32Array(((levels.length + 1) * step) / 4);
    new Float32Array(table.buffer).set([planes, flipY ? 1 : 0, cutout ? 1 : 0, glow ? 1 : 0]);
    const offsets = levels.map(({ w, across, stride }, i) => {
      const at = offset;
      table.set([w, at, stride, 0], ((i + 1) * step) / 4);
      offset += stride * across;
      return at;
    });
    const uniforms = device.createBuffer({ size: table.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(uniforms, 0, table);
    const block = (i: number): GPUBindingResource => ({ buffer: uniforms, offset: i * step, size: 16 });
    const view = (i: number): GPUTextureView => work.createView({ baseMipLevel: first + i, mipLevelCount: 1 });

    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    const run = (p: GPUComputePipeline, resources: Record<number, GPUBindingResource>, across: number) => {
      pass.setPipeline(p);
      pass.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(resources).map(([binding, resource]) => ({ binding: Number(binding), resource })) }));
      pass.dispatchWorkgroups(Math.ceil(across / 8), Math.ceil(across / 8));
    };
    levels.forEach(({ w }, i) => (i ? run(halve, { 0: view(i - 1), 1: view(i), 2: block(0) }, w) : run(unpack, { 0: src.createView(), 1: view(0), 2: block(0), 3: this.sampler }, w)));
    levels.forEach(({ across }, i) => run(encode, { 0: view(i), 1: { buffer: blocks }, 2: block(i + 1) }, across));
    pass.end();
    levels.forEach(({ w, across, stride }, i) => {
      const extent = plain ? w : across * 4;
      encoder.copyBufferToTexture({ buffer: blocks, offset: offsets[i]! * 4, bytesPerRow: stride * 4, rowsPerImage: across }, { texture: target, mipLevel: i, origin: [0, 0, layer] }, [extent, extent, 1]);
    });
    device.queue.submit([encoder.finish()]);
    src.destroy();
    uniforms.destroy();
    return (size * size * 4) / 3;
  }

  /** Give the working memory back until the next picture. */
  release(): void {
    this.scratch?.work.destroy();
    this.scratch?.blocks.destroy();
    this.scratch = undefined;
  }

  /** Working memory for a layer of this size, from its mip `first` on. */
  private scratchFor(size: number): Scratch & { first: number } {
    if (!this.scratch || this.scratch.size < size) {
      this.release();
      const { device } = this;
      const work = device.createTexture({ size: [size, size], format: 'rgba16float', mipLevelCount: Math.floor(Math.log2(size)) + 1, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      const bytes = (canCompress(device) ? 1 : 4) * size * size * 1.5 + 65536;
      const blocks = device.createBuffer({ size: Math.ceil(bytes / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      this.scratch = { size, work, blocks };
    }
    return { ...this.scratch, first: Math.log2(this.scratch.size / size) };
  }
}
