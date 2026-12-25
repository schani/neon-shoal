import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, Fn, mix, positionLocal, positionWorld, reflect, smoothstep, varying, vec2, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { linear } from '../geometry/meshWriter';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22, tile } from '../sky/noise';

const F = Fn as N;

/** Convex patch of water, world xz corners in the winding of a grid cell. */
export interface Pool {
  /** lagoon: a glow laid over the sea. basin: water of its own. fall: a sheet running down, corners given top edge first. */
  kind: 'lagoon' | 'basin' | 'fall';
  corners: ArrayLike<number>;
  y: number;
  /** Per corner, when they differ. */
  ys?: readonly number[];
  /** Per corner, 0 at the rim → 1 in the open. */
  open: readonly number[];
  color: number;
  glow: number;
  /** xz metres per second. */
  flow?: readonly [number, number];
}

/** Lagoon light and small ornamental waters, each one draw call for the town. */
export class Pools {
  private readonly lagoon: Mesh;
  private readonly basin: Mesh;
  private readonly fall: Mesh;

  constructor(scene: Scene, fog: Fog, gi: RadianceVolume, noise: StorageTexture) {
    this.lagoon = new Mesh(new BufferGeometry(), lagoonMaterial(fog, noise));
    this.basin = new Mesh(new BufferGeometry(), basinMaterial(gi, noise));
    this.fall = new Mesh(new BufferGeometry(), fallMaterial(fog, noise));
    this.lagoon.renderOrder = -1;
    this.basin.receiveShadow = true;
    for (const m of [this.lagoon, this.basin, this.fall]) {
      m.name = 'pool';
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
    }
  }

  set(pools: readonly Pool[]): void {
    this.fill(this.lagoon, pools.filter((p) => p.kind === 'lagoon'));
    this.fill(this.basin, pools.filter((p) => p.kind === 'basin'));
    this.fill(this.fall, pools.filter((p) => p.kind === 'fall'));
  }

  private fill(mesh: Mesh, pools: readonly Pool[]): void {
    mesh.visible = pools.length > 0;
    mesh.geometry.dispose();
    if (!pools.length) return;
    const position: number[] = [];
    const tone: number[] = [];
    const water: number[] = [];
    const index: number[] = [];
    for (const p of pools) {
      const n = p.corners.length / 2;
      const base = position.length / 3;
      const [r, g, b] = linear(p.color);
      let cx = 0;
      let cz = 0;
      for (let i = 0; i < n; i++) {
        cx += p.corners[i * 2]! / n;
        cz += p.corners[i * 2 + 1]! / n;
      }
      const put = (x: number, z: number, open: number, y = p.y) => {
        position.push(x, y, z);
        tone.push(r * p.glow, g * p.glow, b * p.glow);
        water.push(p.flow?.[0] ?? 0, p.flow?.[1] ?? 0, open);
      };
      put(cx, cz, 1, p.ys ? p.ys.reduce((a, b) => a + b, 0) / n : p.y);
      for (let i = 0; i < n; i++) put(p.corners[i * 2]!, p.corners[i * 2 + 1]!, p.open[i] ?? 0, p.ys?.[i]);
      for (let i = 0; i < n; i++) index.push(base, base + 1 + ((i + 1) % n), base + 1 + i);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(position.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('tone', new BufferAttribute(new Float32Array(tone), 3));
    g.setAttribute('water', new BufferAttribute(new Float32Array(water), 3));
    g.setIndex(index);
    mesh.geometry = g;
  }
}

/** Two sheets of the caustic web sliding over each other; only where both agree is it bright. */
const web = (noise: StorageTexture, p: N, scale: number): N => {
  const a: N = tile(noise, p.mul(scale).add(G.time.mul(vec2(0.007, 0.011)))).a;
  const b: N = tile(noise, p.yx.mul(scale * 1.23).sub(G.time.mul(vec2(0.009, 0.006))).add(0.37)).a;
  return a.mul(b).sqrt().mul(0.75).add(a.min(b).mul(0.6));
};

function lagoonMaterial(fog: Fog, noise: StorageTexture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  // Lifted along the line of sight, clear of the waves: on screen it stays where the calm surface would be.
  const calm: N = positionLocal;
  m.positionNode = F(() => {
    const to: N = (cameraPosition as N).sub(calm).toVar();
    return calm.add(to.mul(float(0.42).div(to.y.max(0.42)).min(0.8)));
  })();
  const ground: N = varying(calm.xz as N);
  const open: N = (attribute('water', 'vec3') as N).z;
  const deep: N = smoothstep(0.02, 0.75, open);
  const v: N = (cameraPosition as N).sub(positionWorld).normalize().y.abs();
  // Covers the sea's own colour when looked into, and leaves its mirror at a glancing angle.
  const cover: N = deep.mul(0.32).add(0.18).mul(smoothstep(0.05, 0.6, v).mul(0.8).add(0.2));
  m.opacityNode = cover;
  m.colorNode = F(() => {
    const p: N = positionWorld;
    const tone: N = attribute('tone', 'vec3');
    const swirl: N = tile(noise, ground.mul(0.011).add(G.time.mul(0.004))).rg.sub(0.5).mul(5);
    const q: N = ground.add(swirl);
    const caustic: N = web(noise, q, 0.034);
    const fine: N = web(noise, q.mul(vec2(0.8, 0.6)).add(9), 0.09).mul(0.35);
    // Light wells up in the middle and gathers in a line along the shore.
    const shore: N = smoothstep(0.24, 0.02, open.add(caustic.sub(0.4).mul(0.12)));
    const light: N = tone.mul(deep.mul(0.45).add(0.22).add(caustic.add(fine).mul(deep.mul(0.55).add(0.35))).add(shore.mul(0.35))).add(vec3(0.3, 0.9, 1).mul(caustic.pow(3)).mul(tone.y).mul(0.7));
    return fog.transparent(light.mul(mix(float(0.55), float(1.15), G.night)).div(cover.add(0.25)).clamp(0, 4), p);
  })();
  return m;
}

function fallMaterial(fog: Fog, noise: StorageTexture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.side = DoubleSide;
  m.colorNode = F(() => {
    const p: N = positionWorld;
    const tone: N = attribute('tone', 'vec3');
    const lit: N = G.skyHorizon.mul(0.35).add(G.sunColor.mul(0.05)).add(tone.mul(mix(float(0.4), float(1), G.night)));
    return fog.transparent(lit.add(vec3(0.02, 0.05, 0.05)), p);
  })();
  m.opacityNode = F(() => {
    const p: N = positionWorld;
    const across: N = p.x.add(p.z);
    const streak: N = tile(noise, vec2(across.mul(0.55), p.y.mul(0.035).add(G.time.mul(0.42)))).r;
    const fray: N = tile(noise, vec2(across.mul(1.3), p.y.mul(0.09).add(G.time.mul(0.75)))).b;
    return smoothstep(0.32, 0.72, streak.mul(0.6).add(fray.mul(0.5))).mul(0.75).add(0.08);
  })();
  return m;
}

function basinMaterial(gi: RadianceVolume, noise: StorageTexture): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  const p: N = positionWorld;
  const water: N = attribute('water', 'vec3');
  const slope: N = F(() => {
    const q: N = p.xz.sub(water.xy.mul(G.time));
    const a: N = tile(noise, q.mul(0.11).add(G.time.mul(0.012))).rg.sub(0.5);
    const b: N = tile(noise, q.mul(0.31).sub(G.time.mul(0.02))).gr.sub(0.5);
    // Rings where drops land.
    const cell: N = p.xz.mul(1.6);
    const id: N = cell.floor();
    const beat: N = G.time.mul(1.3).add(hash22(id).x.mul(7)).toVar();
    const d: N = cell.fract().sub(hash22(id.add(beat.floor())).mul(0.5).add(0.25)).toVar();
    const r: N = d.length().max(1e-3);
    const age: N = beat.fract();
    const ring: N = r.sub(age.mul(0.5)).mul(34).sin().mul(smoothstep(0.09, 0, r.sub(age.mul(0.5)).abs())).mul(age.oneMinus());
    return a.mul(0.16).add(b.mul(0.1)).add(d.div(r).mul(ring).mul(0.28).mul(G.rain));
  })();
  const normal: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar();
  m.normalNode = (cameraViewMatrix as N).transformDirection(normal);
  m.colorNode = vec3(0.012, 0.03, 0.032);
  m.roughness = 0.08;
  m.emissiveNode = F(() => {
    const eye: N = p.sub(cameraPosition).normalize();
    const facing: N = eye.dot(normal).negate().clamp(0, 1);
    const fresnel: N = facing.oneMinus().pow(5).mul(0.96).add(0.04);
    const mirror: N = gi.reflection(p, reflect(eye, normal), float(0.1)).mul(fresnel);
    const lamps = gi.lamps.shade({ position: p, normal, view: eye.negate(), rough: float(0.09), f0: vec3(0.02) });
    const floor: N = p.xz.sub(eye.xz.div(eye.y.min(-0.25)).mul(-0.5));
    const tone: N = attribute('tone', 'vec3');
    const light: N = web(noise, floor.add(slope.mul(2)), 0.16).mul(0.9).add(0.22).mul(water.z.mul(0.5).add(0.5));
    return mirror.add(lamps.specular).add(tone.mul(light).mul(fresnel.oneMinus()).mul(mix(float(0.45), float(1), G.night))).add(gi.irradiance(p, vec3(0, 1, 0)).mul(vec3(0.02, 0.05, 0.05)));
  })();
  return m;
}
