import { Color, HalfFloatType, LinearMipmapLinearFilter, RepeatWrapping, type Storage3DTexture, StorageTexture, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu';
import { Break, dot, exp, float, Fn, If, instanceIndex, Loop, mix, smoothstep, texture, textureStore, uint, uvec2, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import { type N, u } from '../nodes';
import { block, tile } from './noise';
import { sided } from './radiance';
import { SKY } from './skyState';

const F = Fn as N;
const W = 4096;
const H = 768;
/** Dispatches per picture, and rows that each of them marches at full size. */
const SLICES = 64;
const ROWS = H / SLICES;
/** Frames to cross over to a finished picture. */
const BLEND = 28;
/** Once the light has changed by this share, or the cover by this much, since the picture on show was begun, drawing and crossing over go at twice the pace. */
const STEADY = { light: 0.08, cover: 0.03 } as const;
/** Bottom and top of the deck in metres. */
const BASE = 430;
const TOP = 1050;
/** The deck bends down to meet the horizon instead of running to infinity. */
const BEND = 0.035;
/** Metres between two looks into a cloud. */
const STEP = 16;
/** How far below the level of cloud the billows are where nothing is near. */
const CLEAR = 0.08;
/** Extinction per metre in the thick of a cloud. */
const SIGMA = 0.021;
/** Clouds sail faster than the wind on the ground. */
const PACE = 3;
/** Metres the wind pushes a cloud over per metre of height. */
const LEAN: N = vec2(0.4, 0.25);
/** Heading of the brightest district across the bay, whose light rakes the underside of the deck. */
const TOWN = [0.62, -0.78] as const;

const turned = (p: N): N => vec2(p.x.mul(0.78).sub(p.y.mul(0.63)), p.x.mul(0.63).add(p.y.mul(0.78)));
const remap = (x: N, lo: N): N => x.sub(lo).div(lo.oneMinus().max(0.02)).clamp(0, 1);
const henyey = (c: N, g: number): N => float(1 - g * g).div(c.mul(-2 * g).add(1 + g * g).pow(1.5));

const leaning = (p: N): N => vec3(p.x.sub(p.y.mul(LEAN.x)), p.y, p.z.sub(p.y.mul(LEAN.y)));

const solid = (billows: N, cover: N): N => billows.x.div(billows.y.max(0.02)).clamp(0, 1).mul(cover.mul(0.6).add(0.4));

/** How much cloud stands over a point of the ground, 0..1. */
const coverage = (noise: StorageTexture, xz: N): N => {
  const w: N = tile(noise, xz.div(7300), 0).r.mul(0.55).add(tile(noise, turned(xz).div(2900).add(0.37), 0).g.mul(0.45));
  return w.sub(mix(float(0.62), float(0.23), SKY.cover)).div(0.17).clamp(0, 1);
};

/** Direction ↔ panorama. Rows bunch up at the horizon, where clouds are small. */
const panoramaUv = (dir: N): N => vec2(dir.z.atan(dir.x).div(Math.PI * 2).add(0.5), dir.y.clamp(0, 1).sqrt());

/** Direction in which a cloud stood before the deck moved by `gone` metres. */
const before = (dir: N, gone: N): N => {
  const q: N = dir.xz.div(dir.y.max(0).add(BEND)).sub(gone.div(BASE + 120)).toVar();
  const r2: N = q.dot(q).toVar();
  const y: N = r2.mul(1 - BEND * BEND).add(1).sqrt().sub(r2.mul(BEND)).div(r2.add(1)).max(0).toVar();
  return vec3(q.x.mul(y.add(BEND)), y, q.y.mul(y.add(BEND)));
};

/**
 * A deck of cloud marched into panoramas of the upper sky. One is on show while the other is drawn slice by slice;
 * both sail with the wind in between.
 * rgb: light scattered towards the viewer. a: how much sky it hides.
 */
export class Clouds {
  private readonly maps = [0, 1].map(() => {
    const map = new StorageTexture(W, H);
    map.type = HalfFloatType;
    map.wrapS = RepeatWrapping;
    map.generateMipmaps = true;
    map.mipmapsAutoUpdate = false;
    map.minFilter = LinearMipmapLinearFilter;
    map.anisotropy = 4;
    return map;
  });
  /** Drift of the deck when each picture was begun. */
  private readonly born: N[] = [u(new Vector2()), u(new Vector2())];
  /** Rough brightness of a cloud. The pictures hold multiples of it, so they follow the light before they are drawn anew. */
  private readonly light: N = u(new Color());
  /** 0 shows the first picture, 1 the second. */
  private readonly shown: N = u(0);
  private readonly slice: N = u(0, 'uint');
  private readonly steps: readonly N[];
  /** How often the pictures are halved, and their width, height and rows per dispatch. */
  private readonly skip: N = u(0);
  private readonly size: N = u(new Vector3(W, H, ROWS));
  private readonly drawn: N = u(new Vector2());
  /** Light and cover when each picture was begun. */
  private readonly under = [0, 1].map(() => ({ light: new Color(), cover: 0 }));
  /** The picture being drawn. */
  private back = 0;
  private next = 0;
  private started = false;
  /** The light has jumped and the picture on show is out of date. */
  private late = false;
  /** It has jumped again since the picture being drawn was begun. */
  private again = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly noise: StorageTexture,
    private readonly volume: Storage3DTexture,
  ) {
    this.steps = this.maps.map((map) =>
      F(() => {
        const [w, rows]: N[] = [uint(this.size.x).toVar(), uint(this.size.z)];
        const id: N = uvec2(instanceIndex.mod(w), instanceIndex.div(w).add(this.slice.mul(rows))).toVar();
        const az: N = float(id.x).add(0.5).div(this.size.x).sub(0.5).mul(Math.PI * 2);
        const v: N = float(id.y).add(0.5).div(this.size.y);
        const y: N = v.mul(v).max(0.0004).toVar();
        const flat: N = y.mul(y).oneMinus().max(0).sqrt();
        textureStore(map, id, this.march(vec3(az.cos().mul(flat), y, az.sin().mul(flat)).toVar(), id)).toWriteOnly();
      })().compute(W * ROWS).setName('Clouds'),
    );
  }

  /** The second picture is begun when the first has been seen for a while. */
  compile(): Promise<void> {
    return this.renderer.compileComputeAsync(this.steps as N);
  }

  /** Pictures of half the size, `skip` times over. */
  fit(skip: number): void {
    if (skip === this.skip.value) return;
    this.skip.value = skip;
    this.size.value.set(W, H, ROWS).multiplyScalar(0.5 ** skip);
    const { x, y, z } = this.size.value;
    for (const map of this.maps) map.setSize(x, y, 1);
    for (const step of this.steps) step.count = x * z;
    this.started = false;
    this.next = 0;
  }

  /** Density 0..1 at `p` metres, y above the base, under a given coverage. */
  private density(p: N, cover: N, fine: boolean): N {
    const body: N = solid(this.billows(p, cover), cover).toVar();
    return fine ? this.carved(p, body) : body;
  }

  /** By how much the billows stand above the level at which cloud begins, x, and could at most, y. */
  private billows(p: N, cover: N): N {
    const h: N = p.y.div(TOP - BASE).toVar();
    const lean: N = leaning(p).mul(vec3(1, 2.2, 1)).toVar();
    const crown: N = cover.mul(0.62).add(0.36);
    const room: N = smoothstep(0, 0.16, h).mul(smoothstep(crown, crown.mul(0.5), h)).mul(cover).mul(0.88).toVar();
    const shape: N = block(this.volume, lean.div(1630)).r.mul(0.6).add(block(this.volume, lean.mul(vec3(1, 0.6, 1)).div(470).add(0.4)).r.mul(0.4));
    return vec2(shape.add(room).sub(1), room);
  }

  /** A body frayed at its edges. */
  private carved(p: N, body: N): N {
    const h: N = p.y.div(TOP - BASE);
    const lean: N = leaning(p).toVar();
    const wisps: N = block(this.volume, lean.div(370).add(0.31)).g.mul(0.6).add(block(this.volume, lean.div(140)).g.mul(0.4));
    return remap(body, wisps.mul(mix(float(0.42), float(0.24), h)).mul(body.mul(1.6).oneMinus().clamp(0.18, 1)));
  }

  private march(dir: N, id: N): N {
    const { noise } = this;
    const bend: N = dir.y.add(BEND);
    const near: N = float(BASE).div(bend).toVar();
    const span: N = float(TOP - BASE).div(bend).min(5600).toVar();
    // Long strides through clear air, short ones inside a cloud, growing again once most of the light is gone.
    // All are multiples of one step from the eye, so that rows above each other meet the same folds.
    const short: N = span.greaterThan(2000).select(float(STEP * 2), float(STEP)).toVar();
    const long: N = span.div(50).div(short).ceil().mul(short).toVar();
    const light: N = vec3(0).toVar();
    const through: N = float(1).toVar();
    const sun: N = SKY.sunPos;
    // The sun shines along the deck when low; from below the horizon it still skims the base.
    const toSun: N = vec3(sun.x, sun.y.max(-0.02).add(0.03), sun.z).normalize().toVar();
    // Light that bounced a few times inside the cloud: weaker, but it reaches deeper and forgets its direction.
    const bounces = [[1, 1, 1], [0.42, 0.36, 0.55], [0.17, 0.11, 0.25]] as const;
    const depths: N = vec3(...bounces.map(([, depth]) => -depth));
    const each = (phase: (blur: number) => N): N => vec3(...(bounces.map(([weight, , blur]) => phase(blur).mul(weight)) as [N, N, N])).toVar();
    const facing: N = dir.dot(sun).toVar();
    const facingMoon: N = dir.dot(SKY.moonPos).toVar();
    const sunward: N = each((blur) => henyey(facing, 0.82 * blur).mul(0.42).add(henyey(facing, -0.25 * blur).mul(0.58)));
    const moonward: N = each((blur) => henyey(facingMoon, 0.86 * blur));
    // Four neighbours start at four depths, so steps never line up into bands. `sharp` averages just such four.
    const start: N = float(id.x.add(id.y).mod(2)).mul(0.5).add(float(id.y.mod(2)).mul(0.25)).add(0.125).toVar();
    const day: N = G.night.oneMinus();
    const over: N = SKY.city.mul(1.4).add(0.35);
    const reach: N = near.div(long).floor().mul(long).add(start.mul(short)).sub(near).toVar();
    const coarse: N = float(1).toVar();
    const empty: N = float(0).toVar();
    Loop(180, () => {
      If(reach.greaterThan(span).or(through.lessThan(0.012)), () => {
        Break();
      });
      const h: N = reach.div(span).toVar();
      const flat: N = dir.xz.mul(near.add(reach)).toVar();
      const p: N = vec3(flat.x.sub(this.drawn.x), reach.mul(bend), flat.y.sub(this.drawn.y)).toVar();
      const cover: N = coverage(noise, p.xz.sub(p.y.mul(LEAN))).toVar();
      const billows: N = this.billows(p, cover).toVar();
      const d: N = float(0).toVar();
      If(billows.x.greaterThan(0).and(coarse.lessThan(0.5)), () => {
        d.assign(this.carved(p, solid(billows, cover)));
      });
      // Long strides keep clear of all that might be cloud between them.
      If(billows.x.lessThan(-CLEAR), () => {
        empty.addAssign(1);
        coarse.assign(empty.greaterThan(5).select(float(1), coarse));
        reach.addAssign(coarse.greaterThan(0.5).select(long, short));
      })
        .ElseIf(coarse.greaterThan(0.5), () => {
          coarse.assign(0);
          empty.assign(0);
          reach.subAssign(long.sub(short));
        })
        .ElseIf(d.lessThan(0.003), () => {
          reach.addAssign(short);
        })
        .Else(() => {
          empty.assign(0);
          const tau = (to: N, ends: readonly number[]): N => {
            let sum: N = float(0);
            let last = 0;
            for (const e of ends) {
              sum = sum.add(this.density(p.add(to.mul((e + last) / 2)), cover, e < 100).mul(e - last));
              last = e;
            }
            return sum.mul(SIGMA);
          };
          const sunlit: N = float(0).toVar();
          If(SKY.cloudSun.dot(vec3(1)).greaterThan(0), () => {
            const deep: N = tau(toSun, [60, 190, 460, 950]).add(d.mul(SIGMA * 24));
            sunlit.assign((dot as N)(exp(depths.mul(deep)), sunward));
          });
          const moonlit: N = (dot as N)(exp(depths.mul(d).mul(9)), moonward);
          const town: N = vec3(0).toVar();
          If(G.night.greaterThan(0), () => {
            const rake: N = exp(tau(vec3(TOWN[0], -0.42, TOWN[1]).normalize(), [70, 260]).mul(-0.8));
            const hue: N = smoothstep(0.4, 0.6, tile(noise, p.xz.div(5200).add(0.61), 0).g);
            const patches: N = tile(noise, p.xz.div(3100).add(0.17), 0).r.sub(0.22).max(0).mul(2.1);
            const above: N = exp(flat.length().div(-1500)).mul(over);
            town.assign(mix(vec3(1, 0.5, 0.2), vec3(0.16, 0.5, 0.52), hue.mul(0.8)).mul(patches.add(above)).mul(rake.mul(0.95).add(0.05)).mul(exp(h.mul(-3.4))).mul(G.night.mul(G.night)).mul(0.085));
          });
          // Skylight from above, greyer and weaker towards the base and in the folds.
          const ambient: N = mix(G.skyHorizon.mul(0.6), G.skyZenith, h.mul(0.75).add(0.25)).mul(h.mul(0.95).add(0.22)).mul(exp(d.mul(-1.8)).mul(0.5).add(0.5)).mul(SKY.gloom.mul(-0.5).add(1)).mul(day.mul(0.5).add(0.5));
          const lit: N = SKY.cloudSun.mul(sunlit).mul(SKY.gloom.mul(-0.75).add(1)).add(ambient).add(town).add(vec3(0.6, 0.76, 1).mul(moonlit).mul(SKY.moon).mul(0.006));
          const step: N = through.greaterThan(0.4).select(float(STEP), short).toVar();
          const t: N = exp(d.mul(step).mul(-SIGMA)).toVar();
          light.addAssign(lit.mul(through).mul(t.oneMinus()));
          through.mulAssign(t);
          reach.addAssign(step);
        });
    });
    const fade: N = exp(near.div(mix(float(-15000), float(-4200), SKY.haze))).mul(smoothstep(0, 0.04, dir.y)).toVar();
    return vec4(light.div(this.light).mul(sided(dir)).mul(fade), through.oneMinus().mul(fade)).max(0);
  }

  /** Panorama lookup. `level` blurs, counted from the full size. `aside`: texels to look past the spot. */
  sample(dir: N, level: N | number, aside: N = vec2(0)): N {
    const own: N = (float as N)(level).sub(this.skip).max(0);
    const at = (i: number): N => (texture(this.maps[i]!, panoramaUv(before(dir, SKY.drift.mul(PACE).sub(this.born[i]))).add(aside.div(this.size.xy))) as N).level(own);
    return mix(at(0), at(1), this.shown).mul(vec4(this.light, 1));
  }

  /** The visible sky, with noise at screen resolution carving the edges. */
  sharp(dir: N): N {
    const c: N = vec4(0).toVar();
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]] as const) c.addAssign(this.sample(dir, 0, vec2(x, y)).mul(0.25));
    const sail: N = SKY.drift.mul(PACE / 1400);
    const at: N = dir.sub(vec3(sail.x, 0, sail.y)).toVar();
    const lumps: N = block(this.volume, at.mul(1.7)).g.add(block(this.volume, at.mul(5.3).add(0.4)).g.mul(0.55)).sub(0.72).toVar();
    const a: N = c.a.min(1).toVar();
    const carved: N = a.add(lumps.mul(a.mul(a.oneMinus())).mul(2.6)).clamp(0, 1);
    return vec4(c.rgb.mul(carved.div(a.max(0.02)).min(1.5)).mul(lumps.mul(0.4).add(1).max(0.3)), carved);
  }

  /** Lightning inside the deck: the cell it strikes from lights up, and a second one answers. Thin folds shine, thick ones stay dark. */
  flash(dir: N): N {
    return F(() => {
      const glow: N = float(0).toVar();
      If(G.flash.greaterThan(0.002), () => {
        const at: N = dir.xz.div(dir.y.max(0).add(BEND)).mul(BASE + 120).toVar();
        const s: N = SKY.strike;
        const spot = (x: N, z: N, wide: number): N => {
          const d: N = at.sub(vec2(x, z)).toVar();
          return exp(d.dot(d).div(-2 * wide * wide));
        };
        const cells: N = spot(s.x, s.z, 480).add(spot(s.x, s.z, 1900).mul(0.4)).add(spot(s.z.mul(-1.2), s.x.mul(1.2), 620).mul(G.flash).mul(0.6)).add(0.03);
        const p: N = vec3(at.x.sub(SKY.drift.x.mul(PACE)), 240, at.y.sub(SKY.drift.y.mul(PACE))).toVar();
        const folds: N = block(this.volume, p.div(1630)).r.mul(0.5).add(block(this.volume, p.div(610).add(0.4)).r.mul(0.35)).add(block(this.volume, p.div(170)).g.mul(0.15));
        glow.assign(cells.mul(mix(float(3.2), float(0.15), smoothstep(0.34, 0.72, folds))).mul(G.flash));
      });
      return glow;
    })();
  }

  /** Sunlight reaching the ground through the deck, 0..1. Lone clouds are thin. */
  shadow(worldPos: N): N {
    const l: N = G.sunDir;
    const at: N = worldPos.xz.add(l.xz.div(l.y.max(0.2)).mul(BASE)).sub(SKY.drift.mul(PACE));
    return smoothstep(0.05, 0.75, coverage(this.noise, at)).mul(mix(float(0.45), float(0.9), smoothstep(0.3, 0.7, SKY.cover))).oneMinus();
  }

  /** Draw the next slices, in odd frames as long as the sky is steady: the sea draws its mirror in even ones. `rush` drops a picture in the old light and finishes the next within a few frames, for when the light has jumped. */
  update(rush: boolean): void {
    this.relight();
    if (!this.started) {
      this.started = true;
      this.draw(SLICES);
      this.late = this.again = false;
      this.turnOver();
      this.shown.value = 1 - this.back;
      return;
    }
    if (rush) {
      if (!this.late) this.next = 0;
      this.late = true;
      this.again = this.next > 0;
    }
    const goal = 1 - this.back;
    const gap = goal - this.shown.value;
    const steady = this.steady(goal);
    if (this.late) this.shown.value = goal;
    else if (Math.abs(gap) > 1e-3) {
      const step = (steady ? 1 : 2) / BLEND;
      this.shown.value = Math.abs(gap) <= step ? goal : this.shown.value + Math.sign(gap) * step;
      return;
    } else if (steady && G.frame.value % 2 === 0) return;
    if (!this.draw(this.late ? 8 : 1)) return;
    this.turnOver();
    if (!this.late) return;
    this.shown.value = 1 - this.back;
    this.late = this.again;
    this.again = false;
  }

  private relight(): void {
    const night = G.night.value as number;
    const gloom = SKY.gloom.value as number;
    const sun = 0.4 * (1 - 0.75 * gloom);
    const sky = 0.17 * (1 - 0.5 * gloom) * (1 - 0.5 * night);
    const own = (c: 'r' | 'g' | 'b'): number => SKY.cloudSun.value[c] * sun + (G.skyHorizon.value[c] * 0.6 + G.skyZenith.value[c]) * sky + night * night * 0.008 + 1e-4;
    this.light.value.setRGB(own('r'), own('g'), own('b'));
  }

  /** The picture on show still fits the sky. */
  private steady(shown: number): boolean {
    const { light, cover } = this.under[shown]!;
    const now = this.light.value as Color;
    return Math.abs(SKY.cover.value - cover) < STEADY.cover && (['r', 'g', 'b'] as const).every((c) => Math.abs(now[c] - light[c]) < light[c] * STEADY.light);
  }

  /** Returns true when the picture is complete. */
  private draw(slices: number): boolean {
    const map = this.maps[this.back]!;
    for (let k = 0; k < slices && this.next < SLICES; k++) {
      if (this.next === 0) {
        this.drawn.value.copy(SKY.drift.value).multiplyScalar(PACE);
        this.under[this.back]!.light.copy(this.light.value);
        this.under[this.back]!.cover = SKY.cover.value;
      }
      this.born[this.back].value.copy(this.drawn.value);
      this.slice.value = this.next++;
      map.mipmapsAutoUpdate = this.next === SLICES;
      this.renderer.compute(this.steps[this.back]!);
    }
    return this.next === SLICES;
  }

  private turnOver(): void {
    this.next = 0;
    this.back = 1 - this.back;
  }
}
