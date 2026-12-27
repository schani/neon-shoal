import { BufferAttribute, CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type PerspectiveCamera, type Scene } from 'three/webgpu';
import { attribute, exp, float, Fn, If, mix, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import { depthFade } from '../holo/hologram';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import type { Sky } from '../sky/sky';

const F = Fn as N;
const MOST = 12;
/** Metres from the camera over which the foam fades away. */
const FADE = [120, 160] as const;
/** Metres per second at which a hull starts to break the water. */
const SLOW = 0.8;
/** How much more it breaks on the side to which it is pushed, for each time its own speed. */
const SHOVED = 2.5;
/** Vertices along a side and across the foam. */
const ALONG = 28;
const ACROSS = 6;

/** Outline of a hull where it meets the water, in metres ahead of, behind and beside its middle. */
export interface Waterline {
  bow: number;
  stern: number;
  beam: number;
  /** Shares of the length: where it reaches full width, and how wide the stern is. */
  entry: number;
  tail: number;
}

/** The sheet of water a moving hull throws up at its bow, and the foam that runs aft along its sides. */
export class BowWaves {
  private readonly geometry = new InstancedBufferGeometry();
  private readonly mesh: Mesh;
  private readonly place = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly outline = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly run = new InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private readonly slew = new InstancedBufferAttribute(new Float32Array(MOST * 2), 2);
  private count = 0;

  /** `level`: height of the sea at a point. */
  constructor(
    scene: Scene,
    gi: RadianceVolume,
    sky: Sky,
    fog: Fog,
    private readonly camera: PerspectiveCamera,
    level: (xz: N) => N,
  ) {
    this.addStrips();
    this.geometry.setAttribute('place', this.place);
    this.geometry.setAttribute('outline', this.outline);
    this.geometry.setAttribute('run', this.run);
    this.geometry.setAttribute('slew', this.slew);
    const m = new NodeMaterial();
    m.name = 'bow waves';
    m.transparent = true;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    m.side = DoubleSide;
    m.forceSinglePass = true;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;

    const run: N = attribute('run', 'vec4');
    // Metres a second at which that part of the side meets the water.
    const speed: N = varying(float(0));
    const share: N = varying(run.z);
    const world: N = varying(vec3(0));
    // Metres aft of the stem, metres off the hull, and the share of the way across.
    const at: N = varying(vec3(0));
    const strip: N = attribute('position', 'vec3');
    const rest: N = varying(strip.y.oneMinus());
    m.positionNode = F(() => {
      const [side, u, v]: N[] = [strip.x, strip.y, strip.z];
      const place: N = attribute('place', 'vec4');
      const hull: N = attribute('outline', 'vec4');
      const aft: N = u.mul(hull.x.add(hull.y)).toVar();
      const slew: N = attribute('slew', 'vec2');
      const pace: N = side.mul(slew.x.add(slew.y.mul(hull.x.sub(aft)))).div(run.x).mul(SHOVED).add(1).clamp(0.3, 1.8).mul(run.x).toVar();
      speed.assign(pace);
      const rise: N = u.div(hull.w).min(1).toVar();
      const half: N = hull.z.mul(rise.pow(0.4)).mul(mix(1, run.w, smoothstep(0.7, 1, u)));
      // Away from the hull: ahead at the stem, sideways where the sides run straight.
      const taper: N = rise.lessThan(1).select(aft.max(0.02).reciprocal().mul(half).mul(0.4), 0);
      const away: N = vec2(1, taper).normalize().toVar();
      const reach: N = exp(aft.div(run.x.mul(-0.7))).oneMinus().mul(run.x).mul(0.2).add(0.4).toVar();
      // It climbs the stem, leans outwards and falls back within a length that grows with the speed.
      const x: N = aft.div(run.x.mul(0.14).add(0.25)).add(0.35);
      const gush: N = tile(sky.noise, vec2(run.y.sub(aft).div(5), side.mul(0.3)), 0).r;
      const crest: N = pace.mul(0.065).mul(gush.mul(1.6).add(0.2)).mul(x).mul(exp(x.oneMinus()));
      const lift: N = crest.mul(v.mul(1.6).sub(v.mul(v).mul(2.3)).add(0.7));
      const off: N = v.mul(reach).sub(0.08).toVar();
      const across: N = side.mul(half.add(off.mul(away.x)));
      const ahead: N = hull.x.sub(aft).add(off.mul(away.y.sub(away.x.mul(0.5))));
      const xz: N = place.xy.add(vec2(place.w, place.z.negate()).mul(across)).add(place.zw.mul(ahead)).toVar();
      world.assign(vec3(xz.x, level(xz).add(lift).add(0.03), xz.y));
      at.assign(vec3(aft, side.mul(v.mul(reach)), v));
      return world;
    })();
    const way: N = varying(run.y);
    m.colorNode = F(() => {
      const { noise } = sky;
      const v: N = at.z;
      const force: N = smoothstep(SLOW, 5, speed).toVar();
      // The pattern stays with the water while the hull runs through it; at the bow it is torn outwards.
      const still: N = vec2(way.sub(at.x), at.y).toVar();
      const bubbles: N = tile(noise, still.div(0.83)).b.toVar();
      const q: N = still.add(bubbles.sub(0.5).mul(0.35)).toVar();
      const bow: N = exp(at.x.div(speed.mul(-0.32).sub(0.3))).toVar();
      const lumps: N = tile(noise, q.div(2.3).add(vec2(0, G.time.mul(0.03)))).b.toVar();
      const lace: N = tile(noise, q.div(vec2(2.1, 1.7))).a.mul(smoothstep(0.4, 0.65, lumps)).mul(bow.oneMinus());
      const torn: N = tile(noise, vec2(q.x.div(2.3), q.y.sub(G.time.mul(1.2)).div(7))).b.toVar();
      const thick: N = bow.mul(v.oneMinus()).mul(0.7).add(smoothstep(1, 0, v).mul(mix(0.2, 0.6, rest))).mul(force.mul(0.6).add(0.4));
      const dense: N = thick.mul(1.5).add(mix(lumps, torn, bow.mul(0.6)).mul(0.9)).add(bubbles.mul(0.45)).sub(1.15).toVar();
      const froth: N = smoothstep(0, 1.2, dense).add(smoothstep(-0.45, 0.2, dense).mul(lace).mul(0.45)).mul(bubbles.mul(0.8).add(0.4)).min(0.85);
      const sheet: N = bow.mul(v.oneMinus()).mul(torn).mul(0.45);
      const cover: N = froth.max(sheet).mul(smoothstep(1, 0.5, v)).mul(smoothstep(0.3, 0.62, torn.add(v.mul(1.4)))).mul(smoothstep(0, 0.25, rest)).mul(depthFade(0.3).mul(0.8).add(0.2)).mul(force.mul(4).min(1)).mul(share).toVar();

      const neon: N = skyIrradiance(vec3(0, 1, 0)).toVar();
      const reached: N = smoothstep(140, 70, world.x.abs().max(world.z.abs())).toVar();
      If(reached.greaterThan(0), () => {
        neon.assign(mix(neon, gi.irradiance(world.add(vec3(0, 0.4, 0)), vec3(0, 1, 0)), reached));
      });
      const daylight: N = G.sunColor.mul(G.sunDir.y.max(0)).mul(sky.clouds.shadow(world)).mul(1 / Math.PI);
      const light: N = daylight.add(mix(mix(G.skyZenith, G.skyHorizon, 0.4), neon, 0.7)).mul(0.45);
      const haze: N = fog.transparent(vec3(0), world).toVar();
      const air: N = fog.transparent(vec3(1), world).sub(haze);
      return vec4(light.mul(air).add(haze).mul(cover), cover);
    })();
    this.mesh = new Mesh(this.geometry, m);
    this.mesh.name = 'bow waves';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = -999;
    scene.add(this.mesh);
  }

  /** Both sides of a hull, closer together at the bow. x: side. y: share of the length from the bow. z: share of the way outwards. */
  private addStrips(): void {
    const position: number[] = [];
    const index: number[] = [];
    for (const side of [-1, 1])
      for (let i = 0; i <= ALONG; i++)
        for (let j = 0; j <= ACROSS; j++) {
          const at = position.length / 3;
          position.push(side, (i / ALONG) ** 2, j / ACROSS);
          if (i < ALONG && j < ACROSS) index.push(at, at + 1, at + ACROSS + 1, at + 1, at + ACROSS + 2, at + ACROSS + 1);
        }
    this.geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    this.geometry.setIndex(index);
    this.geometry.instanceCount = 0;
  }

  /** A hull under way this frame. `aside`, `turn`: metres and radians a second to port. `way`: metres it has run. `presence`: 0..1. */
  add(line: Waterline, x: number, y: number, z: number, yaw: number, speed: number, aside: number, turn: number, way: number, presence: number): void {
    const eye = this.camera.position;
    const near = Math.min(1, (FADE[1] - Math.hypot(x - eye.x, y - eye.y, z - eye.z)) / (FADE[1] - FADE[0]));
    if (speed < SLOW || near <= 0 || this.count >= MOST) return;
    this.place.setXYZW(this.count, x, z, Math.sin(yaw), Math.cos(yaw));
    this.outline.setXYZW(this.count, line.bow, line.stern, line.beam, line.entry);
    this.slew.setXY(this.count, aside, turn);
    this.run.setXYZW(this.count++, speed, way, near * presence, line.tail);
  }

  /** Hand this frame's hulls to the GPU. */
  update(): void {
    this.mesh.visible = this.count > 0;
    this.geometry.instanceCount = this.count;
    if (this.count) this.place.needsUpdate = this.outline.needsUpdate = this.run.needsUpdate = this.slew.needsUpdate = true;
    this.count = 0;
  }
}
