import { HalfFloatType, type PerspectiveCamera, RedFormat, RenderTarget, type Texture, UnsignedByteType, type WebGPURenderer } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { Computed } from './computed';
import type { Exposure } from './exposure';
import { input, ScreenPass, tap } from './screenPass';
import { clipToUv, linearDepth, V, worldAt } from './view';
import { cos, exp, exp2, float, floatBitsToUint, floor, Fn, If, ivec2, log2, luminance, max, mix, outputStruct, property, sin, smoothstep, sqrt, step, texture, uint, uniform, uv, vec2, vec3, vec4 } from './tsl';

/** Brightest scene value the image holds. */
const PEAK = 2e4;

/** Range compression for filtering exposed colour above 1 / `k`: keeps single hot pixels from dominating. Hue is preserved. */
const compress = (c: N, k: N): N => c.div(max(c.r, c.g, c.b).mul(k).add(1));
const expand = (c: N, k: N): N => c.div(max(c.r, c.g, c.b).mul(k).oneMinus().max(1e-4));

const toYCoCg = (c: N): N => vec3(c.r.mul(0.25).add(c.g.mul(0.5)).add(c.b.mul(0.25)), c.r.mul(0.5).sub(c.b.mul(0.5)), c.g.mul(0.5).sub(c.r.mul(0.25)).sub(c.b.mul(0.25)));
const fromYCoCg = (c: N): N => vec3(c.x.add(c.y).sub(c.z), c.x.add(c.z), c.x.sub(c.y).sub(c.z));

/** Lanczos over the six pixels around a point that lies `f` past the third. From one to the next the inner sine only changes its sign, and the outer one turns by a sixth. */
const lanczos = (f: N): N[] => {
  // Close enough to a pixel that a still does not creep, however often it is resampled.
  const x: N = f.clamp(1e-4, 1 - 1e-4).toVar();
  const inner: N = sin(x.mul(Math.PI)).mul(3 / Math.PI ** 2).toVar();
  const third: N = x.mul(Math.PI / 3).toVar();
  const [s, c]: N[] = [sin(third).toVar(), cos(third).toVar()];
  return [2, 1, 0, -1, -2, -3].map((i) => {
    const away: N = x.add(i);
    const turned: N = s.mul(Math.cos((i * Math.PI) / 3)).add(c.mul(Math.sin((i * Math.PI) / 3)));
    return inner.mul(i % 2 ? -1 : 1).mul(turned).div(away.mul(away)).toVar();
  });
};

/** Tests the bits, because shader compilers may assume that NaN does not happen. */
const broken = (v: N): N => floatBitsToUint(v).bitAnd(0x7f800000).equal(uint(0x7f800000));
const finite = (c: N): N => broken(c).select(vec3(0), c.clamp(0, PEAK));

/**
 * What an internal pixel so far away counts for how bright it is somewhere (quadratic B-spline). A slope has the same height at every place between
 * pixels: else stripes would grow from frame to frame.
 */
const spline = (away: N): N => away.lessThan(0.5).select(float(0.75).sub(away.mul(away)), float(1.5).sub(away).max(0).pow(2).mul(0.5));
/** A pixel and its neighbours, and what each counts in the very middle. */
const AROUND = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y, (x ? 0.125 : 0.75) * (y ? 0.125 : 0.75)] as const));
/** Pixels a frame, on the screen and over the ground, between which a mover stops being trusted like what stands still. */
const RUNS = [0.5, 4] as const;
/** Samples that a pixel's record can count. */
const COUNTED = 32;
/** Steps of how much transparent matter covers a pixel, and where between two of them those are that move, from standing to running. */
const COVERS = 15;
const GAIT = [0.25, 0.5] as const;

/** The image, and how many samples each of its pixels is made of. */
function historyTarget(name: string): RenderTarget {
  const t = new RenderTarget(1, 1, { count: 2, depthBuffer: false, type: HalfFloatType, generateMipmaps: false });
  const [image, samples] = t.textures as [Texture, Texture];
  image.name = name;
  Object.assign(samples, { name: `${name} samples`, type: UnsignedByteType, format: RedFormat });
  return t;
}

/**
 * Temporal anti-aliasing and upscaling: jittered low-resolution frames accumulate into an output-resolution image.
 * Movers are followed by their motion vectors, everything else is reprojected from depth.
 * Alpha carries inverse view depth, resolved like colour, for depth of field and disocclusion tests.
 */
export class TemporalPass {
  private a = historyTarget('Temporal A');
  private b = historyTarget('Temporal B');
  /** Once per internal pixel: exposed colour for filtering, 1 / distance; and where that was a frame ago (uv), 1 / distance then, less than 0 where someone just walked, and what covers it and moves. */
  readonly prepared: Computed;
  private readonly history: N;
  private readonly samples: N;
  private readonly pass: ScreenPass;
  private readonly fresh: N = uniform(1);
  /** 1 while lightning changes the light, and how bright it was in the last frame. */
  private readonly struck: N = uniform(0);
  private flash = 0;
  /** Lower bound of the current frame's weight; 1/n averages n frames of a still image. */
  readonly blend: N = uniform(0.06);
  /** 1 while accumulating a still: history is trusted without clipping. */
  readonly still: N = uniform(0);

  /** `stir`: z holds how many pixels things move nearby. */
  constructor(color: N, depth: N, motion: N, stir: N, exposure: Exposure) {
    this.history = input(this.b.texture);
    this.samples = input(this.b.textures[1]!);
    const [gain, k] = [exposure.value.max(1e-6), mix(float(1), float(0.03), this.still)];
    this.prepared = new Computed('Temporal prepare', (_, pixel) => this.prepare(pixel, color, depth, motion, stir, gain.toVar(), k.toVar()), { nearest: true, types: [HalfFloatType, HalfFloatType] });
    this.pass = new ScreenPass('Temporal upscale', this.resolve(color, gain, k));
  }

  get texture(): Texture {
    return this.a.texture;
  }

  resize(width: number, height: number): void {
    if (this.a.width === width && this.a.height === height) return;
    this.a.setSize(width, height);
    this.b.setSize(width, height);
    this.fresh.value = 1;
  }

  render(renderer: WebGPURenderer, camera: PerspectiveCamera): void {
    [this.a, this.b] = [this.b, this.a];
    this.history.value = this.b.texture;
    this.samples.value = this.b.textures[1]!;
    if (!V.continuous.value) this.fresh.value = 1;
    this.struck.value = Math.abs(G.flash.value - this.flash) > 0.002 ? 1 : 0;
    this.flash = G.flash.value;
    this.pass.render(renderer, this.a, camera);
    this.fresh.value = 0;
  }

  reset(): void {
    this.fresh.value = 1;
  }

  passes(): [ScreenPass, RenderTarget][] {
    return [[this.pass, this.a]];
  }

  /**
   * Lanczos in 13 taps: a slow camera resamples history dozens of times, and each time a narrower filter would take some detail.
   * It stays near the range of the taps around the middle, or dark things would get black outlines. `seen` gets those taps.
   */
  private sampleHistory(at: N, seen: (tap: N) => void): N {
    const size: N = V.outSize;
    const p: N = at.mul(size).toVar();
    const c: N = floor(p.sub(0.5)).add(0.5).toVar();
    const f: N = p.sub(c).toVar();
    const [w0, w1, w2, w3, w4, w5] = lanczos(f) as [N, N, N, N, N, N];
    const middle: N = w2.add(w3).toVar();
    // The two middle ones share a bilinear tap.
    const line: [N, N][] = [[c.sub(2), w0], [c.sub(1), w1], [c.add(w3.div(middle)), middle], [c.add(2), w4], [c.add(3), w5]];
    const sum: N = vec4(0).toVar();
    const total: N = float(0).toVar();
    const low: N = vec3(1e9).toVar();
    const high: N = vec3(0).toVar();
    line.forEach(([y, wy], j) =>
      line.forEach(([x, wx], i) => {
        // Corners weigh next to nothing.
        if (Math.abs(i - 2) + Math.abs(j - 2) > 2) return;
        const w: N = wx.x.mul(wy.y).toVar();
        const t: N = tap(this.history, vec2(x.x, y.y).div(size)).toVar();
        if (Math.abs(i - 2) + Math.abs(j - 2) < 2) {
          seen(t.rgb);
          low.assign(low.min(t.rgb));
          high.assign(high.max(t.rgb));
        }
        sum.addAssign(t.mul(w));
        total.addAssign(w);
      }),
    );
    sum.divAssign(total);
    return vec4(sum.rgb.clamp(low.mul(0.7), high.mul(1.3)), sum.a);
  }

  private prepare(pixel: N, color: N, depth: N, motion: N, stir: N, gain: N, k: N): N[] {
    const last: N = ivec2(V.size).sub(1).toVar();
    const front: N = float(1).toVar();
    const frontAt: N = pixel.toVar();
    const reactive: N = float(0).toVar();
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        const at: N = pixel.add(ivec2(x, y)).clamp(ivec2(0), last).toVar();
        const d: N = depth.load(at).r.toVar();
        If(d.lessThan(front), () => {
          front.assign(d);
          frontAt.assign(at);
        });
        reactive.addAssign(color.load(at).a.min(1).mul(1 / 9));
      }
    }
    const world: N = vec4(worldAt(vec2(frontAt).add(0.5).div(V.size), front), 1).toVar();
    const prevClip: N = V.prevViewProj.mul(world).toVar();
    const mover: N = motion.load(frontAt).toVar();
    const moves: N = step(0.5, mover.w).toVar();
    const unmoved: N = clipToUv(V.cleanViewProj.mul(world)).sub(clipToUv(prevClip)).toVar();
    const velocity: N = mix(unmoved, mover.xy, moves).mul(this.still.oneMinus()).toVar();
    // What hardly stirs, a moored boat or somebody waiting, is known as well as a wall, also while the camera moves.
    const runs: N = smoothstep(...RUNS, velocity.mul(V.outSize).length().min(mover.xy.sub(unmoved).mul(V.outSize).length()));
    // Where someone just walked, even a shoe's depth above the ground counts.
    const trodden: N = step(0.5, tap(stir, vec2(pixel).add(0.5).div(V.size)).z).mul(moves.oneMinus()).mul(this.still.oneMinus());
    const expected: N = mix(prevClip.w, linearDepth(front).add(mover.z), moves).max(1e-3).reciprocal();
    return [
      vec4(toYCoCg(compress(finite(color.load(pixel).rgb).mul(gain), k)), linearDepth(depth.load(pixel).r).reciprocal()),
      vec4(velocity, expected.mul(trodden.mul(-2).add(1)), floor(reactive.mul(COVERS).add(0.5)).add(moves.mul(runs.mul(GAIT[1]).add(GAIT[0])))),
    ];
  }

  private resolve(color: N, exposed: N, squeeze: N): N {
    const samples: N = property('float', 'samples');
    const [ready, paths] = this.prepared.textures.map((t) => texture(t)) as [N, N];
    const image: N = Fn(() => {
      // A still averages light, so bokeh keeps its energy.
      const [gain, k]: N[] = [exposed.toVar(), squeeze.toVar()];
      const here: N = uv().toVar();
      const p: N = here.mul(V.size).toVar();
      const nearest: N = floor(p.add(V.jitter)).toVar();
      const last: N = ivec2(V.size).sub(1).toVar();
      const ratio: N = V.outSize.x.div(V.size.x).clamp(1, 2).toVar();
      const narrow: N = ratio.mul(ratio).mul(-2.3).toVar();

      // Distances to three columns and three rows, and what those count.
      const middle: N = p.sub(nearest.add(0.5).sub(V.jitter)).toVar();
      const lines = [middle.x, middle.y].map((m) => vec3(m.add(1), m, m.sub(1)).toVar()) as [N, N];
      const weights = lines.map((l) => exp(l.mul(l).mul(narrow)).toVar()) as [N, N];
      const areas = lines.map((l) => {
        const fall: N = l.mul(l).div(2.25).oneMinus().max(0).toVar();
        return fall.mul(fall).toVar();
      }) as [N, N];
      const all = ([x, y]: [N, N]): N => x.dot(vec3(1)).mul(y.dot(vec3(1)));
      const cover: N = vec2(all(weights), all(areas)).toVar();

      const sharp: N = vec4(0).toVar();
      const m1: N = vec3(0).toVar();
      const m2: N = vec3(0).toVar();
      const lo: N = vec4(1e4).toVar();
      const hi: N = vec4(-1e4).toVar();
      const around: { s: N; offset: N }[] = [];
      const XYZ = ['x', 'y', 'z'] as const;
      XYZ.forEach((row, y) =>
        XYZ.forEach((column, x) => {
          const s: N = ready.load(ivec2(nearest).add(ivec2(x - 1, y - 1)).clamp(ivec2(0), last)).toVar();
          const area: N = areas[0][column].mul(areas[1][row]).toVar();
          around.push({ s, offset: vec2(lines[0][column], lines[1][row]) });
          sharp.addAssign(s.mul(weights[0][column].mul(weights[1][row])));
          m1.addAssign(s.xyz.mul(area));
          m2.addAssign(s.xyz.mul(s.xyz).mul(area));
          lo.assign(lo.min(s));
          hi.assign(hi.max(s));
        }),
      );

      const mean: N = m1.div(cover.y).toVar();
      const sigma: N = sqrt(m2.div(cover.y).sub(mean.mul(mean)).max(0)).toVar();
      const path: N = paths.load(ivec2(nearest).clamp(ivec2(0), last)).toVar();
      const gait: N = path.w.fract().toVar();
      const moves: N = step(GAIT[0] / 2, gait).toVar();
      const runs: N = gait.sub(GAIT[0]).div(GAIT[1]).clamp(0, 1).toVar();
      const reactive: N = floor(path.w).div(COVERS);
      const trodden: N = step(path.z, 0).toVar();
      const expected: N = path.z.abs();
      const past: N = here.sub(path.xy).toVar();
      const speed: N = path.xy.mul(V.outSize).length().toVar();

      const was: N = vec2(0).toVar();
      const old: N = this.sampleHistory(past, (t) => {
        const y: N = compress(t.mul(gain), k).dot(vec3(0.25, 0.5, 0.25)).toVar();
        was.addAssign(vec2(y, y.mul(y)).div(5));
      }).toVar();
      const bad: N = broken(old).any().toVar();
      old.assign(bad.select(vec4(0), old.max(0)));
      const revealed: N = smoothstep(expected.mul(1.02), expected.mul(mix(float(1.25), float(1.08), trodden)).add(5e-4), old.a);
      const inside: N = step(0, past.x).mul(step(past.x, 1)).mul(step(0, past.y)).mul(step(past.y, 1)).mul(bad.select(float(0), float(1)));
      const lost: N = max(inside.oneMinus(), this.fresh, revealed.mul(max(step(0.05, speed), moves, trodden)).mul(this.still.oneMinus())).toVar();

      // Lightning falls on what the past knows in detail.
      If(this.struck.greaterThan(0), () => {
        const change: N = float(0).toVar();
        const stops = (c: N): N => log2(luminance(c.rgb).max(1e-5));
        for (const [x, y, w] of AROUND) {
          const at: N = nearest.add(vec2(x, y)).toVar();
          const away: N = p.sub(at.add(0.5).sub(V.jitter)).abs().toVar();
          const now: N = stops(color.load(ivec2(at).clamp(ivec2(0), last))).mul(spline(away.x)).mul(spline(away.y));
          change.addAssign(now.sub(stops(tap(this.history, past.add(vec2(x, y).div(V.size)))).mul(w)));
        }
        old.rgb.mulAssign(exp2(change.clamp(-5, 5)));
      });
      const before: N = toYCoCg(compress(old.rgb.mul(gain), k)).toVar();
      const calm: N = speed.mul(2).oneMinus().clamp(0, 1).toVar();
      // Lines thinner than a pixel are hit now and then only: unless something moves, the past may vouch for them.
      const known: N = sqrt(was.y.sub(was.x.mul(was.x)).max(0)).mul(speed.div(6).oneMinus().clamp(0, 1)).mul(runs.max(trodden).oneMinus()).mul(2);
      // Close around movers, or their outlines would fray.
      const box: N = sigma.mul(mix(mix(float(1.35), float(2.2), calm), float(0.5), runs)).add(known).add(0.002).toVar();
      const delta: N = before.sub(mean).toVar();
      const unit: N = delta.abs().div(box).toVar();
      const excess: N = max(unit.x, unit.y, unit.z).toVar();
      const clipped: N = mix(mean.add(delta.div(excess.max(1))), before, this.still).toVar();

      // Limbs in full swing turn and overlap faster than their past can follow.
      const swift: N = moves.mul(smoothstep(8, 40, speed)).toVar();
      const least: N = max(this.blend, speed.mul(0.006).min(0.12), reactive.mul(0.12), trodden.mul(0.12), swift.mul(0.5));
      const torn: N = excess.sub(1).mul(0.5).clamp(0, 0.8);
      const had: N = tap(this.samples, past).r.mul(COUNTED).mul(lost.oneMinus()).mul(torn.oneMinus()).min(least.reciprocal().sub(1)).toVar();
      sharp.divAssign(cover.x.max(1e-4));
      // With little of a past to lean on, neighbours along an edge or a line stand in for it.
      If(had.lessThan(6).and(this.still.lessThan(0.5)), () => {
        const run: N = vec3(0).toVar();
        for (const i of [0, 1, 3, 4]) {
          const [a, b, c, d] = [i, i + 1, i + 3, i + 4].map((k) => around[k]!.s.x) as [N, N, N, N];
          const g: N = vec2(b.add(d).sub(a).sub(c), c.add(d).sub(a).sub(b)).toVar();
          run.addAssign(vec3(g.x.mul(g.x).sub(g.y.mul(g.y)), g.x.mul(g.y).mul(2), g.dot(g)));
        }
        const clear: N = run.xy.length().toVar();
        const turn: N = run.xy.div(clear.max(1e-9)).toVar();
        const edge: N = smoothstep(0.4, 0.8, clear.div(run.z.add(1e-4))).toVar();
        const sum: N = vec4(0).toVar();
        const total: N = float(0).toVar();
        for (const { s, offset } of around) {
          const r2: N = offset.dot(offset).toVar();
          const across: N = r2.add(vec2(offset.x.mul(offset.x).sub(offset.y.mul(offset.y)), offset.x.mul(offset.y).mul(2)).dot(turn)).mul(0.5).toVar();
          const w: N = exp(mix(r2, across, edge.mul(0.8)).mul(narrow)).toVar();
          sum.addAssign(s.mul(w));
          total.addAssign(w);
        }
        sharp.assign(sum.div(total.max(1e-4)));
      });
      const confident: N = sharp.clamp(lo, hi).toVar();
      const now: N = vec4(mix(confident.xyz, mean, max(had.add(1).reciprocal(), swift).mul(this.still.oneMinus())), confident.w).toVar();
      samples.assign(had.add(cover.x).div(COUNTED));
      const weight: N = mix(cover.x.div(cover.x.add(had).max(1e-4)), max(this.blend, lost), this.still).clamp(0, 1).toVar();
      const rgb: N = expand(fromYCoCg(mix(clipped, now.xyz, weight)).max(0), k).div(gain);
      return vec4(finite(rgb), mix(old.a.clamp(lo.a, hi.a), now.a, weight));
    })();
    return outputStruct(image, vec4(samples, 0, 0, 1));
  }
}
