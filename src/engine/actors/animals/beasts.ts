import { type Camera, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene, StorageInstancedBufferAttribute, Vector3, type WebGPURenderer } from 'three/webgpu';
import { cameraViewMatrix, cos, float, Fn, fract, instanceIndex, mix, positionGeometry, positionWorld, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Fog } from '../../fog/fog';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import { TextureArray } from '../../textures/textureArray';
import type { ContactShadows } from '../contact';
import { Costume } from '../rigPool';
import type { View } from '../view';
import { type Breed, BREEDS, type Gear, GEAR, JOINTS, loadAnimals, picture, PICTURED } from './assets';
import { DRESS, Dress, furMaterial, instanceOf, SHELLS } from './fur';
import { Bone, BONES, type Posture, Rig, ROOM } from './rig';

type Colour = readonly [number, number, number];

/** What an animal looks like: its photograph times `tint`, or dyed with three colours; the iris of cats; what it wears. */
export interface Coat {
  tint?: Colour;
  dyed?: { dark: Colour; base: Colour; pale: Colour };
  iris?: Colour;
  gear?: Gear;
  /** Of whatever is metal. */
  paint?: Colour;
  /** Light on what it wears or on its metal, and how strong it is. */
  light?: readonly [...Colour, number];
}

/** An animal as one sees it now. */
export interface Beast {
  readonly pose: Posture;
  /** Eyes closed 0..1. */
  closed: number;
}

/** Luminance of the dark and the light hairs in a photograph, and hairs per metre. */
const GRAIN: Readonly<Record<Breed, Colour>> = { frip: [0.09, 0.3, 900], kitten: [0.06, 0.34, 900], doberman: [0.01, 0.08, 1100], boxer: [0.05, 0.2, 1100], shepherd: [0.02, 0.3, 560], robot: [0, 1, 1] };
/** Shells that hair of its length takes at most. */
const LAYERS: Readonly<Record<Breed, number>> = { frip: 16, kitten: 16, doberman: 6, boxer: 6, shepherd: 16, robot: 0 };
/** Share of the picture's height from which the hair of an animal begins to stand out, and from which it does. */
const [FLAT, FLUFFY] = [0.05, 0.11];
/** Animals with standing hair at once. */
const FURRY = 4;
/** Metres until which an animal is drawn, for each metre of its size. */
const REACH = 330;
const FLOATS = BONES * ROOM;

/** Cats and dogs. */
export class Beasts {
  readonly rigs = Object.fromEntries(BREEDS.map((b) => [b, new Rig(JOINTS[b])])) as Readonly<Record<Breed, Rig>>;
  /** Resolves when the meshes are in the scene, for shaders to be compiled, and when they also have their pictures. */
  readonly built: Promise<void>;
  readonly ready: Promise<unknown>;
  private readonly breeds: Breed[] = [];
  private readonly gear: (Gear | undefined)[] = [];
  private readonly bones: StorageInstancedBufferAttribute;
  private readonly dress: StorageInstancedBufferAttribute;
  /** The frame in which each was last posed. */
  private readonly posed: Int32Array;
  private frame = 1;
  private bodies: Partial<Record<Breed, Costume>> = {};
  private extras: Partial<Record<Breed, Partial<Record<'shells' | 'whiskers' | Gear, Costume>>>> = {};
  private readonly drops: Mesh;
  private readonly from: N = uniform(new Vector3());
  private readonly force: N = uniform(0);

  constructor(renderer: WebGPURenderer, scene: Scene, private readonly gi: RadianceVolume, fog: Fog, readonly capacity: number) {
    this.bones = new StorageInstancedBufferAttribute(new Float32Array(capacity * FLOATS * 2), 4);
    this.dress = new StorageInstancedBufferAttribute(new Float32Array(capacity * DRESS * 4), 4);
    this.posed = new Int32Array(capacity);
    const coats = new TextureArray(renderer, { label: 'animal coats', kind: 'color', size: 1024, layers: PICTURED.length });
    this.built = loadAnimals().then(({ hair, shapes }) => {
      const buffers = { bones: this.bones, dress: this.dress, hair, coats };
      const [solid, loose] = [furMaterial(gi, buffers, false), furMaterial(gi, buffers, true)];
      for (const breed of BREEDS) {
        const { near, middle, far, shells, whiskers } = shapes[breed];
        this.bodies[breed] = new Costume(scene, [near!, middle!, far!], solid, capacity, `beasts:${breed}`);
        const extra: Partial<Record<'shells' | 'whiskers' | Gear, Costume>> = (this.extras[breed] = {});
        if (shells) extra.shells = new Costume(scene, [shells], loose, FURRY * SHELLS, `beasts:${breed} fur`, false);
        if (whiskers) extra.whiskers = new Costume(scene, [whiskers], loose, capacity, `beasts:${breed} whiskers`, false);
        for (const g of GEAR) if (shapes[breed][g]) extra[g] = new Costume(scene, [shapes[breed][g]], solid, capacity, `beasts:${breed} ${g}`);
      }
    });
    this.ready = Promise.all([this.built, ...PICTURED.map((b, i) => coats.load(i, picture(b)))].map((p) => p.catch((e: unknown) => console.warn(e))));
    this.drops = this.droplets(gi, fog);
    scene.add(this.drops);
  }

  /** Who animal `i` is. */
  cast(i: number, breed: Breed, { tint = [1, 1, 1], dyed, iris = [0.36, 0.3, 0.06], gear, paint = [0.05, 0.05, 0.055], light }: Coat): void {
    this.breeds[i] = breed;
    this.gear[i] = gear;
    const { dark, base, pale } = dyed ?? { dark: tint, base: tint, pale: tint };
    const a = this.dress.array as Float32Array;
    const put = (row: number, v: readonly number[], w: number) => a.set([v[0]!, v[1]!, v[2]!, w], (i * DRESS + row) * 4);
    put(Dress.tint, tint, dyed ? 1 : 0);
    put(Dress.dark, dark, 0);
    put(Dress.base, base, 0);
    put(Dress.pale, pale, (i * 0.618) % 1);
    put(Dress.eye, iris, Math.max(0, PICTURED.indexOf(breed)));
    put(Dress.light, light ?? [0, 0, 0], light?.[3] ?? 0);
    put(Dress.grain, GRAIN[breed], 0);
    put(Dress.cut, JOINTS[breed].hind[0]![1]!, gear === 'leg' ? Bone.legs[2] + 1 : 0);
    put(Dress.paint, paint, 0);
    this.posed[i] = 0;
  }

  /** Water flung off a shaking coat, `force` 0..1. */
  spray(x: number, y: number, z: number, force: number): void {
    this.from.value.set(x, y, z);
    this.force.value = force;
    this.drops.visible = force > 0.05;
  }

  /** Draws animals, by the numbers `cast` gave them. */
  update(beasts: readonly (Beast | null)[], camera: Camera, view: View, contact: ContactShadows): void {
    const { bodies, extras, bones, dress, posed } = this;
    if (!bodies[BREEDS[0]!]) return;
    const costumes = BREEDS.flatMap((b) => [bodies[b]!, ...Object.values(extras[b]!)]);
    for (const c of costumes) c.begin();
    const { x: ex, y: ey, z: ez } = camera.position;
    const lens = camera.projectionMatrix.elements[5]! / 2;
    const m = bones.array as Float32Array;
    const d = dress.array as Float32Array;
    const now = ++this.frame;
    bones.clearUpdateRanges();
    let furry = 0;
    beasts.forEach((beast, i) => {
      if (!beast) return;
      const { pose: p } = beast;
      const breed = this.breeds[i]!;
      const tall = this.rigs[breed].tall[0] * p.size;
      const far = Math.hypot(p.x - ex, p.y + tall / 2 - ey, p.z - ez);
      if (far > REACH * tall || !view.sees(p.x, p.y + tall / 2, p.z, tall * 2.2)) return;
      const at = i * FLOATS * 2;
      // Last frame's bones, if it was seen then.
      const fresh = posed[i] !== now - 1;
      if (!fresh) m.copyWithin(at + FLOATS, at, at + FLOATS);
      this.rigs[breed].solve(p, m, at);
      if (fresh) m.copyWithin(at + FLOATS, at, at + FLOATS);
      posed[i] = now;
      bones.addUpdateRange(at, FLOATS * 2);

      const share = (lens * tall) / Math.max(far, 0.1);
      const extra = extras[breed]!;
      const fluff = extra.shells && furry < FURRY ? Math.min(1, Math.max(0, (share - FLAT) / (FLUFFY - FLAT))) : 0;
      const k = i * DRESS * 4;
      d[k + Dress.dark * 4 + 3] = beast.closed;
      d[k + Dress.base * 4 + 3] = fluff;
      const mesh = bodies[breed]!.add(i, share);
      if (fluff) {
        furry++;
        const shells = Math.round(LAYERS[breed] * (0.5 + 0.5 * Math.min(1, share / 0.3)));
        for (let s = 0; s < shells; s++) extra.shells!.add(instanceOf(i, s, shells), 1);
        extra.whiskers?.add(instanceOf(i), 1);
      }
      const gear = this.gear[i];
      if (gear && share > 0.01) extra[gear]?.add(i, 1);
      if (far < 15) this.gi.lamps.shadows.stir(mesh, p.x, p.y, p.z, tall * 1.6);
      if (far < 70) this.shade(p, tall, far, contact);
    });
    bones.needsUpdate = bones.updateRanges.length > 0;
    dress.needsUpdate = true;
    for (const c of costumes) c.end();
  }

  /** Where no light gets to: under the body, and around each paw on the ground. */
  private shade(p: Posture, tall: number, far: number, contact: ContactShadows): void {
    const low = 1 - Math.min(1, (p.front + p.back) / 2);
    const ground = (p.fore + p.rear) / 2;
    contact.add(p.x, ground, p.z, p.yaw, tall * (0.42 + 0.25 * low), tall * (0.85 + 0.1 * low), 0.42 + 0.35 * low);
    if (far > 14) return;
    for (let i = 0; i < 4; i++) if (p.paws[i * 3 + 1]! < (i > 1 ? p.rear : p.fore) + 0.03) contact.add(p.paws[i * 3]!, p.paws[i * 3 + 1]!, p.paws[i * 3 + 2]!, p.yaw, tall * 0.13, tall * 0.19, 0.6);
  }

  private droplets(gi: RadianceVolume, fog: Fog): Mesh {
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.instanceCount = 72;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const i: N = (instanceIndex as N).toFloat();
    const age: N = fract((G.time as N).mul(2.1).add(i.mul(0.618)));
    m.positionNode = Fn(() => {
      const a: N = i.mul(2.4);
      const t: N = age.mul(0.48);
      const out: N = mix(float(1.1), float(2.9), fract(i.mul(0.271)));
      const rise: N = mix(float(0.6), float(2.4), fract(i.mul(0.413)));
      const p: N = this.from.add(vec3((cos(a) as N).mul(out).mul(t.add(0.06)), rise.mul(t).sub(t.mul(t).mul(4.9)), (sin(a) as N).mul(out).mul(t.add(0.06)))).toVar();
      const right: N = vec3((cameraViewMatrix as N).element(0).x, (cameraViewMatrix as N).element(1).x, (cameraViewMatrix as N).element(2).x);
      const size: N = mix(float(0.012), float(0.03), fract(i.mul(0.77))).mul(this.force);
      return p.add(right.mul((positionGeometry as N).x).mul(size)).add(vec3(0, 1, 0).mul((positionGeometry as N).y).mul(size.mul(1.6)));
    })();
    m.colorNode = fog.transparent((gi.irradiance(positionWorld, vec3(0, 1, 0)) as N).mul(1.3).add(0.05), positionWorld);
    m.opacityNode = smoothstep(1, 0.4, (uv() as N).mul(2).sub(1).length()).mul(smoothstep(1, 0.75, age)).mul(0.7);
    const mesh = new Mesh(g, m);
    mesh.name = 'beasts:drops';
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
  }
}
