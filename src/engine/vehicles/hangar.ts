import { BufferAttribute, BufferGeometry, IndirectStorageBufferAttribute, InstancedBufferAttribute, Mesh, type NodeMaterial, type Scene, Sphere, type WebGPURenderer } from 'three/webgpu';
import { lend } from '../lend';
import { gpuDevice } from '../materials/bake';
import { GrowBuffer } from '../scene-gpu/growBuffer';
import type { Block, Run } from './assets';

/** Numbers of one draw: indices, instances, first index, first vertex, first instance. */
const DRAW = 5;

/** What one material draws in one pass: any runs of triangles, each for some vehicles. */
export class Line {
  private readonly offsets: number[] = [];

  constructor(
    readonly mesh: Mesh,
    private readonly draws: IndirectStorageBufferAttribute,
    /** Its first draw, and how many there may be. */
    private readonly at: number,
    private readonly room: number,
  ) {}

  /** For the vehicles listed from `from` on, `many` of them. */
  add(runs: readonly Run[], from: number, many: number): void {
    for (const [first, count, corner] of runs) {
      const n = this.offsets.length;
      if (n === this.room) return;
      this.draws.array.set([count, many, first, corner, from], (this.at + n) * DRAW);
      this.offsets.push((this.at + n) * DRAW * 4);
    }
  }

  /** Shows what was added since the last time. */
  end(): void {
    const { mesh, offsets, draws, at } = this;
    mesh.visible = offsets.length > 0;
    if (!mesh.visible) return;
    mesh.geometry.indirectOffset = offsets.splice(0);
    draws.addUpdateRange(at * DRAW, mesh.geometry.indirectOffset.length * DRAW);
  }
}

/** The triangles of all models in one set of buffers, so that a few objects draw every vehicle there is. */
export class Hangar {
  private readonly vertices: readonly [place: GrowBuffer, look: GrowBuffer];
  private readonly indices: GrowBuffer;
  private readonly attributes: Record<'position' | 'normal' | 'who', BufferAttribute>;
  private readonly index: BufferAttribute;
  private readonly who: InstancedBufferAttribute;
  private readonly draws: IndirectStorageBufferAttribute;
  private corners = 0;
  private count = 0;
  private lines = 0;
  private listed = 0;

  /** `lines` of at most `room` draws; `most` entries in the list of who is drawn. */
  constructor(
    renderer: WebGPURenderer,
    private readonly scene: Scene,
    lines: number,
    private readonly room: number,
    most: number,
  ) {
    const follow = (attribute: BufferAttribute, usage: number): GrowBuffer => {
      const b = new GrowBuffer(gpuDevice(renderer), 'Vehicle geometry', usage, 4, 1);
      b.onGrow = () => lend(renderer, attribute, b.buffer);
      b.onGrow();
      return b;
    };
    const [position, normal] = [new BufferAttribute(new Uint32Array(2), 2), new BufferAttribute(new Uint32Array(2), 2)];
    this.index = new BufferAttribute(new Uint16Array(3), 1);
    this.vertices = [follow(position, GPUBufferUsage.VERTEX), follow(normal, GPUBufferUsage.VERTEX)];
    this.indices = follow(this.index, GPUBufferUsage.INDEX);
    this.who = new InstancedBufferAttribute(new Uint32Array(most), 1);
    this.attributes = { position, normal, who: this.who };
    this.draws = new IndirectStorageBufferAttribute(new Uint32Array(lines * room * DRAW), DRAW);
  }

  line(name: string, material: NodeMaterial): Line {
    const g = new BufferGeometry();
    for (const [k, a] of Object.entries(this.attributes)) g.setAttribute(k, a);
    g.setIndex(this.index);
    g.setIndirect(this.draws, []);
    g.boundingSphere = new Sphere();
    const mesh = new Mesh(g, material);
    mesh.name = `vehicles:${name}`;
    mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
    return new Line(mesh, this.draws, this.lines++ * this.room, this.room);
  }

  /** Takes in the levels of a model. Returns where the runs of each are now. */
  park(blocks: readonly Block[]): Block['runs'][] {
    const { vertices, indices } = this;
    const sum = (of: (b: Block) => number): number => blocks.reduce((n, b) => n + of(b), 0);
    for (const v of vertices) v.reserve((this.corners + sum((b) => b.place.length / 2)) * 8);
    indices.reserve((this.count + sum((b) => b.index.length)) * 2);
    const moved = blocks.map(({ place, look, index, runs }) => {
      const { corners, count } = this;
      [place, look].forEach((data, i) => vertices[i]!.write(corners * 8, data));
      indices.write(count * 2, index);
      this.corners += place.length / 2;
      this.count += index.length;
      const move = (list: readonly Run[]): Run[] => list.map(([first, n, corner]) => [first + count, n, corner + corners]);
      return { firm: move(runs.firm), holed: move(runs.holed), glass: move(runs.glass) };
    });
    for (const b of [...vertices, indices]) b.flush();
    return moved;
  }

  begin(): void {
    this.listed = 0;
    this.who.clearUpdateRanges();
    this.draws.clearUpdateRanges();
  }

  /** Lists vehicles; returns where. */
  list(slots: readonly number[]): number {
    const from = this.listed;
    this.who.array.set(slots, from);
    this.listed += slots.length;
    return from;
  }

  end(): void {
    if (!this.listed) return;
    this.who.addUpdateRange(0, this.listed);
    this.who.needsUpdate = this.draws.needsUpdate = true;
  }
}
