import { Box3, Mesh, Sphere, Vector3 } from 'three/webgpu';
import {
  type Anchor as WriterAnchor,
  type Drawing,
  type Emitter,
  type Engine,
  G,
  type GlowPoint,
  Grass,
  type GrassPatch,
  castsShadow,
  HoloKit,
  LAYER_REFLECT,
  type Light,
  mergeChunks,
  type MeshChunk,
  MeshWriter,
  type Pool,
  type PropRef,
  SPARE_PARTS,
  type Stream,
  STREAMS,
  type Vent,
} from '../../engine';
import { type Formation, type FormationKind, LEVELS, type Town } from '../../model';
import type { Anchor } from './anchors';
import { BUILDERS } from './builders';
import { createLive, KoiPond, type Live } from './live';
import { Stage } from './stage';

const BUCKET = 72;
/** Part ids are handed out in blocks, one or more per set-piece. */
const BLOCK = 32;
/** More discoveries than this at once means a city was loaded: no ceremony. */
const CROWD = 6;
const LEAVE = 0.55;
/** Seconds after discovery when lamps, water and holograms come on. */
const LIGHTS_ON = 0.7;
/** Kinds with too much in them to draw within one frame. */
const GRADUAL = new Set<FormationKind>(['courtyard', 'commons']);
/** Milliseconds of a frame that go into drawing them. */
const STINT = 1.5;

interface Piece {
  formation: Formation;
  key: number;
  bucket: string;
  chunks: Partial<Record<Stream, MeshChunk>>;
  bounds: Box3;
  props: PropRef[];
  lights: Light[];
  emitters: Emitter[];
  vents: Vent[];
  spots: readonly Anchor[];
  glows: readonly GlowPoint[];
  pools: readonly Pool[];
  lives: Live[];
  /** What the lives were made from; the same again means they carry on. */
  script: string;
  lawn: GrassPatch | null;
  /** A lawn still to be laid out. */
  sow: Stage['sow'];
  /** First part id and number of blocks. */
  parts: number;
  blocks: number;
  /** Seconds since discovery. */
  age: number;
  /** Lamps and water have come on. */
  lit: boolean;
}

interface Drawn {
  stage: Stage;
  drawing: Drawing;
}

/** A set-piece on the drawing board. What it follows stands until it is done. */
interface Draft {
  formation: Formation;
  key: number;
  parent: Piece | undefined;
  steps: Generator<void, Drawn>;
}

interface Leaving {
  piece: Piece;
  meshes: Mesh[];
  t: number;
}

const VENTS = new Set(['steam', 'smoke', 'flame', 'sparks', 'spores']);

/** Builds what each formation earns: gardens, markets, beacons, holograms. */
export class FormationView {
  private readonly kit: HoloKit;
  private readonly koi: KoiPond;
  private readonly writer = new MeshWriter();
  private readonly board = new MeshWriter();
  private readonly pieces = new Map<string, Piece>();
  private readonly drafts = new Map<string, Draft>();
  private readonly leaving: Leaving[] = [];
  private readonly meshes = new Map<string, Mesh>();
  private readonly used = new Uint8Array(Math.floor(SPARE_PARTS / BLOCK));

  constructor(
    readonly engine: Engine,
    readonly town: Town,
  ) {
    this.kit = new HoloKit(engine);
    this.koi = new KoiPond(this.kit);
  }

  /** Parts whose deck or roof this view will furnish, so architecture leaves them bare. */
  reserve(formations: readonly Formation[]): Set<number> {
    const out = new Set<number>();
    for (const f of formations) {
      if (!FURNISHED.has(f.kind)) continue;
      for (const c of f.cells) out.add(c * LEVELS + (f.kind === 'stair' ? this.town.top(c) : f.level));
    }
    return out;
  }

  /** Bring the set-pieces in line with what was found. Only what changed is touched; large ones follow over the next frames. */
  rebuild(formations: readonly Formation[]): void {
    const sharing = new Map<number, Formation[]>();
    for (const f of formations)
      for (const c of f.cells) {
        const at = sharing.get(c);
        if (at) at.push(f);
        else sharing.set(c, [f]);
      }
    const wanted = new Set(formations.map((f) => f.id));
    const gone = [...this.pieces.values()].filter((p) => !wanted.has(p.formation.id));
    const fresh = formations.filter((f) => !this.pieces.has(f.id));
    const quiet = fresh.length > CROWD;
    const touched = new Set<string>();
    for (const id of this.drafts.keys()) if (!wanted.has(id)) this.drafts.delete(id);

    for (const f of formations) {
      const old = this.pieces.get(f.id);
      const key = this.keyOf(f, sharing);
      if (this.drafts.get(f.id)?.key === key) continue;
      this.drafts.delete(f.id);
      if (old?.key === key) continue;
      const parent = old ?? gone.find((p) => p.formation.kind === f.kind && p.formation.cells.some((c) => f.cells.includes(c)));
      if (GRADUAL.has(f.kind) && !quiet) {
        this.drafts.set(f.id, { formation: f, key, parent, steps: this.draw(f, sharing, this.board) });
        continue;
      }
      const steps = this.draw(f, sharing, this.writer);
      let step = steps.next();
      while (!step.done) step = steps.next();
      this.stand(this.build(f, key, step.value, parent, quiet), touched);
    }
    for (const p of gone) {
      if (this.followed(p)) continue;
      this.pieces.delete(p.formation.id);
      touched.add(p.bucket);
      const heir = fresh.some((f) => f.kind === p.formation.kind && f.cells.some((c) => p.formation.cells.includes(c)));
      if (heir || gone.length > CROWD) this.drop(p);
      else this.leave(p);
    }
    this.show(touched);
  }

  /** Put a piece up in place of the one before it. */
  private stand(next: Piece, touched: Set<string>): void {
    const { id } = next.formation;
    const old = this.pieces.get(id);
    if (old) {
      this.drop(old);
      touched.add(old.bucket);
    }
    this.pieces.set(id, next);
    touched.add(next.bucket);
  }

  private show(touched: ReadonlySet<string>): void {
    if (!touched.size) return;
    for (const b of touched) this.merge(b);
    this.light();
    this.engine.invalidateShadows();
  }

  /** Whether something on the board is to take the place of this piece. */
  private followed(p: Piece): boolean {
    return [...this.drafts.values()].some((d) => d.parent === p);
  }

  /** Go on drawing for a moment. True when a piece was finished and put up. */
  private advance(): boolean {
    const [draft] = this.drafts.values();
    if (!draft) return false;
    const { formation: f, key, parent, steps } = draft;
    const end = performance.now() + STINT;
    let step = steps.next();
    while (!step.done && performance.now() < end) step = steps.next();
    if (!step.done) return false;
    this.drafts.delete(f.id);
    const touched = new Set<string>();
    this.stand(this.build(f, key, step.value, parent, false), touched);
    if (parent && parent.formation.id !== f.id && !this.followed(parent)) {
      this.pieces.delete(parent.formation.id);
      this.drop(parent);
      touched.add(parent.bucket);
    }
    this.show(touched);
    return true;
  }

  private light(): void {
    const lit = [...this.pieces.values()].filter((p) => p.lit);
    this.kit.glow.set(lit.flatMap((p) => p.glows));
    this.kit.pools.set(lit.flatMap((p) => p.pools));
  }

  /** Lamps and signs of all set-pieces, for global illumination. */
  emitters(): readonly Emitter[] {
    return [...this.pieces.values()].flatMap((p) => p.emitters);
  }

  /** Steam, smoke and spores rising from set-pieces. */
  vents(): readonly Vent[] {
    return [...this.pieces.values()].flatMap((p) => p.vents);
  }

  /** Places for people, boats and flyers. */
  anchors(): readonly Anchor[] {
    return [...this.pieces.values()].flatMap((p) => p.spots);
  }

  /** Press the grass down around walkers: up to eleven points of x, y, z. */
  tread(points: ArrayLike<number>): void {
    for (let i = 1; i < Grass.feet; i++) {
      const k = (i - 1) * 3;
      if (k + 2 < points.length) this.kit.grass.tread(i, points[k]!, points[k + 1]!, points[k + 2]!, 0.7);
      else this.kit.grass.tread(i, 0, -99, 0, 1);
    }
  }

  /** True when a set-piece was put up since the last rebuild, bringing steam, lamps and places of its own. */
  update(dt: number): boolean {
    const { camera } = this.engine;
    const { x, y, z } = camera.position;
    this.kit.grass.tread(0, x, y - 1.65, z, G.street.value > 0.5 || y < 4.5 ? 0.85 : 0);
    const done = this.advance();
    const bare = this.drafts.size || done ? null : [...this.pieces.values()].find((p) => p.sow);
    if (bare) this.plant(bare);
    let switched = false;
    for (const p of this.pieces.values()) {
      p.age += dt;
      if (!p.lit && p.age > LIGHTS_ON) switched = p.lit = true;
      for (const l of p.lives) l.update(dt, Math.max(0, Math.min(1, (p.age - LIGHTS_ON) / 1.4)));
      if (!p.lawn) continue;
      p.lawn.update(camera);
      const up = 1 - (1 - Math.max(0, Math.min(1, (p.age - 0.3) / 0.9))) ** 3;
      p.lawn.mesh.scale.y = up;
      p.lawn.mesh.position.y = p.formation.y * (1 - up);
    }
    if (switched) this.light();
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const l = this.leaving[i]!;
      l.t += dt / LEAVE;
      const { formation: f } = l.piece;
      // A small rise before the drop, so the eye is on it when it goes.
      const s = Math.max(0, 1 - Math.max(0, l.t - 0.18) ** 2 * 1.5 + Math.sin(Math.min(1, l.t / 0.18) * Math.PI) * 0.05);
      for (const m of l.meshes) {
        m.scale.set(0.6 + 0.4 * s, s, 0.6 + 0.4 * s);
        m.position.set(f.x * (1 - m.scale.x), f.y * (1 - s), f.z * (1 - m.scale.z));
      }
      const wide = 0.6 + 0.4 * s;
      this.engine.props.set(`leaving:${f.id}`, l.t < 1 ? l.piece.props.map((p) => ({ ...p, x: f.x + (p.x - f.x) * wide, y: f.y + (p.y - f.y) * s, z: f.z + (p.z - f.z) * wide, scale: p.scale * s })) : []);
      for (const live of l.piece.lives) live.update(dt, Math.max(0, 1 - l.t));
      if (l.t < 1) continue;
      for (const m of l.meshes) {
        m.geometry.dispose();
        m.removeFromParent();
      }
      this.drop(l.piece);
      this.leaving.splice(i, 1);
    }
    this.koi.commit();
    return done;
  }

  private plant(p: Piece): void {
    const { formation: f } = p;
    const sown = p.sow!.next();
    if (!sown.done) return;
    const { tufts, looks } = sown.value;
    p.sow = null;
    p.lawn?.dispose();
    p.lawn?.mesh.removeFromParent();
    p.lawn = tufts.length ? this.kit.lawn(tufts, looks, new Vector3(f.x, f.y, f.z), f.radius + 4) : null;
    if (p.lawn) this.engine.scene.add(p.lawn.mesh);
  }

  /** Hash of everything a set-piece looks at: the rooms around it and the formations it shares cells with. */
  private keyOf(f: Formation, sharing: ReadonlyMap<number, readonly Formation[]>): number {
    const { grid, rooms } = this.town;
    let a = 0x811c9dc5;
    const seen = new Set<number>();
    for (const c of f.cells) {
      for (const o of sharing.get(c)!) a = Math.imul(a ^ o.kind.length ^ (o.kind.charCodeAt(1) << 5), 0x01000193);
      for (let k = 0; k < 4; k++) for (const n of grid.vertCells[grid.quads[c * 4 + k]!]!) seen.add(n);
    }
    const high = f.kind === 'commons' ? 2 : LEVELS;
    for (const c of seen) for (let l = 0, i = c * LEVELS; l < high; l++, i++) a = Math.imul(a ^ rooms[i]! ^ (l << 8), 0x01000193) ^ (a >>> 13);
    return a >>> 0;
  }

  private *draw(f: Formation, sharing: ReadonlyMap<number, readonly Formation[]>, w: MeshWriter): Generator<void, Drawn> {
    // Whatever an abandoned draft left.
    w.finish();
    const stage = new Stage(this.town, w, f, sharing);
    stage.beat(0, f.x, f.y, f.z);
    w.stream('core').frame(0, 0, 0);
    const steps = BUILDERS[f.kind](stage);
    if (steps) yield* steps;
    yield;
    return { stage, drawing: w.finish() };
  }

  private build(f: Formation, key: number, { stage: s, drawing }: Drawn, parent: Piece | undefined, quiet: boolean): Piece {
    const { chunks, emitters, anchors, props, lights } = drawing;
    const { parts, blocks } = this.claim(Math.ceil(s.beats.length / BLOCK));
    // Without free ids the piece still stands, it just does not pop.
    for (const c of Object.values(chunks)) for (let i = 0; i < c.part.length; i++) c.part[i] = blocks ? c.part[i]! + parts : parts;
    for (const p of [...props, ...lights]) p.part = blocks ? p.part + parts : parts;
    const bounds = Object.values(chunks).reduce((b, c) => b.union(new Box3().setFromArray(c.position)), new Box3());
    const { anim } = this.engine;
    if (blocks) s.beats.forEach((b, i) => {
      // A garden that merely grew keeps still, except for what stands on new ground.
      const old = quiet || (parent && (parent.formation.id === f.id || parent.formation.cells.includes(this.town.grid.cellAt(b.x, b.z))));
      anim.pop(parts + i, b.x, b.y, b.z, old ? -99 : 0.12 + b.delay);
    });
    // The old lawn stays until the new one is laid.
    const lawn = parent?.lawn ?? null;
    if (parent) parent.lawn = null;
    const script = JSON.stringify(s.lives);
    const lives = parent?.script === script ? parent.lives.splice(0) : s.lives.map((l) => createLive(l, this.engine, this.kit, this.town, this.koi));
    const age = quiet ? 99 : (parent?.age ?? 0);
    return {
      formation: f,
      key,
      bucket: `${Math.round(f.x / BUCKET)},${Math.round(f.z / BUCKET)}`,
      chunks,
      bounds,
      props,
      lights,
      emitters,
      vents: anchors.filter((a): a is WriterAnchor & { kind: Vent['kind'] } => VENTS.has(a.kind)),
      spots: s.spots,
      glows: s.glows,
      pools: s.pools,
      lives,
      script,
      lawn,
      sow: s.sow,
      parts,
      blocks,
      age,
      lit: age > LIGHTS_ON,
    };
  }

  private merge(bucket: string): void {
    const pieces = [...this.pieces.values()].filter((p) => p.bucket === bucket);
    const bounds = pieces.reduce((b, p) => b.union(p.bounds), new Box3()).getBoundingSphere(new Sphere());
    // Room for the overshoot of the grow-in.
    bounds.radius += 2;
    this.engine.props.set(`formation:${bucket}`, pieces.flatMap((p) => p.props));
    this.engine.lights.set(`formation:${bucket}`, pieces.flatMap((p) => p.lights));
    for (const s of STREAMS) {
      const key = `${bucket}:${s}`;
      const parts = pieces.flatMap((p) => p.chunks[s] ?? []);
      let mesh = this.meshes.get(key);
      if (!parts.length) {
        mesh?.geometry.dispose();
        mesh?.removeFromParent();
        this.meshes.delete(key);
        continue;
      }
      const geometry = mergeChunks(parts, mesh?.geometry);
      geometry.boundingSphere = bounds;
      if (!mesh) {
        mesh = this.meshOf(s);
        this.meshes.set(key, mesh);
      }
      mesh.geometry = geometry;
    }
  }

  private meshOf(s: Stream): Mesh {
    const mesh = new Mesh(undefined, this.engine.city[s]);
    mesh.name = `formation:${s}`;
    mesh.renderOrder = s === 'decal' ? 1 : 0;
    mesh.castShadow = castsShadow(s);
    mesh.receiveShadow = s !== 'holo';
    if (s !== 'detail') mesh.layers.enable(LAYER_REFLECT);
    this.engine.scene.add(mesh);
    return mesh;
  }

  /** Let a broken set-piece sink away on its own meshes. */
  private leave(piece: Piece): void {
    piece.lawn?.dispose();
    piece.lawn?.mesh.removeFromParent();
    piece.lawn = null;
    const meshes = STREAMS.flatMap((s) => {
      const c = piece.chunks[s];
      if (!c) return [];
      const mesh = this.meshOf(s);
      mesh.geometry = mergeChunks([c]);
      mesh.frustumCulled = false;
      return [mesh];
    });
    this.engine.props.set(`leaving:${piece.formation.id}`, piece.props);
    this.leaving.push({ piece, meshes, t: 0 });
  }

  private drop(piece: Piece): void {
    for (const l of piece.lives) l.dispose();
    piece.lawn?.dispose();
    piece.lawn?.mesh.removeFromParent();
    const first = (piece.parts - this.town.rooms.length) / BLOCK;
    this.used.fill(0, first, first + piece.blocks);
  }

  private claim(blocks: number): { parts: number; blocks: number } {
    for (let i = 1; i + blocks <= this.used.length; i++) {
      let free = 0;
      while (free < blocks && !this.used[i + free]) free++;
      if (free === blocks) {
        this.used.fill(1, i, i + blocks);
        return { parts: this.town.rooms.length + i * BLOCK, blocks };
      }
      i += free;
    }
    return { parts: this.town.rooms.length, blocks: 0 };
  }
}

/** Kinds that furnish the decks or roofs they occupy. */
const FURNISHED = new Set<FormationKind>(['courtyard', 'commons', 'arch', 'nightmarket', 'terrace', 'skyport', 'crown', 'relay', 'stair', 'pier']);
