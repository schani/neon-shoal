import { HalfFloatType, LinearMipmapLinearFilter, RepeatWrapping, StorageTexture, Vector4, type WebGPURenderer } from 'three/webgpu';
import { float, Fn, instanceIndex, Loop, smoothstep, texture, textureStore, uint, uniform, uniformArray, uvec2, vec2, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { SKY } from '../sky/skyState';

const F = Fn as N;
const SIZE = 256;
const WAVES = 34;
const HEADING = 0.35;

interface Cascade {
  /** Metres covered by one tile. */
  span: number;
  /** Rotation of the tile against the world, so repeats never line up. */
  turn: number;
  /** Slowest and fastest ripple count across the tile. */
  from: number;
  to: number;
  /** How far waves stray from the wind, 0..1. */
  spread: number;
  /** RMS slope when calm and in a storm. */
  calm: number;
  storm: number;
}

const CASCADES: readonly Cascade[] = [
  { span: 197, turn: 0.21, from: 2.4, to: 15, spread: 0.4, calm: 0.016, storm: 0.1 },
  { span: 53, turn: -0.5, from: 3.5, to: 19, spread: 0.62, calm: 0.03, storm: 0.1 },
  { span: 12.7, turn: 1.07, from: 4, to: 22, spread: 1, calm: 0.034, storm: 0.07 },
];

interface Wave {
  kx: number;
  kz: number;
  amp: number;
  omega: number;
  phase: number;
}

/** A small repeatable stream, so the sea looks the same every session. */
const stream = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

function spectrum(c: Cascade, seed: number): Wave[] {
  const rnd = stream(seed);
  const waves: Wave[] = [];
  while (waves.length < WAVES) {
    const n = c.from * (c.to / c.from) ** (waves.length / (WAVES - 1));
    const a = HEADING + c.turn + (rnd() + rnd() - 1) * Math.PI * c.spread;
    const ix = Math.round(Math.cos(a) * n);
    const iz = Math.round(Math.sin(a) * n);
    if (!ix && !iz) continue;
    const kx = (ix * Math.PI * 2) / c.span;
    const kz = (iz * Math.PI * 2) / c.span;
    const k = Math.hypot(kx, kz);
    waves.push({ kx, kz, amp: (0.6 + rnd() * 0.8) * k ** -1.55, omega: Math.sqrt(9.81 * k), phase: rnd() * Math.PI * 2 });
  }
  const rms = Math.sqrt(waves.reduce((s, w) => s + (w.amp * Math.hypot(w.kx, w.kz)) ** 2 / 2, 0));
  for (const w of waves) w.amp /= rms;
  return waves;
}

/**
 * Sea surface as three tiling patches of summed waves with deep-water dispersion, refreshed on the GPU every frame.
 * Each texel holds height, the two slopes, and how sharply the crest folds.
 */
export class Waves {
  private readonly layers = CASCADES.map((c, i) => {
    const map = new StorageTexture(SIZE, SIZE);
    map.type = HalfFloatType;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.generateMipmaps = true;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 8;
    const waves = spectrum(c, 7919 * (i + 3));
    const params = waves.map((w) => new Vector4(w.kx, w.kz, w.amp, 0));
    const rms: N = (uniform as N)(c.calm);
    return { ...c, map, waves, params, rms, step: this.synthesis(map, params, c.span) };
  });
  private time = 0;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly noise: StorageTexture,
  ) {}

  private synthesis(map: StorageTexture, params: Vector4[], span: number): N {
    const list: N = (uniformArray as N)(params, 'vec4');
    return F(() => {
      const id: N = uvec2(instanceIndex.mod(uint(SIZE)), instanceIndex.div(uint(SIZE)));
      const p: N = vec2(id).add(0.5).mul(span / SIZE).toVar();
      const sum: N = vec4(0).toVar();
      Loop(WAVES, ({ i }: { i: N }) => {
        const w: N = list.element(i).toVar();
        const a: N = p.dot(w.xy).add(w.w).toVar();
        const s: N = a.sin().toVar();
        const c: N = a.cos().toVar();
        // A second harmonic narrows the crests and flattens the troughs.
        const slope: N = c.sub(s.mul(c).mul(0.7)).mul(w.z);
        sum.addAssign(vec4(s.add(c.mul(c).sub(0.5).mul(0.35)).mul(w.z), w.x.mul(slope), w.y.mul(slope), s.mul(w.z).mul(w.xy.length())));
      });
      textureStore(map, id, sum).toWriteOnly();
    })().compute(SIZE * SIZE);
  }

  /**
   * Surface at a world position for the fragment stage.
   * xy: slope. z: crest fold, rising above 1 where waves would break. w: slope variance too fine for this pixel.
   */
  surface(xz: N, footprint: N): N {
    return F(() => {
      const slow: N = tile(this.noise, xz.sub(SKY.drift.mul(0.6)).div(430)).toVar();
      const quick: N = tile(this.noise, xz.sub(SKY.drift.mul(0.35)).div(171).add(0.4)).toVar();
      // Patches where the breeze touches the water, and a slow bend in every wave train so tiles never show.
      const gust: N = smoothstep(0.32, 0.7, slow.r.mul(0.6).add(quick.g.mul(0.4))).mul(1.15).add(0.4).toVar();
      const bent: N = xz.add(vec2(quick.r, slow.g).sub(0.5).mul(26)).toVar();
      const slope: N = vec2(0).toVar();
      const fold: N = float(0).toVar();
      const lost: N = float(0.00025).toVar();
      this.layers.forEach((l, i) => {
        const c = Math.cos(l.turn);
        const s = Math.sin(l.turn);
        const q: N = i === 0 ? xz : bent;
        const p: N = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c)));
        const t: N = texture(l.map, p.div(l.span)).toVar();
        const amp: N = i === 0 ? l.rms : l.rms.mul(gust);
        slope.addAssign(vec2(t.y.mul(c).add(t.z.mul(s)), t.z.mul(c).sub(t.y.mul(s))).mul(amp));
        fold.addAssign(t.w.mul(amp));
        lost.addAssign(smoothstep((l.span / l.to) * 0.12, (l.span / l.from) * 0.5, footprint).mul(amp.mul(amp)));
      });
      return vec4(slope, fold.mul(3.2), lost);
    })();
  }

  /** Vertical displacement in metres for the vertex stage. Only the longer waves. */
  height(xz: N): N {
    let h: N = float(0);
    for (const l of this.layers.slice(0, 2)) {
      const c = Math.cos(l.turn);
      const s = Math.sin(l.turn);
      const p: N = vec2(xz.x.mul(c).sub(xz.y.mul(s)), xz.x.mul(s).add(xz.y.mul(c)));
      h = h.add((texture(l.map, p.div(l.span)) as N).level(0).x.mul(l.rms));
    }
    return h;
  }

  /** The same height on the CPU, for floating things. */
  heightAt(x: number, z: number): number {
    let h = 0;
    for (const l of this.layers.slice(0, 2)) {
      const c = Math.cos(l.turn);
      const s = Math.sin(l.turn);
      const px = x * c - z * s;
      const pz = x * s + z * c;
      let sum = 0;
      for (const p of l.params) {
        const a = px * p.x + pz * p.y + p.w;
        const co = Math.cos(a);
        sum += (Math.sin(a) + (co * co - 0.5) * 0.35) * p.z;
      }
      h += sum * l.rms.value;
    }
    return h;
  }

  update(dt: number): void {
    this.time += dt;
    const swell = SKY.swell.value;
    for (const l of this.layers) {
      l.rms.value = l.calm + (l.storm - l.calm) * swell + l.calm * 0.12 * (G.wind.value.length() - 2);
      l.rms.value = Math.max(l.calm * 0.6, l.rms.value);
      l.waves.forEach((w, i) => (l.params[i]!.w = (w.phase - w.omega * this.time) % (Math.PI * 2)));
      this.renderer.compute(l.step);
    }
  }
}
