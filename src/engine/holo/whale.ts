import { type BufferGeometry, Color, Mesh, type StorageTexture, Vector4 } from 'three/webgpu';
import { attribute, cos, float, Fn, modelWorldMatrix, normalLocal, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { hologram, solidify } from './hologram';
import { Loft, type Station } from './loft';

const F = Fn as N;
const u = (v: unknown): N => (uniform as N)(v);

/** Humpback, all measures as a share of its length. */
const BODY: readonly Station[] = [
  [0, 0.004, 0.003, 0.004],
  [0.015, 0.032, 0.014, 0.022],
  [0.05, 0.056, 0.026, 0.046],
  [0.1, 0.074, 0.038, 0.066],
  [0.17, 0.09, 0.05, 0.084],
  [0.26, 0.102, 0.064, 0.094],
  [0.36, 0.102, 0.072, 0.092],
  [0.46, 0.09, 0.069, 0.078],
  [0.56, 0.072, 0.058, 0.06],
  [0.66, 0.052, 0.046, 0.044],
  [0.76, 0.034, 0.036, 0.032],
  [0.86, 0.02, 0.026, 0.024],
  [0.94, 0.011, 0.017, 0.016],
  [0.975, 0.008, 0.008, 0.008],
];
/** The body point that follows the path. */
const PIVOT = 0.36;

let shared: BufferGeometry | null = null;

function geometry(): BufferGeometry {
  if (shared) return shared;
  const l = new Loft().body(BODY, 44, 30);
  for (const s of [1, -1]) {
    // Long knobbly pectoral fins, swept back and down.
    const fin = Array.from({ length: 9 }, (_, i) => {
      const f = i / 8;
      const chord = 0.066 * (1 - f * 0.55) * Math.sqrt(1 - f ** 5) + 0.004;
      const lead = 0.2 + f * 0.1 + f * f * 0.05 - 0.004 * Math.sin(f * 24);
      return { x: s * (0.07 + f * 0.27), y: -0.05 - f * 0.05, t0: lead, t1: lead + chord, thick: 0.008 * (1 - f * 0.7) };
    });
    l.blade(fin, 1);
    // Flukes: broad crescent with a notch in the middle.
    const fluke = Array.from({ length: 9 }, (_, i) => {
      const f = i / 8;
      const lead = 0.935 + f * 0.035 + f * f * 0.03;
      const trail = 0.985 + Math.sin(f * Math.PI * 0.85) * 0.03 + f * 0.012;
      return { x: s * f * 0.165, y: 0, t0: lead, t1: Math.max(lead + 0.002, trail), thick: 0.007 * (1 - f * 0.8) };
    });
    l.blade(fluke, 2);
  }
  // Dorsal fin.
  const hump = Array.from({ length: 5 }, (_, i) => {
    const f = i / 4;
    return { x: 0, y: 0.043 + f * 0.034, t0: 0.6 + f * 0.05, t1: 0.7 - f * 0.028, thick: 0 };
  });
  l.blade(hump, 0);
  shared = l.build(1);
  return shared;
}

/** Pose of the whale for this frame. */
export interface WhalePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  /** Bend of the path, 1/m: sideways and up. */
  turn: number;
  lift: number;
  /** Tail beat phase in radians, and its strength 0..1. */
  phase: number;
  beat: number;
  presence: number;
}

/** A whale made of light, swimming with its whole spine. */
export class Whale {
  readonly mesh: Mesh;
  private readonly motion: N = u(new Vector4());
  private readonly beat: N = u(0.5);
  private readonly presence: N = u(0);

  constructor(fog: Fog, noise: StorageTexture, length: number, hue: number, hue2: number) {
    const aux: N = attribute('aux', 'vec3');
    const L = float(length) as N;
    // The spine follows an arc in both planes; the beat travels from the shoulders to the flukes.
    const bend = (swell: number): { p: N; n: N } => {
      const src: N = (attribute('position', 'vec3') as N).add(vec3(normalLocal.xy.mul(swell), 0));
      const t: N = src.z;
      const d: N = float(PIVOT).sub(t).mul(L).toVar();
      const reach: N = t.sub(0.12).max(0);
      const amp: N = reach.mul(reach).mul(this.beat).mul(0.24).mul(L).toVar();
      const wave: N = this.motion.x.sub(t.mul(4.2)).toVar();
      const isFluke: N = aux.x.sub(2).abs().lessThan(0.5);
      const isFin: N = aux.x.sub(1).abs().lessThan(0.5);
      const heave: N = sin(wave).mul(amp);
      const slope: N = cos(wave).mul(amp).mul(4.2).div(L).add(this.motion.z.mul(d)).add(sin(wave).mul(this.beat).mul(reach).mul(-0.48)).toVar();
      const side: N = this.motion.y.mul(d).toVar();
      // Flukes lag behind the peduncle; fins scull slowly.
      const flap: N = isFluke.select(sin(wave.sub(1.3)).mul(this.beat).mul(aux.y).mul(aux.y).mul(-0.05), isFin.select(sin(this.motion.x.mul(0.5).add(0.6)).mul(aux.y).mul(aux.y).mul(0.085).add(aux.y.mul(-0.015)), float(0)));
      const lx: N = src.x.mul(L);
      const ly: N = src.y.add(flap).mul(L);
      const cs: N = cos(slope).toVar();
      const sn: N = sin(slope).toVar();
      const cy: N = cos(side).toVar();
      const sy: N = sin(side).toVar();
      // Local frame at this station: forward (sy·cs, sn, cy·cs), up leans back with the slope, right stays level.
      const right: N = vec3(cy, 0, sy.negate());
      const up: N = vec3(sy.mul(sn).negate(), cs, cy.mul(sn).negate());
      const fwd: N = vec3(sy.mul(cs), sn, cy.mul(cs));
      const spine: N = vec3(
        this.motion.y.mul(d).mul(d).mul(0.5),
        heave.add(this.motion.z.mul(d).mul(d).mul(0.5)),
        d.mul(float(1).sub(side.mul(side).div(6))),
      );
      const n: N = normalLocal;
      return { p: spine.add(right.mul(lx)).add(up.mul(ly)), n: right.mul(n.x).add(up.mul(n.y)).add(fwd.mul(n.z)) };
    };
    const normal: N = varying(F(() => (modelWorldMatrix as N).mul(vec4(bend(0).n, 0)).xyz)());
    const skin: N = varying(vec3(attribute('position', 'vec3') as N));
    const marks: N = F(() => {
      const t: N = skin.z;
      const around: N = aux.z;
      const belly: N = smoothstep(0.62, 0.8, around.sub(1).abs().oneMinus()).mul(smoothstep(0.52, 0.36, t));
      const pleats: N = cos(around.mul(107)).mul(0.5).add(0.5).mul(belly).mul(0.55);
      const scars: N = smoothstep(0.55, 0.75, tile(noise, vec2(t.mul(1.7), around.mul(0.7))).b).mul(0.5);
      return pleats.add(scars).clamp(0, 1);
    })();
    const color = u(new Color(hue));
    const edge = u(new Color(hue2));
    const look = {
      color, edge, marks, normal,
      skin: vec2(skin.z, aux.z),
      presence: this.presence.mul(smoothstep(0, 0.15, this.presence.mul(1.2).sub(skin.z))),
      softness: 2.5,
    };
    this.mesh = new Mesh(geometry(), hologram(fog, noise, { ...look, position: F(() => bend(0).p)(), gain: 0.24 }));
    const aura = new Mesh(geometry(), hologram(fog, noise, { ...look, position: F(() => bend(0.035).p)(), aura: true }));
    aura.name = 'holo:aura';
    this.mesh.name = 'holo:whale';
    for (const m of [this.mesh, aura]) {
      m.frustumCulled = false;
      m.layers.enable(LAYER_REFLECT);
    }
    this.mesh.rotation.order = 'YXZ';
    solidify(this.mesh);
    this.mesh.add(aura);
  }

  pose(p: WhalePose): void {
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.rotation.set(-p.pitch, p.yaw, p.roll);
    this.motion.value.set(p.phase, p.turn, p.lift, 0);
    this.beat.value = p.beat;
    this.presence.value = p.presence;
  }

  dispose(): void {
    this.mesh.traverse((o) => ((o as Mesh).material as { dispose(): void }).dispose());
  }
}
