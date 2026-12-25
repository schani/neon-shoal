import { Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, mix, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { Roofs } from './roofs';

const F = Fn as N;
const MAX = 4096;

export type BurstKind = 'dust' | 'sparks' | 'shards' | 'spray' | 'confetti';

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
}

const RECIPES: Record<BurstKind, Recipe> = {
  dust: { id: 0, count: 34, life: 1.5, out: 4.2, up: 1.1, ring: 2.9, size: 1.1 },
  sparks: { id: 1, count: 46, life: 0.95, out: 6, up: 6.5, ring: 0.3, size: 0.05 },
  shards: { id: 2, count: 60, life: 1.7, out: 4.6, up: 5, ring: 2, size: 0.2 },
  spray: { id: 3, count: 70, life: 1.15, out: 3, up: 7, ring: 3, size: 0.17 },
  confetti: { id: 4, count: 90, life: 3.4, out: 4.6, up: 10, ring: 1, size: 0.15 },
};
/** Per kind: air drag (1/s), gravity (m/s²) and size (m). */
const DRAG = [2.6, 1.1, 0.7, 0.8, 1.9];
const FALL = [-0.25, 9, 13, 11, 5];
const SIZE = Object.values(RECIPES).map((r) => r.size);

const byKind = (kind: N, values: readonly number[]): N => {
  let out: N = float(values[0]!);
  for (let i = 1; i < values.length; i++) out = kind.equal(i).select(float(values[i]!), out);
  return out;
};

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
      a.setUsage(DynamicDrawUsage);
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
      p.xz.addAssign(G.wind.mul(t.sub(travel)).mul(kind.equal(0).or(kind.equal(4)).select(float(0.7), float(0.1))));
      const v: N = speed.xyz.mul(slow).sub(vec3(0, g0.div(k).mul(slow.oneMinus()), 0)).toVar();
      const flutter: N = kind.equal(4).select(vec3(t.mul(5).add(seed.mul(60)).sin(), 0, t.mul(4.3).add(seed.mul(90)).cos()).mul(0.25), vec3(0));
      p.addAssign(flutter);
      const ground: N = roofs.at(p.xz).add(0.05);
      const landed: N = p.y.lessThan(ground).and(launch.y.greaterThan(ground.sub(0.6)));
      p.y.assign(landed.select(ground, p.y));

      const base: N = look.w.fract().mul(0.7).add(0.65).mul(byKind(kind, SIZE)).toVar();
      const grow: N = kind.equal(0).select(age.max(0).sqrt().mul(1.9).add(0.5), float(1)).mul(kind.equal(3).select(age.mul(0.8).add(0.6), float(1)));
      const size: N = base.mul(grow).toVar();
      const c: N = uv().sub(0.5).toVar();
      const spin: N = seed.mul(40).add(t.mul(kind.equal(0).select(float(0.4), landed.select(float(0), float(7))))).toVar();
      const turned: N = vec2(c.x.mul(spin.cos()).sub(c.y.mul(spin.sin())), c.x.mul(spin.sin()).add(c.y.mul(spin.cos()))).toVar();
      const flip: N = kind.greaterThan(3.5).or(kind.equal(2)).select(landed.select(float(0.7), t.mul(9).add(seed.mul(50)).cos()), float(1));
      const centre: N = cameraViewMatrix.mul(vec4(p, 1)).xyz.toVar();
      const heading: N = cameraViewMatrix.transformDirection(v.normalize()).toVar();
      const axis: N = heading.xy.div(heading.xy.length().max(0.05));
      const streak: N = vec2(axis.x.mul(c.y).mul(v.length().mul(0.05).add(1.2)).add(axis.y.mul(c.x)), axis.y.mul(c.y).mul(v.length().mul(0.05).add(1.2)).sub(axis.x.mul(c.x)));
      const flat: N = kind.equal(1).select(streak.mul(2.2), turned.mul(vec2(1, flip)));
      vAge.assign(age);
      vLight.assign(gi.inscatter(p).mul(1.6).add(gi.irradiance(p, vec3(0, 1, 0)).mul(0.55)).add(G.sunColor.mul(0.12)).mul(kind.equal(2).or(kind.equal(4)).select(flip.abs().mul(0.8).add(0.35), float(1))));
      const alive: N = t.greaterThanEqual(0).and(age.lessThan(1));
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
      const chip: N = smoothstep(1, 0.86, c.abs().x.max(c.abs().y)).mul(smoothstep(0, 0.25, left));
      const bead: N = smoothstep(1, 0.2, r).mul(smoothstep(0, 0.5, left));
      const hot: N = mix(vTint, vec3(1, 0.85, 0.6), 0.45).mul(left.mul(left)).mul(14);
      const dustOut: N = vec4(vLight.mul(vec3(0.62, 0.6, 0.58)).mul(dust), dust);
      const sparkOut: N = vec4(hot.mul(spark), 0);
      const shardOut: N = vec4(vLight.mul(mix(vec3(0.45), vTint, 0.5)).add(vTint.mul(left.mul(1.4))).mul(chip), chip.mul(0.9));
      const sprayOut: N = vec4(vLight.mul(vec3(0.85, 1, 1)).add(vec3(0.02, 0.1, 0.1)).mul(bead).mul(0.8), bead.mul(0.45));
      const confettiOut: N = vec4(vLight.mul(vTint).mul(0.9).add(vTint.mul(0.55)).mul(chip), chip);
      const picked: N = is(0).select(dustOut, is(1).select(sparkOut, is(2).select(shardOut, is(3).select(sprayOut, confettiOut))));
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

  emit(kind: BurstKind, x: number, y: number, z: number, color: number): void {
    const r = RECIPES[kind];
    tint.set(color);
    const now = G.time.value as number;
    const first = this.next;
    for (let i = 0; i < r.count; i++) {
      const at = this.next;
      this.next = (this.next + 1) % MAX;
      const a = ((i + Math.random()) / r.count) * Math.PI * 2;
      const ring = r.ring * (kind === 'dust' ? 0.85 + Math.random() * 0.3 : Math.sqrt(Math.random()));
      const out = r.out * (0.35 + Math.random());
      const c = Math.cos(a);
      const s = Math.sin(a);
      this.launch.setXYZW(at, x + c * ring, y + 0.1 + Math.random() * (kind === 'shards' ? 3 : 0.3), z + s * ring, now + Math.random() * 0.05);
      this.speed.setXYZW(at, c * out, r.up * (0.25 + Math.random()), s * out, r.life * (0.6 + Math.random() * 0.6));
      if (kind === 'confetti') tint.setHSL(Math.random(), 0.9, 0.55);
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
    this.lastDeath = Math.max(this.lastDeath, now + r.life * 1.25);
    this.mesh.visible = true;
  }

  update(): void {
    if (this.mesh.visible && G.time.value > this.lastDeath) this.mesh.visible = false;
  }
}

const tint = new Color();
