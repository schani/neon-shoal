import { type Camera, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cos, float, Fn, fract, instanceIndex, mix, positionGeometry, positionWorld, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { BIRD_BONES, BIRD_POSE, PAW_BONES, PAW_POSE } from './animalPoses';
import { loadBeasts } from './beastAssets';
import type { ContactShadows } from './contact';
import { peltMaterial, peltTextures } from './pelt';
import { Costume, RigPool } from './rigPool';
import type { View } from './view';

/** Motion channels of a cat or dog; see PAW_POSE. */
export const Paw = { place: 0, gait: 1, look: 2, pose: 3, mood: 4 } as const;
/** Motion channels of a bird; see BIRD_POSE. */
export const Wing = { place: 0, beat: 1, tilt: 2 } as const;

/** Cats and the dog. Actor `dog` is the last one of the pool. */
export class Beasts {
  readonly rig: RigPool;
  readonly dog: number;
  /** Resolves when the meshes are in the scene, for shaders to be compiled, and when they also have their pictures. */
  readonly built: Promise<void>;
  readonly ready: Promise<unknown>;
  private cats: Costume | null = null;
  private hound: Costume | null = null;
  private readonly drops: Mesh;
  private readonly from: N = uniform(new Vector3());
  private readonly force: N = uniform(0);

  constructor(renderer: WebGPURenderer, scene: Scene, private readonly gi: RadianceVolume, fog: Fog, cats: number) {
    this.dog = cats;
    this.rig = new RigPool(renderer, cats + 1, 5, PAW_BONES, PAW_POSE);
    const textures = peltTextures(renderer);
    this.built = loadBeasts().then(({ scale, shapes }) => {
      const seed: N = this.rig.channel(Paw.gait).w;
      const asleep: N = smoothstep(0.3, 0.7, this.rig.channel(Paw.pose).y);
      this.cats = new Costume(scene, shapes.cat, peltMaterial(gi, this.rig, scale, textures, 'cat', seed, asleep), cats, 'beasts:cat');
      this.hound = new Costume(scene, shapes.dog, peltMaterial(gi, this.rig, scale, textures, 'dog', seed), 1, 'beasts:dog');
    });
    this.ready = Promise.all([this.built, textures.ready]);
    this.drops = this.droplets(gi, fog);
    scene.add(this.drops);
  }

  /** Water flung off a shaking coat, `force` 0..1. */
  spray(x: number, y: number, z: number, force: number): void {
    this.from.value.set(x, y, z);
    this.force.value = force;
    this.drops.visible = force > 0.05;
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
      const size: N = mix(float(0.025), float(0.055), fract(i.mul(0.77))).mul(this.force);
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

  update(cats: number, dogOut: boolean, camera: Camera, view: View, contact: ContactShadows): void {
    const { cats: herd, hound } = this;
    if (!herd || !hound) return;
    this.rig.update(this.dog + 1);
    const m = this.rig.motion;
    const eye = camera.position;
    const lens = camera.projectionMatrix.elements[5]! / 2;
    herd.begin();
    hound.begin();
    const show = (i: number, into: Costume, reach: number) => {
      const k = i * 20;
      const size = m[k + 10]! * m[k + 11]!;
      if (size < 0.05 || !view.sees(m[k]!, m[k + 1]! + 0.2, m[k + 2]!, 0.8)) return;
      const d = Math.hypot(m[k]! - eye.x, m[k + 1]! - eye.y, m[k + 2]! - eye.z);
      if (d > reach) return;
      const mesh = into.add(i, (lens * size * 0.35) / Math.max(d, 0.1));
      if (d < 15) this.gi.lamps.shadows.stir(mesh, m[k]!, m[k + 1]!, m[k + 2]!, 0.5);
      if (d < 70) contact.add(m[k]!, m[k + 1]!, m[k + 2]!, m[k + 3]!, 0.13 * size, 0.3 * size, 0.6 * (1 - m[k + 17]!));
    };
    for (let i = 0; i < cats; i++) show(i, herd, 110);
    if (dogOut) show(this.dog, hound, 200);
    herd.end();
    hound.end();
  }
}

/** Gulls and pigeons. */
export class Birds {
  readonly rig: RigPool;
  readonly gull: Uint8Array;
  /** As for `Beasts`. */
  readonly built: Promise<void>;
  readonly ready: Promise<unknown>;
  private gulls: Costume | null = null;
  private pigeons: Costume | null = null;

  constructor(renderer: WebGPURenderer, scene: Scene, gi: RadianceVolume, readonly capacity: number) {
    this.rig = new RigPool(renderer, capacity, 3, BIRD_BONES, BIRD_POSE);
    this.gull = new Uint8Array(capacity);
    const textures = peltTextures(renderer);
    this.built = loadBeasts().then(({ scale, shapes }) => {
      const seed: N = this.rig.channel(Wing.beat).w;
      this.gulls = new Costume(scene, shapes.gull, peltMaterial(gi, this.rig, scale, textures, 'gull', seed), capacity, 'birds:gull');
      this.pigeons = new Costume(scene, shapes.pigeon, peltMaterial(gi, this.rig, scale, textures, 'pigeon', seed), capacity, 'birds:pigeon');
    });
    this.ready = Promise.all([this.built, textures.ready]);
  }

  update(count: number, camera: Camera, view: View, contact: ContactShadows): void {
    const { gulls, pigeons } = this;
    if (!gulls || !pigeons) return;
    this.rig.update(count);
    const m = this.rig.motion;
    const eye = camera.position;
    const lens = camera.projectionMatrix.elements[5]! / 2;
    gulls.begin();
    pigeons.begin();
    for (let i = 0; i < count; i++) {
      const k = i * 12;
      if (m[k + 10]! < 0.05 || !view.sees(m[k]!, m[k + 1]!, m[k + 2]!, 1)) continue;
      (this.gull[i] ? gulls : pigeons).add(i, (lens * m[k + 10]! * 0.3) / Math.max(0.1, Math.hypot(m[k]! - eye.x, m[k + 1]! - eye.y, m[k + 2]! - eye.z)));
      // Only on something solid: afloat there is nothing to darken.
      if (m[k + 6]! > 0.6 && m[k + 1]! > 1 && Math.abs(m[k]! - eye.x) + Math.abs(m[k + 2]! - eye.z) < 60) contact.add(m[k]!, m[k + 1]!, m[k + 2]!, m[k + 3]!, 0.08 * m[k + 10]!, 0.15 * m[k + 10]!, 0.55);
    }
    gulls.end();
    pigeons.end();
  }
}

const PER_LAMP = 5;

/** Moths circling lamps on dry nights. Entirely on the GPU once the lamps are known. */
export class Moths {
  private readonly place: InstancedBufferAttribute;
  private readonly mesh: Mesh<InstancedBufferGeometry, MeshBasicNodeMaterial>;

  constructor(
    scene: Scene,
    gi: RadianceVolume,
    fog: Fog,
    private readonly lamps = 160,
  ) {
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    this.place = new InstancedBufferAttribute(new Float32Array(lamps * PER_LAMP * 4), 4);
    g.setAttribute('place', this.place);
    g.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const place: N = attribute('place', 'vec4');
    const s: N = place.w;
    const t: N = (G.time as N).mul(mix(float(1.4), float(3), fract(s.mul(7.3)))).add(s.mul(60));
    const out: N = (G.night as N).smoothstep(0.35, 0.7).mul((G.rain as N).smoothstep(0.1, 0.4).oneMinus());
    m.positionNode = Fn(() => {
      const r: N = mix(float(0.32), float(0.85), fract(s.mul(3.7))).mul(sin(t.mul(0.31)).mul(0.35).add(0.8));
      const c: N = place.xyz.add(vec3((sin(t) as N).mul(r), (sin(t.mul(1.7).add(s.mul(9))) as N).mul(0.22).sub(0.05), (cos(t.mul(0.87)) as N).mul(r))).toVar();
      const far: N = (cameraPosition as N).sub(c).length();
      // Wings: the quad narrows and widens faster than the eye follows.
      const beat: N = sin(t.mul(21)).abs().mul(0.7).add(0.3);
      const size: N = out.mul(0.085).mul(far.smoothstep(26, 38).oneMinus());
      const q: N = (positionGeometry as N).xy.mul(size);
      const right: N = vec3((cameraViewMatrix as N).element(0).x, (cameraViewMatrix as N).element(1).x, (cameraViewMatrix as N).element(2).x);
      const up: N = vec3((cameraViewMatrix as N).element(0).y, (cameraViewMatrix as N).element(1).y, (cameraViewMatrix as N).element(2).y);
      return c.add(right.mul(q.x.mul(beat))).add(up.mul(q.y));
    })();
    const p: N = (uv() as N).mul(2).sub(1);
    // Two lobes make a moth, one makes a fly.
    const lobe: N = p.x.abs().sub(0.45).div(0.5).pow(2).add(p.y.div(0.62).pow(2));
    const light: N = gi.irradiance(positionWorld, vec3(0, 1, 0));
    m.colorNode = fog.transparent(light.mul(vec3(0.85, 0.78, 0.62)).mul(1.5).add(vec3(0.16, 0.13, 0.08)), positionWorld);
    m.opacityNode = smoothstep(1, 0.7, lobe).mul(0.85);
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'moths';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** Lamp heads, brightest first. */
  settle(lamps: readonly { x: number; y: number; z: number }[]): void {
    const n = Math.min(this.lamps, lamps.length);
    const a = this.place.array as Float32Array;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < PER_LAMP; j++) {
        const k = (i * PER_LAMP + j) * 4;
        a[k] = lamps[i]!.x;
        a[k + 1] = lamps[i]!.y;
        a[k + 2] = lamps[i]!.z;
        a[k + 3] = ((i * 0.37 + j * 0.219 + 0.05) % 1) + 0.01;
      }
    this.place.needsUpdate = true;
    this.mesh.geometry.instanceCount = n * PER_LAMP;
  }

  update(): void {
    this.mesh.visible = this.mesh.geometry.instanceCount > 0 && G.night.value > 0.35 && G.rain.value < 0.4;
  }
}
