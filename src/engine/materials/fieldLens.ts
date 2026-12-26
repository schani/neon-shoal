import { Color, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import { attribute, If, mix, positionWorld, smoothstep, storage, varying, vec3 } from 'three/tsl';
import { G } from '../globals';
import { type N, u } from '../nodes';

/** Three stops, low to high, as sRGB hex. */
export type LensRamp = readonly [number, number, number];

const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** One number per part, laid over the city as colour; plus the homes of residents. */
export class FieldLens {
  /** x: field value 0..1. y: 1 in a restless home, -1 in a contented one. */
  private readonly data: Float32Array;
  private readonly attr: StorageBufferAttribute;
  private readonly on: N = u(0);
  private readonly ramp: readonly N[] = [u(new Color(0x16202c)), u(new Color(0x2f8f8a)), u(new Color(0xffd27a))];
  /** Horizontal centre the overlay spreads from. */
  private readonly origin: N = u(new Vector3());
  private homes: ReadonlyMap<number, number> = new Map();
  private wanted = 0;

  constructor(partCount: number) {
    this.data = new Float32Array(partCount * 2);
    this.attr = new StorageBufferAttribute(this.data, 2);
    this.attr.name = 'Part fields';
  }

  /** Show values (0..1 per part), or hide the overlay with null. */
  show(values: ArrayLike<number> | null, ramp?: LensRamp): void {
    if (!values) {
      this.wanted = 0;
      return;
    }
    for (let i = 0; i * 2 < this.data.length; i++) this.data[i * 2] = values[i] ?? 0;
    this.attr.addUpdateRange(0, this.data.length);
    this.attr.needsUpdate = true;
    ramp?.forEach((hex, i) => this.ramp[i]!.value.set(hex));
    if (!this.wanted) this.origin.value.copy(G.focus.value);
    this.wanted = 1;
  }

  /** Windows of a home are lit. Those of the restless stutter. */
  setHomes(lit: Iterable<number>, restless: Iterable<number>): void {
    const now = new Map([...[...lit].map((p) => [p, -1] as const), ...[...restless].map((p) => [p, 1] as const)]);
    for (const p of new Set([...now.keys(), ...this.homes.keys()])) {
      const state = now.get(p) ?? 0;
      if (state === this.data[p * 2 + 1]) continue;
      this.data[p * 2 + 1] = state;
      this.attr.addUpdateRange(p * 2 + 1, 1);
      this.attr.needsUpdate = true;
    }
    this.homes = now;
  }

  update(dt: number): void {
    const d = this.wanted - this.on.value;
    this.on.value += Math.sign(d) * Math.min(Math.abs(d), dt * 1.6);
  }

  /** Per-vertex state of the part: value, home. */
  state(part: N = attribute('part', 'uint')): N {
    const buf: N = storage(this.attr, 'vec2').toReadOnly();
    return varying(buf.element(part));
  }

  /** Recolour a surface in place. */
  apply(state: N, albedo: N, glow: N, normal: N): void {
    If(this.on.greaterThan(0.001), () => {
      // The overlay washes outwards from where the camera looks.
      const reach: N = positionWorld.sub(this.origin).length().mul(0.006);
      const k: N = smoothstep(0, 0.12, this.on.mul(1.15).sub(reach.min(1))).toVar();
      const v: N = state.x.clamp(0, 1).toVar();
      const c: N = mix(mix(this.ramp[0], this.ramp[1], smoothstep(0, 0.5, v)), this.ramp[2], smoothstep(0.5, 1, v)).toVar();
      const luma: N = albedo.dot(vec3(...LUMA)).toVar();
      const floors: N = positionWorld.y.sub(1.6).div(3.4).fract();
      const seam: N = smoothstep(0.035, 0.012, floors.min(floors.oneMinus()));
      const facing: N = normal.y.mul(0.25).add(0.75);
      albedo.assign(mix(albedo, c.mul(luma.sqrt().mul(0.8).add(0.12)), k.mul(0.92)));
      const lamp: N = c.mul(v.mul(v).mul(0.5).add(0.1)).mul(facing).add(c.mul(seam).mul(v.mul(0.8).add(0.15)));
      glow.assign(mix(glow, glow.dot(vec3(...LUMA)).mul(c).mul(0.12).add(lamp), k));
    });
  }
}

