import { AdditiveBlending, BackSide, Color, CylinderGeometry, Mesh, MeshBasicNodeMaterial, type StorageTexture } from 'three/webgpu';
import { cameraPosition, float, Fn, Loop, modelWorldMatrixInverse, positionView, positionWorld, screenCoordinate, select, varying, vec2, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { airBehind, own } from './hologram';

const F = Fn as N;
const STEPS = 14;
/** Metres. */
const LAMP_RADIUS = 0.55;
/** What the cone gains in radius per metre. */
const SPREAD = 0.075;

/** Shared look of all searchlights: mist drifting through the cone. */
export class BeamLight {
  readonly material = new MeshBasicNodeMaterial();
  private readonly power: N = own('power', 1);

  constructor(noise: StorageTexture) {
    const m = this.material;
    m.transparent = true;
    m.depthWrite = false;
    m.depthTest = false;
    m.side = BackSide;
    m.blending = AdditiveBlending;
    const tint: N = own('tint', new Color());
    const length: N = own('length', 1);
    const eye: N = varying((modelWorldMatrixInverse as N).mul(vec4(cameraPosition, 1)).xyz);
    const hit: N = varying((modelWorldMatrixInverse as N).mul(vec4(positionWorld, 1)).xyz);
    m.colorNode = F(() => {
      const ray: N = hit.sub(eye).toVar();
      const exit: N = ray.length().toVar();
      const d: N = ray.div(exit).toVar();
      const apex: N = float(LAMP_RADIUS / SPREAD);
      const oz: N = eye.z.add(apex).toVar();
      const k2: N = float(SPREAD * SPREAD);
      const a: N = d.xy.dot(d.xy).sub(k2.mul(d.z).mul(d.z)).toVar();
      const b: N = eye.xy.dot(d.xy).sub(k2.mul(oz).mul(d.z)).toVar();
      const c: N = eye.xy.dot(eye.xy).sub(k2.mul(oz).mul(oz)).toVar();
      const disc: N = b.mul(b).sub(a.mul(c)).max(0).sqrt().toVar();
      const safe: N = select(a.abs().lessThan(1e-5), float(1e-5), a);
      const t0: N = b.negate().sub(disc).div(safe);
      const t1: N = b.negate().add(disc).div(safe);
      const enter: N = select(c.lessThan(0), float(0), t0.min(t1).max(0).min(exit)).toVar();
      // Stop at whatever solid thing stands in the cone. The mirror image ignores it.
      const toBack: N = (positionView as N).z.negate().max(0.01);
      const solid: N = exit.mul(airBehind().add(toBack).div(toBack));
      const end: N = select((cameraPosition as N).y.lessThan(0), exit, exit.min(solid.max(0))).toVar();
      const step: N = end.sub(enter).max(0).div(STEPS).toVar();
      const jitter: N = (screenCoordinate as N).dot(vec2(0.06711056, 0.00583715)).add(float(G.frame.bitAnd(63)).mul(0.0038)).fract().mul(52.9829189).fract();
      const sum: N = float(0).toVar();
      Loop(STEPS, ({ i }: { i: N }) => {
        const p: N = eye.add(d.mul(enter.add(step.mul(float(i).add(jitter))))).toVar();
        const width: N = p.z.max(0).mul(SPREAD).add(LAMP_RADIUS);
        const r: N = p.xy.length().div(width);
        const dust: N = tile(noise, p.xz.add(p.y).mul(0.021).add(G.time.mul(vec2(0.011, 0.007))), 1).r.mul(1.5).sub(0.2).max(0.1);
        const spread2: N = float(LAMP_RADIUS).div(width);
        sum.addAssign(r.mul(r).mul(-3.2).exp().mul(spread2.mul(spread2).add(0.012)).mul(p.z.mul(-0.014).exp()).mul(p.z.smoothstep(length, length.mul(0.55))).mul(dust));
      });
      const haze: N = G.fogDensity.mul(170).clamp(0.3, 1.4);
      // Looking down the barrel is brighter than looking across it.
      const ahead: N = d.z.negate().max(0).pow(6).mul(2.2).add(0.8);
      return tint.mul(sum).mul(step).mul(haze).mul(ahead).mul(this.power).mul(G.night.mul(0.88).add(0.12)).clamp(0, 5);
    })();
  }
}

/** Searchlight cone. Local frame: the lamp at the origin shining along +z. */
export class Beam {
  readonly mesh: Mesh;

  constructor({ material }: BeamLight, length: number, color: number) {
    const far = LAMP_RADIUS + SPREAD * length;
    const g = new CylinderGeometry(far * 1.02, LAMP_RADIUS, length, 24, 1).rotateX(Math.PI / 2).translate(0, 0, length / 2);
    this.mesh = new Mesh(g, material);
    this.mesh.name = 'holo:beam';
    this.mesh.renderOrder = 5;
    Object.assign(this.mesh.userData, { length, tint: new Color(color), power: 1 });
  }

  set power(power: number) {
    this.mesh.userData.power = power;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
  }
}
