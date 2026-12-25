import { type BufferGeometry, Color, Mesh, type StorageTexture, Vector4 } from 'three/webgpu';
import { attribute, cos, float, Fn, mix, modelWorldMatrix, normalLocal, positionLocal, sin, smoothstep, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { hologram, lines, solidify } from './hologram';
import { Loft, sample, type Station } from './loft';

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
    // Eye.
    const eye = l.vertex(s * 0.0885, -0.012, 0.145, 4);
    const ring = Array.from({ length: 9 }, (_, i) => l.vertex(s * 0.09, -0.012 + Math.sin((i / 8) * Math.PI * 2) * 0.007, 0.145 + Math.cos((i / 8) * Math.PI * 2) * 0.008, 4, 1));
    for (let i = 0; i < 8; i++) l.tri(eye, ring[i]!, ring[i + 1]!);
  }
  // Dorsal fin.
  const hump = Array.from({ length: 5 }, (_, i) => {
    const f = i / 4;
    return { x: 0, y: 0.043 + f * 0.034, t0: 0.6 + f * 0.05, t1: 0.7 - f * 0.028, thick: 0 };
  });
  l.blade(hump, 0);
  bones(l);
  shared = l.build(1);
  return shared;
}

/** Skull, vertebrae and ribs that shine through the skin. */
function bones(l: Loft): void {
  const strip = (pts: readonly (readonly [number, number, number])[], r: number) => {
    let prev: number[] | null = null;
    pts.forEach(([x, y, t], i) => {
      const k = r * (1 - 0.6 * (i / (pts.length - 1)));
      const ring = [l.vertex(x - k, y, t, 3), l.vertex(x, y + k, t, 3), l.vertex(x + k, y, t, 3), l.vertex(x, y - k, t, 3)];
      if (prev) for (let j = 0; j < 4; j++) {
        const j1 = (j + 1) % 4;
        l.tri(prev[j]!, ring[j]!, ring[j1]!);
        l.tri(prev[j]!, ring[j1]!, prev[j1]!);
      }
      prev = ring;
    });
  };
  for (let i = 0; i < 34; i++) {
    const t = 0.2 + i * 0.0225;
    const [, , up] = sample(BODY, t / 0.975);
    const y = up * 0.42;
    const s = 0.0075 * (1 - i / 48);
    strip([[0, y, t], [0, y, t + 0.013]], s);
    strip([[0, y, t + 0.007], [0, y + up * 0.36, t + 0.016]], s * 0.5);
  }
  for (let i = 0; i < 13; i++) {
    const t = 0.225 + i * 0.021;
    const [, w, up, down] = sample(BODY, t / 0.975);
    for (const s of [1, -1])
      strip(
        Array.from({ length: 7 }, (_, k) => {
          const a = (k / 6) * (2.3 - i * 0.09);
          return [s * Math.sin(a) * w * 0.72, Math.cos(a) > 0 ? Math.cos(a) * up * 0.42 : Math.cos(a) * down * 0.7, t + k * 0.0045] as const;
        }),
        0.0032,
      );
  }
  for (const s of [1, -1]) {
    strip([[s * 0.05, 0.012, 0.185], [s * 0.052, 0.018, 0.12], [s * 0.028, 0.012, 0.05], [0, 0.004, 0.018]], 0.007);
    strip([[s * 0.06, -0.02, 0.18], [s * 0.068, -0.034, 0.12], [s * 0.044, -0.03, 0.05], [0, -0.012, 0.016]], 0.008);
  }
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
    const bend = (): { p: N; n: N } => {
      const src: N = positionLocal;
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
    const normal: N = varying(F(() => (modelWorldMatrix as N).mul(vec4(bend().n, 0)).xyz)());
    const skin: N = varying(vec3(attribute('position', 'vec3') as N));
    const cyan = u(new Color(hue));
    const magenta = u(new Color(hue2));
    const detail: N = F(() => {
      const t: N = skin.z;
      const around: N = aux.z;
      const belly: N = smoothstep(0.62, 0.8, around.sub(1).abs().oneMinus()).mul(smoothstep(0.52, 0.36, t));
      const pleats: N = lines(around.mul(17), 0.6).mul(belly).mul(0.4);
      const spots: N = smoothstep(0.63, 0.72, tile(noise, vec2(t.mul(3.1), around.mul(1.3))).b).mul(0.5);
      const web: N = tile(noise, vec2(t.mul(2.2).add(G.time.mul(0.03)), around.mul(0.8).sub(G.time.mul(0.02)))).a.mul(0.55);
      // A pulse of light runs from head to tail with every beat.
      const pulse: N = smoothstep(0.86, 1, cos(this.motion.x.sub(t.mul(9)))).mul(0.45);
      const kind: N = aux.x;
      const flesh: N = pleats.add(spots).add(web).add(pulse).mul(0.45);
      return kind.greaterThan(3.5).select(float(3), kind.greaterThan(2.5).select(pulse.mul(1.6).add(0.5), flesh));
    })();
    const m = hologram(fog, noise, {
      color: mix(cyan, magenta, smoothstep(0.35, 1.05, skin.z)),
      rim: mix(cyan, magenta, smoothstep(0.1, 0.8, skin.z)).mul(1.25),
      detail,
      normal,
      presence: this.presence.mul(smoothstep(0, 0.15, this.presence.mul(1.2).sub(skin.z))),
      position: F(() => bend().p)(),
      fill: 0.1,
      softness: 2,
      gain: 1.15,
    });
    this.mesh = new Mesh(geometry(), m);
    this.mesh.name = 'holo:whale';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    this.mesh.rotation.order = 'YXZ';
    solidify(this.mesh);
  }

  pose(p: WhalePose): void {
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.rotation.set(-p.pitch, p.yaw, p.roll);
    this.motion.value.set(p.phase, p.turn, p.lift, 0);
    this.beat.value = p.beat;
    this.presence.value = p.presence;
  }

  dispose(): void {
    (this.mesh.material as { dispose(): void }).dispose();
  }
}
