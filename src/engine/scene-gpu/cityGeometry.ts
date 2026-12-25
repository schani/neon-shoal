import { Box3, BufferAttribute, BufferGeometry, Frustum, IndirectStorageBufferAttribute, Matrix4, Mesh, type NodeMaterial, type Scene, Sphere, Vector3, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import { castsShadow, type MeshChunk, type Stream, STREAMS } from '../geometry/meshWriter';
import { LAYER_REFLECT } from '../layers';
import { boundsOf, CLUSTER, CLUSTER_WORDS, clusterRows, FREE, LODS } from './clusters';
import { GrowBuffer } from './growBuffer';
import { Heap } from './heap';
import { ARGS, copyShader, pickShader, VIEW_BYTES } from './pick.wgsl';
import type { SceneView, ViewKind, Views } from './views';

type Chunks = Partial<Record<Stream, MeshChunk>>;

/** Vertex attributes: name, type, items, normalized. */
const LAYOUT = [
  ['position', Float32Array, 3, false],
  ['uv', Float32Array, 2, false],
  ['normal', Int8Array, 4, true],
  ['tint', Uint8Array, 4, true],
  ['data', Uint8Array, 4, true],
  ['part', Uint32Array, 1, false],
] as const;

const mask = (test: (s: Stream) => boolean): number => STREAMS.reduce((m, s, i) => m | (test(s) ? 1 << i : 0), 0);
const ONE_SIDED = mask((s) => s === 'core' || s === 'detail' || s === 'decal');
/** What a view draws, by how many pixels a level may be off, and the smallest cluster radius it draws, in pixels. */
const KINDS: Record<ViewKind, { streams: number; oneSided: number; tolerance: number; least: number }> = {
  main: { streams: mask(() => true), oneSided: ONE_SIDED, tolerance: 0.7, least: 0.4 },
  shadow: { streams: mask(castsShadow), oneSided: 0, tolerance: 1, least: 0.7 },
  mirror: { streams: mask((s) => s !== 'detail'), oneSided: ONE_SIDED, tolerance: 1.5, least: 1.5 },
};
/** Blended, so its triangles keep their order. */
const STABLE = STREAMS.indexOf('decal');
/** Level errors of a unit that has one level. */
const NEVER = 1e9;

interface Range {
  start: number;
  size: number;
}

interface Unit {
  /** Row in the unit table. */
  row: number;
  hash: number;
  vertices: Range;
  /** In shorts. */
  indices: Range;
  clusters: Range;
  /** In triangles, of the stable stream. */
  slots: Range;
  /** Triangles per stream at the finest level. */
  triangles: number[];
}

/**
 * The still city on the GPU: all units (rooms, mostly) share one set of vertex and index buffers, and every view draws each stream
 * with a single indirect call. Before a view, compute shaders pick its clusters and list their indices (pick.wgsl.ts).
 * An edit uploads its own units and nothing else.
 */
export class CityGeometry {
  readonly meshes: Mesh[];
  private readonly device: GPUDevice;
  private readonly units = new Map<number, Unit>();
  private readonly rows = new Heap();
  private readonly vertexHeap = new Heap();
  private readonly indexHeap = new Heap();
  private readonly clusterHeap = new Heap();
  private readonly slotHeap = new Heap();
  private readonly spheres: number[] = [];
  private readonly vertexBuffers: GrowBuffer[];
  private readonly shorts: GrowBuffer;
  private readonly clusters: GrowBuffer;
  private readonly unitTable: GrowBuffer;
  private readonly picked: GrowBuffer;
  private readonly drawn: GrowBuffer;
  private readonly args: GPUBuffer;
  private readonly view: GPUBuffer;
  private readonly viewData = new ArrayBuffer(VIEW_BYTES);
  private readonly argData = new Uint32Array(STREAMS.length * ARGS + 4);
  private readonly triangles = STREAMS.map(() => 0);
  private readonly box = new Box3();
  private readonly frustum = new Frustum();
  private readonly pick: GPUComputePipeline;
  private readonly copy: GPUComputePipeline;
  private groups: [GPUBindGroup, GPUBindGroup] | null = null;
  private stale = true;

  constructor(renderer: WebGPURenderer, scene: Scene, materials: Record<Stream, NodeMaterial>, views: Views) {
    const backend = renderer.backend as unknown as { device: GPUDevice; get(o: object): { buffer?: GPUBuffer } };
    const device = (this.device = backend.device);
    const { VERTEX, INDEX, STORAGE, INDIRECT, UNIFORM, COPY_DST, COPY_SRC } = GPUBufferUsage;
    const grow = (label: string, usage: number, size: number): GrowBuffer => {
      const b = new GrowBuffer(device, `City ${label}`, usage, size);
      b.onGrow = () => (this.groups = null);
      return b;
    };
    /** Give a three.js attribute a buffer of our own. */
    const lend = <T extends BufferAttribute>(attribute: T, b: GrowBuffer): T => {
      const bind = () => (backend.get(attribute).buffer = b.buffer);
      bind();
      b.onGrow = () => {
        this.groups = null;
        bind();
      };
      return attribute;
    };
    this.vertexBuffers = LAYOUT.map(([name, type, items]) => grow(name, VERTEX, (1 << 20) * items * type.BYTES_PER_ELEMENT));
    this.shorts = grow('index store', STORAGE, 1 << 22);
    this.clusters = grow('clusters', STORAGE, 1 << 20);
    this.unitTable = grow('units', STORAGE, 1 << 17);
    this.picked = grow('picked', STORAGE, 1 << 18);
    this.drawn = grow('indices', STORAGE | INDEX, 1 << 22);
    this.view = device.createBuffer({ label: 'City view', size: VIEW_BYTES, usage: UNIFORM | COPY_DST });
    this.args = device.createBuffer({ label: 'City draws', size: this.argData.byteLength, usage: STORAGE | INDIRECT | COPY_DST | COPY_SRC });

    const attributes = LAYOUT.map(([name, type, items, normalized], i) => [name, lend(new BufferAttribute(new type(items), items, normalized), this.vertexBuffers[i]!)] as const);
    const index = lend(new BufferAttribute(new Uint32Array(3), 1), this.drawn);
    const indirect = new IndirectStorageBufferAttribute(this.argData, 1);
    backend.get(indirect).buffer = this.args;
    this.meshes = STREAMS.map((s, i) => {
      const g = new BufferGeometry();
      for (const [name, a] of attributes) g.setAttribute(name, a);
      g.setIndex(index);
      g.setIndirect(indirect, i * ARGS * 4);
      g.boundingSphere = new Sphere();
      g.boundingBox = this.box;
      const mesh = new Mesh(g, materials[s]);
      mesh.name = `city:${s}`;
      mesh.renderOrder = s === 'decal' ? 1 : 0;
      mesh.frustumCulled = false;
      mesh.castShadow = castsShadow(s);
      mesh.receiveShadow = s !== 'holo';
      mesh.layers.enable(LAYER_REFLECT);
      scene.add(mesh);
      return mesh;
    });

    const pipeline = (label: string, code: string): GPUComputePipeline => device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }) } });
    this.pick = pipeline('City pick', pickShader(STREAMS.length, STABLE));
    this.copy = pipeline('City copy', copyShader(STREAMS.length));
    views.each((v) => this.prepare(v));
  }

  /** Replace what a unit draws; null removes it. Returns whether anything changed. */
  set(id: number, chunks: Chunks | null): boolean {
    const old = this.units.get(id);
    const parts = STREAMS.map((s) => chunks?.[s]);
    const empty = parts.every((c) => !c);
    if (empty) {
      if (old) this.remove(id, old);
      return !!old;
    }
    const hash = hashOf(parts);
    if (old?.hash === hash) return false;
    if (old) this.remove(id, old);

    const count = parts.reduce((n, c) => n + (c?.vertices ?? 0), 0);
    const around = boundsOf(chunks!);
    const row = this.rows.claim(1);
    const vertices = claim(this.vertexHeap, count);
    const indices = claim(this.indexHeap, parts.reduce((n, c) => n + even(c?.index.length ?? 0), 0));
    const clusters = claim(this.clusterHeap, parts.reduce((n, c) => n + Math.ceil((c?.index.length ?? 0) / 3 / CLUSTER), 0));
    const triangles = parts.map((c) => (c?.index.length ?? 0) / 3);
    const slots = claim(this.slotHeap, triangles[STABLE]!);

    LAYOUT.forEach(([name, , items], a) => {
      let v = vertices.start;
      for (const c of parts) {
        if (!c) continue;
        this.vertexBuffers[a]!.write(v * STRIDES[a]!, c[name]);
        if (c[name].byteLength !== c.vertices * STRIDES[a]!) throw new Error(`${name}: ${c[name].byteLength / c.vertices} bytes a vertex, ${items} items`);
        v += c.vertices;
      }
    });
    const rows = new Uint32Array(clusters.size * CLUSTER_WORDS);
    let base = vertices.start;
    let first = indices.start;
    let at = 0;
    STREAMS.forEach((s, i) => {
      const c = parts[i];
      if (!c) return;
      if (c.vertices > 65536) throw new Error(`city: ${c.vertices} vertices in one ${s} chunk`);
      const shorts = new Uint16Array(even(c.index.length));
      shorts.set(c.index);
      this.shorts.write(first * 2, shorts);
      at = clusterRows(rows, at, row, (1 << LODS) - 1, s, c.position, c.index, first, base, slots.start, around);
      base += c.vertices;
      first += shorts.length;
    });
    this.clusters.write(clusters.start * CLUSTER_WORDS * 4, rows);
    this.unitTable.write(row * 32, new Float32Array([around.x, around.y, around.z, around.r, NEVER, NEVER, NEVER, 0]));
    this.spheres[row * 4] = around.x;
    this.spheres[row * 4 + 1] = around.y;
    this.spheres[row * 4 + 2] = around.z;
    this.spheres[row * 4 + 3] = around.r;
    this.units.set(id, { row, hash, vertices, indices, clusters, slots, triangles });
    triangles.forEach((n, i) => (this.triangles[i]! += n));
    this.stale = true;
    return true;
  }

  private remove(id: number, u: Unit): void {
    this.units.delete(id);
    this.clusters.write(u.clusters.start * CLUSTER_WORDS * 4, new Uint32Array(u.clusters.size * CLUSTER_WORDS).fill(FREE));
    this.spheres[u.row * 4 + 3] = -1;
    this.rows.release(u.row, 1);
    this.vertexHeap.release(u.vertices.start, u.vertices.size);
    this.indexHeap.release(u.indices.start, u.indices.size);
    this.clusterHeap.release(u.clusters.start, u.clusters.size);
    this.slotHeap.release(u.slots.start, u.slots.size);
    u.triangles.forEach((n, i) => (this.triangles[i]! -= n));
    this.stale = true;
  }

  /** Bring buffers, draw arguments and bounds up to date with the units. */
  private settle(): void {
    this.stale = false;
    for (const b of [...this.vertexBuffers, this.shorts, this.clusters, this.unitTable]) b.flush();
    let first = 0;
    STREAMS.forEach((_, i) => {
      const count = (i === STABLE ? this.slotHeap.high : this.triangles[i]!) * 3;
      this.argData.set([i === STABLE ? count : 0, 1, first, 0, 0], i * ARGS);
      first += count;
    });
    // Rows of the copying dispatch, and clusters picked.
    this.argData.set([256, 0, 1, 0], STREAMS.length * ARGS);
    this.drawn.reserve(first * 4);
    this.picked.reserve(this.clusterHeap.high * 8);
    this.box.makeEmpty();
    for (let i = 0; i < this.spheres.length; i += 4) {
      const [x, y, z, r] = [this.spheres[i]!, this.spheres[i + 1]!, this.spheres[i + 2]!, this.spheres[i + 3]!];
      if (r > 0) this.box.expandByPoint(corner.set(x - r, y - r, z - r)).expandByPoint(corner.set(x + r, y + r, z + r));
    }
    for (const m of this.meshes) this.box.getBoundingSphere(m.geometry.boundingSphere!);
  }

  /** List what one view sees, ahead of its draws. */
  private prepare(view: SceneView): void {
    if (this.stale) this.settle();
    const { device } = this;
    const { camera } = view;
    const kind = KINDS[view.kind];
    const f = new Float32Array(this.viewData);
    const u = new Uint32Array(this.viewData);
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGPUCoordinateSystem);
    this.frustum.planes.forEach(({ normal: n, constant }, i) => {
      f[i * 4] = n.x;
      f[i * 4 + 1] = n.y;
      f[i * 4 + 2] = n.z;
      f[i * 4 + 3] = constant;
    });
    const eye = camera.matrixWorld.elements;
    f[24] = eye[12]!;
    f[25] = eye[13]!;
    f[26] = eye[14]!;
    f[27] = view.zoom;
    u[28] = view.ortho ? 1 : 0;
    u[29] = kind.streams;
    u[30] = kind.oneSided;
    u[31] = this.clusterHeap.high;
    f[32] = kind.tolerance;
    f[33] = kind.least;
    device.queue.writeBuffer(this.view, 0, this.viewData);
    device.queue.writeBuffer(this.args, 0, this.argData);

    const [pick, copy] = (this.groups ??= this.bind());
    const encoder = device.createCommandEncoder({ label: 'City view' });
    const { first, count } = { first: this.argData[STABLE * ARGS + 2]!, count: this.argData[STABLE * ARGS]! };
    if (count) encoder.clearBuffer(this.drawn.buffer, first * 4, count * 4);
    const pass = encoder.beginComputePass({ label: 'City view' });
    pass.setPipeline(this.pick);
    pass.setBindGroup(0, pick);
    pass.dispatchWorkgroups(Math.ceil(this.clusterHeap.high / 64));
    pass.setPipeline(this.copy);
    pass.setBindGroup(0, copy);
    pass.dispatchWorkgroupsIndirect(this.args, STREAMS.length * ARGS * 4);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  private bind(): [GPUBindGroup, GPUBindGroup] {
    const group = (pipeline: GPUComputePipeline, ...buffers: GPUBuffer[]): GPUBindGroup =>
      this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    return [
      group(this.pick, this.view, this.unitTable.buffer, this.clusters.buffer, this.args, this.picked.buffer),
      group(this.copy, this.clusters.buffer, this.args, this.picked.buffer, this.shorts.buffer, this.drawn.buffer),
    ];
  }
}

/** Bytes per vertex and attribute. */
const STRIDES = LAYOUT.map(([, type, items]) => type.BYTES_PER_ELEMENT * items);
const even = (n: number): number => n + (n & 1);
const claim = (heap: Heap, size: number): Range => ({ start: heap.claim(size), size });

/** 53 bits over everything a unit's chunks hold. */
function hashOf(parts: readonly (MeshChunk | undefined)[]): number {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (const c of parts) {
    a = Math.imul(a ^ (c?.vertices ?? 0), 0x01000193);
    if (!c) continue;
    for (const array of [c.position, c.uv, c.normal, c.tint, c.data, c.part, c.index]) {
      const words = new Uint32Array(array.buffer, array.byteOffset, array.byteLength >> 2);
      for (let i = 0; i < words.length; i++) {
        a = Math.imul(a ^ words[i]!, 0x01000193);
        b = Math.imul(b ^ (words[i]! + (b >>> 15)), 0x5bd1e995);
      }
    }
  }
  return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff);
}

const matrix = new Matrix4();
const corner = new Vector3();
