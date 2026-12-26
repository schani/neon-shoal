import { ClampToEdgeWrapping, Data3DTexture, HalfFloatType, LinearFilter, type PerspectiveCamera, RedFormat, RepeatWrapping, Storage3DTexture, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { exp, float, Fn, fract, If, int, ivec3, localId, log, Loop, luminance, mix, smoothstep, texture3D, textureStore, uvec3, vec2, vec3, vec4, workgroupId } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { finite, type N, u } from '../nodes';
import { sided } from '../sky/radiance';
import { SKY } from '../sky/skyState';
import { airTint, baseDensity, phase } from './air';

/** Cells across and up the view, for each finest picture level left out: as many pixels large at 1080p as at 1440p. */
const GRIDS = [[160, 88], [120, 64]] as const;
const D = 64;
const NOISE = 32;
/** Width of the view a metre from the eye, for a usual lens. */
const VIEW_WIDTH = 1.28;
/** How much brighter sun and moon shafts are than physics allows. */
const SHAFTS = 2.4;

/** Metres over which the mist of dusk thins out upwards: roofs stand out of it. */
const MIST = 11;
const BLUE_AIR: N = vec3(0.84, 1, 1.2);

/** The camera a froxel grid belongs to. */
const eye = () => ({
  pos: u(new Vector3()),
  /** Half-width and half-height of the view one metre ahead, as world vectors. */
  right: u(new Vector3(1, 0, 0)),
  up: u(new Vector3(0, 1, 0)),
  ahead: u(new Vector3(0, 0, -1)),
  /** near, far, log(far / near), 1 / z of the first slice's end. */
  range: u(new Vector4(1, 300, 5, 1)),
});
type Eye = ReturnType<typeof eye>;

/** Air in view-aligned cells: light and density per cell, blended over time, then summed front to back. */
export class Froxels {
  readonly now = eye();
  private readonly last = eye();
  /** 1 while the previous frame is of use. */
  private readonly memory: N = u(0);
  private readonly shift: N = u(new Vector4());
  private readonly grid: N = u(new Vector2(...GRIDS[0]));
  private jumped = true;
  private readonly fresh = volume('fog.fresh');
  private readonly history = volume('fog.history');
  private readonly sum = volume('fog.sum');
  private readonly kernels: N[];

  /** `hid`: whether a sphere stood behind something in the last picture. */
  constructor(
    private readonly gi: RadianceVolume,
    hid: (centre: N, radius: N) => N,
  ) {
    const noise = noiseTexture();
    const cloudy = (p: N): N => texture3D(noise, p, 0).r;
    const inject = this.buildInject(cloudy, hid);
    const sum = this.buildSum();
    this.kernels = [inject, sum];
    this.fit(0);
  }

  /** `coarser`: finest picture levels left out. */
  fit(coarser: number): void {
    const [w, h] = GRIDS[Math.min(coarser, GRIDS.length - 1)]!;
    this.grid.value.set(w, h);
    for (const t of [this.fresh, this.history, this.sum]) t.setSize(w, h, D);
    const [inject, sum] = this.kernels;
    inject.dispatchSize = [w / 4, h / 4, D / 4];
    sum.dispatchSize = [w / 8, h / 8, 1];
    this.jumped = true;
  }

  /** The picture jumps: forget the light of the last frames. */
  cut(): void {
    this.jumped = true;
  }

  update(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    const { now, last } = this;
    for (const k of ['pos', 'right', 'up', 'ahead', 'range'] as const) last[k].value.copy(now[k].value);
    const e = camera.matrixWorld.elements;
    const ty = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    now.pos.value.setFromMatrixPosition(camera.matrixWorld);
    now.right.value.set(e[0]!, e[1]!, e[2]!).multiplyScalar(ty * camera.aspect);
    now.up.value.set(e[4]!, e[5]!, e[6]!).multiplyScalar(ty);
    now.ahead.value.set(-e[8]!, -e[9]!, -e[10]!);
    // Spend the slices on the city: start just before it, end behind it.
    const { x, y, z } = now.pos.value as Vector3;
    const away = Math.hypot(Math.max(0, Math.abs(x) - 110), Math.max(0, y - 45), Math.max(0, Math.abs(z) - 110));
    const near = Math.max(0.6, away * 0.75);
    const far = Math.max(280, Math.hypot(x, y, z) + 170);
    const ratio = Math.log(far / near);
    now.range.value.set(near, far, ratio, 1 / (near * Math.exp(ratio / D)));
    const moved = last.pos.value.distanceTo(now.pos.value);
    this.memory.value = this.jumped || moved > 12 || last.ahead.value.dot(now.ahead.value) < 0.9 ? 0 : 1;
    this.jumped = false;
    const f = G.frame.value % 1024;
    this.shift.value.set((f * 0.7549) % 1, (f * 0.5698) % 1, (f * 0.6180339) % 1, 0);
    this.gi.renderer.compute(this.kernels);
  }

  /** World position of a point in the grid: xy and depth fraction in 0..1. */
  private place(e: Eye, uvw: N): N {
    const z: N = e.range.x.mul(exp(uvw.z.mul(e.range.z)));
    const ndc: N = uvw.xy.mul(2).sub(1);
    return e.pos.add(e.ahead.add(e.right.mul(ndc.x)).add(e.up.mul(ndc.y)).mul(z));
  }

  /** Inverse of `place`. w is the depth in metres. */
  private locate(e: Eye, pos: N): N {
    const v: N = pos.sub(e.pos).toConst();
    const z: N = v.dot(e.ahead).toConst();
    const front: N = z.max(1e-3);
    return vec4(
      v.dot(e.right).div(e.right.dot(e.right)).div(front).mul(0.5).add(0.5),
      v.dot(e.up).div(e.up.dot(e.up)).div(front).mul(0.5).add(0.5),
      log(front.div(e.range.x)).div(e.range.z),
      z,
    );
  }

  private buildInject(cloudy: (p: N) => N, hid: (centre: N, radius: N) => N): N {
    const { gi } = this;
    return Fn(() => {
      const block: N = ivec3((workgroupId as N).mul(uvec3(4, 4, 4)).add((localId as N).mul(uvec3(1, 1, 2)))).toConst();
      const before = (pos: N): { old: N; known: N } => {
        const at: N = this.locate(this.last, pos).toConst();
        return { old: texture3D(this.history, at.xyz, 0), known: this.memory.greaterThan(0.5).and(at.xyz.greaterThan(vec3(0)).all()).and(at.xyz.lessThan(vec3(1)).all()).toConst() };
      };
      // Of two cells behind each other one rests each frame and carries its light over; what stands behind something wakes every eighth frame.
      (Loop as N)({ start: int(0), end: int(2), name: 'rests' }, ({ rests }: N) => {
        const id: N = block.add(ivec3(0, 0, block.x.add(block.y).add(int(G.frame)).add(rests).add(1).bitAnd(1))).toConst();
        const middle: N = this.place(this.now, (vec3 as N)(id).add(0.5).div(vec3(this.grid, D)).toConst()).toConst();
        const centre = before(middle);
        const turn: N = id.x.add(id.y.mul(3)).add(id.z.shiftRight(1).mul(5)).add(int(G.frame).shiftRight(1)).bitAnd(3);
        If(centre.known.and(rests.equal(1).or(turn.notEqual(0).and(hid(mix(this.now.pos, middle, 0.97), middle.distance(this.now.pos).mul(0.02))))), () => {
          textureStore(this.fresh, uvec3(id), centre.old);
        }).Else(() => {
          const slide: N = fract(this.shift.z.add((vec2 as N)(id.xy).dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189))).toConst();
          const uvw: N = (vec3 as N)((vec2 as N)(id.xy).add(this.shift.xy), float(id.z).add(slide)).div(vec3(this.grid, D)).toConst();
          const seen: N = this.place(this.now, uvw).toConst();
          // Cells that dip below the ground hold the air on top of it, or the picture's lowest rows would lose their fog.
          const pos: N = vec3(seen.x, seen.y.max(0.3), seen.z).toConst();
          const { y } = pos;
          const light: N = gi.haze(pos).toConst();
          // Daylight in dust takes the dust's colour, whatever lamps are near.
          const dawn: N = SKY.dust.mul(G.night.oneMinus()).toConst();
          const air: N = mix(light.rgb, G.fogColor.mul(luminance(light.rgb).div(luminance(G.fogColor).max(1e-4))), dawn.mul(0.8));
          const drift: N = vec3(SKY.drift.x, G.time.mul(-0.25), SKY.drift.y);
          const big: N = cloudy(pos.sub(drift.mul(0.7)).mul(vec3(1 / 95, 1 / 48, 1 / 95)));
          const small: N = cloudy(pos.sub(drift).mul(vec3(1 / 31, 1 / 17, 1 / 31)).add(0.37));
          const patches: N = smoothstep(0.3, 0.72, big.mul(0.65).add(small.mul(0.35))).toConst();
          // Mist lies on the water and in streets that see little sky.
          const sea: N = gi.ground(pos.xz).oneMinus();
          const low: N = exp(y.div(-5)).mul(sea.mul(1.1).add(light.a.oneMinus().mul(0.7)).add(0.15));
          const canyon: N = light.a.oneMinus().mul(exp(y.div(-30))).mul(0.35);
          const away: N = pos.sub(this.now.pos).toConst();
          // Metres past the subject. Air gathers there and leaves the foreground clear, so that near blacks stay black.
          const behind: N = away.length().sub(G.focus.distance(this.now.pos).max(40)).toConst();
          const veil: N = mix(smoothstep(-90, 70, behind).mul(2), smoothstep(3, 24, away.length()).mul(1.15), G.street);
          const sigma: N = baseDensity(y).mul(patches.mul(1.1).add(0.45)).add(G.fogDensity.mul(low.add(canyon)).mul(patches.mul(1.5).add(0.25))).mul(veil).toConst();
          const ray: N = away.normalize().toConst();
          const beam: N = G.sunColor.mul(gi.sunVisibility(pos)).mul(phase(ray.dot(G.sunDir)).mul(SHAFTS)).mul(SKY.cover.mul(-0.9).add(1));
          const lamps: N = vec3(0).toVar();
          If(veil.greaterThan(0.01), () => {
            lamps.assign(gi.lamps.air(pos, ray, away.length().mul(VIEW_WIDTH).div(this.grid.x).max(0.3)));
          });
          // Dust glows towards a low sun and around lamps, and drifts between ochre and ash.
          const shine: N = SKY.glow.mul(ray.dot(SKY.sunPos).max(0).pow(3).mul(0.5)).mul(SKY.dust);
          const hue: N = mix(vec3(1), mix(vec3(0.8, 0.96, 1.12), vec3(1.18, 1, 0.8), smoothstep(0.35, 0.65, big)), SKY.dust);
          // The far side of town fades: into blue air by day, at night into what its own lamps light up. Little of that drifts out over the water.
          const town: N = gi.town.at(pos).toConst();
          const thin: N = SKY.aerial.add(SKY.murk.add(SKY.mist.mul(exp(y.div(-MIST)))).mul(town.a).mul(sea.mul(-0.7).add(1))).mul(smoothstep(-40, 80, behind)).toConst();
          const distant: N = mix(G.fogColor.mul(BLUE_AIR).mul(sided(ray)), air.add(town.rgb), G.night.smoothstep(0.5, 0.8));
          const out: N = vec4(air.add(beam).add(shine).mul(airTint).mul(hue).add(lamps.mul(mix(vec3(1), vec3(1.12, 0.92, 0.5), SKY.dust)).mul(SKY.dust.mul(G.night.mul(G.night)).mul(1.5).add(1)).mul(dawn.mul(-0.7).add(1))).mul(sigma).add(distant.mul(thin)), sigma.add(thin));
          const past = before(seen);
          textureStore(this.fresh, uvec3(id), finite(mix(out, past.old, past.known.select(float(0.88), float(0)))));
        });
      });
    })()
      .computeKernel([4, 4, 2])
      .setName('fog.inject');
  }

  private buildSum(): N {
    return Fn(() => {
      const xy: N = (workgroupId as N).xy.mul(8).add((localId as N).xy).toConst();
      const ndc: N = vec2(xy).add(0.5).div(this.grid).mul(2).sub(1).toConst();
      const slant: N = this.now.ahead.add(this.now.right.mul(ndc.x)).add(this.now.up.mul(ndc.y)).length().toConst();
      const light: N = vec3(0).toVar();
      const through: N = float(1).toVar();
      const z0: N = float(0).toVar();
      (Loop as N)({ start: int(0), end: int(D), name: 'k' }, ({ k }: N) => {
        const cell: N = ivec3(ivec3(uvec3(xy, 0)).xy, k).toConst();
        const s: N = texture3D(this.fresh, cell, 0).setSampler(false).toConst();
        const z1: N = this.now.range.x.mul(exp(float(k).add(1).div(D).mul(this.now.range.z))).toConst();
        const step: N = exp(s.a.mul(z1.sub(z0)).mul(slant).negate()).toConst();
        // Exact for constant density within the cell, so slice thickness does not change brightness.
        light.addAssign(s.rgb.div(s.a.max(1e-6)).mul(step.oneMinus()).mul(through));
        through.mulAssign(step);
        z0.assign(z1);
        textureStore(this.sum, uvec3(cell), vec4(light, through));
        textureStore(this.history, uvec3(cell), s);
      });
    })()
      .computeKernel([8, 8, 1])
      .setName('fog.sum');
  }

  /** Light gained (rgb) and share kept (a) between the camera and a world position, up to the far end of the grid. */
  readonly sample: N = Fn(([pos, jitter]: N[]) => {
    const at: N = this.locate(this.now, pos).toConst();
    const slice: N = at.z.mul(D).min(D).toConst();
    const uvw: N = vec3(at.xy.add(jitter.xy.div(this.grid)), slice.add(jitter.z).sub(0.5).div(D));
    const s: N = texture3D(this.sum, uvw, 0);
    return mix(vec4(0, 0, 0, 1), s, at.w.mul(this.now.range.w).saturate());
  }, { pos: 'vec3', jitter: 'vec3', return: 'vec4' });
}

function volume(name: string): Storage3DTexture {
  const t = new Storage3DTexture(...GRIDS[0], D);
  t.name = name;
  t.type = HalfFloatType;
  t.minFilter = t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
  return t;
}

/** Two octaves of tiling value noise. */
function noiseTexture(): Data3DTexture {
  const rnd = (x: number, y: number, z: number, n: number) => {
    const h = Math.sin((x % n) * 127.1 + (y % n) * 311.7 + (z % n) * 74.7 + n) * 43758.5453;
    return h - Math.floor(h);
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  const octave = (x: number, y: number, z: number, n: number) => {
    const [px, py, pz] = [(x / NOISE) * n, (y / NOISE) * n, (z / NOISE) * n];
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
    const [fx, fy, fz] = [ease(px - ix), ease(py - iy), ease(pz - iz)];
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const [i, j, k] = [c & 1, (c >> 1) & 1, c >> 2];
      v += rnd(ix + i, iy + j, iz + k, n) * (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * (k ? fz : 1 - fz);
    }
    return v;
  };
  const data = new Uint8Array(NOISE ** 3);
  for (let z = 0, i = 0; z < NOISE; z++) for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++) data[i++] = 255 * (octave(x, y, z, 4) * 0.65 + octave(x, y, z, 8) * 0.35);
  const t = new Data3DTexture(data, NOISE, NOISE, NOISE);
  t.format = RedFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
