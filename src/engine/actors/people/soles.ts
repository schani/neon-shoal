import { InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene } from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, mix, positionGeometry, smoothstep, storage, varyingProperty, vec2, vec3, vec4 } from 'three/tsl';
import type { N } from '../../nodes';
import type { Avatar } from './assets';
import type { Poser } from './poser';

/** Whose feet are shaded: the nearest, and how near they have to be. */
const MOST = 48;
const NEAR = 14;
/** Bones of the feet, each followed by that of its toes. */
const FEET = [16, 20];
/** How far a sole goes on behind the ankle and before the ball, and how far its shade reaches, in metres. */
const [HEEL, TIP, REACH] = [0.045, 0.06, 0.16];

/** Next to no light gets under a sole or into the crack beside it: a dark line that follows every foot, and fades as it is lifted. */
export class Soles {
  private readonly foot = new InstancedBufferAttribute(new Float32Array(MOST * 8), 4);
  private readonly ends = new InstancedBufferAttribute(new Float32Array(MOST * 8), 4);
  private readonly mesh: Mesh & { count: number };
  private near: { slot: number; avatar: number; ground: number; d: number }[] = [];
  /** Heel and tip of every sole at rest. */
  private readonly rest: number[][];

  constructor(
    scene: Scene,
    private readonly poser: Poser,
    avatars: readonly Avatar[],
  ) {
    this.rest = avatars.flatMap(({ bind }) =>
      FEET.map((b) => {
        const [ankle, ball] = [bind[b]!, bind[b + 1]!];
        const [x, z] = [ball[0]! - ankle[0]!, ball[2]! - ankle[2]!].map((v, _, a) => v / Math.hypot(...a)) as [number, number];
        return [ankle[0]! - x * HEEL, ankle[2]! - z * HEEL, ball[0]! + x * TIP, ball[2]! + z * TIP];
      }),
    );
    const g = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    g.setAttribute('foot', this.foot);
    g.setAttribute('ends', this.ends);
    this.mesh = Object.assign(new Mesh(g, this.material()), { count: 0 });
    this.mesh.name = 'people:soles';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  private material(): MeshBasicNodeMaterial {
    const { poser } = this;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0 });
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    const bones: N = (storage as N)(poser.bones, 'vec4').toReadOnly();
    // Slot, bone, height of the ground, strength.
    const foot: N = attribute('foot', 'vec4');
    const ends: N = attribute('ends', 'vec4');
    /** Metres across and along the sole, its length. */
    const at: N = (varyingProperty as N)('vec3', 'vSole');
    /** How far heel and tip are off the ground. */
    const lift: N = (varyingProperty as N)('vec2', 'vLift');
    m.positionNode = Fn(() => {
      const carried = (bone: N, p: N): N => {
        const row: N = foot.x.toUint().mul(poser.rows).add(bone.toUint().mul(3)).add(poser.now).toVar();
        return vec3(...[0, 1, 2].map((r) => bones.element(row.add(r)).dot(vec4(p.x, 0, p.y, 1)))).toVar();
      };
      const heel: N = carried(foot.y, ends.xy);
      const tip: N = carried(foot.y.add(1), ends.zw);
      const way: N = tip.xz.sub(heel.xz).toVar();
      const long: N = way.length().max(0.01).toVar();
      way.divAssign(long);
      const c: N = (positionGeometry as N).xz;
      const along: N = c.y.greaterThan(0).select(long.add(REACH), float(-REACH)).toVar();
      const across: N = c.x.mul(REACH + 0.04).toVar();
      at.assign(vec3(across, along, long));
      lift.assign(vec2(heel.y, tip.y).sub(foot.z).max(0));
      const flat: N = heel.xz.add(way.mul(along)).add(vec2(way.y, way.x.negate()).mul(across));
      const w: N = vec3(flat.x, foot.z.add(0.012), flat.y).toVar();
      return w.add((cameraPosition as N).sub(w).mul(0.0025));
    })();
    m.colorNode = vec3(0);
    m.opacityNode = Fn(() => {
      const t: N = at.y.div(at.z).clamp();
      const off: N = vec2(at.x, at.y.sub(at.y.clamp(0, at.z))).length().sub(mix(0.026, 0.038, smoothstep(0.2, 0.7, t))).max(0).toVar();
      const up: N = mix(lift.x, lift.y, t).toVar();
      const crack: N = off.div(up.add(0.016)).negate().exp().mul(0.8).div(up.div(0.035).pow(2).add(1));
      const around: N = off.div(0.07).negate().exp().mul(0.38).div(up.div(0.12).pow(2).add(1));
      return crack.oneMinus().mul(around.oneMinus()).oneMinus().mul(smoothstep(REACH, REACH * 0.5, off)).mul(foot.w);
    })();
    return m;
  }

  /** Somebody is drawn from this slot, `d` metres away. */
  add(slot: number, avatar: number, ground: number, d: number): void {
    if (d < NEAR) this.near.push({ slot, avatar, ground, d });
  }

  end(): void {
    const { near, mesh, foot, ends, rest } = this;
    near.sort((a, b) => a.d - b.d).length = Math.min(near.length, MOST);
    near.forEach(({ slot, avatar, ground, d }, i) =>
      FEET.forEach((bone, k) => {
        foot.array.set([slot, bone, ground, Math.min(1, (NEAR - d) / 4)], i * 8 + k * 4);
        ends.array.set(rest[avatar * 2 + k]!, i * 8 + k * 4);
      }),
    );
    mesh.count = near.length * 2;
    mesh.visible = near.length > 0;
    for (const a of [foot, ends]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, near.length * 8);
      a.needsUpdate = true;
    }
    this.near = [];
  }
}
