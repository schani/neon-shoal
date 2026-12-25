import { Color, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cameraWorldMatrix, exp, float, Fn, If, mix, smoothstep, step, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { depthFade } from '../holo/hologram';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { Vent } from './weather';

const F = Fn as N;
const MAX = 9000;

/** Puffs per source, by kind. */
const PUFFS: Record<Vent['kind'], number> = { steam: 14, mist: 6, smoke: 11, flame: 4, sparks: 9, spores: 10 };
const ID: Record<Vent['kind'], number> = { steam: 0, smoke: 1, flame: 2, sparks: 3, spores: 4, mist: 5 };

/** Steam, smoke, fire, embers and spores from fixed places. Every puff loops on its own clock in the vertex shader. */
export class Vents {
  private readonly place = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly look = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly geometry = new InstancedBufferGeometry();
  private readonly mesh: Mesh;

  constructor(scene: Scene, gi: RadianceVolume, noise: StorageTexture) {
    const g = this.geometry;
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    g.setAttribute('place', this.place);
    g.setAttribute('look', this.look);
    g.instanceCount = 0;

    const m = new NodeMaterial();
    m.name = 'vents';
    m.transparent = true;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;

    const place: N = attribute('place', 'vec4');
    const look: N = attribute('look', 'vec4');
    /** Mist is steam that hardly holds together: 1 for it, 0 for all else. */
    const thin: N = step(4.5, look.w);
    const vThin: N = varying(thin);
    const vKind: N = varying(look.w.floor().mul(thin.oneMinus()));
    const vSeed: N = varying(look.w.fract());
    const vAge: N = varying(float(0));
    const vLight: N = varying(vec3(0));
    const vTint: N = varying(look.xyz);
    const vClose: N = varying(float(0));
    const vWide: N = varying(float(0));
    m.vertexNode = F(() => {
      const kind: N = look.w.floor().mul(thin.oneMinus()).toVar();
      const seed: N = look.w.fract().toVar();
      const is = (k: number) => kind.equal(k);
      const pick = (a: number | N, b: number | N, c: number | N, d: number | N, e: number | N): N =>
        is(0).select(float(a), is(1).select(float(b), is(2).select(float(c), is(3).select(float(d), float(e)))));
      const size: N = place.w;
      const clock: N = G.time.mul(pick(0.34, 0.13, 1.5, 0.7, 0.11)).add(seed.mul(13.7)).toVar();
      const age: N = clock.fract().toVar();
      const turn: N = clock.floor().mul(2.399).add(seed.mul(50)).toVar();
      const a2: N = age.mul(age);
      const rise: N = pick(age.mul(3.8).sub(a2.mul(0.8)), age.mul(8.5).sub(a2.mul(1.5)), age.mul(0.9), age.mul(4.2), age.sub(0.5).mul(2.6).add(turn.sin()));
      const wander: N = pick(age.mul(0.6), age.mul(1.1), 0.1, age.mul(0.9).add(0.1), 2.2);
      const swing: N = G.time.mul(pick(0.5, 0.3, 2, 3, 0.35)).add(turn.mul(3));
      // One draught bends the whole column of a source.
      const bend: N = place.x.mul(3).add(place.z.mul(5)).add(G.time.mul(0.8)).sub(age.mul(5));
      const p: N = place.xyz.add(vec3(turn.cos().mul(wander).add(swing.sin().mul(wander).mul(0.3)), rise, turn.sin().mul(wander).add(swing.cos().mul(wander).mul(0.3))).mul(size)).toVar();
      p.xz.addAssign(vec2(bend.sin(), bend.mul(0.7).cos()).mul(is(0).select(age.mul(0.5), float(0))).mul(size));
      p.xz.addAssign(G.wind.mul(pick(a2.mul(thin.mul(1.6).add(0.75)), a2.mul(4.2).add(age.mul(0.6)), 0, age.mul(0.6), 0)));
      const view: N = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
      const far: N = view.z.negate().toVar();
      // An ember is a centimetre across, but never less than a pixel.
      const w: N = pick(age.pow(0.85).mul(1.6).add(0.26), age.sqrt().mul(2.8).add(0.5), age.mul(-0.35).add(0.95), far.mul(0.0012).max(0.011), seed.mul(0.05).add(0.05)).mul(is(3).select(float(1), size)).toVar();
      const tall: N = is(2).select(age.mul(0.5).add(1.5), is(3).select(float(1.9), is(0).select(mix(float(1.7), float(1), smoothstep(0, 0.4, age)), float(1))));
      const c: N = uv().sub(0.5).toVar();
      const spin: N = turn.add(age.mul(0.9)).mul(is(2).or(is(3)).select(float(0), is(0).select(smoothstep(0.05, 0.5, age), float(1)))).toVar();
      const q: N = vec2(c.x.mul(spin.cos()).sub(c.y.mul(spin.sin())), c.x.mul(spin.sin()).add(c.y.mul(spin.cos())).mul(tall)).mul(w);
      vAge.assign(age);
      vWide.assign(w);
      vClose.assign(smoothstep(0.4, 2.5, far).mul(smoothstep(0.003, 0.01, size.div(far.max(0.1)))).mul(exp(far.mul(G.fogDensity).mul(-0.7))));
      // Lit corner by corner, so a puff beside a lamp is bright on one side.
      const corner: N = p.add(cameraWorldMatrix.mul(vec4(q, 0, 0)).xyz.mul(0.7)).toVar();
      const lamps: N = vec3(0).toVar();
      const edge: N = cameraProjectionMatrix.mul(vec4(view, 1)).toVar();
      const shown: N = edge.xy.abs().lessThan(edge.w.add(cameraProjectionMatrix.mul(vec4(w, w, 0, 0)).xy)).all();
      If(shown.and(far.lessThan(48)).and(far.greaterThan(0.4)).and(kind.lessThan(1.5)), () => {
        lamps.assign(gi.lamps.air(corner, corner.sub(cameraPosition).normalize(), float(0.5).add(w.mul(0.3))).mul(smoothstep(48, 34, far)));
      });
      vLight.assign(gi.inscatter(corner).mul(1.8).add(lamps.mul(4.5)).add(G.skyHorizon.mul(0.2)).add(gi.irradiance(p, vec3(0, 1, 0)).mul(0.4)).add(G.sunColor.mul(0.16)).add(vec3(0.6, 0.7, 1).mul(G.flash).mul(0.5)));
      return cameraProjectionMatrix.mul(vec4(view.add(vec3(q, 0)), 1));
    })();
    m.colorNode = F(() => {
      const c: N = uv().sub(0.5).mul(2).toVar();
      const r: N = c.length().toVar();
      const is = (k: number) => vKind.sub(k).abs().lessThan(0.5);
      const age: N = vAge.toVar();
      const n: N = tile(noise, uv().mul(0.13).add(vSeed.mul(9)).add(vec2(age.mul(0.03), age.mul(-0.09))));
      const curl: N = tile(noise, uv().mul(0.34).add(vSeed.mul(5)).add(n.rg.mul(0.16)).add(vec2(0, age.mul(-0.16)))).toVar();
      const thick: N = r.oneMinus().add(n.r.sub(0.5).mul(1.5)).add(curl.r.sub(0.5).mul(0.85)).add(curl.b.sub(0.5).mul(0.4)).toVar();
      const body: N = smoothstep(0, 0.95, thick).mul(smoothstep(1, 0.35, r)).toVar();
      const shade: N = mix(float(1.3), float(0.6), body);
      // Dense at the spout; the same water fills more and more air, and dry air by day takes it sooner.
      const steam: N = body.pow(1.5).mul(smoothstep(0, 0.12, age)).mul(age.oneMinus().pow(mix(float(3), float(1.4), G.night))).div(age.mul(7).add(1)).mul(G.night.mul(0.33).add(0.08)).mul(smoothstep(0.2, 0.55, curl.r).mul(0.6).add(0.4)).mul(mix(float(1), smoothstep(0.42, 0.72, curl.r).mul(0.9), vThin));
      const smoke: N = body.mul(smoothstep(0, 0.08, age)).mul(age.oneMinus()).mul(0.62);

      const lick: N = tile(noise, vec2(uv().x.mul(0.09).add(vSeed.mul(5)), uv().y.mul(0.1).sub(G.time.mul(0.16)))).r.sub(0.5);
      const fx: N = c.x.add(lick.mul(uv().y).mul(2.6));
      const tongue: N = smoothstep(uv().y.oneMinus().mul(0.62).mul(smoothstep(0, 0.18, uv().y)).add(0.02), 0, fx.abs().add(lick.mul(0.5))).toVar();
      tongue.mulAssign(smoothstep(1, 0.72, uv().y));
      const heat: N = tongue.mul(uv().y.oneMinus().mul(0.8).add(0.35));
      const fire: N = mix(vec3(1, 0.16, 0.02), vec3(1, 0.62, 0.16), smoothstep(0.25, 0.75, heat)).mul(heat).mul(2.4).mul(age.oneMinus().mul(0.7).add(0.3));
      const ember: N = vec3(1, 0.36, 0.08).mul(smoothstep(1, 0.1, r)).mul(age.oneMinus()).mul(9);
      const glow: N = G.time.mul(1.4).add(vSeed.mul(70)).sin().mul(0.35).add(0.65);
      const spore: N = vTint.mul(smoothstep(1, 0, r).pow(1.6)).mul(age.mul(Math.PI).sin()).mul(glow).mul(G.night.mul(2.2).add(0.5));

      const out: N = is(0).select(
        vec4(vLight.mul(mix(vec3(0.9), vTint, 0.35)).mul(shade).mul(steam), steam),
        is(1).select(vec4(vLight.mul(vec3(0.075, 0.07, 0.08)).mul(shade).mul(smoke), smoke), is(2).select(vec4(fire, tongue.mul(0.25)), is(3).select(vec4(ember, 0), vec4(spore, 0)))),
      );
      return out.mul(vClose).mul(is(0).or(is(1)).select(depthFade(vWide.mul(0.45).min(0.7)), float(1)));
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'vents';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  set(vents: readonly Vent[]): void {
    let total = 0;
    for (const v of vents) total += PUFFS[v.kind];
    const share = Math.min(1, MAX / Math.max(1, total));
    let n = 0;
    for (const v of vents) {
      const own = Math.sin(v.x * 12.9898 + v.y * 4.1414 + v.z * 78.233) * 43758.5453;
      tint.set(v.color);
      const puffs = Math.max(1, Math.floor(PUFFS[v.kind] * share));
      for (let k = 0; k < puffs && n < MAX; k++, n++) {
        this.place.setXYZW(n, v.x, v.y, v.z, v.size);
        // Even spacing in time within a source, unrelated clocks between sources.
        const seed = ((k / puffs) * (1 / 13.7) + (own - Math.floor(own)) * 0.9) % 0.98;
        this.look.setXYZW(n, tint.r, tint.g, tint.b, ID[v.kind] + seed);
      }
    }
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.place.needsUpdate = this.look.needsUpdate = true;
  }
}

const tint = new Color();
