import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, FrontSide, Group, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type Side, Sphere, StorageBufferAttribute, type StorageTexture, Vector3, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, instanceIndex, mix, modelWorldMatrix, normalLocal, positionLocal, positionWorld, smoothstep, storage, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import { type N, u } from '../nodes';
import { hash21, tile } from '../sky/noise';
import { type Film, loadFilm, moment, tubeNormals } from './film';
import { depthFade, filmLight, lines } from './hologram';
import { Shafts } from './shafts';

const F = Fn as N;
/** Skins of light over one another: a glow within, the picture, a bright rim. */
const SHELLS = 3;
/** Between the first and the last of them, as a share of the height. */
const DEEP = 0.012;
/** Seconds the picture takes to come and to go at the ends of the scene. */
const CUT = 1.6;
/** Every so many seconds the projectors lose their place for a moment. */
const FAULT = { every: 23, lasts: 0.45 };
const SLABS = 64;
/** Lines of the picture, from the feet to the crown. */
const LINES = 90;
/** Half of one over the pixels in which the outline fades. */
const OUTLINE = 0.25;
/** Wherever the performer goes, body and dress stay in here, as shares of the height. */
const BOUNDS = new Sphere(new Vector3(0, 0.6, 0), 1.6);

let film: Promise<Film> | null = null;

/** What the figure needs to know of its surroundings; all in metres. */
export interface FigureSpec {
  height: number;
  hue: number;
  /** Lenses that throw it. */
  lenses: readonly (readonly [number, number, number])[];
}

/** A performer as tall as a house, filmed in slow motion and thrown over the roofs by projectors. Feet at the origin of `root`. */
export class Figure {
  readonly root = new Group();
  /** Resolves when its meshes are in place, or nobody can say what they look like. */
  readonly built: Promise<void>;
  /** Resolves when they have their picture. */
  readonly painted: Promise<void>;
  /** Where the chest and the skirt are in the world. */
  readonly chest = new Vector3();
  readonly hem = new Vector3();
  /** 0..1, how much there is to see. */
  private readonly presence: N = u(0);
  private readonly fault: N = u(0);
  private readonly shafts: Shafts;
  private readonly tint: N = u(new Color());
  private height = 1;
  private film: Film | null = null;
  private bones = new Float32Array(0);
  private cloth = new Float32Array(0);
  /** The first ring of the dress, round the waist. */
  private waist = new Float32Array(0);
  private live: { bones: StorageBufferAttribute; cloth: BufferAttribute; folds: BufferAttribute } | null = null;
  private lit = 0;
  /** Frame of the film, and the one that body and dress are at. */
  private frame = 0;
  private posed = -1;

  constructor(renderer: WebGPURenderer, private readonly fog: Fog, private readonly noise: StorageTexture) {
    this.root.name = 'holo:figure';
    this.shafts = new Shafts(noise, this.tint, this.presence);
    this.hide();
    film ??= loadFilm(renderer);
    this.built = film.then((f) => {
      this.film = f;
      this.build(f);
    }).catch((e: unknown) => {
      film = null;
      console.warn(e);
    });
    this.painted = this.built.then(() => this.film?.painted);
  }

  /** Be the giant of another place. */
  take(spec: FigureSpec): this {
    this.height = spec.height;
    this.tint.value.set(spec.hue);
    this.root.scale.setScalar(spec.height);
    this.shafts.take(spec);
    return this;
  }

  hide(): void {
    this.root.visible = this.shafts.root.visible = false;
  }

  /** 0..1, how bright it is by itself; night is reckoned apart. */
  get brightness(): number {
    return this.lit;
  }

  /** Air lit by the projectors, in world space. */
  get air(): Group {
    return this.shafts.root;
  }

  private build(f: Film): void {
    this.bones = new Float32Array(f.bones * 12);
    this.cloth = new Float32Array(f.round * f.rows * 3);
    this.waist = new Float32Array(f.round * 3);
    const cloth = new BufferAttribute(this.cloth, 3);
    const folds = new BufferAttribute(new Float32Array(this.cloth.length), 3);
    this.live = { bones: new StorageBufferAttribute(this.bones, 4), cloth, folds };
    const body = this.body(f, this.live.bones);
    const dress = this.dress(f, cloth, folds);
    for (const m of [...body, ...dress]) {
      m.geometry.boundingSphere = BOUNDS;
      m.onBeforeRender = () => this.pose(f);
      m.layers.enable(LAYER_REFLECT);
      this.root.add(m);
    }
  }

  private material(o: { position: N; normal: N; tall: N; light: (facing: N) => N; veil: (facing: N) => N; solid?: N; double?: boolean; raster?: N }): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    if (o.double) m.side = DoubleSide;
    if (o.solid) m.maskNode = o.solid;
    m.positionNode = o.position;
    const facing: N = o.normal.normalize().dot((cameraPosition as N).sub(positionWorld).normalize()).abs().clamp(0, 1).toVar();
    // Gone within the last pixels before the outline, which has no other smoothing.
    const inside: N = facing.div(facing.fwidth().max(1e-4)).mul(OUTLINE).max(smoothstep(0.3, 0.55, facing)).clamp(0, 1);
    const raster: N = lines(o.tall.mul(LINES).add(G.time.mul(0.9)), 0.9).sub(0.5).mul(o.raster ?? 0.7).add(1);
    // The light gives out towards the feet, sooner here than there.
    const frayed: N = tile(this.noise, (positionWorld as N).xz.mul(0.09).add(G.time.mul(0.012))).g.mul(0.16);
    const there: N = depthFade(1.6).mul(this.presence).mul(smoothstep(0, 0.2, o.tall.sub(frayed))).mul(inside).mul(raster).toVar();
    const picture: N = F(() => {
      const p: N = positionWorld;
      const c: N = o.light(facing).toVar();
      // Haze drifts through the light; the lamps are never quite steady.
      const haze: N = tile(this.noise, p.xz.mul(vec2(0.031, 0.027)).add(p.y.mul(0.023)).add(G.time.mul(vec2(0.006, -0.009)))).r.mul(0.7).add(0.65);
      const slab: N = o.tall.mul(SLABS).floor();
      const lost: N = hash21(vec2(slab.mul(3.1), G.time.mul(3).add(hash21(vec2(slab, 5)).mul(7)).floor())).lessThan(mix(float(0.05), float(0.4), this.fault)).select(float(0.8), float(0));
      const clear: N = this.fog.transparent(vec3(1), p).sub(this.fog.transparent(vec3(0), p)).x.clamp(0, 1);
      return c.mul(haze).mul(lost.oneMinus()).mul(clear).mul(there).clamp(0, 9);
    })().toVar();
    m.opacityNode = there.mul(o.veil(facing));
    m.colorNode = picture;
    return m;
  }

  /** While the projectors have lost their place, slabs of the picture stand beside one another. */
  private torn(p: N): N {
    const slab: N = p.y.mul(SLABS).floor();
    const slip: N = hash21(vec2(slab.mul(7.3), G.time.mul(11).floor())).sub(0.5).mul(this.fault).mul(0.045);
    return p.add(vec3(slip, 0, slip.mul(0.5)));
  }

  private body(f: Film, bones: StorageBufferAttribute): Mesh[] {
    const pose: N = (storage(bones, 'vec4') as N).toReadOnly();
    const joints: N = attribute('joints', 'uvec4');
    const weights: N = attribute('weights', 'vec4');
    /** The three rows of the blended bone matrix. */
    const rows = (): N[] =>
      [0, 1, 2].map((r) => {
        const sum: N = vec4(0).toVar();
        for (const c of ['x', 'y', 'z', 'w']) sum.addAssign(pose.element(joints[c].mul(3).add(r)).mul(weights[c]));
        return sum;
      });
    const turned: N = F(() => {
      const n: N = vec4((normalLocal as N).xyz, 0);
      const [x, y, z] = rows() as [N, N, N];
      return vec3(x.dot(n), y.dot(n), z.dot(n)).normalize();
    });
    const placed = (out: N): N =>
      F(() => {
        const v: N = vec4(positionLocal, 1);
        const [x, y, z] = rows() as [N, N, N];
        return this.torn(vec3(x.dot(v), y.dot(v), z.dot(v)).add(turned().mul(attribute('loose', 'float')).mul(out)));
      })();
    const shell: N = varying(float(instanceIndex));
    const position: N = placed(float(instanceIndex).div(SHELLS - 1).sub(0.5).mul(DEEP));
    const normal: N = varying((modelWorldMatrix as N).mul(vec4(turned(), 0)).xyz);
    const photo: N = (texture(f.skin.map, uv()) as N).depth(0).bias(0.5);
    /** The lamp she was filmed by, from above her open hand. */
    const lamp: N = varying((modelWorldMatrix as N).mul(vec4(-0.7, 0.5, 0.5, 0)).xyz);
    const { tint } = this;
    const m = this.material({
      position,
      normal,
      tall: varying(position.y),
      solid: photo.a.greaterThan(0.45),
      // Fine lines on the face, or it could not be read.
      raster: uv().x.greaterThan(0.5).select(float(0.7), float(0.25)),
      veil: (facing) => shell.lessThan(1.5).select(smoothstep(0, 0.35, facing).mul(0.2), float(0)),
      light: (facing) => {
        const seen: N = photo.rgb.toVar();
        const level: N = seen.dot(vec3(0.2126, 0.7152, 0.0722)).pow(1.4).mul(1.35).max(0.015).toVar();
        const form: N = filmLight(normal.normalize(), lamp).mul(1.1).add(0.08).toVar();
        // Lit from within: thick parts glow, and the skin's own picture lies in the glow.
        const within: N = mix(tint, vec3(1, 0.8, 0.78), 0.35).mul(facing.pow(1.4)).mul(level.mul(0.4).add(0.02)).mul(form);
        // Her clothes are of the same light as the dress; of their picture only the creases stay.
        const worn: N = uv().x.greaterThan(0.5).select(smoothstep(0.22, 0.12, seen.dot(vec3(0.2126, 0.7152, 0.0722))), float(0)).toVar();
        const crease: N = level.mul(5).add(0.55).clamp(0.7, 1.5);
        const silk: N = this.silk(facing, float(0)).mul(crease).toVar();
        const picture: N = mix(tint.mul(level).mul(2.2), seen.mul(1.7), 0.4).mul(form).mul(smoothstep(0, 0.35, facing));
        const rim: N = mix(tint, vec3(0.7, 0.85, 1.2), 0.4).mul(facing.oneMinus().pow(2.4)).mul(smoothstep(0, 0.3, facing)).mul(6);
        return shell.lessThan(0.5).select(mix(within, silk.mul(0.8), worn), shell.lessThan(1.5).select(mix(picture, silk.mul(0.6), worn), rim));
      },
    });
    const g = new InstancedBufferGeometry();
    for (const [k, a] of Object.entries(f.body.attributes)) g.setAttribute(k, a);
    g.setIndex(f.body.index);
    g.instanceCount = SHELLS;
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 4;
    // Only the near side of the innermost skin lets those over it be seen.
    const twin = new Mesh(f.body, this.depth(placed(float(-DEEP / 2)), FrontSide, photo.a.greaterThan(0.45)));
    twin.renderOrder = 3;
    return [twin, mesh];
  }

  private depth(position: N, side: Side, solid?: N): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.transparent = true;
    m.colorWrite = false;
    m.side = side;
    m.forceSinglePass = true;
    m.positionNode = position;
    if (solid) m.maskNode = solid;
    m.polygonOffset = true;
    m.polygonOffsetFactor = m.polygonOffsetUnits = 1;
    return m;
  }

  /** Light in thin cloth: brightest where it is seen almost along the cloth. `down` 0 at the waist, 1 at the hem. */
  private silk(facing: N, down: N): N {
    const colour: N = mix(this.tint, vec3(0.2, 0.4, 1), down.mul(0.75)).toVar();
    const lamp: N = mix(vec3(1, 0.75, 0.85), colour, 0.65).mul(facing.pow(3)).mul(down.oneMinus().pow(1.5)).mul(0.12);
    return colour.mul(smoothstep(0, 0.1, facing).mul(0.045).div(facing.max(0.08).pow(1.3))).add(lamp);
  }

  /** A dress of light, of which both sides show. */
  private dress(f: Film, cloth: BufferAttribute, folds: BufferAttribute): Mesh[] {
    const g = new BufferGeometry();
    g.setAttribute('position', cloth);
    g.setAttribute('normal', folds);
    const { round, rows } = f;
    const index: number[] = [];
    const at = (j: number, k: number) => j * round + (k % round);
    for (let j = 0; j + 1 < rows; j++) for (let k = 0; k < round; k++) index.push(at(j, k), at(j + 1, k), at(j, k + 1), at(j, k + 1), at(j + 1, k), at(j + 1, k + 1));
    g.setIndex(index);
    g.setAttribute('down', new BufferAttribute(Float32Array.from({ length: round * rows }, (_, i) => Math.floor(i / round) / (rows - 1)), 1));
    const position: N = F(() => this.torn(positionLocal))();
    const down: N = varying(attribute('down', 'float'));
    const m = this.material({
      position,
      normal: varying((modelWorldMatrix as N).mul(vec4(normalLocal, 0)).xyz),
      tall: varying(position.y),
      veil: () => down.mul(-0.12).add(0.2),
      double: true,
      light: (facing) => this.silk(facing, down),
    });
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 5;
    // Laid down last, for the lens and for what floats behind.
    const twin = new Mesh(g, this.depth(position, DoubleSide));
    twin.renderOrder = 6;
    return [mesh, twin];
  }

  /** Show the scene as it stands `time` seconds into the evening. */
  update(time: number, presence: number): void {
    const { film: f, live, root } = this;
    root.visible = this.shafts.root.visible = !!live && presence * G.night.value > 0.004;
    this.lit = 0;
    if (!f || !live || !root.visible) return;
    // Seen from afar a giant moves as slowly as its size makes it fall.
    const pace = Math.sqrt(1.75 / this.height);
    const length = (f.frames - 1) / f.fps / pace;
    const t = time % length;
    const cut = Math.min(1, t / CUT, (length - t) / CUT);
    this.lit = presence * cut * cut * (3 - 2 * cut);
    this.presence.value = this.lit * G.night.value;
    this.fault.value = Math.max(time % FAULT.every < FAULT.lasts ? 1 : 0, 1 - cut);
    this.frame = t * pace * f.fps;
    const { cloth } = f.far;
    moment(this.waist, f.cloth, this.frame, [cloth, cloth, cloth, cloth], this.cloth.length);
    const [x, y, z] = [0, 1, 2].map((axis) => this.middle(axis, f.round)) as [number, number, number];
    root.updateMatrixWorld();
    root.localToWorld(this.chest.set(x, y * 1.32, z));
    root.localToWorld(this.hem.set(x, y * 0.35, z));
    this.shafts.aim(this.chest, this.hem);
  }

  /** Of the waist. */
  private middle(axis: number, round: number): number {
    let sum = 0;
    for (let k = 0; k < round; k++) sum += this.waist[k * 3 + axis]!;
    return sum / round;
  }

  /** Bring body and dress to this frame, once somebody sees them. */
  private pose(f: Film): void {
    const { live, frame } = this;
    if (!live || this.posed === frame) return;
    this.posed = frame;
    const { turn, travel, cloth } = f.far;
    moment(this.bones, f.pose, frame, [turn, turn, turn, travel]);
    moment(this.cloth, f.cloth, frame, [cloth, cloth, cloth, cloth]);
    tubeNormals(live.folds.array as Float32Array, this.cloth, f.round, f.rows);
    live.bones.needsUpdate = live.cloth.needsUpdate = live.folds.needsUpdate = true;
  }
}
