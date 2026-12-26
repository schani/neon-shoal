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

export const canCompress = (device: GPUDevice): boolean => device.features.has('texture-compression-bc');
export const arrayFormat = (device: GPUDevice, kind: TextureKind): GPUTextureFormat => FORMATS[kind][canCompress(device) ? 'block' : 'plain'];

const COMMON = /* wgsl */ `
override KIND: u32 = 0u;
override PLAIN: bool = false;
fn toLinear(c: vec3f) -> vec3f { return select(pow((max(c, vec3f(0)) + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn toSrgb(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(1e-6)), vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
struct Job { planes: f32, flip: f32, cutout: f32, glow: f32 }
/** What the picture shows at a texel of a level, in its own encoding. */
fn pictured(src: texture_2d<f32>, smooth_: sampler, job: Job, p: vec2u, size: vec2f) -> vec4f {
  var uv = (vec2f(p) + 0.5) / size; if (job.flip > 0.5) { uv.y = 1.0 - uv.y; }
  if (job.planes < 1.5) { return textureSampleLevel(src, smooth_, uv, 0.0); }
  var c = vec4f(0.0, 0.0, 0.0, 1.0); let half_ = 0.5 / f32(textureDimensions(src).x);
  for (var i = 0; i < i32(job.planes); i++) { let x = clamp(uv.x / job.planes, half_, 1.0 / job.planes - half_) + f32(i) / job.planes; c[i] = textureSampleLevel(src, smooth_, vec2f(x, uv.y), 0.0).g; }
  return c;
}
`;

/** The mip chain in linear light, from the picture on; the array's full size is never stored. */
const LEVELS_WGSL = /* wgsl */ `
${COMMON}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> job: Job;
@group(0) @binding(3) var smooth_: sampler;

fn linear(p: vec2u, size: vec2f) -> vec4f {
  let c = pictured(src, smooth_, job, p, size);
  if (KIND == 0u) { return vec4f(toLinear(c.rgb), c.a); }
  return c;
}
/** For a picture smaller than the array. */
@compute @workgroup_size(8, 8) fn unpack(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst); if (any(id.xy >= size)) { return; }
  textureStore(dst, id.xy, linear(id.xy, vec2f(size)));
}
/** The second level of any other. */
@compute @workgroup_size(8, 8) fn shrink(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst); if (any(id.xy >= size)) { return; }
  let p = id.xy * 2u; let full = vec2f(size * 2u);
  textureStore(dst, id.xy, merged(linear(p, full), linear(p + vec2u(1, 0), full), linear(p + vec2u(0, 1), full), linear(p + 1u, full)));
}
@compute @workgroup_size(8, 8) fn halve(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let last = textureDimensions(src) - 1u; let p = id.xy * 2u;
  textureStore(dst, id.xy, merged(textureLoad(src, min(p, last), 0), textureLoad(src, min(p + vec2u(1, 0), last), 0), textureLoad(src, min(p + vec2u(0, 1), last), 0), textureLoad(src, min(p + 1u, last), 0)));
}

fn merged(a: vec4f, b: vec4f, c: vec4f, d: vec4f) -> vec4f {
  var m = (a + b + c + d) * 0.25;
  if (job.cutout > 0.5) {
    // Colour from the opaque texels only, and edges kept firm so that thin shapes survive minification.
    let w = max(vec4f(a.a, b.a, c.a, d.a), vec4f(1e-3)); m = vec4f((a.rgb * w.x + b.rgb * w.y + c.rgb * w.z + d.rgb * w.w) / dot(w, vec4f(1)), clamp((m.a - 0.5) * 1.18 + 0.54, 0.0, 1.0));
  }
  if (job.glow > 0.5) {
    let e = vec4f(a.a, b.a, c.a, d.a) * vec4f(a.a, b.a, c.a, d.a); let w = e + 0.004; m = vec4f((a.rgb * w.x + b.rgb * w.y + c.rgb * w.z + d.rgb * w.w) / dot(w, vec4f(1)), sqrt(dot(e, vec4f(0.25))));
  }
  return m;
}`;

const ENCODE_WGSL = /* wgsl */ `
${COMMON}
/** size: width | height << 16. row: the first one of blocks. */
struct Level { size: u32, offset: u32, stride: u32, row: u32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> out: array<u32>;
@group(0) @binding(2) var<uniform> level: Level;
@group(0) @binding(3) var smooth_: sampler;
@group(0) @binding(4) var<uniform> job: Job;

fn extent() -> vec2u { return vec2u(level.size & 0xffffu, level.size >> 16u); }
fn texel(p: vec2u) -> vec4f {
  let c = clamp(textureLoad(src, min(p, extent() - 1u), 0), vec4f(0), vec4f(1));
  if (KIND == 0u) { return vec4f(toSrgb(c.rgb), c.a); }
  return c;
}
/** Where a corner of a texel lies in a picture that is smaller than the level. */
fn between(p: vec2f) -> vec4f {
  let c = clamp(textureSampleLevel(src, smooth_, p / vec2f(extent()), 0.0), vec4f(0), vec4f(1));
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

fn put6() {
  if (idx6[0] > 7u) { let t = e0; e0 = e1; e1 = t; for (var i = 0; i < 16; i++) { idx6[i] = 15u - idx6[i]; } }
  put(64u, 7u); for (var c = 0; c < 4; c++) { put(e0.q[c], 7u); put(e1.q[c], 7u); }
  put(e0.p, 1u); put(e1.p, 1u); put(idx6[0], 3u); for (var i = 1; i < 16; i++) { put(idx6[i], 4u); }
}

fn bc7() {
  var lo = 1.0; var hi = 0.0; for (var i = 0; i < 16; i++) { lo = min(lo, px[i].a); hi = max(hi, px[i].a); }
  // The other mode is for a fourth channel that goes its own way.
  let six = mode6(3);
  if (hi - lo < 0.004 || six <= mode5()) { put6(); } else {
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

/** Texels that hardly differ along a line: its ends are two opposite corners. */
fn ramp() {
  let a = px[15] - px[0]; let b = px[12] - px[3]; let falls = dot(b, b) > dot(a, a);
  e0 = endPoint(select(px[0], px[3], falls)); e1 = endPoint(select(px[15], px[12], falls));
  let d = e1.v - e0.v; let s = 15.0 / max(dot(d, d), 1e-7);
  for (var i = 0; i < 16; i++) { idx6[i] = u32(clamp(dot(px[i] - e0.v, d) * s, 0.0, 15.0) + 0.5); }
  put6();
}

fn store(id: vec2u) {
  let words = select(4u, 2u, KIND == 3u); let at = level.offset + id.y * level.stride + id.x * words;
  for (var i = 0u; i < words; i++) { out[at + i] = bits[i]; }
}

@compute @workgroup_size(8, 8) fn encode(@builtin(global_invocation_id) g: vec3u) {
  let id = g.xy + vec2u(0u, level.row);
  if (PLAIN) {
    if (any(id >= extent())) { return; }
    out[level.offset + id.y * level.stride + id.x] = pack4x8unorm(texel(id)); return;
  }
  if (any(id >= (extent() + 3u) / 4u)) { return; }
  for (var y = 0u; y < 4u; y++) { for (var x = 0u; x < 4u; x++) { px[y * 4u + x] = texel(id * 4u + vec2u(x, y)); } }
  if (KIND <= 1u) { bc7(); } else { bc4(0); if (KIND == 2u) { bc4(1); } }
  store(id);
}

/** The first level, straight from the picture. */
@compute @workgroup_size(8, 8) fn direct(@builtin(global_invocation_id) g: vec3u) {
  let id = g.xy + vec2u(0u, level.row); let size = vec2f(extent());
  if (PLAIN) {
    if (any(id >= extent())) { return; }
    out[level.offset + id.y * level.stride + id.x] = pack4x8unorm(pictured(src, smooth_, job, id, size)); return;
  }
  if (any(id >= extent() / 4u)) { return; }
  for (var i = 0u; i < 16u; i++) { px[i] = pictured(src, smooth_, job, id * 4u + vec2u(i & 3u, i >> 2u), size); }
  if (KIND <= 1u) { bc7(); } else { bc4(0); if (KIND == 2u) { bc4(1); } }
  store(id);
}

/** Of a picture at most half as wide as the level, of which a block covers two texels or less. */
@compute @workgroup_size(8, 8) fn stretch(@builtin(global_invocation_id) g: vec3u) {
  let id = g.xy + vec2u(0u, level.row);
  if (PLAIN) {
    if (any(id >= extent())) { return; }
    out[level.offset + id.y * level.stride + id.x] = pack4x8unorm(between(vec2f(id) + 0.5)); return;
  }
  if (any(id >= extent() / 4u)) { return; }
  let o = vec2f(id * 4u) + 0.5; let a = between(o); let b = between(o + vec2f(3, 0)); let c = between(o + vec2f(0, 3)); let d = between(o + 3.0);
  for (var i = 0u; i < 16u; i++) { let t = vec2f(vec2u(i & 3u, i >> 2u)) / 3.0; px[i] = mix(mix(a, b, t.x), mix(c, d, t.x), t.y); }
  if (KIND <= 1u) { ramp(); } else { bc4(0); if (KIND == 2u) { bc4(1); } }
  store(id);
}`;

interface UploadOptions {
  /** The picture holds this many greyscale channels side by side. */
  planes: number;
  flipY: boolean;
  /** The fourth channel is a cut-out. */
  cutout: boolean;
  /** The fourth channel is the square root of the colour's emission; mips keep the light. */
  glow: boolean;
}

/** A layer of a texture that holds a picture. */
export interface Place {
  texture: GPUTexture;
  layer: number;
  kind: TextureKind;
}

/** How the blocks of a picture `across` pixels wide and of its mips lie one after the other, in rows as copies want them. */
function chain(kind: TextureKind, across: number): { levels: { w: number; rows: number; stride: number; at: number }[]; bytes: number } {
  let bytes = 0;
  const levels = Array.from({ length: Math.log2(across) + 1 }, (_, i) => {
    const w = across >> i;
    const rows = Math.ceil(w / 4);
    const stride = Math.ceil((rows * FORMATS[kind].bytes) / 256) * 256;
    const at = bytes;
    bytes += stride * rows;
    return { w, rows, stride, at };
  });
  return { levels, bytes };
}
/** Bytes that `BlockEncoder.collect` returns for a picture of this width. */
export const chainBytes = (kind: TextureKind, across: number): number => chain(kind, across).bytes;

/** Asks to give the chip so many more pixels to write. Null: at once. Otherwise submit, and go on when it resolves. */
export type Turn = (pixels: number) => Promise<void> | null;

interface Scratch {
  size: number;
  work: GPUTexture;
  blocks: GPUBuffer;
}

type Pipelines = Record<'unpack' | 'shrink' | 'halve' | 'encode' | 'direct' | 'stretch', GPUComputePipeline>;

/** Rows of a picture sent in one go. */
const ROWS = 512;
/** What compressing a pixel takes, in times of the dearest kind, and how much of that goes to the chip at once: less would leave most of its cores idle. */
const EFFORT: Record<TextureKind, number> = { color: 0.5, mask: 1, normal: 0.15, gray: 0.1 };
const BATCH = 2 ** 19;
/** What else is done to a pixel. */
const SEND = 0.1;
const HALVE = 0.12;
const STRETCH = 0.08;

/** Turns decoded pictures into block-compressed, mip-mapped layers, entirely on the GPU, a little at a time. */
export class BlockEncoder {
  private readonly sampler: GPUSampler;
  private readonly ready = new Map<TextureKind, Promise<Pipelines>>();
  private scratch?: Scratch;

  constructor(private readonly device: GPUDevice) {
    this.sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  }

  prepare(kind: TextureKind): Promise<Pipelines> {
    let p = this.ready.get(kind);
    if (!p) {
      const KIND = KINDS.indexOf(kind);
      const PLAIN = canCompress(this.device) ? 0 : 1;
      p = Promise.all([pipelines(this.device, LEVELS_WGSL, ['unpack', 'shrink'], { KIND }), pipelines(this.device, LEVELS_WGSL, ['halve']), pipelines(this.device, ENCODE_WGSL, ['encode', 'direct', 'stretch'], { KIND, PLAIN })]).then(
        ([[unpack, shrink], [halve], [encode, direct, stretch]]) => ({ unpack: unpack!, shrink: shrink!, halve: halve!, encode: encode!, direct: direct!, stretch: stretch! }),
      );
      this.ready.set(kind, p);
    }
    return p;
  }

  /** Fill every mip of one layer, all at once in the end. Those wider than the picture, or than `most` pixels, are enlarged from the next. */
  async write(target: GPUTexture, layer: number, kind: TextureKind, picture: ImageBitmap, { planes, flipY, cutout, glow }: UploadOptions, turn: Turn, most = Infinity): Promise<void> {
    const { device } = this;
    const made = await this.prepare(kind);
    const size = target.width;
    /** The level that holds all there is in the picture, and the finest that is not enlarged. */
    const whole = Math.max(0, Math.floor(Math.log2((size * planes) / picture.width)));
    const best = Math.max(whole, Math.floor(Math.log2(size / most)));
    let encoder = device.createCommandEncoder();
    const ask = async (pixels: number): Promise<void> => {
      const wait = turn(pixels);
      if (!wait) return;
      device.queue.submit([encoder.finish()]);
      await wait;
      encoder = device.createCommandEncoder();
    };

    const src = device.createTexture({ size: [picture.width, picture.height], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    for (let y = 0; y < picture.height; y += ROWS) {
      const rows = Math.min(ROWS, picture.height - y);
      await ask(picture.width * rows * SEND);
      device.queue.copyExternalImageToTexture({ source: picture, origin: [0, y] }, { texture: src, origin: [0, y], premultipliedAlpha: false }, [picture.width, rows]);
    }

    /** The finest level that takes working memory. */
    const top = Math.max(1, whole);
    const { work, blocks, first } = this.scratchFor(size, size >> top);
    const plain = !canCompress(device);
    const words = plain ? 1 : FORMATS[kind].bytes / 4;
    let offset = 0;
    const levels = Array.from({ length: target.mipLevelCount }, (_, i) => {
      const w = Math.max(1, size >> i);
      const across = plain ? w : Math.ceil(w / 4);
      const stride = Math.ceil((across * words) / 64) * 64;
      const at = offset;
      offset += stride * across;
      return { w, across, stride, at };
    });
    const jobs = levels.flatMap(({ w, across }, i) => {
      const step = i < best ? across : Math.max(8, Math.floor((BATCH / EFFORT[kind] / w / (w / across)) / 8) * 8);
      return Array.from({ length: Math.ceil(across / step) }, (_, k) => ({ level: i, from: k * step, rows: Math.min(step, across - k * step) }));
    });
    const slot = 256;
    const table = new Uint32Array(((jobs.length + 1) * slot) / 4);
    new Float32Array(table.buffer).set([planes, flipY ? 1 : 0, cutout ? 1 : 0, glow ? 1 : 0]);
    jobs.forEach(({ level, from }, i) => {
      const { w, at, stride } = levels[level]!;
      table.set([w | (w << 16), at, stride, from], ((i + 1) * slot) / 4);
    });
    const uniforms = device.createBuffer({ size: table.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(uniforms, 0, table);
    const block = (i: number): GPUBindingResource => ({ buffer: uniforms, offset: i * slot, size: 16 });
    const view = (level: number): GPUTextureView => work.createView({ baseMipLevel: first + level - top, mipLevelCount: 1 });
    const run = (pass: GPUComputePassEncoder, p: GPUComputePipeline, resources: readonly GPUBindingResource[], x: number, y = x) => {
      pass.setPipeline(p);
      pass.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: resources.map((resource, binding) => ({ binding, resource })) }));
      pass.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8));
    };

    await ask((size >> whole) ** 2 * HALVE);
    const shown = src.createView();
    let pass = encoder.beginComputePass();
    levels.forEach(({ w }, i) => {
      if (i === top) run(pass, whole ? made.unpack : made.shrink, [shown, view(i), block(0), this.sampler], w);
      else if (i > top) run(pass, made.halve, [view(i - 1), view(i), block(0)], w);
    });
    pass.end();
    for (const [i, { level, rows }] of jobs.entries()) {
      const { w, across } = levels[level]!;
      const enlarged = level < best;
      await ask(((w * w * rows) / across) * (enlarged ? STRETCH : EFFORT[kind]));
      pass = encoder.beginComputePass();
      const out = { buffer: blocks };
      if (enlarged) run(pass, made.stretch, [view(best), out, block(i + 1), this.sampler], across, rows);
      else if (!level) run(pass, made.direct, [shown, out, block(i + 1), this.sampler, block(0)], across, rows);
      else run(pass, made.encode, [view(level), out, block(i + 1)], across, rows);
      pass.end();
    }
    levels.forEach(({ w, across, stride, at }, i) => {
      const extent = plain ? w : across * 4;
      encoder.copyBufferToTexture({ buffer: blocks, offset: at * 4, bytesPerRow: stride * 4, rowsPerImage: across }, { texture: target, mipLevel: i, origin: [0, 0, layer] }, [extent, extent, 1]);
    });
    device.queue.submit([encoder.finish()]);
    src.destroy();
    uniforms.destroy();
  }

  /** A compressed copy of a finished picture, with its layers and mips; where the GPU has no such formats, the picture itself. */
  async pack(from: GPUTexture, kind: 'mask' | 'normal' | 'gray'): Promise<GPUTexture> {
    const { device } = this;
    if (!canCompress(device)) return from;
    const { encode } = await this.prepare(kind);
    const { label, width, height, depthOrArrayLayers: layers, mipLevelCount } = from;
    const to = device.createTexture({ label, size: [width, height, layers], format: arrayFormat(device, kind), mipLevelCount, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const words = FORMATS[kind].bytes / 4;
    let size = 0;
    const levels = Array.from({ length: mipLevelCount }, (_, i) => {
      const [w, h] = [Math.max(1, width >> i), Math.max(1, height >> i)];
      const [x, y] = [Math.ceil(w / 4), Math.ceil(h / 4)];
      const stride = Math.ceil((x * words) / 64) * 64;
      const at = size;
      size += stride * y;
      const level = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(level, 0, new Uint32Array([w | (h << 16), at, stride, 0]));
      return { x, y, at, stride, level };
    });
    const blocks = device.createBuffer({ size: size * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const encoder = device.createCommandEncoder({ label: `${label}, compressed` });
    for (let layer = 0; layer < layers; layer++) {
      const pass = encoder.beginComputePass();
      pass.setPipeline(encode);
      levels.forEach(({ x, y, level }, i) => {
        const view = from.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: i, mipLevelCount: 1 });
        pass.setBindGroup(0, device.createBindGroup({ layout: encode.getBindGroupLayout(0), entries: [view, { buffer: blocks }, { buffer: level }].map((resource, binding) => ({ binding, resource })) }));
        pass.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8));
      });
      pass.end();
      levels.forEach(({ x, y, at, stride }, i) => encoder.copyBufferToTexture({ buffer: blocks, offset: at * 4, bytesPerRow: stride * 4, rowsPerImage: y }, { texture: to, mipLevel: i, origin: [0, 0, layer] }, [x * 4, y * 4, 1]));
    }
    device.queue.submit([encoder.finish()]);
    for (const b of [blocks, ...levels.map((l) => l.level)]) b.destroy();
    return to;
  }

  /** The blocks of pictures so many pixels wide, one after the other. */
  async collect(places: readonly (Place & { across: number })[]): Promise<Uint8Array<ArrayBuffer>> {
    const { device } = this;
    const chains = places.map(({ kind, across }) => chain(kind, across));
    device.pushErrorScope('validation');
    const staging = device.createBuffer({ size: chains.reduce((sum, c) => sum + c.bytes, 0), usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = device.createCommandEncoder();
    let from = 0;
    places.forEach(({ texture, layer, across }, i) => {
      const { levels, bytes } = chains[i]!;
      const skip = Math.log2(texture.width / across);
      levels.forEach(({ rows, stride, at }, l) =>
        encoder.copyTextureToBuffer({ texture, mipLevel: l + skip, origin: [0, 0, layer] }, { buffer: staging, offset: from + at, bytesPerRow: stride, rowsPerImage: rows }, [rows * 4, rows * 4, 1]),
      );
      from += bytes;
    });
    device.queue.submit([encoder.finish()]);
    const [wrong] = await Promise.all([device.popErrorScope(), staging.mapAsync(GPUMapMode.READ)]);
    if (wrong) throw new Error(wrong.message);
    const out = new Uint8Array(staging.getMappedRange().slice(0));
    staging.destroy();
    return out;
  }

  /** Fill a layer from what `collect` returned for a picture of this width. Wider levels are enlarged from it. */
  async put({ texture, layer, kind }: Place, data: Uint8Array<ArrayBuffer>, across: number): Promise<void> {
    const { device } = this;
    const size = texture.width;
    for (const { w, rows, stride, at } of chain(kind, across).levels)
      if (w <= size) device.queue.writeTexture({ texture, mipLevel: Math.log2(size / w), origin: [0, 0, layer] }, data, { offset: at, bytesPerRow: stride, rowsPerImage: rows }, [rows * 4, rows * 4, 1]);
    if (across >= size) return;
    const { stretch } = await this.prepare(kind);
    const best = Math.log2(size / across);
    const wider = chain(kind, size).levels.slice(0, best);
    const { blocks } = this.scratchFor(size, 1);
    const source = texture.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: best, mipLevelCount: 1 });
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginComputePass();
    pass.setPipeline(stretch);
    const tables = wider.map(({ w, rows, stride, at }) => {
      const level = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(level, 0, new Uint32Array([w | (w << 16), at / 4, stride / 4, 0]));
      pass.setBindGroup(0, device.createBindGroup({ layout: stretch.getBindGroupLayout(0), entries: [source, { buffer: blocks }, { buffer: level }, this.sampler].map((resource, binding) => ({ binding, resource })) }));
      pass.dispatchWorkgroups(Math.ceil(rows / 8), Math.ceil(rows / 8));
      return level;
    });
    pass.end();
    wider.forEach(({ rows, stride, at }, i) => encoder.copyBufferToTexture({ buffer: blocks, offset: at, bytesPerRow: stride, rowsPerImage: rows }, { texture, mipLevel: i, origin: [0, 0, layer] }, [rows * 4, rows * 4, 1]));
    device.queue.submit([encoder.finish()]);
    for (const t of tables) t.destroy();
  }

  /** Give the working memory back until the next picture. */
  release(): void {
    this.scratch?.work.destroy();
    this.scratch?.blocks.destroy();
    this.scratch = undefined;
  }

  /** Working memory for a layer of this size, with the mips of `own` pixels and less from `first` on. */
  private scratchFor(size: number, own: number): Scratch & { first: number } {
    const { device, scratch } = this;
    if (!scratch || scratch.size < size || scratch.work.width < own) {
      const large = Math.max(size, scratch?.size ?? 0);
      const wide = Math.max(own, scratch?.work.width ?? 0);
      this.release();
      const work = device.createTexture({ size: [wide, wide], format: 'rgba16float', mipLevelCount: Math.floor(Math.log2(wide)) + 1, usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING });
      const bytes = (canCompress(device) ? 1 : 4) * large * large * 1.5 + 65536;
      const blocks = device.createBuffer({ size: Math.ceil(bytes / 4) * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
      this.scratch = { size: large, work, blocks };
    }
    const s = this.scratch!;
    return { ...s, first: Math.log2(s.work.width / own) };
  }
}
