import { InstancedBufferAttribute, InstancedBufferGeometry, Mesh, type StorageTexture } from 'three/webgpu';
import { attribute, cos, float, Fn, fwidth, mix, normalLocal, positionLocal, sin, smoothstep, step, varying, vec2, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { filmLight, lines, projection, solidify } from './hologram';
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
  const l = new Loft().body(BODY, 40, 28);
  // Veil tail, dorsal sail, paired fins, all thin enough to see through.
  l.blade(
    Array.from({ length: 17 }, (_, i) => {
      const f = i / 8 - 1;
      const a = Math.abs(f);
      return { x: 0, y: f * (0.1 + 0.06 * a), t0: 0.78 + a * a * 0.12, t1: 0.95 + a ** 1.5 * 0.24 - a ** 8 * 0.1, thick: 0 };
    }),
    2,
  );
  l.blade(Array.from({ length: 8 }, (_, i) => ({ x: 0, y: 0.07 + i * 0.013, t0: 0.27 + i * i * 0.0035, t1: 0.62 + i * 0.006 - (i / 7) ** 3 * 0.12, thick: 0 })), 3);
  for (const s of [1, -1]) {
    l.blade(Array.from({ length: 9 }, (_, i) => ({ x: s * (0.07 + i * 0.019), y: -0.045 - i * 0.005, t0: 0.2 + i * i * 0.0022, t1: 0.27 + i * 0.022 - (i / 8) ** 4 * 0.07, thick: 0 })), 1);
    l.blade(Array.from({ length: 6 }, (_, i) => ({ x: s * (0.04 + i * 0.014), y: -0.06 - i * 0.006, t0: 0.5 + i * i * 0.003, t1: 0.56 + i * 0.02 - (i / 5) ** 4 * 0.05, thick: 0 })), 1);
  }
  const g = new InstancedBufferGeometry();
  const src = l.build(1);
  for (const k of ['position', 'normal', 'aux']) g.setAttribute(k, src.getAttribute(k));
  g.setIndex(src.getIndex());
  return g;
}

/** Projected carp, all in one draw call, bent by the vertex shader as they swim. */
export class KoiSwarm {
  readonly mesh: Mesh;
  /** Per fish: x, y, z, yaw. */
  readonly place: Float32Array;
  /** Per fish: tail phase, turn in 1/m, length in metres, seed. A length of 0 hides it. */
  readonly swim: Float32Array;
  private readonly attrs: InstancedBufferAttribute[];
  private readonly geometry = geometry();

  constructor(fog: Fog, noise: StorageTexture, capacity: number) {
    this.place = new Float32Array(capacity * 4);
    this.swim = new Float32Array(capacity * 4);
    this.attrs = [new InstancedBufferAttribute(this.place, 4), new InstancedBufferAttribute(this.swim, 4)];
    this.geometry.setAttribute('place', this.attrs[0]!);
    this.geometry.setAttribute('swim', this.attrs[1]!);
    this.geometry.instanceCount = 0;

    const aux: N = attribute('aux', 'vec3');
    const place: N = attribute('place', 'vec4');
    const swim: N = attribute('swim', 'vec4');
    const bend = (): { p: N; n: N } => {
      const src: N = positionLocal;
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
    const normal: N = varying(F(() => bend().n)());
    const picture: N = F(() => {
      const n: N = normal.normalize().toVar();
      const isBody: N = aux.x.lessThan(0.5).select(float(1), float(0)).toVar();
      const side: N = aux.z.sub(1).abs().toVar();
      const warp: N = tile(noise, vec2(skin.z.mul(1.9), side.mul(1.3)).add(seed.mul(5))).r.sub(0.5).mul(0.05);
      const cloud: N = tile(noise, vec2(skin.z.mul(0.21).add(seed.mul(7.7)).add(warp), side.mul(0.13).add(seed.mul(3.1)).add(warp)), 1).r;
      const back: N = smoothstep(0.35, 0.75, side).mul(0.12);
      const marked: N = smoothstep(0.5, 0.53, cloud.add(back).add(seed.mul(0.1)).sub(0.02)).mul(isBody).toVar();
      const inked: N = smoothstep(0.62, 0.64, tile(noise, vec2(skin.z.mul(0.4), side.mul(0.2)).add(seed.mul(9.1)), 1).r).mul(step(0.6, seed)).mul(isBody);
      const hide: N = mix(mix(vec3(0.72, 0.66, 0.58), vec3(0.85, 0.12, 0.02), marked), vec3(0.03), inked).toVar();
      // Rows of scales, each a little brighter at its edge; fins are thin and rayed.
      const row: N = skin.z.mul(58).toVar();
      const scale: N = vec2(row.fract(), side.mul(17).add(row.floor().mul(0.5)).fract().sub(0.5)).toVar();
      const net: N = smoothstep(0.35, 0.62, scale.sub(vec2(0.35, 0)).length()).mul(smoothstep(0.7, 0.3, fwidth(row))).mul(smoothstep(0.17, 0.24, skin.z)).mul(isBody);
      hide.mulAssign(net.mul(-0.4).add(1));
      hide.mulAssign(isBody.add(isBody.oneMinus().mul(lines(aux.y.mul(13).add(aux.z.mul(1.5)), 0.9).mul(0.4).add(0.25))));
      // Gill cover, mouth and eye.
      const gill: N = smoothstep(0.014, 0.002, skin.z.sub(0.185).sub(side.sub(0.55).mul(1.9).pow(2).mul(-0.035)).abs()).mul(smoothstep(0.1, 0.25, side)).mul(smoothstep(0.88, 0.7, side));
      const mouth: N = smoothstep(0.012, 0.003, skin.z.sub(0.012).add(side.sub(0.42).mul(0.1)).abs()).mul(0.7);
      const eye: N = vec2(skin.z.sub(0.075).mul(8), side.sub(0.6)).length().toVar();
      hide.mulAssign(gill.add(mouth).add(smoothstep(0.1, 0.085, eye).mul(0.55)).mul(isBody).mul(0.85).oneMinus().max(0.02));
      hide.assign(mix(hide, vec3(0.005), smoothstep(0.06, 0.05, eye).mul(isBody)));
      const sun: N = filmLight(n, vec3(0.2, 1, 0.3));
      return hide.mul(vec3(1, 0.95, 0.86).mul(sun).mul(1.7).add(vec3(0.16, 0.26, 0.3).mul(0.6)));
    })();
    const body: N = aux.x.lessThan(0.5).select(float(1), float(0));
    const m = projection(fog, noise, { picture, tint: vec3(0.45, 0.6, 0.66), size: 3, normal, position: F(() => bend().p)(), presence: body.max(smoothstep(1, 0.3, aux.z)), softness: 0.5, gain: 0.9 });
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'holo:koi';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    this.mesh.visible = false;
    solidify(this.mesh, body.greaterThan(0.5));
  }

  commit(count: number): void {
    this.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const a of this.attrs) a.needsUpdate = true;
  }
}
