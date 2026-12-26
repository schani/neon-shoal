import {
  BackSide, BufferAttribute, Color, CustomBlending, Data3DTexture, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor,
  type PerspectiveCamera, RedFormat, RGBAFormat, type Scene, Vector3,
} from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, mat4, max, mix, positionLocal, screenCoordinate, screenUV, smoothstep, texture3D, uint, varying, vec2, vec3, vec4 } from 'three/tsl';
import { download, unzip } from '../download';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { noiseAt } from '../pipeline/noise';
import { SoftPass, softStop } from '../pipeline/softPass';
import { clumps } from '../sky/noise';
import { SKY } from '../sky/skyState';
import { Draught, PARCELS, type Plume, shelterAt, traffic } from './draught';
import { HIDDEN } from './drops';
import { plumeAge, plumeBend, plumeLaid, plumeMarch, plumeShade, ROOM } from './plume.wgsl';
import { AGE, FLARE, FOOT, FRAMES, HIGH, SIDE, TALL } from './plumeShape';
import type { Vent } from './weather';

const F = Fn as N;
const columns = mat4 as N;
const MAX = 1024;
/** The first of them belong to whatever smokes on its way. */
const FUNNELS = 8;
/** Metres from which lamps light a plume one by one. */
const LAMPS = 48;
/** Corners of the hull: rings from foot to top, and around each. */
const RINGS = [0, 0.12, 0.3, 0.55, 0.8, 1];
const AROUND = 8;
/** Metres around its foot where one sees a plume of size 1 keep light from the ground, and how much at most. */
const SHADE = [1.7, 0.6] as const;

const HULL = 1 / Math.cos(Math.PI / AROUND);
/** Many small drops pass light on to each other. */
const LAMPLIGHT = 3;
/** Dilution at which steam is gone: in dry air by day, and in the damp of night or rain. */
const DRY = [0.025, 0.008] as const;

/** Smoke is slower, larger and darker than steam. */
const SMOKE = 2.2;
const isPlume = (v: Vent): boolean => v.kind === 'steam' || v.kind === 'mist' || v.kind === 'smoke';

/** Steam and smoke: each source has a volume out of a fluid solver, bent by wind and passers-by, lit by the lamps around it. */
export class Plumes {
  readonly ready: Promise<void>;
  readonly soft = new SoftPass();
  private readonly place = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  /** Tint, then seed; smoke counts from 2. */
  private readonly look = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  /** Place in `Draught`, how thick it is. */
  private readonly air = new InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
  private readonly geometry = hull();
  private readonly draught = new Draught();
  private readonly plumes: (Plume | undefined)[] = Array.from({ length: FUNNELS }, () => undefined);
  private readonly smokers: (object | undefined)[] = Array.from({ length: FUNNELS }, () => undefined);
  private readonly eye = new Vector3();

  constructor(scene: Scene, gi: RadianceVolume) {
    const shape = volume('Steam', 1);
    const glow = volume('Steam light', 4);
    this.ready = load(shape, glow);
    const g = this.geometry;
    g.setAttribute('place', this.place);
    g.setAttribute('look', this.look);
    g.setAttribute('air', this.air);
    g.instanceCount = FUNNELS;

    const m = new NodeMaterial();
    m.name = 'plumes';
    m.transparent = true;
    m.depthWrite = m.depthTest = false;
    m.lights = m.fog = false;
    m.side = BackSide;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;

    const place: N = attribute('place', 'vec4');
    const look: N = attribute('look', 'vec4');
    const air: N = attribute('air', 'vec2');
    // Below its foot lies its shade.
    const flatly: N = (positionLocal as N).y.lessThan(0);
    const flat = (v: N): N => (varying as N)(v).setInterpolation('flat');
    const vBase: N = flat(place);
    const vLook: N = flat(look);
    const vLean: N = flat(vec4(0));
    const vKind: N = flat(vec4(0));
    const vWorld: N = varying(vec3(0));
    const vFlat: N = flat(flatly.select(float(1), float(0)));
    const lights: N[] = [0, 1, 2, 3].map(() => varying(vec3(0)));
    const { nodes, since } = this.draught;

    m.vertexNode = F(() => {
      const size: N = place.w;
      const foot: N = place.xyz;
      const smoke: N = look.w.greaterThan(1.5).toVar();
      const at: N = uint(air.x).toVar();
      // The common line of parcels stands in the open wind.
      const share: N = at.equal(uint(0)).select(shelterAt(foot.y), float(1)).toVar();
      const bend = (h: number): N => plumeBend(nodes, at.mul(uint(PARCELS)), since, plumeAge({ y: float(h) }).mul(size.sqrt())).xy.mul(share.div(size)).toVar();
      const [low, middle, high] = [0.25, 0.55, 1].map((k) => bend(k * TALL)) as [N, N, N];
      const lean: N = high.div(TALL).toVar();
      const stray: N = max(low.sub(lean.mul(TALL * 0.25)).length(), middle.sub(lean.mul(TALL * 0.55)).length()).toVar();
      const h: N = (positionLocal as N).y.max(0).mul(TALL).toVar();
      const out: N = (positionLocal as N).xz;
      const r: N = h.mul(FLARE).add(FOOT).mul(ROOM).mul(plumeLaid({ slope: lean })).add(stray).toVar();
      // The hull has corners, the cone within has none.
      const p: N = foot.add(flatly.select(vec3(out.x.mul(SHADE[0]), 0.03, out.y.mul(SHADE[0])), vec3(lean.x.mul(h).add(out.x.mul(r).mul(HULL)), h, lean.y.mul(h).add(out.y.mul(r).mul(HULL)))).mul(size)).toVar();
      const middleAt: N = foot.add(vec3(lean.x, 1, lean.y).mul(size.mul(TALL / 2))).toVar();
      const away: N = middleAt.distance(cameraPosition).toVar();
      const ball: N = size.mul(TALL * 0.72).mul(lean.length().add(1)).toVar();
      const seen: N = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(middleAt, 1))).toVar();
      const reach: N = vec2((cameraProjectionMatrix as N).element(0).x, (cameraProjectionMatrix as N).element(1).y).mul(ball);
      const shown: N = seen.w.greaterThan(ball.negate()).and(seen.xy.abs().lessThan(seen.w.add(reach)).all()).and(size.div(away).greaterThan(0.004)).toVar();
      If(shown, () => {
        const lit: N = foot.add(vec3(lean.x.mul(h).add(out.x.mul(r).mul(0.5)), h.max(0.15), lean.y.mul(h).add(out.y.mul(r).mul(0.5))).mul(size)).toVar();
        const ray: N = lit.sub(cameraPosition).normalize().toVar();
        const sum: N = columns(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0).toVar();
        If(away.lessThan(LAMPS), () => {
          sum.assign(gi.lamps.cloud(lit, ray, size.mul(0.35).add(0.15)));
        });
        const near: N = smoothstep(LAMPS, LAMPS * 0.7, away).mul(LAMPLIGHT);
        const column = (i: number): N => sum.element(uint(i)).xyz.mul(near);
        const above: N = gi.irradiance(lit, vec3(0, 1, 0)).mul(0.35).add(vec3(0.6, 0.7, 1).mul(G.flash).mul(0.5)).toVar();
        const c: N = ray.dot(G.sunDir).toVar();
        const sun: N = G.sunColor.mul(gi.sunVisibility(lit)).mul(SKY.cover.mul(-0.9).add(1)).mul(c.max(0).pow(4).mul(0.16).add(0.05)).toVar();
        lights[0]!.assign(column(0).add(sun.mul(G.sunDir.x)));
        lights[1]!.assign(column(1).add(sun.mul(G.sunDir.y)).add(above.mul(0.5)));
        lights[2]!.assign(column(2).add(sun.mul(G.sunDir.z)));
        lights[3]!.assign(column(3).add(sun).add(gi.inscatter(lit)).add(above.mul(0.5)));
      });
      vWorld.assign(p);
      vLean.assign(vec4(lean, stray, share));
      // Dry air takes steam up sooner; soot stays.
      vKind.assign(vec4(air.x, look.w.mod(2), air.y.mul(smoke.select(float(0.8), float(1))), smoke.select(float(0.002), mix(DRY[0], DRY[1], G.night.max(G.wet)))));
      return shown.select(cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))), HIDDEN);
    })();
    m.colorNode = F(() => {
      const gap: N = vWorld.sub(cameraPosition).toVar();
      const ray: N = gap.normalize().toVar();
      const ahead: N = cameraViewMatrix.mul(vec4(ray, 0)).z.negate().toVar();
      const noise: N = noiseAt(screenCoordinate.xy).x.toVar();
      const away: N = vBase.xyz.distance(cameraPosition).toVar();
      const steps: N = this.soft.steps.div(away.div(vBase.w).mul(0.02).add(1));
      const stop: N = softStop(screenUV).div(ahead).toVar();
      const light: N = columns(...lights.map((l) => vec4(l, 0)));
      const clock: N = vec4(G.time, since, SKY.drift);
      const volumes = [nodes, texture3D(shape), texture3D(shape), texture3D(clumps), texture3D(clumps)];
      const out: N = vec4(0).toVar();
      If(vFlat.greaterThan(0.5), () => {
        // Not on whoever stands before it, nor on what lies far below.
        const on: N = smoothstep(0.35, 0.1, stop.sub(gap.length()).abs()).mul(smoothstep(SHADE[0], SHADE[0] * 0.5, vWorld.xz.distance(vBase.xz).div(vBase.w))).toVar();
        If(on.greaterThan(0), () => {
          out.a.assign(plumeShade(cameraPosition.add(ray.mul(stop)), vBase, vLean, vKind, light, clock, noise, ...volumes).mul(on).mul(SHADE[1]));
        });
      }).Else(() => {
        out.assign(plumeMarch(cameraPosition, ray, stop, vBase, vLean, vKind, light, clock, vec2(noise, steps), ...volumes, texture3D(glow), texture3D(glow)));
        const soot: N = vLook.w.greaterThan(1.5);
        out.rgb.mulAssign(soot.select(vLook.xyz.mul(0.3), mix(vec3(0.95), vLook.xyz, 0.35)));
      });
      return out.mul(exp(away.mul(G.fogDensity).mul(-0.7)));
    })();
    const mesh = new Mesh(g, m);
    mesh.name = m.name;
    mesh.frustumCulled = false;
    this.soft.scene.add(mesh);
    this.soft.mesh.renderOrder = 20;
    scene.add(this.soft.mesh);
  }

  set(vents: readonly Vent[]): void {
    const own = vents.filter(isPlume).slice(0, MAX - FUNNELS);
    const known = this.plumes.map((p) => p && `${p.x} ${p.y} ${p.z}`);
    this.plumes.length = FUNNELS;
    (this.air.array as Float32Array).fill(0, FUNNELS * 2);
    own.forEach((v, i) => {
      const seed = Math.abs(Math.sin(v.x * 12.9898 + v.y * 4.1414 + v.z * 78.233) * 43758.5453) % 1;
      this.put(FUNNELS + i, v, v.size * (v.kind === 'smoke' ? SMOKE : 1), v.kind === 'smoke', v.color, seed);
    });
    const now = new Map(this.plumes.map((p, n) => [p && `${p.x} ${p.y} ${p.z}`, n]));
    this.draught.renumber((n) => (n < FUNNELS ? n : (now.get(known[n]) ?? -1)), this.move);
    this.geometry.instanceCount = FUNNELS + own.length;
  }

  private put(n: number, at: { x: number; y: number; z: number }, size: number, smoke: boolean, color: number, seed: number): void {
    const { x, y, z } = at;
    this.plumes[n] = { x, y, z, rise: (age) => size * (age / Math.sqrt(size) / AGE[0]) ** (1 / AGE[1]) };
    tint.set(color);
    this.place.setXYZW(n, x, y, z, size);
    this.look.setXYZW(n, tint.r, tint.g, tint.b, seed * 0.99 + (smoke ? 2 : 0));
    this.air.setY(n, 1);
    this.place.needsUpdate = this.look.needsUpdate = this.air.needsUpdate = true;
  }

  private readonly move = (n: number, at: number): void => {
    this.air.setX(n, at);
    this.air.needsUpdate = true;
  };

  /** Smoke goes along with its funnel. */
  private follow(): void {
    const { smokers, plumes } = this;
    const { funnels } = traffic;
    smokers.forEach((by, n) => {
      if (!by || funnels.some((f) => f.by === by)) return;
      smokers[n] = plumes[n] = undefined;
      this.place.setW(n, 0);
      this.place.needsUpdate = true;
    });
    for (const { by, x, y, z, size, strength } of funnels) {
      let n = smokers.indexOf(by);
      if (n < 0) {
        n = smokers.findIndex((s) => !s);
        if (n < 0) continue;
        smokers[n] = by;
        this.put(n, { x, y, z }, size * SMOKE, true, SOOT, n / FUNNELS);
      }
      const p = plumes[n]!;
      p.moved = { x: x - p.x, z: z - p.z };
      Object.assign(p, { x, y, z });
      this.place.setXYZ(n, x, y, z);
      this.air.setY(n, strength * HAZE);
      this.place.needsUpdate = this.air.needsUpdate = true;
    }
    funnels.length = 0;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const eye = camera.position;
    if (G.street.value > 0.5 && dt > 0) {
      const [vx, vz] = [(eye.x - this.eye.x) / dt, (eye.z - this.eye.z) / dt];
      if (Math.hypot(vx, vz) < 12) traffic.movers.push({ x: eye.x, y: eye.y - 1.7, z: eye.z, vx, vz, wide: 0.3, tall: 1.8 });
    }
    this.eye.copy(eye);
    this.follow();
    this.draught.update(dt, eye, this.plumes, this.move);
  }
}

const tint = new Color();
/** Diesel, and how thick it is against a wet chimney. */
const SOOT = 0x8c857c;
const HAZE = 0.55;

/** Corners on the unit circle in xz and 0..1 in y, one in the middle of either end, and a square below for the shade. */
function hull(): InstancedBufferGeometry {
  const at = RINGS.flatMap((h) => Array.from({ length: AROUND }, (_, i) => (i / AROUND) * Math.PI * 2).flatMap((a) => [Math.cos(a), h, Math.sin(a)]));
  const [foot, top, last] = [RINGS.length * AROUND, RINGS.length * AROUND + 1, (RINGS.length - 1) * AROUND];
  // The shade first: it lies behind the steam.
  const low = top + 1;
  const faces = [low, low + 1, low + 2, low, low + 2, low + 3];
  for (let i = 0; i < AROUND; i++) {
    const j = (i + 1) % AROUND;
    faces.push(foot, i, j, top, last + j, last + i);
    for (let o = 0; o < last; o += AROUND) faces.push(o + i, o + AROUND + i, o + j, o + j, o + AROUND + i, o + AROUND + j);
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([...at, 0, 0, 0, 0, 1, 0, -1, -1, -1, 1, -1, -1, 1, -1, 1, -1, -1, 1]), 3));
  g.setIndex(faces);
  return g;
}

/** Pictures of a volume in a row along z. */
function volume(name: string, channels: 1 | 4): Data3DTexture {
  const half = channels === 4 ? 2 : 1;
  const [w, h, d] = [SIDE / half, HIGH / half, (SIDE / half) * FRAMES];
  const t = new Data3DTexture(new Uint8Array(w * h * d * channels), w, h, d);
  t.name = name;
  t.format = channels === 1 ? RedFormat : RGBAFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

async function load(shape: Data3DTexture, glow: Data3DTexture): Promise<void> {
  const bytes = new Uint8Array(await download('/assets/steam/plume.bin', unzip));
  let at = 0;
  for (const t of [shape, glow]) {
    const into = t.image.data as Uint8Array;
    into.set(bytes.subarray(at, (at += into.length)));
    t.needsUpdate = true;
  }
}
