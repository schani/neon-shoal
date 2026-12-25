import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type StorageTexture } from 'three/webgpu';
import { attribute, cos, float, Fn, mix, normalLocal, positionPrevious, sin, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { lit } from '../materials/lit';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { Loft, type Station } from './loft';

const F = Fn as N;

const BODY: readonly Station[] = [
  [0, 0.006, 0.006, 0.006],
  [0.03, 0.045, 0.035, 0.032],
  [0.1, 0.082, 0.07, 0.062],
  [0.22, 0.105, 0.098, 0.086],
  [0.36, 0.1, 0.1, 0.09],
  [0.52, 0.076, 0.08, 0.072],
  [0.66, 0.046, 0.054, 0.05],
  [0.76, 0.024, 0.036, 0.034],
  [0.82, 0.016, 0.034, 0.032],
];

function geometry(): InstancedBufferGeometry {
  const l = new Loft().body(BODY, 18, 12);
  // Veil tail, dorsal sail, paired fins.
  l.blade(
    Array.from({ length: 7 }, (_, i) => {
      const f = i / 3 - 1;
      return { x: 0, y: f * 0.115, t0: 0.8 + Math.abs(f) * 0.045, t1: 0.9 + Math.abs(f) ** 1.5 * 0.13, thick: 0 };
    }),
    2,
  );
  l.blade([0, 1, 2, 3].map((i) => ({ x: 0, y: 0.075 + i * 0.026, t0: 0.27 + i * 0.045, t1: 0.6 - i * 0.02, thick: 0 })), 0);
  for (const s of [1, -1]) {
    l.blade([0, 1, 2, 3].map((i) => ({ x: s * (0.075 + i * 0.045), y: -0.045 - i * 0.012, t0: 0.2 + i * 0.03, t1: 0.27 + i * 0.045 - (i === 3 ? 0.02 : 0), thick: 0 })), 1);
    l.blade([0, 1, 2].map((i) => ({ x: s * (0.045 + i * 0.03), y: -0.06 - i * 0.014, t0: 0.5 + i * 0.03, t1: 0.55 + i * 0.035, thick: 0 })), 1);
  }
  const g = new InstancedBufferGeometry();
  const src = l.build(1);
  for (const k of ['position', 'normal', 'aux']) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(src.getIndex());
  return g;
}

/** All carp of the town in one draw call, bent by the vertex shader as they swim. */
export class KoiSwarm {
  readonly mesh: Mesh;
  /** Per fish: x, y, z, yaw. */
  readonly place: Float32Array;
  /** Per fish: tail phase, turn in 1/m, length in metres, seed. A length of 0 hides it. */
  readonly swim: Float32Array;
  private readonly wasPlace: Float32Array;
  private readonly wasSwim: Float32Array;
  private readonly attrs: InstancedBufferAttribute[];
  private readonly geometry = geometry();

  constructor(gi: RadianceVolume, noise: StorageTexture, capacity: number) {
    const list = () => new Float32Array(capacity * 4);
    [this.place, this.swim, this.wasPlace, this.wasSwim] = [list(), list(), list(), list()];
    this.attrs = [this.place, this.swim, this.wasPlace, this.wasSwim].map((a) => new InstancedBufferAttribute(a, 4));
    ['place', 'swim', 'wasPlace', 'wasSwim'].forEach((k, i) => this.geometry.setAttribute(k, this.attrs[i]!));
    this.geometry.instanceCount = 0;

    const aux: N = attribute('aux', 'vec3');
    const swim: N = attribute('swim', 'vec4');
    const bend = (place: N, swim: N): { p: N; n: N } => {
      const src: N = attribute('position', 'vec3');
      const t: N = src.z;
      const L: N = swim.z;
      const d: N = float(0.36).sub(t).mul(L).toVar();
      const reach: N = t.mul(t).mul(0.85).add(0.035);
      const wave: N = swim.x.sub(t.mul(5.4)).toVar();
      const sway: N = sin(wave).mul(reach).mul(0.105).mul(L);
      const a: N = cos(wave).mul(reach).mul(0.57).add(swim.y.mul(d)).toVar();
      const fin: N = aux.x.sub(1).abs().lessThan(0.5).select(sin(swim.x.mul(0.45).add(aux.y)).mul(aux.y).mul(0.035), float(0));
      const lx: N = src.x.mul(L);
      const ly: N = src.y.add(fin).mul(L);
      const [ca, sa] = [cos(a).toVar(), sin(a).toVar()];
      const right: N = vec3(ca, 0, sa.negate());
      const q: N = vec3(sway.add(swim.y.mul(d).mul(d).mul(0.5)), ly, d).add(right.mul(lx));
      const [cy, sy] = [cos(place.w).toVar(), sin(place.w).toVar()];
      const spin = (v: N): N => vec3(v.x.mul(cy).add(v.z.mul(sy)), v.y, v.z.mul(cy).sub(v.x.mul(sy)));
      const n: N = normalLocal;
      const nn: N = right.mul(n.x).add(vec3(0, n.y, 0)).add(vec3(sa, 0, ca).mul(n.z));
      return { p: spin(q).add(place.xyz), n: spin(nn) };
    };
    const seed: N = varying(swim.w);
    const skin: N = varying(vec3(attribute('position', 'vec3') as N));
    const kind: N = varying(aux.x);
    const round: N = varying(aux.z);
    const normal: N = varying(F(() => bend(attribute('place', 'vec4'), swim).n)());
    const albedo: N = F(() => {
      const isFin: N = smoothstep(0.3, 0.6, kind);
      const flank: N = round.sub(1).abs().toVar();
      const cloud = (k: number): N => tile(noise, vec2(skin.z.mul(0.16).add(seed.mul(7.7 + k)), round.mul(0.09).add(seed.mul(3.1 + k * 1.7))), 1);
      const scales: N = cos(skin.z.mul(230)).mul(cos(round.mul(88))).mul(0.12).add(0.94);
      // Most are old bronze carp; one in four is a faded red and white, one in eight ink on white.
      const bronze: N = mix(vec3(0.028, 0.022, 0.012), vec3(0.105, 0.078, 0.038), smoothstep(0.95, 0.3, flank));
      const white: N = vec3(0.42, 0.37, 0.3);
      const red: N = mix(white, vec3(0.34, 0.062, 0.018), smoothstep(0.5, 0.56, cloud(0).r.add(smoothstep(0.1, 0.8, flank).mul(0.09))));
      const ink: N = mix(white, vec3(0.018, 0.017, 0.018), smoothstep(0.47, 0.52, cloud(1).b));
      const coat: N = seed.greaterThan(0.875).select(ink, seed.greaterThan(0.6).select(red, bronze)).toVar();
      const web: N = sin(round.mul(38)).mul(0.12).add(0.75);
      return mix(coat.mul(scales), coat.mul(web).mul(0.8), isFin);
    })();
    const m = lit(gi, { albedo, rough: float(0.34), soft: smoothstep(0.3, 0.6, kind).mul(0.6), normal });
    m.side = DoubleSide;
    m.userData.moves = true;
    m.positionNode = F(() => {
      (positionPrevious as N).assign(bend(attribute('wasPlace', 'vec4'), attribute('wasSwim', 'vec4')).p);
      return bend(attribute('place', 'vec4'), swim).p;
    })();
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'koi';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  /** Send every fish to the GPU. Call `begin` before writing the new places. */
  commit(count: number): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const a of this.attrs) a.needsUpdate = true;
  }

  begin(): void {
    this.wasPlace.set(this.place);
    this.wasSwim.set(this.swim);
  }
}
