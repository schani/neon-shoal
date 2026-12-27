import { FloatType, HalfFloatType, Vector2 } from 'three/webgpu';
import { ambient } from '../gi/ambient';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { ON_HEAD, SMOOTH, type Sort } from '../lights/deferred.wgsl';
import { KIND } from '../lights/lamps.wgsl';
import { type N, u } from '../nodes';
import { Computed } from './computed';
import type { Exposure } from './exposure';
import { driftAt } from './motion';
import { noiseAt } from './noise';
import { input } from './screenPass';
import { clipToUv, linearDepth, octDecode, V, worldAt } from './view';
import { Break, float, floor, Fn, If, int, ivec2, ivec4, Loop, luminance, mix, uniform, vec2, vec3, vec4 } from './tsl';

/** Steps of an octahedral coordinate, two of which fit a float. */
const FINE = 1024;

/** What the opaque pass left behind. For `paint` and `matter` see `defer`. */
export interface Surfaces {
  depth: N;
  surface: N;
  paint: N;
  matter: N;
  motion: N;
}

const MARCH = 6;
/** Contrast of what is shut in by day in a street, where 0.75 is the usual. */
const SHUT = 1.2;
/** What black flags leave of the light from all around on people at night, so that they have a shadow side. */
const FLAGGED = 0.4;
/** On foot at night whoever brushes past the lens gets this share of the light, less than those a few metres on. */
const PASSING = 0.4;
const PAST = [1.8, 3.4] as const;
/** Metres around the head of the one the scene is about where the gaffer's extra light falls. */
const HALO = [1.1, 0.5] as const;

export const SORTS = ['dull', 'glossy', 'living'] as const satisfies readonly Sort[];

/**
 * Everything but the sun on opaque surfaces. Lamps are looked up at one pixel in eight and reflections at one in four, others in each frame, and every pixel
 * takes from its neighbours on the same surface what falls on it. Texture, relief, highlights and bounced light are its own.
 */
export class LampPass {
  /** Fill, flow and picks, see `gatherLamps`, for every other texel, and what the last frame gathered for the rest. */
  private readonly gathered: Computed;
  private readonly kept: Computed;
  private readonly now: N[];
  private readonly before: N[];
  /** Which texels are gathered in this frame, see `Computed`. */
  private readonly field: N = uniform(0, 'int');
  /** Those of the last frame. */
  private readonly turn: N = u(new Vector2(), 'ivec2');
  private readonly jitter: N = u(new Vector2());
  private readonly next = { turn: new Vector2(), jitter: new Vector2() };

  constructor(
    private readonly s: Surfaces,
    /** Of this frame, at half the resolution. */
    private readonly occlusion: N,
    /** See `ReflectionPass`. */
    private readonly mirrors: N,
    private readonly gi: RadianceVolume,
    private readonly exposure: Exposure,
  ) {
    const like = { nearest: true, types: [HalfFloatType, HalfFloatType, FloatType] };
    this.gathered = new Computed('Lamps', (_, texel) => this.gather(texel), { ...like, field: this.field });
    this.kept = new Computed('Lamps kept', (_, texel) => this.keep(texel), { ...like, field: this.field.add(1) });
    [this.now, this.before] = [this.gathered, this.kept].map((c) => c.textures.map(input)) as [N[], N[]];
  }

  resize(width: number, height: number): void {
    for (const s of this.all) s.resize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  get all(): Computed[] {
    return [this.gathered, this.kept];
  }

  /** Steps of the next frame. `whole`: the last one is of no use. Then `rest` is due after them. */
  steps(whole: boolean): Computed[] {
    this.field.value = 1 - this.field.value;
    const { turn, jitter } = this.next;
    this.turn.value.copy(whole ? V.turn.value : turn);
    this.jitter.value.copy(jitter);
    turn.copy(V.turn.value);
    jitter.copy(V.jitter.value);
    const [now, before] = this.field.value ? [this.kept, this.gathered] : [this.gathered, this.kept];
    this.now.forEach((t, i) => (t.value = now.textures[i]));
    this.before.forEach((t, i) => (t.value = before.textures[i]));
    for (const s of this.all) s.fill(now.textures);
    return whole ? [this.gathered] : this.all;
  }

  /** Gathers the other texels too. */
  rest(): Computed {
    this.field.value = 1 - this.field.value;
    return this.gathered;
  }

  /** Shader: which of `SORTS` lies at `pixel`, as an index, or -1 for what no lamp shines on. */
  sort(pixel: N): N {
    const { depth, surface, paint, matter } = this.s;
    return Fn(() => {
      const p: N = paint.load(pixel).toVar();
      const m: N = matter.load(pixel).toVar();
      const wall: N = m.b.greaterThanEqual(0.002).and(surface.load(pixel).b.greaterThanEqual(SMOOTH)).select(SORTS.indexOf('dull'), SORTS.indexOf('glossy'));
      const sort: N = m.b.mul(4).greaterThanEqual(KIND.cloth).select(SORTS.indexOf('living'), wall);
      return p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(depth.load(pixel).r.lessThan(1)).select(sort, -1);
    })();
  }

  /** Shader: light from the surface at `pixel` towards the eye. */
  shine(sort: Sort, pixel: N, d: N, position: N): N {
    const { surface, paint, matter } = this.s;
    const [fill, flow, picks] = this.now;
    return Fn(() => {
      const p: N = paint.load(pixel).toVar();
      const m: N = matter.load(pixel).toVar();
      const g: N = surface.load(pixel).toVar();
      const view: N = V.position.sub(position).normalize().toVar();
      const normal: N = octDecode(g).toVar();
      const staged: N = G.subject.w.mul(position.distance(G.subject.xyz).smoothstep(...HALO)).toVar();
      const found: N = this.gi.lamps.shine(sort, { pixel, shift: ivec4(V.turn, this.turn), field: this.field, depth: linearDepth(d), grain: V.proj.element(int(1)).y.mul(V.size.y).reciprocal().mul(2), gain: this.exposure.metered, position, normal, view, rough: g.b, paint: p.rgb, tilt: p.a, matter: m, noise: noiseAt(pixel).w, staged, surface }, { fill, flow, picks, mirrors: this.mirrors }).toVar();
      const [lamps, seen] = [0, 1].map((i) => found.element(int(i)).toVar()) as [N, N];
      const metal: N = m.r.mul(2).sub(1).max(0).toVar();
      const albedo: N = p.rgb.mul(p.rgb).toVar();
      const f0: N = mix(vec3(metal.greaterThan(0).select(float(0.04), m.r.mul(0.32))), albedo, metal);
      const kind: N = m.b.mul(4).toVar();
      const share: N = kind.fract().sub(0.05).div(0.91).clamp();
      const base = { position, normal, view, albedo, metal, f0, rough: g.b, ao: m.g, near: lamps.a.mul(lamps.a) };
      const mirror = (bounced: N): N => seen.a.lessThan(0).select(bounced, seen.rgb);
      if (sort !== 'living') {
        const dull = sort === 'dull';
        return lamps.rgb.add(ambient(this.gi, { ...base, coat: dull ? undefined : m.b.lessThan(0.002).select(float(1), float(0)), thin: share }, dull ? undefined : mirror));
      }
      const fuzz: N = kind.greaterThanEqual(KIND.hair).select(share.mul(0.12), kind.lessThan(KIND.skin).select(share.sub(0.1).max(0).mul(0.4), float(0)));
      const around: N = mix(float(1), float(FLAGGED), G.night);
      const passing: N = mix(float(1), mix(float(PASSING), float(1), linearDepth(d).smoothstep(...PAST).max(staged)), G.street.mul(G.night));
      const bounced: N = around.mul(ambient(this.gi, { ...base, fuzz }, mirror)).toVar();
      const pale: N = albedo.mul(luminance(bounced).div(luminance(albedo).max(1e-4)));
      bounced.assign(mix(bounced, pale, kind.greaterThanEqual(KIND.skin).select(G.night.mul(1 - ON_HEAD), float(0))));
      return passing.mul(lamps.rgb.add(bounced));
    })();
  }

  private gather(texel: N): N[] {
    const { depth, surface, paint, matter, motion } = this.s;
    const fill: N = vec4(0).toVar();
    const flow: N = vec4(0).toVar();
    const picks: N = vec4(-1).toVar();
    const pixel: N = texel.mul(2).add(V.turn).min(ivec2(V.size).sub(1)).toVar();
    const d: N = depth.load(pixel).r.toVar();
    const p: N = paint.load(pixel).toVar();
    const m: N = matter.load(pixel).toVar();
    If(p.r.add(p.g).add(p.b).add(m.r).greaterThan(0).and(d.lessThan(1)), () => {
      const position: N = worldAt(vec2(pixel).add(0.5).div(V.size), d).toVar();
      const g: N = surface.load(pixel).toVar();
      const normal: N = octDecode(g).toVar();
      const noise: N = noiseAt(texel).toVar();
      const eye: N = V.position.sub(position).toVar();
      const away: N = eye.length().toVar();
      const pigment: N = luminance(p.rgb.mul(p.rgb)).toVar();
      const gloss: N = m.r.greaterThan(0.5).select(pigment, m.r.mul(0.32)).mul(Math.PI).div(pigment.mul(m.r.mul(2).sub(1).max(0).oneMinus()).max(0.002)).max(0.01).toVar();
      const r: N = this.gi.lamps.gather({ position, drift: driftAt(position, motion.load(pixel)), away, normal, view: eye.div(away), rough: g.b, matter: m.b, gloss, noise: noise.xy }, p.rgb).toVar();
      const z: N = linearDepth(d).toVar();
      const left: N = this.contact(position, normal, z, r.element(int(3)).xyz, r.element(int(0)).w, noise.z).toVar();
      const near: N = this.occlusion.load(texel).r.max(0.02).pow(mix(float(0.75), float(SHUT), G.street.mul(G.night.oneMinus())));
      fill.assign(vec4(r.element(int(0)).xyz.mul(left).min(6e4), z));
      flow.assign(vec4(r.element(int(1)).xyz.mul(left), near));
      picks.assign(vec4(r.element(int(2)).xyz, floor(g.xy.mul(FINE - 1).add(0.5)).dot(vec2(1, FINE))));
    });
    return [fill, flow, picks];
  }

  /** What the last frame gathered closest to where the surface at `texel` was then. */
  private keep(texel: N): N[] {
    const { depth, surface, paint, matter, motion } = this.s;
    const [fill, flow, picks] = [vec4(0).toVar(), vec4(0).toVar(), vec4(-1).toVar()] as [N, N, N];
    const pixel: N = texel.mul(2).add(this.turn).min(ivec2(V.size).sub(1)).toVar();
    const d: N = depth.load(pixel).r.toVar();
    const p: N = paint.load(pixel);
    If(p.r.add(p.g).add(p.b).add(matter.load(pixel).r).greaterThan(0).and(d.lessThan(1)), () => {
      const here: N = vec2(pixel).add(0.5).toVar();
      const z: N = linearDepth(d).toVar();
      const clip: N = V.prevViewProj.mul(vec4(worldAt(here.div(V.size), d), 1)).toVar();
      const mover: N = motion.load(pixel).toVar();
      const moves: N = mover.w.greaterThan(0.5).toVar();
      const then: N = moves.select(z.add(mover.z), clip.w).toVar();
      const was: N = moves.select(here.sub(V.jitter).div(V.size).sub(mover.xy), clipToUv(clip));
      const at: N = was.mul(V.size).add(this.jitter).sub(0.5).sub(vec2(this.turn)).div(2).toVar();
      const corner: N = ivec2(floor(at)).toVar();
      const odd: N = corner.x.add(corner.y).add(this.field).bitAnd(1).toVar();
      const normal: N = octDecode(surface.load(pixel)).toVar();
      const best: N = float(0).toVar();
      const from: N = ivec2(0).toVar();
      const far: N = float(0).toVar();
      for (const k of [0, 1]) {
        const one: N = corner.add(odd.equal(1).select(ivec2(k, k), ivec2(1 - k, k))).toVar();
        const depthThen: N = this.before[0]!.load(one).a.toVar();
        const code: N = this.before[2]!.load(one).w.toVar();
        const row: N = floor(code.div(FINE)).toVar();
        const turn: N = octDecode(vec2(code.sub(row.mul(FINE)), row).div(FINE - 1)).dot(normal).max(0).toVar();
        const gap: N = depthThen.sub(then).div(then.mul(0.01).add(0.01)).toVar();
        const near: N = at.sub(vec2(one)).abs().oneMinus().max(0).toVar();
        const inside: N = one.greaterThanEqual(0).all().and(one.lessThan(ivec2(V.size).add(1).div(2)).all()).and(depthThen.greaterThan(0.01));
        const weight: N = inside.select(near.x.mul(near.y).add(0.003).mul(turn.pow(4).add(0.02)).div(gap.mul(gap).add(0.02)), float(0)).toVar();
        If(weight.greaterThan(best), () => {
          best.assign(weight);
          from.assign(one);
          far.assign(depthThen);
        });
      }
      If(best.greaterThan(0), () => {
        fill.assign(vec4(this.before[0]!.load(from).rgb, far.add(z).sub(then).max(0)));
        flow.assign(this.before[1]!.load(from));
        picks.assign(this.before[2]!.load(from));
      });
    });
    return [fill, flow, picks];
  }

  /**
   * Short march towards the strongest lamp without a shadow map, so small things still touch the ground. `key`: its direction, `share`: how much
   * of the light is its. Returns what is left of all light.
   */
  private contact(position: N, normal: N, z: N, key: N, share: N, noise: N): N {
    const left: N = float(1).toVar();
    If(share.greaterThan(0.12), () => {
      const span: N = z.mul(0.02).clamp(0.16, 0.5).toVar();
      const start: N = position.add(normal.mul(z.mul(0.0015).add(0.012))).toVar();
      Loop(MARCH, ({ i }: N) => {
        const t: N = float(i).add(noise).add(0.15).div(MARCH).toVar();
        const clip: N = V.viewProj.mul(vec4(start.add(key.mul(span).mul(t)), 1)).toVar();
        const at: N = clipToUv(clip).toVar();
        const behind: N = clip.w.sub(linearDepth(this.s.depth.load(ivec2(at.mul(V.size)).clamp(ivec2(0), ivec2(V.size).sub(1))).r)).toVar();
        If(behind.greaterThan(clip.w.mul(0.0025).add(0.01)).and(behind.lessThan(span.mul(0.6))).and(at.greaterThan(0).all()).and(at.lessThan(1).all()), () => {
          left.assign(share.mul(t.mul(t).oneMinus()).oneMinus());
          Break();
        });
      });
    });
    return left;
  }
}
