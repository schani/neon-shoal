import { type Scene, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cos, float, Fn, fract, mix, positionGeometry, positionWorld, sin, smoothstep, uv, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';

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
