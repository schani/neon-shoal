import { type Camera, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, type MeshStandardNodeMaterial, PlaneGeometry, type Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cos, float, Fn, fract, instanceIndex, max, mix, positionGeometry, positionWorld, sin, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { birdGeometry, CAT_EYE, catGeometry, dogGeometry, Fur } from './animalMeshes';
import { BIRD_BONES, BIRD_POSE, PAW_BONES, PAW_POSE } from './animalPoses';
import type { ContactShadows } from './contact';
import type { View } from './fleet';
import { Costume, RigPool } from './rigPool';
import { Kind } from './sculpt';
import { actorMaterial, blink } from './surface';

/** Motion channels of a cat or dog; see PAW_POSE. */
export const Paw = { place: 0, gait: 1, look: 2, pose: 3, mood: 4 } as const;
/** Motion channels of a bird; see BIRD_POSE. */
export const Wing = { place: 0, beat: 1, tilt: 2 } as const;

const worn = (gi: RadianceVolume, rig: RigPool, seed: N, power?: N): MeshStandardNodeMaterial => {
  const surf: N = attribute('surf', 'uvec4');
  return actorMaterial(gi, {
    tint: rig.tint().rgb.toVarying('actorTint'),
    kind: surf.x.toFloat().toVarying('actorKind'),
    ao: surf.y.toFloat().div(255).toVarying('actorAo'),
    seed: seed.toVarying('actorSeed'),
    ...(power ? { power: power.toVarying('actorPower') } : {}),
  }) as MeshStandardNodeMaterial;
};

/** Cats and the dog. Actor `dog` is the last one of the pool. */
export class Beasts {
  readonly rig: RigPool;
  readonly dog: number;
  private readonly cats: Costume;
  private readonly hound: Costume;
  private readonly drops: Mesh;
  private readonly from: N = uniform(new Vector3());
  private readonly force: N = uniform(0);

  constructor(renderer: WebGPURenderer, scene: Scene, gi: RadianceVolume, fog: Fog, cats: number) {
    this.dog = cats;
    this.rig = new RigPool(renderer, cats + 1, 5, PAW_BONES, PAW_POSE);
    const seed: N = this.rig.channel(Paw.gait).w;
    const lie: N = this.rig.channel(Paw.pose).y;
    const surf: N = attribute('surf', 'uvec4');
    const slot: N = (attribute('rig', 'uvec4') as N).w;
    const awake: N = smoothstep(0.7, 0.3, lie);
    const cat = worn(gi, this.rig, seed);
    const lids = (p: N): N =>
      Fn(() => {
        const shut: N = max(blink(seed), awake.oneMinus()).mul(0.94);
        return slot.equal(Fur.eye).select(vec3(p.x, p.y.sub(CAT_EYE.y).mul(shut.oneMinus()).add(CAT_EYE.y), p.z.sub(shut.mul(0.003))), p);
      })();
    cat.positionNode = this.rig.skin(lids);
    this.cats = new Costume(scene, catGeometry(), cat, cats, 'beasts:cat');

    const dog = worn(gi, this.rig, seed);
    const happy: N = this.rig.channel(Paw.mood).x;
    const eyes = (p: N): N =>
      Fn(() => {
        // Lit eyes squash into a smile when it is pleased.
        const h: N = blink(seed).oneMinus().mul(mix(float(1), float(0.62), happy)).max(0.08);
        return slot.equal(Fur.eye).and((surf.x as N).equal(Kind.glow)).select(vec3(p.x, p.y.sub(0.314).mul(h).add(0.314).add(happy.mul(0.003)), p.z), p);
      })();
    dog.positionNode = this.rig.skin(eyes);
    this.hound = new Costume(scene, dogGeometry(), dog, 1, 'beasts:dog');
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
    this.rig.update(this.dog + 1);
    const m = this.rig.motion;
    const eye = camera.position;
    this.cats.begin();
    this.hound.begin();
    const show = (i: number, into: Costume, reach: number) => {
      const k = i * 20;
      const size = m[k + 10]! * m[k + 11]!;
      if (size < 0.05 || !view.sees(m[k]!, m[k + 1]! + 0.2, m[k + 2]!, 0.8)) return;
      const d = Math.hypot(m[k]! - eye.x, m[k + 1]! - eye.y, m[k + 2]! - eye.z);
      if (d > reach) return;
      into.add(i);
      if (d < 70) contact.add(m[k]!, m[k + 1]!, m[k + 2]!, m[k + 3]!, 0.13 * size, 0.3 * size, 0.6 * (1 - m[k + 17]!));
    };
    for (let i = 0; i < cats; i++) show(i, this.cats, 110);
    if (dogOut) show(this.dog, this.hound, 200);
    this.cats.end();
    this.hound.end();
  }
}

/** Gulls and pigeons. */
export class Birds {
  readonly rig: RigPool;
  readonly gull: Uint8Array;
  private readonly gulls: Costume;
  private readonly pigeons: Costume;

  constructor(renderer: WebGPURenderer, scene: Scene, gi: RadianceVolume, readonly capacity: number) {
    this.rig = new RigPool(renderer, capacity, 3, BIRD_BONES, BIRD_POSE);
    this.gull = new Uint8Array(capacity);
    const m = worn(gi, this.rig, this.rig.channel(Wing.beat).w);
    m.positionNode = this.rig.skin();
    this.gulls = new Costume(scene, birdGeometry(true), m, capacity, 'birds:gull');
    this.pigeons = new Costume(scene, birdGeometry(false), m, capacity, 'birds:pigeon');
  }

  update(count: number, camera: Camera, view: View, contact: ContactShadows): void {
    this.rig.update(count);
    const m = this.rig.motion;
    const eye = camera.position;
    this.gulls.begin();
    this.pigeons.begin();
    for (let i = 0; i < count; i++) {
      const k = i * 12;
      if (m[k + 10]! < 0.05 || !view.sees(m[k]!, m[k + 1]!, m[k + 2]!, 1)) continue;
      (this.gull[i] ? this.gulls : this.pigeons).add(i);
      // Only on something solid: afloat there is nothing to darken.
      if (m[k + 6]! > 0.6 && m[k + 1]! > 1 && Math.abs(m[k]! - eye.x) + Math.abs(m[k + 2]! - eye.z) < 60) contact.add(m[k]!, m[k + 1]!, m[k + 2]!, m[k + 3]!, 0.08 * m[k + 10]!, 0.15 * m[k + 10]!, 0.55);
    }
    this.gulls.end();
    this.pigeons.end();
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
