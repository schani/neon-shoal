import { CylinderGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type Scene } from 'three/webgpu';
import { attribute, cos, float, Fn, mix, normalLocal, positionPrevious, sin, smoothstep, sqrt, varying, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { lit } from '../materials/lit';
import type { N } from '../nodes';
import type { Roofs } from './roofs';

const F = Fn as N;
const MAX = 1024;
const GRAVITY = 9.8;
/** Seconds something lies where it fell. */
const REST = 2.2;

export type Vec = readonly [number, number, number];

/** Something loose: a tube from `a` to `b`, or a lump where both are close. It holds until `release` and then flies off at `speed`. */
export interface Loose {
  a: Vec;
  b: Vec;
  radius: number;
  speed: Vec;
  /** Seconds from now. */
  release: number;
  steel: boolean;
}

/** Tubes and rubble that fall, bounce no more than once, and are gone. Their way is a formula of launch data. */
export class Debris {
  private readonly attrs: InstancedBufferAttribute[];
  private readonly mesh: Mesh;
  private next = 0;
  private until = -1;

  constructor(scene: Scene, gi: RadianceVolume, roofs: Roofs) {
    const g = new InstancedBufferGeometry();
    const tube = new CylinderGeometry(1, 1, 1, 7, 1);
    g.index = tube.index;
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, tube.getAttribute(k));
    this.attrs = ['place', 'along', 'speed', 'nature'].map((name) => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      return a;
    });
    g.instanceCount = MAX;

    const place: N = attribute('place', 'vec4');
    const along: N = attribute('along', 'vec4');
    const speed: N = attribute('speed', 'vec4');
    const nature: N = attribute('nature', 'vec4');
    const seed: N = nature.x;
    const steel: N = nature.y;
    const pose = (time: N): { p: N; n: N } => {
      const len: N = along.xyz.length().max(1e-3).toVar();
      const free: N = time.sub(speed.w).max(0).toVar();
      const aim: N = place.xz.add(speed.xz.mul(0.7));
      const drop: N = place.y.sub(roofs.at(aim)).toVar();
      const wet: N = roofs.at(aim).lessThan(0.5);
      const height: N = drop.sub(along.w).add(wet.select(float(2.5), float(0))).max(0);
      const landing: N = speed.y.add(sqrt(speed.y.mul(speed.y).add(height.mul(2 * GRAVITY)))).div(GRAVITY).toVar();
      const t: N = free.min(landing).toVar();
      const centre: N = place.xyz.add(speed.xyz.mul(t)).sub(vec3(0, t.mul(t).mul(GRAVITY / 2), 0));
      // Tumbles about a level axis across its flight, and ends up lying down.
      const side: N = vec3(speed.z, 0.001, speed.x.negate()).normalize().toVar();
      const turn: N = t.mul(seed.mul(3.4).sub(1.1)).mul(steel.mul(-0.55).add(1.6)).toVar();
      const spin = (v: N): N => v.mul(cos(turn)).add(side.cross(v).mul(sin(turn))).add(side.mul(side.dot(v)).mul(cos(turn).oneMinus()));
      const flat: N = smoothstep(landing.mul(0.7), landing, t).mul(free.greaterThan(0).select(steel, float(0))).toVar();
      const up: N = spin(along.xyz.div(len)).toVar();
      const y: N = vec3(up.x, up.y.mul(flat.oneMinus()), up.z).normalize().toVar();
      const x: N = y.cross(vec3(0.31, 0.2, 0.93)).normalize().toVar();
      const z: N = x.cross(y);
      const born: N = time.greaterThanEqual(place.w).and(time.lessThan(speed.w.add(landing).add(REST)));
      const left: N = smoothstep(speed.w.add(landing).add(REST), speed.w.add(landing).add(REST - 0.5), time).mul(born.select(float(1), float(0)));
      const v: N = attribute('position', 'vec3');
      // Lumps are skewed, each in its own way.
      const jag: N = sin(v.x.mul(5.1).add(v.z.mul(7.3)).add(v.y.mul(3)).add(seed.mul(40))).mul(0.3).mul(steel.oneMinus()).add(1).toVar();
      const world: N = x.mul(v.x.mul(along.w).mul(jag)).add(z.mul(v.z.mul(along.w).mul(jag))).add(y.mul(v.y.mul(len)));
      const n: N = normalLocal;
      return { p: centre.add(world.mul(left)), n: x.mul(n.x).add(z.mul(n.z)).add(y.mul(n.y)) };
    };
    const kind: N = varying(steel);
    const mark: N = varying((attribute('position', 'vec3') as N).y.add(seed.mul(9)));
    const zinc: N = mix(vec3(0.34, 0.35, 0.35), vec3(0.2, 0.1, 0.05), smoothstep(0.55, 0.95, sin(mark.mul(9)).mul(sin(mark.mul(4.7)))));
    const m = lit(gi, {
      albedo: mix(vec3(0.16, 0.155, 0.145), zinc, kind),
      rough: mix(float(0.9), float(0.42), kind),
      metal: kind.mul(0.75),
      normal: varying(F(() => pose(G.time).n)()),
    });
    m.name = 'debris';
    m.userData.moves = true;
    m.positionNode = F(() => {
      (positionPrevious as N).assign(pose(G.time.sub(G.dt)).p);
      return pose(G.time).p;
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'debris';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  add(all: readonly Loose[]): void {
    const now = G.time.value as number;
    const [place, along, speed, nature] = this.attrs as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
    for (const { a, b, radius, speed: v, release, steel } of all) {
      const i = this.next;
      this.next = (i + 1) % MAX;
      place.setXYZW(i, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, now);
      along.setXYZW(i, b[0] - a[0], b[1] - a[1], b[2] - a[2], radius);
      speed.setXYZW(i, ...v, now + release);
      nature.setXYZW(i, Math.random(), steel ? 1 : 0, 0, 0);
      this.until = Math.max(this.until, now + release + REST + 6);
    }
    if (!all.length) return;
    for (const a of this.attrs) a.needsUpdate = true;
    this.mesh.visible = true;
  }

  update(): void {
    if (this.mesh.visible && G.time.value > this.until) this.mesh.visible = false;
  }
}
