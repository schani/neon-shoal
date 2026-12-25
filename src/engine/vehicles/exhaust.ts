import { type BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, Fn, positionLocal, screenUV, sin, smoothstep, varying, vec2, vec4 } from 'three/tsl';
import { G } from '../globals';
import { depthFade } from '../holo/hologram';
import { behind } from '../pipeline/behind';
import type { N } from '../nodes';

const MOST = 48;
/** Metres from the camera within which hot air is seen to bend the picture. */
export const SHIMMER = 45;

/** Hot air under the jets: the picture behind it wavers. */
export class Exhaust {
  readonly mesh: Mesh;
  private readonly at = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly along = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly geometry = new InstancedBufferGeometry();
  private count = 0;

  constructor() {
    const quad = new PlaneGeometry(2, 1);
    this.geometry.setIndex(quad.getIndex());
    this.geometry.setAttribute('position', quad.getAttribute('position') as BufferAttribute);
    this.geometry.setAttribute('at', this.at);
    this.geometry.setAttribute('along', this.along);
    this.geometry.instanceCount = 0;
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    const at: N = attribute('at', 'vec4');
    const along: N = attribute('along', 'vec4');
    // x across, y from 0 at the nozzle to 1 where the air has cooled.
    const p: N = varying(vec2((positionLocal as N).x, (positionLocal as N).y.add(0.5)));
    // Along its own axis a jet has no side to see.
    const heat: N = varying(along.w.mul(along.xyz.dot((cameraPosition as N).sub(at.xyz).normalize()).abs().smoothstep(0.9, 0.5)));
    const away: N = varying((cameraPosition as N).sub(at.xyz).length());
    m.vertexNode = Fn(() => {
      const side: N = along.xyz.cross((cameraPosition as N).sub(at.xyz)).normalize();
      const world: N = at.xyz.add(along.xyz.mul(p.y).mul(heat.mul(2.4).add(0.8))).add(side.mul(p.x).mul(at.w).mul(p.y.mul(1.4).add(1.2)));
      return (cameraProjectionMatrix as N).mul((cameraViewMatrix as N).mul(vec4(world, 1)));
    })();
    m.colorNode = Fn(() => {
      const t: N = (G.time as N).mul(9);
      const q: N = p.mul(vec2(2.6, 7));
      const wave: N = vec2(sin(q.y.sub(t).add(sin(q.x.mul(2.1).add(t.mul(0.37))).mul(1.4))), sin(q.x.mul(3.3).add(q.y.mul(0.8)).sub(t.mul(0.8))));
      const body: N = smoothstep(1, 0.35, p.x.abs()).mul(smoothstep(0, 0.12, p.y)).mul(smoothstep(1, 0.3, p.y));
      const bend: N = wave.mul(body).mul(heat).mul(0.012).div(away.max(4));
      return vec4(behind.picture.sample((screenUV as N).add(bend)).rgb, body.mul(depthFade(0.3)));
    })();
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'vehicle exhaust';
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.count = 0;
  }

  /** `r` is the radius of the nozzle, `heat` 0..1. */
  add([x, y, z]: readonly [number, number, number], dir: readonly [number, number, number], r: number, heat: number): void {
    if (this.count >= MOST || heat < 0.05) return;
    this.at.set([x, y, z, r], this.count * 4);
    this.along.set([...dir, heat], this.count * 4);
    this.count++;
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count) this.at.needsUpdate = this.along.needsUpdate = true;
  }
}
