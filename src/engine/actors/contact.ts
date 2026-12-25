import { InstancedBufferAttribute, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Scene } from 'three/webgpu';
import { attribute, cameraPosition, cos, Fn, positionGeometry, sin, uv, vec3 } from 'three/tsl';
import type { N } from '../nodes';

/** Soft dark patches that sit things on the ground. Refilled every frame. */
export class ContactShadows {
  private readonly a: InstancedBufferAttribute;
  private readonly b: InstancedBufferAttribute;
  private readonly mesh: Mesh & { count: number };
  private n = 0;

  constructor(
    scene: Scene,
    private readonly capacity: number,
  ) {
    const g = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.a = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.b = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    g.setAttribute('place', this.a);
    g.setAttribute('size', this.b);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0 });
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
    const place: N = attribute('place', 'vec4');
    const size: N = attribute('size', 'vec4');
    m.positionNode = Fn(() => {
      const p: N = (positionGeometry as N).xz.mul(size.xy);
      const c: N = cos(place.w);
      const s: N = sin(place.w);
      const w: N = place.xyz.add(vec3(p.x.mul(c).add(p.y.mul(s)), 0, p.y.mul(c).sub(p.x.mul(s)))).toVar();
      // Towards the eye, so distance does not make it flicker into the ground.
      return w.add((cameraPosition as N).sub(w).mul(0.0025));
    })();
    const d: N = (uv() as N).mul(2).sub(1).length();
    m.colorNode = vec3(0);
    m.opacityNode = d.oneMinus().clamp(0, 1).pow(1.4).mul(size.z);
    this.mesh = Object.assign(new Mesh(g, m), { count: 0 });
    this.mesh.name = 'actors:contact';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1;
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  add(x: number, y: number, z: number, yaw: number, halfWidth: number, halfLength: number, strength: number): void {
    if (this.n >= this.capacity || strength < 0.02) return;
    const i = this.n++ * 4;
    this.a.array.set([x, y + 0.012, z, yaw], i);
    this.b.array.set([halfWidth, halfLength, strength, 0], i);
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    for (const x of [this.a, this.b]) {
      x.clearUpdateRanges();
      x.addUpdateRange(0, this.n * 4);
      x.needsUpdate = true;
    }
  }
}
