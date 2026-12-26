import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicNodeMaterial, NoBlending, NodeMaterial, type Scene, type StorageTexture } from 'three/webgpu';
import {
  attribute, Break, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, Loop, mix, positionLocal, positionView, positionWorld,
  reflect, screenCoordinate, screenUV, smoothstep, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { Fog } from '../fog/fog';
import { VOXEL } from '../gi/grid';
import type { RadianceVolume } from '../gi/radianceVolume';
import { linear } from '../geometry/meshWriter';
import { G } from '../globals';
import type { N } from '../nodes';
import { behind, zBehind } from '../pipeline/behind';
import { hash22, tile } from '../sky/noise';

const F = Fn as N;
const MARCH = 22;

export type Pool =
  /** Water of its own over whatever lies below it: patch seen whole from its middle, world xz corners counter-clockwise from above. */
  | { kind: 'water'; corners: ArrayLike<number>; y: number; /** 0 clear as a bath → 1 dark as a garden pond. */ murk: number; /** xz metres per second. */ flow?: readonly [number, number] }
  /** Sheet of falling water, corners given top edge first. */
  | { kind: 'fall'; corners: ArrayLike<number>; ys: readonly number[]; /** Off the roofs: runs while it rains. */ rain?: true }
  /** What a lamp under the sea lights up in the water around it. */
  | { kind: 'lamp'; x: number; z: number; depth: number; radius: number; color: number; power: number };

type Corner = { at: readonly [number, number, number]; a: readonly [number, number, number, number]; b: readonly [number, number, number] };

/** Something to compile the shaders for. */
const NOTHING = Array.from({ length: 3 }, (): Corner => ({ at: [0, 0, 0], a: [0, 0, 0, 0], b: [0, 0, 0] }));

/** Small waters of the set-pieces, one draw call a kind for the town. */
export class Pools {
  private readonly water: Mesh;
  private readonly fall: Mesh;
  private readonly lamps: Mesh;

  constructor(scene: Scene, fog: Fog, gi: RadianceVolume, noise: StorageTexture) {
    this.water = new Mesh(new BufferGeometry(), waterMaterial(fog, gi, noise));
    this.fall = new Mesh(new BufferGeometry(), fallMaterial(fog, gi, noise));
    this.lamps = new Mesh(new BufferGeometry(), sunkLampMaterial(fog, noise));
    this.water.renderOrder = -900;
    this.lamps.renderOrder = -1;
    for (const m of [this.water, this.fall, this.lamps]) {
      m.name = 'pool';
      fill(m, [NOTHING]);
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
    }
  }

  set(pools: readonly Pool[]): void {
    const water: Corner[][] = [];
    const fall: Corner[][] = [];
    const lamps: Corner[][] = [];
    for (const p of pools) {
      if (p.kind === 'lamp') {
        const [r, g, b] = linear(p.color);
        const side = p.radius;
        lamps.push([[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([dx, dz]) => ({ at: [p.x + dx! * side, 0, p.z + dz! * side], a: [p.x, -p.depth, p.z, p.radius], b: [r * p.power, g * p.power, b * p.power] })));
        continue;
      }
      const n = p.corners.length / 2;
      const ring = Array.from({ length: n }, (_, i): Corner => ({
        at: [p.corners[i * 2]!, p.kind === 'fall' ? p.ys[i]! : p.y, p.corners[i * 2 + 1]!],
        a: p.kind === 'fall' ? [i < 2 ? 1 : 0, i === 1 || i === 2 ? 1 : 0, Math.hypot(p.corners[2]! - p.corners[0]!, p.corners[3]! - p.corners[1]!), p.rain ? 1 : 0] : [p.flow?.[0] ?? 0, p.flow?.[1] ?? 0, p.murk, 0],
        b: [0, 0, 0],
      }));
      if (p.kind === 'fall') fall.push(ring);
      else {
        // Fanned from the middle, so that a bank may bend in a little.
        const mean = (i: number): number => ring.reduce((sum, c) => sum + c.at[i]!, 0) / n;
        water.push([{ ...ring[0]!, at: [mean(0), p.y, mean(2)] }, ...ring, ring[0]!]);
      }
    }
    fill(this.water, water);
    fill(this.fall, fall);
    fill(this.lamps, lamps);
  }
}

function fill(mesh: Mesh, patches: readonly Corner[][]): void {
  mesh.visible = patches.length > 0;
  mesh.geometry.dispose();
  if (!patches.length) return;
  const all = patches.flat();
  const index: number[] = [];
  let base = 0;
  for (const p of patches) {
    for (let i = 1; i + 1 < p.length; i++) index.push(base, base + i, base + i + 1);
    base += p.length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(all.flatMap((c) => c.at)), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(all.flatMap(() => [0, 1, 0])), 3));
  g.setAttribute('own', new BufferAttribute(new Float32Array(all.flatMap((c) => c.a)), 4));
  g.setAttribute('tone', new BufferAttribute(new Float32Array(all.flatMap((c) => c.b)), 3));
  g.setIndex(index);
  mesh.geometry = g;
}

/** Slope of still water: a breath of wind, whatever flows through, and rings where drops land. */
const ruffle = (noise: StorageTexture, p: N, flow: N): N =>
  F(() => {
    const q: N = p.sub(flow.mul(G.time)).toVar();
    const speed: N = flow.length();
    const slope: N = tile(noise, q.mul(0.19).add(G.time.mul(vec2(0.013, 0.009))), 0).rg.sub(0.5).mul(speed.mul(0.22).add(0.028)).toVar();
    slope.addAssign(tile(noise, q.mul(0.61).sub(G.time.mul(vec2(0.017, 0.021))), 0).gr.sub(0.5).mul(speed.mul(0.16).add(0.014)));
    for (const layer of [0, 1]) {
      const at: N = p.mul(1.9 + layer * 0.7).add(layer * 13.7).toVar();
      const cell: N = at.floor();
      const clock: N = G.time.mul(1.2).add(hash22(cell).x.mul(7)).toVar();
      const luck: N = hash22(cell.add(clock.floor().mod(89).mul(11.3))).toVar();
      const d: N = at.fract().sub(luck.mul(0.5).add(0.25)).toVar();
      const r: N = d.length().max(1e-3).toVar();
      const age: N = clock.fract().toVar();
      const front: N = r.sub(age.mul(0.42)).toVar();
      const wave: N = front.mul(48).sin().mul(exp(front.mul(front).mul(-480))).mul(age.oneMinus().pow(2));
      slope.addAssign(d.div(r).mul(wave).mul(luck.y.lessThan(G.rain.mul(0.9)).select(float(0.3), float(0))));
    }
    return slope;
  })();

function waterMaterial(fog: Fog, gi: RadianceVolume, noise: StorageTexture): NodeMaterial {
  const m = new NodeMaterial();
  m.name = 'pond';
  m.lights = false;
  m.fog = false;
  // Refracts the picture of what is already drawn.
  m.transparent = true;
  m.blending = NoBlending;
  const own: N = attribute('own', 'vec4');
  m.colorNode = F(() => {
    const P: N = positionWorld.toVar();
    const toEye: N = (cameraPosition as N).sub(P).toVar();
    const away: N = toEye.length().toVar();
    const V: N = toEye.div(away).toVar();
    const slope: N = ruffle(noise, P.xz, own.xy).toVar();
    const n: N = vec3(slope.x.negate(), 1, slope.y.negate()).normalize().toVar();
    const ownZ: N = (positionView as N).z.toVar();

    // The floor, bent by the ripples and lost in the murk.
    const thick: N = ownZ.sub(zBehind(screenUV)).max(0).toVar();
    const nudge: N = (cameraViewMatrix as N).mul(vec4(slope.x.negate(), 0, slope.y.negate(), 0)).xy.mul(thick.min(1.2)).mul(0.5).div(away.max(1));
    const bent: N = (screenUV as N).add(vec2(nudge.x, nudge.y.negate())).clamp(0.001, 0.999).toVar();
    const bentZ: N = zBehind(bent).toVar();
    const valid: N = bentZ.lessThan(ownZ.sub(0.01)).toVar();
    const path: N = ownZ.sub(valid.select(bentZ, zBehind(screenUV))).max(0).mul(away.div(ownZ.negate().max(0.01))).min(20).toVar();
    const seen: N = exp(path.negate().mul(mix(vec3(0.55, 0.28, 0.3), vec3(5, 3.6, 4.6), own.z))).toVar();
    const sky: N = gi.irradiance(P.add(vec3(0, 0.15, 0)), vec3(0, 1, 0)).toVar();
    const lamps = gi.lamps.shade({ position: P, normal: n, view: V, rough: mix(float(0.05), float(0.14), own.z), f0: vec3(0.02) });
    const body: N = sky.add(lamps.diffuse).mul(mix(vec3(0.02, 0.05, 0.05), vec3(0.03, 0.036, 0.022), own.z));
    // Ripples gather the light into threads on the floor of a clear bath.
    const floor: N = P.xz.sub(V.xz.mul(path)).toVar();
    const weave = (scale: number, drift: number): N => tile(noise, floor.mul(scale).add(G.time.mul(vec2(drift, drift * 0.7))), 0).r;
    const threads: N = exp(weave(0.31, 0.017).sub(weave(0.27, -0.013)).abs().mul(-22)).mul(1.5).sub(0.3).mul(own.z.oneMinus()).mul(smoothstep(0.05, 0.3, path));
    const under: N = behind.picture.sample(valid.select(bent, screenUV)).rgb.min(30).mul(seen).mul(threads.add(1)).toVar();

    // What stands around the pond, found on screen along the mirrored ray; the light volume knows the rest.
    const R: N = reflect(V.negate(), n).toVar();
    R.y.assign(R.y.abs().max(0.02));
    R.assign(R.normalize());
    const found: N = vec4(0).toVar();
    const jitter: N = (screenCoordinate as N).dot(vec2(0.06711056, 0.00583715)).add(float(G.frame.bitAnd(63)).mul(0.0038)).fract().mul(52.9829189).fract();
    const before: N = float(0).toVar();
    const t: N = jitter.mul(0.12).add(0.06).toVar();
    const clip = (d: N): { uv: N; z: N } => {
      const v: N = (cameraViewMatrix as N).mul(vec4(P.add(R.mul(d)), 1)).toVar();
      const c: N = (cameraProjectionMatrix as N).mul(v).toVar();
      return { uv: vec2(c.x, c.y.negate()).div(c.w.max(1e-3)).mul(0.5).add(0.5), z: v.z };
    };
    Loop(MARCH, () => {
      const at = clip(t);
      const uv: N = at.uv.toVar();
      const z: N = at.z.toVar();
      If(uv.x.lessThan(0).or(uv.x.greaterThan(1)).or(uv.y.lessThan(0)).or(uv.y.greaterThan(1)).or(z.greaterThan(-0.1)), () => {
        Break();
      });
      const gap: N = zBehind(uv).sub(z).toVar();
      If(gap.greaterThan(0).and(gap.lessThan(t.sub(before).mul(1.5).add(0.25))), () => {
        const lo: N = before.toVar();
        const hi: N = t.toVar();
        for (let i = 0; i < 4; i++) {
          const mid: N = lo.add(hi).mul(0.5).toVar();
          const c = clip(mid);
          const inside: N = zBehind(c.uv).sub(c.z).greaterThan(0).toVar();
          hi.assign(inside.select(mid, hi));
          lo.assign(inside.select(lo, mid));
        }
        const hit: N = clip(hi).uv.toVar();
        const rim: N = smoothstep(0, 0.06, hit.x.min(hit.x.oneMinus()).min(hit.y).min(hit.y.oneMinus()));
        found.assign(vec4(behind.picture.sample(hit).rgb.min(30), rim));
        Break();
      });
      before.assign(t);
      t.mulAssign(1.3);
      t.addAssign(0.04);
    });
    // Started anywhere within a step, or still water shows the steps of the march.
    const far: N = gi.reflection(P.add(vec3(0, 0.1, 0)).add(R.mul(jitter.mul(VOXEL))), R, float(0.08));
    const mirror: N = mix(far, found.rgb, found.a);
    const fresnel: N = n.dot(V).clamp(0.02, 1).oneMinus().pow(5).mul(0.98).add(0.02).max(own.z.mul(0.11)).toVar();

    // The picture below already carries its air; only what the surface adds still needs some.
    const add: N = mix(body.mul(seen.oneMinus()), mirror, fresnel).add(lamps.specular);
    const haze: N = fog.transparent(vec3(0), P).toVar();
    const air: N = fog.transparent(vec3(1), P).sub(haze);
    return vec4(under.mul(fresnel.oneMinus()).add(add.mul(air)).max(0), 1);
  })();
  return m;
}

function fallMaterial(fog: Fog, gi: RadianceVolume, noise: StorageTexture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.side = DoubleSide;
  m.forceSinglePass = true;
  const own: N = attribute('own', 'vec4');
  m.colorNode = F(() => {
    const p: N = positionWorld;
    const v: N = (cameraPosition as N).sub(p).normalize().toVar();
    const lamps = gi.lamps.shade({ position: p, normal: vec3(v.x, 0.2, v.z).normalize(), view: v, rough: float(0.25), f0: vec3(0.03), soft: float(1) });
    const lit: N = gi.irradiance(p, v).add(lamps.diffuse).add(lamps.through).mul(vec3(0.62, 0.68, 0.67)).add(lamps.specular.mul(0.5));
    return fog.transparent(lit, p);
  })();
  m.opacityNode = F(() => {
    const p: N = positionWorld;
    const across: N = p.x.add(p.z);
    // Water stretches as it falls, so the streaks run faster lower down.
    const fallen: N = own.x.oneMinus().max(0);
    const run: N = p.y.mul(0.03).add(G.time.mul(0.55)).sub(fallen.mul(0.05));
    const streak: N = tile(noise, vec2(across.mul(0.9), run), 0).r;
    const fray: N = tile(noise, vec2(across.mul(2.7), run.mul(1.9)), 0).b;
    const side: N = smoothstep(0, 0.12, own.y).mul(smoothstep(1, 0.88, own.y));
    const sheet: N = smoothstep(0.36, 0.78, streak.mul(0.6).add(fray.mul(0.45))).mul(0.55).add(0.05).mul(side);
    // Out of a pipe it falls as a cord, clear but for its edges, that necks, tears and ends in drops.
    const x: N = own.y.sub(0.5).mul(own.z).toVar();
    const down: N = p.y.add(G.time.mul(2.2)).toVar();
    const thick: N = down.mul(37).sin().mul(0.004).add(down.mul(83).add(1).sin().mul(0.003)).add(0.011).mul(fallen.mul(0.45).oneMinus());
    const off: N = x.sub(down.mul(19).sin().mul(0.005)).sub(down.mul(47).add(2).sin().mul(0.003)).abs().div(thick).toVar();
    const torn: N = smoothstep(0, 0.12, tile(noise, vec2(0.37, down.mul(0.9)), 0).b.sub(fallen.mul(0.75)).sub(0.05));
    const threads: N = smoothstep(1, 0.7, off).mul(smoothstep(0.3, 0.8, off).mul(0.5).add(0.12)).mul(torn).toVar();
    for (const layer of [0, 1, 2]) {
      const row: N = down.mul(13 + layer * 4).add(layer * 0.37).toVar();
      const luck: N = hash22(vec2(row.floor().mod(997), layer * 17 + 3)).toVar();
      const q: N = vec2(x.sub(luck.x.sub(0.5).mul(own.z).mul(fallen.mul(0.8))).div(0.0045), row.fract().sub(0.5).div(0.24)).length();
      threads.assign(threads.max(smoothstep(1, 0.5, q).mul(0.55).mul(smoothstep(0, 0.2, fallen.sub(luck.y.mul(0.8))))));
    }
    return own.z.lessThan(0.3).select(threads, sheet).mul(mix(float(1), smoothstep(0.03, 0.4, G.rain), own.w));
  })();
  return m;
}

/** Light of a sunken lamp scattered towards the eye by silty water. */
function sunkLampMaterial(fog: Fog, noise: StorageTexture): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.transparent = true;
  m.depthWrite = false;
  m.blending = AdditiveBlending;
  // Lifted along the line of sight, clear of the waves: on screen it stays where the calm surface would be.
  const calm: N = positionLocal;
  m.positionNode = F(() => {
    const to: N = (cameraPosition as N).sub(calm).toVar();
    return calm.add(to.mul(float(0.42).div(to.y.max(0.42)).min(0.8)));
  })();
  const ground: N = varying(calm.xz as N);
  const lamp: N = varying(attribute('own', 'vec4') as N);
  const tone: N = varying(attribute('tone', 'vec3') as N);
  m.colorNode = F(() => {
    const eye: N = (cameraPosition as N).toVar();
    const top: N = vec3(ground.x, 0, ground.y).toVar();
    const sway: N = tile(noise, ground.mul(0.031).add(G.time.mul(vec2(0.011, 0.008)))).rg.sub(0.5).add(tile(noise, ground.mul(0.093).sub(G.time.mul(vec2(0.016, 0.019)))).gr.sub(0.5).mul(0.6)).mul(0.5).toVar();
    const down: N = top.sub(eye).normalize().toVar();
    // Bent towards the vertical as it enters.
    const ray: N = vec3(down.x.mul(0.75).add(sway.x), down.xz.mul(0.75).dot(down.xz.mul(0.75)).oneMinus().max(0.05).sqrt().negate(), down.z.mul(0.75).add(sway.y)).normalize().toVar();
    const to: N = lamp.xyz.sub(top).toVar();
    const along: N = to.dot(ray).max(0).toVar();
    const miss: N = to.sub(ray.mul(along)).length().max(1.2).toVar();
    // Closed form of the light gathered on a line past a point, dimmed by the silt on both legs.
    const glow: N = float(Math.PI / 2).add(along.div(miss).atan()).div(miss).mul(exp(along.add(miss).mul(-0.95))).toVar();
    const silt: N = tile(noise, ground.mul(0.05).add(sway.mul(0.1)).add(G.time.mul(0.003))).b.mul(0.9).add(0.5);
    const rim: N = smoothstep(lamp.w, lamp.w.mul(0.35), to.xz.length());
    const facing: N = down.y.negate().max(0.02).oneMinus().pow(5).oneMinus();
    const air: N = fog.transparent(vec3(1), positionWorld).sub(fog.transparent(vec3(0), positionWorld)).x.clamp(0, 1);
    return tone.mul(glow).mul(silt).mul(rim).mul(facing).mul(air).mul(G.night.mul(0.92).add(0.08)).clamp(0, 12);
  })();
  return m;
}
