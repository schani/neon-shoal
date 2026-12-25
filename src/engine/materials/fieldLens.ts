import { Color, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import { attribute, exp, float, If, mix, positionWorld, sin, smoothstep, storage, uniform, varying, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';

const u = (v: unknown, type?: string): N => (uniform as N)(v, type);

/** Three stops, low to high, as sRGB hex. */
export type LensRamp = readonly [number, number, number];

const PINGS = 4;
const LUMA = [0.2126, 0.7152, 0.0722] as const;

/** One number per part, laid over the city as colour; plus attention pings and restless homes. */
export class FieldLens {
  /** x: field value 0..1. y: 1 while the residents are restless. */
  private readonly data: Float32Array;
  private readonly attr: StorageBufferAttribute;
  private readonly on: N = u(0);
  private readonly ramp: readonly N[] = [u(new Color(0x16202c)), u(new Color(0x2f8f8a)), u(new Color(0xffd27a))];
  /** Horizontal centre the overlay spreads from. */
  private readonly origin: N = u(new Vector3());
  private readonly pings: readonly { part: N; color: N; start: N }[] = Array.from({ length: PINGS }, () => ({ part: u(0xffffffff, 'uint'), color: u(new Color()), start: u(-1e3) }));
  private restless = new Set<number>();
  private next = 0;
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

  /** Windows of restless homes stutter. */
  setRestless(parts: Iterable<number>): void {
    const now = new Set(parts);
    for (const p of [...now, ...this.restless]) {
      if (now.has(p) && this.restless.has(p)) continue;
      this.data[p * 2 + 1] = now.has(p) ? 1 : 0;
      this.attr.addUpdateRange(p * 2 + 1, 1);
      this.attr.needsUpdate = true;
    }
    this.restless = now;
  }

  /** Flash one part in a colour a few times. Up to four at once; the oldest gives way. */
  ping(part: number, color: number): void {
    const p = this.pings[this.next++ % PINGS]!;
    p.part.value = part;
    p.color.value.set(color);
    p.start.value = G.time.value;
  }

  update(dt: number): void {
    const d = this.wanted - this.on.value;
    this.on.value += Math.sign(d) * Math.min(Math.abs(d), dt * 1.6);
  }

  /** Per-vertex state of the part: value, restless. */
  state(part: N = attribute('part', 'uint')): N {
    const buf: N = storage(this.attr, 'vec2').toReadOnly();
    return varying(buf.element(part));
  }

  /** Recolour a surface in place. */
  apply(state: N, albedo: N, glow: N, normal: N, part: N = attribute('part', 'uint')): void {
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
    for (const p of this.pings) {
      If(part.equal(p.part), () => {
        const t: N = G.time.sub(p.start);
        const beat: N = sin(t.mul(7)).mul(0.5).add(0.5).mul(exp(t.mul(-0.9))).mul(t.lessThan(6).select(float(1), float(0)));
        glow.addAssign(p.color.mul(beat).mul(normal.y.abs().mul(0.4).add(0.8)).mul(1.6));
      });
    }
  }
}

