import { type BufferGeometry, Color, Mesh, type MeshBasicNodeMaterial, type StorageTexture, Vector4 } from 'three/webgpu';
import { attribute, cos, float, Fn, mix, modelWorldMatrix, normalLocal, positionLocal, sin, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { depthOf, filmLight, lines, own, projection, solidify } from './hologram';
import { Loft, type Station } from './loft';

const F = Fn as N;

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
  const l = new Loft().body(BODY, 72, 48);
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

/** Shared look and movement of all whales. */
export class WhaleSkin {
  readonly light: MeshBasicNodeMaterial;
  readonly depth: MeshBasicNodeMaterial;
  private readonly motion: N = own('motion', new Vector4());
  private readonly beat: N = own('beat', 0);
  private readonly presence: N = own('presence', 0);

  constructor(fog: Fog, noise: StorageTexture) {
    const aux: N = attribute('aux', 'vec3');
    const L: N = own('length', 1);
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
    const picture: N = F(() => {
      const t: N = skin.z.toVar();
      const around: N = aux.z;
      const n: N = normal.normalize().toVar();
      const isBody: N = aux.x.lessThan(0.5).select(float(1), float(0)).toVar();
      const cloud: N = tile(noise, vec2(t.mul(2.7), around.mul(0.7))).toVar();
      const fine: N = tile(noise, vec2(t.mul(13), around.mul(3.7))).r;
      // Slate back, pale belly and undersides of the fins, a ragged border between them.
      const under: N = isBody.greaterThan(0.5).select(smoothstep(0.5, 0.72, around.sub(1).abs().oneMinus().add(cloud.r.sub(0.5).mul(0.34)).sub(t.mul(0.12))), smoothstep(0.1, -0.5, n.y));
      const throat: N = smoothstep(0.55, 0.8, around.sub(1).abs().oneMinus()).mul(smoothstep(0.55, 0.4, t)).mul(isBody);
      const pleats: N = lines(around.mul(19), 0.9).mul(throat);
      const scars: N = smoothstep(0.55, 0.8, tile(noise, vec2(t.mul(31), around.mul(1.9))).r).mul(0.07);
      const hide: N = mix(vec3(0.075, 0.09, 0.105), vec3(0.62, 0.64, 0.62), under).mul(fine.mul(0.5).add(0.75)).mul(pleats.mul(-0.6).add(1)).add(scars);
      // Sun through moving water from above, blue from everywhere else.
      const drift: N = vec2(G.time.mul(0.021), G.time.mul(-0.016));
      const q: N = vec2(t.mul(4), skin.x.mul(4)).toVar();
      const ripple: N = tile(noise, q.mul(1.7).add(drift)).g.sub(tile(noise, q.mul(1.3).sub(drift.yx)).g).abs();
      const caustic: N = smoothstep(0.11, 0, ripple).pow(3).mul(1.1).add(0.6);
      const sun: N = filmLight(n, vec3(0.25, 1, 0.15)).mul(caustic);
      return hide.mul(vec3(1, 0.97, 0.88).mul(sun).mul(1.9).add(vec3(0.2, 0.34, 0.45).mul(n.y.mul(-0.25).add(0.75))));
    })();
    this.light = projection(fog, noise, {
      picture,
      tint: own('tint', new Color()),
      size: L.mul(0.6),
      normal,
      presence: this.presence.mul(smoothstep(0, 0.15, this.presence.mul(1.2).sub(skin.z))),
      position: F(() => bend().p)(),
      softness: 2.5,
      gain: 1,
    });
    this.depth = depthOf(this.light);
  }
}

/** A humpback filmed under water, swimming with its whole spine. */
export class Whale {
  readonly mesh: Mesh;

  constructor(skin: WhaleSkin, length: number, hue: number) {
    this.mesh = new Mesh(geometry(), skin.light);
    this.mesh.name = 'holo:whale';
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_REFLECT);
    this.mesh.rotation.order = 'YXZ';
    Object.assign(this.mesh.userData, { length, tint: new Color(hue), motion: new Vector4(), beat: 0, presence: 0 });
    solidify(this.mesh, skin.depth);
  }

  pose(p: WhalePose): void {
    this.mesh.position.set(p.x, p.y, p.z);
    this.mesh.rotation.set(-p.pitch, p.yaw, p.roll);
    this.mesh.userData.motion.set(p.phase, p.turn, p.lift, 0);
    this.mesh.userData.beat = p.beat;
    this.mesh.userData.presence = p.presence;
  }
}
