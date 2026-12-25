import { AdditiveBlending, DoubleSide, Mesh, NodeMaterial, PlaneGeometry, type Scene } from 'three/webgpu';
import { cameraProjectionMatrix, cameraViewMatrix, float, Fn, instanceIndex, mix, smoothstep, uv, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash21 } from '../sky/noise';
import { SKY } from '../sky/skyState';

const F = Fn as N;
const BRANCHES = 7;

/** A forked bolt from the cloud base to the sea at the current strike. */
export class Lightning {
  private readonly mesh: Mesh;

  constructor(scene: Scene) {
    const m = new NodeMaterial();
    m.name = 'lightning';
    m.transparent = true;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    m.side = DoubleSide;
    m.forceSinglePass = true;
    m.blending = AdditiveBlending;
    const branch: N = float(instanceIndex);
    m.vertexNode = F(() => {
      const seed: N = SKY.strike.x.mul(0.37).add(SKY.strike.z.mul(0.71)).toVar();
      const rnd = (salt: number): N => hash21(vec2(branch.add(salt), seed));
      // Branch 0 reaches the water; the others leave it part of the way down and die in the air.
      const main: N = branch.lessThan(0.5);
      const from: N = main.select(float(0), rnd(3).mul(0.6).add(0.08)).toVar();
      const to: N = main.select(float(1), from.add(rnd(7).mul(0.28).add(0.1)).min(0.96)).toVar();
      const heading: N = rnd(11).mul(6.2832).toVar();
      const wobble = (t: N, salt: number): N => {
        let sum: N = float(0);
        for (let o = 0; o < 6; o++) {
          const x: N = t.mul(4 * 2.1 ** o).toVar();
          const a: N = hash21(vec2(x.floor().add(salt + o * 31), seed));
          const b: N = hash21(vec2(x.floor().add(salt + 1 + o * 31), seed));
          sum = sum.add(mix(a, b, x.fract()).sub(0.5).mul(95 * 0.52 ** o));
        }
        return sum;
      };
      const point = (t: N): N => {
        const y: N = mix(from, to, t).toVar();
        const stray: N = main.select(float(0), t.mul(to.sub(from)).mul(190));
        const own: N = main.select(float(0), t);
        return vec3(
          SKY.strike.x.add(wobble(y, 0)).add(heading.cos().mul(stray)).add(wobble(t.add(branch.mul(9)), 500).mul(own).mul(0.35)),
          y.oneMinus().mul(SKY.strike.y),
          SKY.strike.z.add(wobble(y, 200)).add(heading.sin().mul(stray)),
        );
      };
      const t: N = uv().y;
      const a: N = cameraViewMatrix.mul(vec4(point(t), 1)).xyz.toVar();
      const b: N = cameraViewMatrix.mul(vec4(point(t.add(0.0016)), 1)).xyz;
      const side: N = b.sub(a).cross(a).normalize();
      const wide: N = main.select(float(13), t.oneMinus().mul(6).add(2));
      return cameraProjectionMatrix.mul(vec4(a.add(side.mul(uv().x.sub(0.5).mul(wide))), 1));
    })();
    const x: N = uv().x.sub(0.5).abs().mul(2);
    const core: N = smoothstep(0.1, 0.02, x);
    const halo: N = smoothstep(1, 0, x).pow(3).mul(0.16);
    m.colorNode = vec4(vec3(0.78, 0.86, 1).mul(core).add(vec3(0.42, 0.45, 1).mul(halo)).mul(G.flash).mul(42), 1);
    this.mesh = new Mesh(new PlaneGeometry(1, 1, 1, 320), m);
    this.mesh.count = BRANCHES;
    this.mesh.name = 'lightning';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  update(): void {
    this.mesh.visible = G.flash.value > 0.02;
  }
}
