import { HalfFloatType, LinearMipmapLinearFilter, RepeatWrapping, StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { float, Fn, If, instancedArray, instanceIndex, Loop, smoothstep, texture, textureStore, uint, uniform, uvec2, vec2, vec4 } from 'three/tsl';
import { G } from '../globals';
import { gpuDevice, HALF_FLOAT_MIP_WGSL, mipFiller } from '../materials/bake';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { SKY } from '../sky/skyState';
import { type Body, Ride } from './seakeeping';
import { type Band, FREQS, HEADING, LOOP, spectrum, strongest } from './spectrum';

const F = Fn as N;
/** Texels along a patch. */
const SIZE = 256;
const HALF = FREQS / 2;

/** Patches from long swell to ripples. Slopes are RMS, calm and in a storm. */
const BANDS: readonly (Band & { calm: number; storm: number })[] = [
  { span: 173, turn: 0.21, longest: 62, shortest: 5.6, spread: 2.6, calm: 0.0012, storm: 0.165 },
  { span: 16.3, turn: -0.47, longest: 3, shortest: 0.54, spread: 1.2, calm: 0.027, storm: 0.13 },
  { span: 7.1, turn: 0.95, longest: 0.8, shortest: 0.23, spread: 1.2, calm: 0.044, storm: 0.1 },
];

/** Where the patches are read. A second look at a patch, turned and stretched, hides its repeats and crosses the wave trains. */
const LOOKS = [
  { band: 0, turn: BANDS[0]!.turn, stretch: 1, share: 1 },
  { band: 1, turn: BANDS[1]!.turn, stretch: 1, share: 0.76 },
  { band: 1, turn: BANDS[1]!.turn + 0.62, stretch: 1.43, share: 0.65 },
  { band: 2, turn: BANDS[2]!.turn, stretch: 1, share: 0.74 },
  { band: 2, turn: BANDS[2]!.turn - 0.83, stretch: 1.61, share: 0.67 },
] as const;

const turned = (p: N, angle: number): N => vec2(p.x.mul(Math.cos(angle)).sub(p.y.mul(Math.sin(angle))), p.x.mul(Math.sin(angle)).add(p.y.mul(Math.cos(angle))));

/**
 * Sea surface after Tessendorf: a wind-wave spectrum with deep-water dispersion, turned into tiling patches on the GPU
 * every frame by a separable Fourier sum (frequencies → rows → texels).
 * Each texel holds height, the two slopes, and how sharply the crest folds, all for an RMS slope of 1.
 */
export class Waves {
  private readonly waves = BANDS.map((b, i) => spectrum(b, 7919 * (i + 3)));
  private readonly floats = strongest(this.waves[0]!, 48);
  private readonly maps = BANDS.map(() => {
    const map = new StorageTexture(SIZE, SIZE);
    map.type = HalfFloatType;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.generateMipmaps = true;
    map.mipmapsAutoUpdate = false;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 8;
    return map;
  });
  private readonly rms: N[] = BANDS.map((b) => (uniform as N)(b.calm));
  /** Slope variance of ripples shorter than the finest patch. */
  private readonly fine: N = (uniform as N)(0.001);
  private readonly clock: N = (uniform as N)(0);
  private readonly steps: readonly N[];
  private mips: ReturnType<typeof mipFiller>[] | null = null;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly noise: StorageTexture,
  ) {
    this.steps = this.synthesis();
  }

  private synthesis(): N[] {
    const bands = BANDS.length;
    const start = new Float32Array(bands * FREQS * FREQS * 4);
    this.waves.forEach((w, b) => w.forEach((k, i) => start.set([k.re, k.im, k.omega, 0], (b * FREQS * FREQS + i) * 4)));
    const circle = new Float32Array(SIZE * 2);
    for (let i = 0; i < SIZE; i++) circle.set([Math.cos((i / SIZE) * Math.PI * 2), Math.sin((i / SIZE) * Math.PI * 2)], i * 2);
    const seeds: N = instancedArray(start, 'vec4');
    const cis: N = instancedArray(circle, 'vec2');
    const freqs: N = instancedArray(bands * FREQS * FREQS, 'vec4');
    const rows: N = instancedArray(bands * SIZE * FREQS, 'vec4');
    const M = uint(FREQS);
    const S = uint(SIZE);
    /** Two complex numbers times one unit vector. */
    const spin = (z: N, w: N): N => z.mul(w.x).add(vec4(z.y.negate(), z.x, z.w.negate(), z.z).mul(w.y));
    const angle = (freq: N, texel: N): N => cis.element(freq.add(uint(SIZE - HALF)).mul(texel).bitAnd(uint(SIZE - 1)));

    const evolve: N = F(() => {
      const band: N = instanceIndex.div(M.mul(M)).toVar();
      const iz: N = instanceIndex.div(M).mod(M).toVar();
      const ix: N = instanceIndex.mod(M).toVar();
      const wave = (x: N, z: N): N => {
        const s: N = seeds.element(band.mul(M).add(z).mul(M).add(x)).toVar();
        const a: N = s.z.mul(this.clock).toVar();
        const c: N = a.cos();
        const n: N = a.sin().negate();
        return vec2(s.x.mul(c).sub(s.y.mul(n)), s.x.mul(n).add(s.y.mul(c)));
      };
      const here: N = wave(ix, iz).toVar();
      const there: N = wave(M.sub(ix).mod(M), M.sub(iz).mod(M)).toVar();
      const h: N = here.add(there.mul(vec2(1, -1))).mul(0.5).toVar();
      const step: N = band.equal(uint(0)).select(float(BANDS[0]!.span), band.equal(uint(1)).select(float(BANDS[1]!.span), float(BANDS[2]!.span)));
      const k: N = vec2(ix, iz).sub(HALF).mul(Math.PI * 2).div(step).toVar();
      // Four real pictures ride in two complex ones: height with slope x, slope z with fold.
      const second: N = k.y.add(k.length());
      freqs.element(instanceIndex).assign(vec4(h.mul(k.x.oneMinus()), h.y.negate().mul(second), h.x.mul(second)));
    })().compute(bands * FREQS * FREQS);

    const across: N = F(() => {
      const line: N = instanceIndex.div(S).toVar();
      const x: N = instanceIndex.mod(S).toVar();
      const sum: N = vec4(0).toVar();
      Loop({ start: uint(0), end: M, type: 'uint' }, ({ i }: { i: N }) => {
        sum.addAssign(spin(freqs.element(line.mul(M).add(i)).toVar(), angle(i, x).toVar()));
      });
      rows.element(instanceIndex).assign(sum);
    })().compute(bands * SIZE * FREQS);

    const down = this.maps.map((map, b) =>
      F(() => {
        const x: N = instanceIndex.mod(S).toVar();
        const z: N = instanceIndex.div(S).toVar();
        const sum: N = vec4(0).toVar();
        Loop({ start: uint(0), end: M, type: 'uint' }, ({ i }: { i: N }) => {
          sum.addAssign(spin(rows.element(i.add(uint(b * FREQS)).mul(S).add(x)).toVar(), angle(i, z).toVar()));
        });
        textureStore(map, uvec2(x, z), sum).toWriteOnly();
      })().compute(SIZE * SIZE),
    );
    return [evolve, across, ...down];
  }

  /**
   * Surface at a world position for the fragment stage. `pixel`: metres a pixel covers across the view, `footprint`: along it. `ironed`: 0..1, share of the ripples a passing hull has flattened.
   * xy: slope. z: crest fold, rising above 1 where waves would break. w: slope variance too fine for this pixel.
   */
  surface(xz: N, pixel: N, footprint: N, ironed: N): N {
    return F(() => {
      // Cat's paws: patches where the breeze touches the water.
      const gust: N = tile(this.noise, xz.sub(SKY.drift.mul(0.5)).div(1700)).r.mul(0.65).add(tile(this.noise, xz.sub(SKY.drift.mul(0.35)).div(790).add(0.4)).g.mul(0.35)).toVar();
      // Lanes the wind draws along its own direction, and slicks where currents meet.
      const windward: N = turned(xz, -HEADING).toVar();
      const lane: N = smoothstep(0.36, 0.64, tile(this.noise, windward.sub(vec2(SKY.drift.length().mul(0.4), 0)).div(vec2(1500, 170))).g);
      const seam: N = tile(this.noise, windward.div(vec2(940, 560)).add(0.37)).r.sub(0.5).abs();
      const slick: N = smoothstep(0.045, 0.004, seam).mul(smoothstep(0.4, 0.62, tile(this.noise, xz.div(690).add(0.71)).g)).mul(SKY.swell.mul(-2.5).add(1).clamp(0, 1));
      const breeze: N = smoothstep(0.28, 0.72, gust).mul(0.35).add(lane.mul(0.5)).add(0.62).mul(slick.mul(0.4).max(ironed.mul(0.6)).oneMinus()).toVar();
      const slope: N = vec2(0).toVar();
      const fold: N = float(0).toVar();
      // Capillary ripples no patch holds; they grow with the wind.
      const lost: N = this.fine.mul(breeze).toVar();
      for (const l of LOOKS) {
        const b = BANDS[l.band]!;
        const t: N = (texture(this.maps[l.band]!, turned(xz, l.turn).div(b.span * l.stretch)) as N).toVar();
        const amp: N = (l.band ? this.rms[l.band].mul(breeze) : this.rms[l.band]).mul(l.share).toVar();
        // Steeper towards the crests, flatter in the troughs.
        const s: N = turned(t.yz, -l.turn).mul(amp).mul(t.w.mul(0.22).clamp(-0.5, 0.8).add(1));
        slope.addAssign(s);
        fold.addAssign(t.w.mul(amp));
        lost.addAssign(smoothstep(b.shortest * l.stretch * 0.2, b.longest * l.stretch * 0.6, footprint).mul(amp.mul(amp)));
      }
      // Waves too small for this pixel still make neighbouring pixels differ: one more octave, always a few pixels long.
      const grain: N = smoothstep(0.04, 0.12, pixel).toVar();
      If(grain.greaterThan(0), () => {
        const octave: N = pixel.mul(3).log2().toVar();
        const amp: N = lost.mul(0.8).mul(grain).sqrt().toVar();
        for (const pick of [0, 1]) {
          const level: N = octave.floor().add(pick);
          const share: N = pick ? octave.fract() : octave.fract().oneMinus();
          const t: N = texture(this.maps[1]!, turned(xz, 0.4 + pick).div(level.exp2().mul(BANDS[1]!.span)).add(level.mul(0.37)));
          slope.addAssign(turned(t.yz, -0.4 - pick).mul(amp).mul(share.sqrt()));
        }
        lost.mulAssign(grain.mul(-0.6).add(1));
      });
      return vec4(slope, fold.mul(3.2), lost);
    })();
  }

  /** Vertical displacement in metres for the vertex stage. Only the swell. */
  height(xz: N): N {
    const b = BANDS[0]!;
    return (texture(this.maps[0]!, turned(xz, b.turn).div(b.span)) as N).level(0).x.mul(this.rms[0]);
  }

  /** The same height on the CPU, for floating things. */
  heightAt(x: number, z: number): number {
    const b = BANDS[0]!;
    // Texel centres sit half a texel off the grid the patch is summed on.
    const half = (0.5 * b.span) / SIZE;
    const px = x * Math.cos(b.turn) - z * Math.sin(b.turn) - half;
    const pz = x * Math.sin(b.turn) + z * Math.cos(b.turn) - half;
    let h = 0;
    for (const w of this.floats) {
      const a = w.kx * px + w.kz * pz - w.omega * this.clock.value;
      h += w.re * Math.cos(a) - w.im * Math.sin(a);
    }
    return h * this.rms[0].value;
  }

  /** For a hull that is to ride the swell. */
  board(body: Body): Ride {
    return new Ride(body, this.floats);
  }

  /** Take it over the swell. `open`: share of that which gets there. */
  carry(ride: Ride, dt: number, x: number, z: number, yaw: number, speed: number, open: number): void {
    const { turn, span } = BANDS[0]!;
    const half = (0.5 * span) / SIZE;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    ride.update(dt, x * c - z * s - half, x * s + z * c - half, dx * c - dz * s, dx * s + dz * c, speed, this.clock.value, this.rms[0].value * open);
  }

  update(dt: number): void {
    this.clock.value = (this.clock.value + dt) % LOOP;
    const swell = SKY.swell.value;
    const wind = G.wind.value.length();
    BANDS.forEach((b, i) => (this.rms[i].value = Math.max(b.calm * 0.6, b.calm + (b.storm - b.calm) * swell + b.calm * 0.12 * (wind - 2))));
    this.fine.value = 0.0006 + 0.00045 * wind;
    this.renderer.compute(this.steps as never);
    this.shrink();
  }

  /** Mips of all patches in one pass, where three.js takes one for each level. */
  private shrink(): void {
    const { backend } = this.renderer;
    const device = gpuDevice(this.renderer);
    if (!this.mips) {
      const pipeline = device.createComputePipeline({ layout: 'auto', compute: { module: device.createShaderModule({ code: HALF_FLOAT_MIP_WGSL }) } });
      this.mips = this.maps.map((map) => mipFiller(device, pipeline, (backend as unknown as { get(o: object): { texture: GPUTexture } }).get(map).texture));
    }
    const encoder = device.createCommandEncoder({ label: 'Wave mips' });
    const pass = encoder.beginComputePass({ label: 'Wave mips' });
    for (const fill of this.mips) fill(pass);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }
}
