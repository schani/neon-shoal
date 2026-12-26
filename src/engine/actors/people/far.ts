import { type ExternalTexture, FrontSide, Mesh, PlaneGeometry, type Scene, StorageInstancedBufferAttribute, Vector4, type WebGPURenderer } from 'three/webgpu';
import {
  abs, asin, atan, bool, cameraPosition, cos, cross, float, Fn, instanceIndex, interleavedGradientNoise, mix, positionGeometry, positionPrevious, screenCoordinate, sin, smoothstep, storage, texture, uint, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import { LAYER_CASTER } from '../../layers';
import { bakeMips, createBaked, gpuDevice, MIP_WGSL, pipelines } from '../../materials/bake';
import type { N } from '../../nodes';
import { PictureQueue } from '../../textures/pictureQueue';
import type { PeopleAssets, Range } from './assets';
import type { BodyMesh } from './crowd';
import { BodyMaterial, bodyVars, surfaceVars } from './lighting';
import { Paint, PAINTS, type PeopleTextures, Region } from './material';
import { luma } from './noise';
import { CHANNELS, Hold, holds, type Poser } from './poser';
import type { Walkers } from './walkers';

/** Steps of a walk cycle that are photographed, and one more of somebody standing. */
const STEPS = 8;
const POSES = STEPS + 1;
/** Directions from front to back; the other side is the mirror image, half a cycle later. */
const SIDES = 5;
/** Heights of the camera, radians. */
const TILTS = [0, 0.52, 1.05];
const TILE = [24, 48] as const;
/** Half the width and height of a picture in metres, and how high its middle is. */
const HALF = [0.62, 1.25] as const;
const MID = 1.1;
const COLUMNS = POSES * SIDES;
/** What a picture shows: own clothes, under an umbrella. */
export const Guise = { plain: 0, umbrella: 1 } as const;
const GUISES = 2;
/** People of each sex who sit for the pictures; everybody else borrows those of the one nearest in height, in their own colours. */
const MODELS = 5;
/** Colours that are not as usual: those of a raincoat over the jacket's; a clear umbrella. */
export const Tint = { coated: 1, clear: 2 } as const;
/** Rows of the instance buffer per person. */
const ROWS = 2;
/** Level of detail of the mesh in the pictures. */
const SITTER = 3;

const PHOTO_WGSL = /* wgsl */ `
struct Common { scale: f32, rows: u32, now: u32, umbrella: u32 }
/** First slot, average brightness of jacket, trousers and skin. */
struct Sitter { slot: u32, upper: f32, lower: f32, skin: f32 }
@group(0) @binding(0) var<uniform> C: Common;
@group(0) @binding(1) var<uniform> S: Sitter;
@group(0) @binding(2) var<storage, read> bones: array<vec4f>;
@group(0) @binding(3) var skins: texture_2d_array<f32>;
@group(0) @binding(4) var extras: texture_2d_array<f32>;
@group(0) @binding(5) var smp: sampler;
struct Point { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) normal: vec3f, @location(2) inside: vec2f, @location(3) @interpolate(flat) flags: u32 }

@vertex fn stand(@builtin(instance_index) n: u32, @location(0) position: vec4f, @location(1) normal: vec4f, @location(2) uv: vec2f, @location(3) rig: vec3u) -> Point {
  let pose = n % ${POSES}u; let side = (n / ${POSES}u) % ${SIDES}u; let tilt = n / ${POSES * SIDES}u;
  let first = C.now + (S.slot + pose) * C.rows; let w = unpack4x8unorm(rig.y);
  var rows = array<vec4f, 3>(vec4f(0), vec4f(0), vec4f(0));
  for (var k = 0u; k < 4u; k++) { let at = first + ((rig.x >> (k * 8u)) & 255u) * 3u; for (var r = 0u; r < 3u; r++) { rows[r] += bones[at + r] * w[k]; } }
  let p = vec4f(position.xyz * C.scale + vec3f(0, 1, 0), 1);
  let q = vec3f(dot(rows[0], p), dot(rows[1], p), dot(rows[2], p)) - vec3f(0, ${MID}, 0);
  let turned = normalize(vec3f(dot(rows[0].xyz, normal.xyz), dot(rows[1].xyz, normal.xyz), dot(rows[2].xyz, normal.xyz)) + vec3f(0, 1e-5, 0));
  let yaw = f32(side) * ${Math.PI / (SIDES - 1)}; var tilts = array<f32, ${TILTS.length}>(${TILTS.join(', ')}); let pitch = tilts[tilt];
  let to = vec3f(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch)); let right = vec3f(cos(yaw), 0, -sin(yaw)); let up = cross(to, right);
  var o: Point;
  o.inside = vec2f(dot(q, right) / ${HALF[0]}, dot(q, up) / ${HALF[1]});
  let tile = (vec2f(f32(pose * ${SIDES}u + side), f32(tilt)) + 0.5 + vec2f(o.inside.x, -o.inside.y) * 0.5) / vec2f(${COLUMNS}, ${TILTS.length});
  o.at = vec4f(tile.x * 2.0 - 1.0, 1.0 - tile.y * 2.0, 0.5 - dot(q, to) * 0.2, 1);
  o.normal = vec3f(dot(turned, right), dot(turned, up), dot(turned, to));
  o.uv = uv; o.flags = rig.z;
  return o;
}

struct Photo { @location(0) parts: vec4f, @location(1) form: vec4f }
@fragment fn expose(p: Point) -> Photo {
  let layer = i32(p.flags & 255u); let region = (p.flags >> 8u) & 255u; let shade = f32((p.flags >> 16u) & 255u) / 255.0;
  let skin = textureSample(skins, smp, p.uv, layer); let extra = textureSample(extras, smp, p.uv, layer);
  if (max(abs(p.inside.x), abs(p.inside.y)) > 0.98 || ((p.flags >> 26u) & 3u) != 0u || (((p.flags >> 25u) & 1u) != 0u && region != ${Region.coat}u) || (region == ${Region.hair}u && extra.a < 0.4)) { discard; }
  let c = select(skin.rgb, extra.rgb, region == ${Region.hair}u || region == ${Region.hard}u);
  let lit = dot(c, vec3f(0.2126, 0.7152, 0.0722)) * (0.4 + 0.6 * shade);
  var parts = vec4f(0); var gear = 0.0;
  switch region {
    case ${Region.upper}u: { parts.x = lit / S.upper; }
    case ${Region.lower}u: { parts.y = lit / S.lower; }
    case ${Region.shoe}u: { parts.y = lit * 0.2 / S.lower; }
    case ${Region.skin}u, ${Region.eye}u, ${Region.mouth}u: { parts.z = lit / S.skin; }
    case ${Region.scalp}u, ${Region.hard}u, ${Region.hair}u: { parts.w = lit * 4.0; }
    default: { gear = 0.85; }
  }
  let n = normalize(p.normal) * select(-1.0, 1.0, p.normal.z >= 0.0);
  return Photo(sqrt(min(parts / 4.0, vec4f(1))), vec4f(sqrt(gear / 4.0), 1.0, n.xy * 0.5 + 0.5));
}`;

/** Rows of the picture list: people seen from the start, those who only throw shadows from the end. */
class Rows {
  readonly data: Float32Array;
  readonly who: Uint16Array;
  shown = 0;
  hidden = 0;

  constructor(readonly room: number) {
    this.data = new Float32Array(room * ROWS * 4);
    this.who = new Uint16Array(room);
  }
}

/** People too small for a mesh: pictures of everybody from all sides, taken on the GPU once at the start, lit like everything else. */
export class FarCrowd {
  private readonly mesh: Mesh & { count: number };
  /** The same pictures turned to the sun, to throw shadows: also of people who are drawn as meshes but too far away to throw their own. */
  private readonly shade: Mesh & { count: number };
  private readonly rows: StorageInstancedBufferAttribute;
  /** How strongly jacket, trousers, skin and hair show, as square roots of a quarter; what is carried, cover, normal towards the camera. */
  private readonly parts: { gpu: GPUTexture; map: ExternalTexture };
  private readonly form: { gpu: GPUTexture; map: ExternalTexture };
  /** One for each of the crowd's sets. */
  private readonly sets: readonly Rows[];
  /** Avatars that are photographed, and per avatar which of them stands in for it. */
  private readonly models: number[];
  private readonly model: number[];

  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    gi: RadianceVolume,
    paint: StorageInstancedBufferAttribute,
    private readonly assets: Pick<PeopleAssets, 'avatars' | 'soon' | 'clips' | 'gear' | 'scale'>,
    capacity: number,
    sets: number,
  ) {
    const device = gpuDevice(renderer);
    const { avatars, soon } = assets;
    const tall = (a: number): number => avatars[a]!.height;
    this.models = ['m', 'f'].flatMap((sex) => {
      const all = avatars.flatMap((a, i) => (a.sex === sex && !a.hat && i < soon ? [i] : [])).sort((a, b) => tall(a) - tall(b));
      const n = Math.min(MODELS, all.length);
      return Array.from({ length: n }, (_, k) => all[Math.floor(((k + 0.5) / n) * all.length)]!);
    });
    this.model = avatars.map((a) => {
      const off = (m: number): number => Math.abs(tall(m) - a.height) + (avatars[m]!.sex === a.sex ? 0 : 9);
      return this.models.reduce((best, m, i) => (off(m) < off(this.models[best]!) ? i : best), 0);
    });
    const layers = this.models.length * GUISES;
    this.parts = createBaked(device, 'far people', COLUMNS * TILE[0], TILTS.length * TILE[1], layers);
    this.form = createBaked(device, 'far people form', COLUMNS * TILE[0], TILTS.length * TILE[1], layers);
    this.sets = Array.from({ length: sets }, () => new Rows(capacity));
    this.rows = new StorageInstancedBufferAttribute(new Float32Array(capacity * ROWS * 4), 4);
    this.mesh = Object.assign(new Mesh(new PlaneGeometry(2, 2), this.material(gi, paint)), { count: 1 });
    this.mesh.name = 'people:far';
    this.mesh.receiveShadow = true;
    this.shade = Object.assign(new Mesh(this.mesh.geometry, this.mesh.material), { count: 1 });
    this.shade.name = 'people:shade';
    this.shade.castShadow = true;
    this.shade.layers.set(LAYER_CASTER);
    for (const m of [this.mesh, this.shade]) {
      m.frustumCulled = false;
      m.userData.dynamic = true;
      scene.add(m);
    }
  }

  /** Take the pictures. Uses the first slots of the poser. */
  async bake(poser: Poser, textures: PeopleTextures, mesh: BodyMesh): Promise<void> {
    const { assets, renderer } = this;
    const { avatars, clips, gear } = assets;
    const device = gpuDevice(renderer);
    const clip = (name: string): number => Math.max(0, clips.findIndex((c) => c.name === name));
    const luma = (c: readonly number[]): number => Math.max(0.003, c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722);
    const m = poser.motion;
    const sitters = this.models.map((i) => avatars[i]!);
    sitters.forEach((a, i) => {
      const walk = clip(a.sex === 'm' ? 'walkM' : 'walkF');
      const stand = clip(a.sex === 'm' ? 'idleM' : 'idleF');
      for (let held = 0; held < 2; held++)
        for (let p = 0; p < POSES; p++) {
          const k = ((i * 2 + held) * POSES + p) * CHANNELS * 4;
          const [c, frame] = p < STEPS ? [walk, (p / STEPS) * clips[walk]!.count] : [stand, 0];
          m.set([0, 0, 0, 0, 1, 0, 0.5, this.models[i]!, c, frame, c, frame, 1, 0, 0, 0, holds(Hold.free, held ? Hold.umbrella : Hold.free), 0, 0, 0, p < STEPS ? 1.3 : 0, 0, held ? 0 : 1, 0, 1, 1, 0, 1, 0, 1, 0, held], k);
        }
    });
    const slots = sitters.length * 2 * POSES;
    poser.update(Uint32Array.from({ length: slots }, (_, i) => i), slots, slots);

    const uniforms = (data: ArrayBuffer): GPUBuffer => {
      const b = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(b, 0, data);
      return b;
    };
    const common = new ArrayBuffer(16);
    new Float32Array(common)[0] = assets.scale;
    new Uint32Array(common).set([poser.rows, poser.now.value, poser.boneCount], 1);
    const commons = uniforms(common);
    const module = device.createShaderModule({ label: 'far people', code: PHOTO_WGSL });
    const stream = (arrayStride: number, format: GPUVertexFormat, shaderLocation: number): GPUVertexBufferLayout => ({ arrayStride, attributes: [{ format, offset: 0, shaderLocation }] });
    const [pipeline, [mips]] = await Promise.all([
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'stand', buffers: [stream(8, 'snorm16x4', 0), stream(4, 'snorm8x4', 1), stream(4, 'unorm16x2', 2), stream(12, 'uint32x3', 3)] },
        fragment: { module, entryPoint: 'expose', targets: [{ format: 'rgba8unorm' }, { format: 'rgba8unorm' }] },
        primitive: { topology: 'triangle-list', cullMode: 'none' },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' },
        multisample: { count: 4 },
      }),
      pipelines(device, MIP_WGSL, ['averageMip']),
    ]);
    const size = [COLUMNS * TILE[0], TILTS.length * TILE[1]];
    const sheet = (format: GPUTextureFormat): GPUTexture => device.createTexture({ size, format, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    const [a, b, depth] = [sheet('rgba8unorm'), sheet('rgba8unorm'), sheet('depth24plus')];
    const source = (t: { map: ExternalTexture }): GPUTextureView => (t.map as unknown as { sourceTexture: GPUTexture }).sourceTexture.createView({ dimension: '2d-array' });
    const [skins, extras] = [source(textures.color), source(textures.extra)];
    const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    const encoder = device.createCommandEncoder({ label: 'far people' });
    const spent: GPUBuffer[] = [];
    sitters.forEach((avatar, i) => {
      const { tones, skin, lods } = avatar;
      const worn: Range[][] = [[], [gear.umbrella[SITTER]!, gear.canopy[SITTER]!]];
      worn.forEach((on, guise) => {
        const data = new ArrayBuffer(16);
        new Uint32Array(data)[0] = (i * 2 + (guise === Guise.umbrella ? 1 : 0)) * POSES;
        new Float32Array(data).set([luma(tones[0]!), luma(tones[1]!), luma(skin)], 1);
        const sitter = uniforms(data);
        spent.push(sitter);
        const layer = i * GUISES + guise;
        const into = (t: GPUTexture): GPUTextureView => t.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 });
        const pass = encoder.beginRenderPass({
          colorAttachments: [[a, this.parts.gpu], [b, this.form.gpu]].map(([from, to]) => ({ view: from!.createView(), resolveTarget: into(to!), clearValue: [0, 0, 0, 0], loadOp: 'clear', storeOp: 'discard' })),
          depthStencilAttachment: { view: depth.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ buffer: commons }, { buffer: sitter }, { buffer: poser.buffer }, skins, extras, sampler].map((resource, binding) => ({ binding, resource })) }));
        mesh.streams.forEach((s, k) => pass.setVertexBuffer(k, s));
        pass.setIndexBuffer(mesh.index, 'uint16');
        const { solid, hair } = lods[SITTER]!;
        for (const [first, count, corner] of [solid, hair, ...on]) if (count) pass.drawIndexed(count, COLUMNS * TILTS.length, first, corner);
        pass.end();
      });
    });
    const shrink = encoder.beginComputePass();
    for (const t of [this.parts, this.form]) bakeMips(device, shrink, mips!, t.gpu);
    shrink.end();
    device.queue.submit([encoder.finish()]);
    for (const t of [a, b, depth]) t.destroy();
    for (const b of [commons, ...spent]) b.destroy();
    await Promise.all([this.parts, this.form].map((t) => PictureQueue.of(device).pack(renderer, t.map, 'mask')));
  }

  begin(set: number): void {
    this.sets[set]!.shown = this.sets[set]!.hidden = 0;
  }

  /** `tint`: see Tint. `step` runs 0..1 over a walk cycle and is negative for somebody standing. `seen`: false for their shadow alone. */
  add(set: number, seen: boolean, person: number, avatar: number, guise: number, tint: number, x: number, y: number, z: number, yaw: number, step: number, size: number, speed: number): void {
    const rows = this.sets[set]!;
    const row = seen ? rows.shown++ : rows.room - ++rows.hidden;
    rows.who[row] = person;
    const a = rows.data;
    const k = row * ROWS * 4;
    a[k] = x;
    a[k + 1] = y;
    a[k + 2] = z;
    a[k + 3] = yaw;
    a[k + 4] = person + 4096 * ((avatar * 4 + guise) * 4 + tint);
    a[k + 5] = step;
    a[k + 6] = size;
    a[k + 7] = speed;
  }

  /** Moves everybody of a set to where they are by now. `first`: number of the first walker. */
  carry(set: number, { x, z, yaw, step }: Walkers, first: number): void {
    const { data: a, who, room, shown, hidden } = this.sets[set]!;
    for (const [from, to] of [[0, shown], [room - hidden, room]] as const)
      for (let r = from; r < to; r++) {
        const i = who[r]! - first;
        const k = r * ROWS * 4;
        a[k] = x[i]!;
        a[k + 2] = z[i]!;
        a[k + 3] = yaw[i]!;
        if (a[k + 5]! >= 0) a[k + 5] = step[i]!;
      }
  }

  end(): number {
    const { sets } = this;
    const { array } = this.rows;
    let at = 0;
    const lay = (rows: Float32Array): void => {
      array.set(rows, at);
      at += rows.length;
    };
    for (const { data, shown } of sets) lay(data.subarray(0, shown * ROWS * 4));
    const n = at / ROWS / 4;
    for (const { data, room, hidden } of sets) lay(data.subarray((room - hidden) * ROWS * 4));
    const all = at / ROWS / 4;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    this.shade.count = all;
    this.shade.visible = all > 0;
    this.rows.clearUpdateRanges();
    this.rows.addUpdateRange(0, all * ROWS * 4);
    this.rows.needsUpdate = true;
    return n;
  }

  private material(gi: RadianceVolume, paint: StorageInstancedBufferAttribute): BodyMaterial {
    const { avatars } = this.assets;
    const s = surfaceVars();
    const body = bodyVars();
    const m = new BodyMaterial(s, body, gi);
    m.name = 'people:far';
    // They face the sun, too.
    m.shadowSide = FrontSide;
    const rows: N = (storage(this.rows, 'vec4') as N).toReadOnly();
    const paints: N = (storage(paint, 'vec4') as N).toReadOnly();
    /** Colours as photographed: jacket, trousers, skin; and whose pictures they are seen in. */
    const tones: N = uniformArray(avatars.flatMap((a, i) => [a.tones[0]!, a.tones[1]!, a.skin].map((c) => new Vector4(c[0], c[1], c[2], this.model[i]!))));
    /** Unit vectors of a picture that faces the camera from a person's middle: right, up, towards the camera. */
    const basis = (at: N, size: N): { mid: N; right: N; up: N; to: N } => {
      const mid: N = at.xyz.add(vec3(0, size.mul(MID), 0)).toVar();
      const to: N = (cameraPosition as N).sub(mid).normalize().toVar();
      const right: N = (vec3 as N)(to.z, 0, to.x.negate()).normalize().toVar();
      return { mid, right, up: (cross as N)(to, right).toVar(), to };
    };

    const tile: N = (Fn(() => {
      const row: N = rows.element(instanceIndex.mul(ROWS)).toVar();
      const more: N = rows.element(instanceIndex.mul(ROWS).add(1)).toVar();
      const { to } = basis(row, more.z);
      const around: N = (atan as N)(to.x, to.z).sub(row.w).div(Math.PI * 2);
      const turn: N = around.sub(around.round()).mul(2).toVar();
      const flip: N = turn.lessThan(0).select(float(-1), float(1));
      const side: N = abs(turn).mul(SIDES - 1).round();
      const step: N = more.y.add(flip.lessThan(0).select(float(0.5), float(0))).fract().mul(STEPS).round().mod(STEPS);
      const pose: N = more.y.lessThan(0).select(float(STEPS), step);
      const pitch: N = asin(to.y.clamp(-1, 1));
      const tilt: N = TILTS.slice(1).reduce((n: N, t, i) => n.add(pitch.greaterThan((t + TILTS[i]!) / 2).select(float(1), float(0))), float(0));
      return (vec3 as N)(pose.mul(SIDES).add(side), tilt, flip);
    })() as N).toVarying('vTile');
    const id: N = instanceIndex.toVarying('vInstance');
    m.positionNode = Fn(() => {
      const row: N = rows.element(instanceIndex.mul(ROWS)).toVar();
      const more: N = rows.element(instanceIndex.mul(ROWS).add(1)).toVar();
      const { mid, right, up } = basis(row, more.z);
      const q: N = (positionGeometry as N).xy.mul(vec2(HALF[0], HALF[1])).mul(more.z);
      const p: N = mid.add(right.mul(q.x)).add(up.mul(q.y)).toVar();
      const gone: N = more.w.mul(G.dt);
      (positionPrevious as N).assign(p.sub((vec3 as N)(sin(row.w).mul(gone), 0, cos(row.w).mul(gone))));
      return p;
    })();

    const corner: N = (positionGeometry as N).xy.toVarying('vCorner');
    const more: N = rows.element(id.mul(ROWS).add(1));
    const code: N = uint(more.x);
    const who: N = code.bitAnd(4095);
    const look: N = code.shiftRight(12);
    const avatar: N = look.shiftRight(4);
    const layer: N = uint(tones.element(avatar.mul(3)).w).mul(GUISES).add(look.shiftRight(2).bitAnd(3));
    const at: N = tile.xy.round().add(0.5).add(vec2(corner.x.mul(tile.z), corner.y.negate()).mul(0.5)).div(vec2(COLUMNS, TILTS.length));
    // Coarser mips would mix neighbouring pictures.
    const texel: N = at.mul(vec2(COLUMNS * TILE[0], TILTS.length * TILE[1]));
    const spread: N = texel.dFdx().length().max(texel.dFdy().length()).mul(G.fine).max(1).log2().min(2.5);
    const read = (t: { map: ExternalTexture }): N => texture(t.map, at).depth(layer).level(spread);
    const form: N = read(this.form).toVar();
    const dither: N = (interleavedGradientNoise as N)((screenCoordinate as N).xy.add((G.frame as N).toFloat().mod(64).mul(5.588238)));
    m.maskNode = (bool as N)(form.y.greaterThan(dither.mul(0.5).add(0.25)));

    m.colorNode = Fn(() => {
      const row: N = rows.element(id.mul(ROWS)).toVar();
      const { right, up, to } = basis(row, more.z);
      const cover: N = form.y.max(0.05);
      const slope: N = form.zw.div(cover).mul(2).sub(1).mul(vec2(tile.z, 1)).toVar();
      const n: N = right.mul(slope.x).add(up.mul(slope.y)).add(to.mul(slope.dot(slope).oneMinus().max(0.02).sqrt())).normalize().toVar();
      const parts: N = read(this.parts).div(cover).toVar();
      const share: N = vec4(parts.mul(parts).mul(4)).toVar();
      const carried: N = form.x.div(cover).toVar();
      const colour = (p: number): N => paints.element(who.mul(PAINTS).add(p));
      const tone = (k: number): N => tones.element(avatar.mul(3).add(k)).rgb;
      // Of another finish than photographed, it has the colour of its dye.
      const finish: N = colour(Paint.finish);
      const dyed = (p: number, k: number): N => finish.element(k).greaterThan(0).select(colour(p).rgb, mix(tone(k), mix(tone(k), vec3(luma(tone(k))), colour(p).w.sub(1).max(0)).mul(colour(p).rgb), colour(p).w.min(1)));
      const albedo: N = mix(dyed(Paint.upper, 0), colour(Paint.coat).rgb, look.bitAnd(Tint.coated).equal(Tint.coated).select(colour(Paint.coat).w, float(0))).mul(share.x).toVar();
      albedo.addAssign(dyed(Paint.lower, 1).mul(share.y));
      albedo.addAssign(tone(2).mul(colour(Paint.skin).rgb).mul(share.z));
      albedo.addAssign(colour(Paint.hair).w.greaterThan(0).select(colour(Paint.hair).rgb, vec3(1)).mul(share.w).mul(0.25));
      const gear: N = carried.mul(carried).mul(4).min(1).toVar();
      albedo.addAssign(look.bitAnd(Tint.clear).equal(Tint.clear).select(vec3(0.16, 0.17, 0.18), colour(Paint.gear).rgb.mul(1.4)).mul(gear));
      const damp: N = (G.wet as N).mul(smoothstep(0.3, 0.9, n.y.mul(0.5).add(0.5)));
      s.albedo.assign(albedo.mul(mix(float(1), float(0.6), damp)).max(0.002).min(0.6));
      s.normal.assign(n);
      s.rough.assign(mix(mix(float(0.8), float(0.55), damp), float(0.4), gear.mul(damp)));
      s.metal.assign(0);
      s.f0.assign(vec3(0.04));
      s.soft.assign(0.35);
      s.ao.assign(0.9);
      body.flesh.assign(vec3(0));
      body.strand.assign(0);
      body.along.assign(vec3(0, 1, 0));
      return vec4(s.albedo, 1);
    })();
    return m;
  }
}
