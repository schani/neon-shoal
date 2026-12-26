import { CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, mix, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { blown } from '../vehicles/wash';
import type { Vent } from './weather';

const F = Fn as N;
const MAX = 2048;

/** Quads per source, by kind. */
const QUADS = { flame: 4, sparks: 9 } as const;
const isFire = (v: Vent): v is Vent & { kind: keyof typeof QUADS } => v.kind in QUADS;

/** Fire and embers from fixed places. Every tongue and spark loops on its own clock in the vertex shader. */
export class Fires {
  private readonly place = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  /** Seed; sparks count from 1. */
  private readonly look = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  private readonly geometry = new InstancedBufferGeometry();
  private readonly mesh: Mesh;

  constructor(scene: Scene, noise: StorageTexture) {
    const g = this.geometry;
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('place', this.place);
    g.setAttribute('look', this.look);
    g.instanceCount = 0;

    const m = new NodeMaterial();
    m.name = 'fires';
    m.transparent = true;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;

    const place: N = attribute('place', 'vec4');
    const look: N = attribute('look', 'float');
    const vSpark: N = varying(look.floor());
    const vSeed: N = varying(look.fract());
    const vAge: N = varying(float(0));
    const vClose: N = varying(float(0));
    m.vertexNode = F(() => {
      const spark: N = look.floor().toVar();
      const seed: N = look.fract().toVar();
      const pick = (flame: number | N, ember: number | N): N => mix(float(flame), float(ember), spark);
      const size: N = place.w;
      const clock: N = G.time.mul(pick(1.5, 0.7)).add(seed.mul(13.7)).toVar();
      const age: N = clock.fract().toVar();
      const turn: N = clock.floor().mul(2.399).add(seed.mul(50)).toVar();
      const wander: N = pick(0.1, age.mul(0.9).add(0.1));
      const swing: N = G.time.mul(pick(2, 3)).add(turn.mul(3));
      const p: N = place.xyz.add(vec3(turn.cos().mul(wander).add(swing.sin().mul(wander).mul(0.3)), pick(age.mul(0.9), age.mul(4.2)), turn.sin().mul(wander).add(swing.cos().mul(wander).mul(0.3))).mul(size)).toVar();
      p.xz.addAssign(G.wind.mul(pick(0, age.mul(0.6))));
      p.addAssign(blown(p).mul(vec3(3.2, 1.2, 3.2)).mul(age));
      const view: N = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
      const far: N = view.z.negate().toVar();
      // An ember is a centimetre across, but never less than a pixel.
      const w: N = pick(age.mul(-0.35).add(0.95).mul(size), far.mul(0.0012).max(0.011));
      const q: N = uv().sub(0.5).mul(vec2(1, pick(age.mul(0.5).add(1.5), 1.9))).mul(w);
      vAge.assign(age);
      vClose.assign(smoothstep(0.4, 2.5, far).mul(smoothstep(0.003, 0.01, size.div(far.max(0.1)))).mul(exp(far.mul(G.fogDensity).mul(-0.7))));
      return cameraProjectionMatrix.mul(vec4(view.add(vec3(q, 0)), 1));
    })();
    m.colorNode = F(() => {
      const c: N = uv().sub(0.5).mul(2).toVar();
      const lick: N = tile(noise, vec2(uv().x.mul(0.09).add(vSeed.mul(5)), uv().y.mul(0.1).sub(G.time.mul(0.16)))).r.sub(0.5);
      const fx: N = c.x.add(lick.mul(uv().y).mul(2.6));
      const tongue: N = smoothstep(uv().y.oneMinus().mul(0.62).mul(smoothstep(0, 0.18, uv().y)).add(0.02), 0, fx.abs().add(lick.mul(0.5))).toVar();
      tongue.mulAssign(smoothstep(1, 0.72, uv().y));
      const heat: N = tongue.mul(uv().y.oneMinus().mul(0.8).add(0.35));
      const fire: N = mix(vec3(1, 0.16, 0.02), vec3(1, 0.62, 0.16), smoothstep(0.25, 0.75, heat)).mul(heat).mul(2.4).mul(vAge.oneMinus().mul(0.7).add(0.3));
      const ember: N = vec3(1, 0.36, 0.08).mul(smoothstep(1, 0.1, c.length())).mul(vAge.oneMinus()).mul(9);
      return vSpark.greaterThan(0.5).select(vec4(ember, 0), vec4(fire, tongue.mul(0.25))).mul(vClose);
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.name = m.name;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  set(vents: readonly Vent[]): void {
    let n = 0;
    for (const v of vents.filter(isFire)) {
      const own = Math.sin(v.x * 12.9898 + v.y * 4.1414 + v.z * 78.233) * 43758.5453;
      const quads = QUADS[v.kind];
      for (let k = 0; k < quads && n < MAX; k++, n++) {
        this.place.setXYZW(n, v.x, v.y, v.z, v.size);
        // Even spacing in time within a source, unrelated clocks between sources.
        this.look.setX(n, (((k / quads) * (1 / 13.7) + (own - Math.floor(own)) * 0.9) % 0.98) + (v.kind === 'sparks' ? 1 : 0));
      }
    }
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.place.needsUpdate = this.look.needsUpdate = true;
  }
}
