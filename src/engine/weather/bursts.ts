import { Color, CustomBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, mix, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { Roofs } from './roofs';

const F = Fn as N;
const MAX = 4096;

export type BurstKind = 'dust' | 'sparks' | 'spray' | 'pour' | 'smoke';

interface Recipe {
  id: number;
  count: number;
  /** Seconds. */
  life: number;
  /** Outward and upward speed. */
  out: number;
  up: number;
  /** Radius of the ring particles start on. */
  ring: number;
  size: number;
  /** Seconds over which they set out. */
  spell: number;
}

const RECIPES: Record<BurstKind, Recipe> = {
  dust: { id: 0, count: 34, life: 1.5, out: 4.2, up: 1.1, ring: 2.9, size: 1.1, spell: 0.05 },
  sparks: { id: 1, count: 46, life: 0.95, out: 6, up: 6.5, ring: 0.3, size: 0.05, spell: 0.05 },
  spray: { id: 2, count: 260, life: 1.1, out: 2.6, up: 6, ring: 3, size: 0.045, spell: 0.05 },
  pour: { id: 3, count: 220, life: 1, out: 0.9, up: 0.5, ring: 3.1, size: 0.05, spell: 0.9 },
  smoke: { id: 4, count: 16, life: 0.8, out: 0.05, up: 0.02, ring: 0.006, size: 0.05, spell: 0.55 },
};
/** Per kind: air drag (1/s), gravity (m/s²) and size (m). */
const DRAG = [2.6, 1.1, 0.8, 0.5, 3.2];
const FALL = [-0.25, 9, 11, 9.8, -0.3];
const SIZE = Object.values(RECIPES).map((r) => r.size);

const byKind = (kind: N, values: readonly number[]): N => {
  let out: N = float(values[0]!);
  for (let i = 1; i < values.length; i++) out = kind.equal(i).select(float(values[i]!), out);
  return out;
};

/** Speed of a breath, metres per second. */
const BREATH = 1;

/** Clouds rather than drops or embers. */
const soft = (kind: N): N => kind.equal(0).or(kind.equal(4));

/** One-shot particles. Their whole flight is a formula of launch data, so nothing is simulated. */
export class Bursts {
  private readonly launch: InstancedBufferAttribute;
  private readonly speed: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly mesh: Mesh;
  private next = 0;
  private lastDeath = -1;

  constructor(scene: Scene, gi: RadianceVolume, noise: StorageTexture, roofs: Roofs) {
    const g = new InstancedBufferGeometry();
    const quad = new PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    const make = (name: string) => {
      const a = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
      g.setAttribute(name, a);
      return a;
    };
    this.launch = make('launch');
    this.speed = make('speed');
    this.look = make('look');
    g.instanceCount = MAX;

    const m = new NodeMaterial();
    m.name = 'bursts';
    m.transparent = true;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;

    const launch: N = attribute('launch', 'vec4');
    const speed: N = attribute('speed', 'vec4');
    const look: N = attribute('look', 'vec4');
    const vKind: N = varying(look.w.floor());
    const vSeed: N = varying(look.w.fract());
    const vTint: N = varying(look.xyz);
    const vAge: N = varying(float(0));
    const vLight: N = varying(vec3(0));
    m.vertexNode = F(() => {
      const kind: N = look.w.floor().toVar();
      const seed: N = look.w.fract().toVar();
      const t: N = G.time.sub(launch.w).toVar();
      const age: N = t.div(speed.w).toVar();
      const k: N = byKind(kind, DRAG).toVar();
      const g0: N = byKind(kind, FALL);
      const slow: N = exp(k.mul(t).negate()).toVar();
      const travel: N = slow.oneMinus().div(k).toVar();
      const p: N = launch.xyz.add(speed.xyz.mul(travel)).toVar();
      p.y.subAssign(g0.mul(t.sub(travel)).div(k));
      p.xz.addAssign(G.wind.mul(t.sub(travel)).mul(byKind(kind, [0.7, 0.1, 0.1, 0.1, 0.25])));
      const v: N = speed.xyz.mul(slow).sub(vec3(0, g0.div(k).mul(slow.oneMinus()), 0)).toVar();
      const ground: N = roofs.at(p.xz).add(0.05);
      const landed: N = p.y.lessThan(ground).and(launch.y.greaterThan(ground.sub(0.6)));
      p.y.assign(landed.select(ground, p.y));

      const base: N = look.w.fract().mul(0.7).add(0.65).mul(byKind(kind, SIZE)).toVar();
      const grow: N = soft(kind).select(kind.equal(4).select(age.max(0).mul(3.4).add(0.7), age.max(0).sqrt().mul(1.9).add(0.5)), float(1));
      const size: N = base.mul(grow).toVar();
      const c: N = uv().sub(0.5).toVar();
      const spin: N = seed.mul(40).add(t.mul(soft(kind).select(float(0.4), landed.select(float(0), float(7))))).toVar();
      const turned: N = vec2(c.x.mul(spin.cos()).sub(c.y.mul(spin.sin())), c.x.mul(spin.sin()).add(c.y.mul(spin.cos()))).toVar();
      const centre: N = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
      const heading: N = cameraViewMatrix.transformDirection(v.normalize()).toVar();
      const axis: N = heading.xy.div(heading.xy.length().max(0.05));
      const streak: N = vec2(axis.x.mul(c.y).mul(v.length().mul(0.05).add(1.2)).add(axis.y.mul(c.x)), axis.y.mul(c.y).mul(v.length().mul(0.05).add(1.2)).sub(axis.x.mul(c.x)));
      const flat: N = soft(kind).select(turned, streak.mul(2.2));
      vAge.assign(age);
      const alive: N = t.greaterThanEqual(0).and(age.lessThan(1)).toVar();
      If(alive, () => {
        const sky: N = gi.irradiance(p, vec3(0, 1, 0)).toVar();
        vLight.assign(gi.inscatter(p).mul(1.6).add(sky.mul(0.55)).add(G.sunColor.mul(0.12)));
        If(kind.equal(4), () => {
          vLight.assign(gi.lamps.air(p, p.sub(cameraPosition).normalize(), float(0.4)).mul(3).add(sky.mul(0.35)).add(G.sunColor.mul(0.03)));
        });
      });
      return alive.select(cameraProjectionMatrix.mul(vec4(centre.add(vec3(flat.mul(size), 0)), 1)), vec4(0, 0, -2, 1));
    })();
    m.colorNode = F(() => {
      const c: N = uv().sub(0.5).mul(2).toVar();
      const r: N = c.length().toVar();
      const left: N = vAge.oneMinus().toVar();
      const is = (k: number) => vKind.sub(k).abs().lessThan(0.5);
      const puff: N = tile(noise, uv().mul(0.16).add(vSeed.mul(7)).add(vec2(0, vAge.mul(-0.05)))).r;
      const dust: N = smoothstep(1, 0.1, r.add(puff.sub(0.5).mul(1.5))).mul(smoothstep(0, 0.08, vAge)).mul(left.mul(left)).mul(0.42);
      const spark: N = smoothstep(1, 0, r).pow(2);
      const bead: N = smoothstep(1, 0.2, r).mul(smoothstep(0, 0.5, left));
      const hot: N = mix(vTint, vec3(1, 0.85, 0.6), 0.45).mul(left.mul(left)).mul(14);
      // Fine smoke scatters blue, and shows only where it is dense or a lamp is near.
      const breath: N = smoothstep(1, 0, r.add(puff.sub(0.5).mul(1.7))).mul(smoothstep(0, 0.1, vAge)).mul(left).mul(0.13);
      const breathOut: N = vec4(vLight.mul(vec3(0.66, 0.78, 1)).mul(breath), breath.mul(0.6));
      const dustOut: N = vec4(vLight.mul(vec3(0.62, 0.6, 0.58)).mul(dust), dust);
      const sparkOut: N = vec4(hot.mul(spark), 0);
      const sprayOut: N = vec4(vLight.mul(vec3(0.9, 1, 1)).mul(bead).mul(0.6), bead.mul(0.25));
      const picked: N = is(4).select(breathOut, is(0).select(dustOut, is(1).select(sparkOut, sprayOut)));
      const dist: N = cameraPosition.sub(launch.xyz).length();
      return picked.mul(exp(dist.mul(G.fogDensity).mul(-0.6)));
    })();
    this.mesh = new Mesh(g, m);
    this.mesh.name = 'bursts';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 30;
    scene.add(this.mesh);
  }

  /** `yaw`: where a breath goes; everything else spreads to all sides. `share`: of the usual number of particles. */
  emit(kind: BurstKind, x: number, y: number, z: number, color: number, delay: number, yaw: number, share: number): void {
    const r = RECIPES[kind];
    const count = Math.max(1, Math.round(r.count * share));
    const breath = kind === 'smoke' ? BREATH : 0;
    tint.set(color);
    const now = G.time.value as number;
    const first = this.next;
    for (let i = 0; i < count; i++) {
      const at = this.next;
      this.next = (this.next + 1) % MAX;
      const a = ((i + Math.random()) / count) * Math.PI * 2;
      const ring = r.ring * (kind === 'dust' || kind === 'pour' ? 0.85 + Math.random() * 0.3 : Math.sqrt(Math.random()));
      const out = r.out * (0.35 + Math.random());
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.launch.setXYZW(at, x + c * ring, y + (breath ? 0 : 0.1 + Math.random() * 0.3), z + s * ring, now + delay + Math.random() * r.spell);
      const ahead = breath * (0.6 + Math.random() * 0.6);
      this.speed.setXYZW(at, c * out + Math.sin(yaw) * ahead, r.up * (0.25 + Math.random()) - ahead * 0.12, s * out + Math.cos(yaw) * ahead, r.life * (0.6 + Math.random() * 0.6));
      this.look.setXYZW(at, tint.r, tint.g, tint.b, r.id + Math.random() * 0.98);
    }
    for (const a of [this.launch, this.speed, this.look]) {
      if (first < this.next) a.addUpdateRange(first * 4, (this.next - first) * 4);
      else {
        a.addUpdateRange(first * 4, (MAX - first) * 4);
        if (this.next) a.addUpdateRange(0, this.next * 4);
      }
      a.needsUpdate = true;
    }
    this.lastDeath = Math.max(this.lastDeath, now + delay + 0.9 + r.life * 1.25);
    this.mesh.visible = true;
  }

  update(): void {
    if (this.mesh.visible && G.time.value > this.lastDeath) this.mesh.visible = false;
  }
}

const tint = new Color();
