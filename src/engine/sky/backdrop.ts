import { BackSide, Mesh, NodeMaterial, SphereGeometry, type StorageTexture } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, mix, positionLocal, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from './clouds';
import { hash21, hash33, tile } from './noise';
import { brightSide, cityGlow, distantHaze, dusk, misty, sculpted, shallow, skyRadiance } from './radiance';
import { SKY } from './skyState';

const F = Fn as N;
/** Distance of the adverts in metres. */
const FAR = 3000;

/** One shell of stars on a grid of cells. Magnitudes follow a steep law: many faint, few bright. */
const shell = (q: N, pixel: N, cells: number, salt: number, share: N): N => {
  const p: N = q.mul(cells).toVar();
  const cell: N = p.floor().toVar();
  const r: N = hash33(cell.add(200 + salt)).toVar();
  const s: N = hash33(cell.yzx.add(411 + salt)).toVar();
  const away: N = p.sub(cell.add(r.mul(0.6).add(0.2))).toVar();
  const off: N = away.sub(q.mul(away.dot(q))).length().div(pixel.mul(cells)).toVar();
  const size: N = s.y.pow(24).toVar();
  const twinkle: N = G.time.mul(r.y.mul(3).add(1.2)).add(r.z.mul(40)).sin().mul(0.28).add(0.72);
  const dot: N = smoothstep(size.mul(0.4).add(0.85), 0.1, off);
  const light: N = size.mul(0.9).add(s.y.pow(6).mul(0.16)).add(0.012);
  return mix(vec3(0.62, 0.78, 1), vec3(1, 0.8, 0.62), r.z.mul(r.z)).mul(s.x.lessThan(share).select(dot.mul(light), float(0))).mul(twinkle);
};

/** Stars turning with the hour, and the pale band of the galaxy with its dark lane. */
const stars = (noise: StorageTexture, dir: N, pixel: N): N => {
  const turn: N = G.hour.mul(Math.PI / 12);
  const c: N = turn.cos();
  const s: N = turn.sin();
  const q: N = vec3(dir.x.mul(c).sub(dir.y.mul(s)), dir.x.mul(s).add(dir.y.mul(c)), dir.z).toVar();
  const across: N = q.dot(vec3(0.42, 0.55, 0.72).normalize()).toVar();
  const at: N = vec2(q.x.sub(q.z), q.y.add(q.z)).toVar();
  const dust: N = tile(noise, at.mul(0.34), 0).r.toVar();
  const band: N = exp(across.add(dust.sub(0.5).mul(0.3)).div(0.17).pow(2).negate()).toVar();
  const lane: N = smoothstep(0.05, 0.0, across.add(tile(noise, at.mul(0.6).add(0.3), 0).g.sub(0.5).mul(0.35)).abs()).mul(0.65).oneMinus();
  const milk: N = mix(vec3(0.34, 0.42, 0.62), vec3(0.62, 0.48, 0.5), dust).mul(band).mul(lane).mul(smoothstep(0.25, 0.8, dust)).mul(0.055);
  return shell(q, pixel, 34, 0, float(0.5)).add(shell(q, pixel, 83, 90, band.mul(0.5).add(0.2)).mul(0.45)).add(milk);
};

const moonDisc = (noise: StorageTexture, dir: N): N => {
  const m: N = SKY.moonPos;
  const side: N = m.cross(vec3(0, 1, 0)).normalize();
  const up: N = side.cross(m);
  const R = 0.021;
  const p: N = vec2(dir.dot(side), dir.dot(up)).div(R).toVar();
  const r: N = p.length().toVar();
  const front: N = smoothstep(0, 0.2, dir.dot(m));
  const z: N = r.mul(r).oneMinus().max(0).sqrt();
  const seas: N = smoothstep(0.42, 0.62, tile(noise, p.mul(0.11).add(0.23), 0).r).mul(0.5);
  const craters: N = tile(noise, p.mul(0.3).add(0.7), 0).b.sub(0.5).mul(0.35);
  const lit: N = smoothstep(-0.12, 0.5, p.x.mul(0.62).add(p.y.mul(0.28)).add(z.mul(0.72)));
  const face: N = vec3(0.86, 0.95, 1).mul(seas.oneMinus().add(craters)).mul(lit.mul(0.97).add(0.03)).mul(smoothstep(1, 0.96, r)).mul(1.7);
  const halo: N = exp(r.sub(1).max(0).mul(-1.1)).mul(0.13).add(exp(r.mul(-0.22)).mul(0.07)).add(smoothstep(0.7, 0, r.sub(7.4).abs()).mul(0.012));
  return face.add(vec3(0.5, 0.76, 1).mul(halo).mul(smoothstep(0.9, 1.05, r))).mul(front).mul(SKY.moon);
};

interface Row {
  /** Metres to the row, towers around the circle, and their height in metres. */
  far: number;
  towers: number;
  low: number;
  high: number;
  /** Chance of a colossus: a stepped slab many times wider and taller than its neighbours. */
  giants: number;
}

/** The megacity across the bay, front to back. */
const ROWS: readonly Row[] = [
  { far: 2500, towers: 420, low: 26, high: 170, giants: 0 },
  { far: 3300, towers: 300, low: 50, high: 400, giants: 0 },
  { far: 4700, towers: 250, low: 80, high: 620, giants: 0.1 },
  { far: 7200, towers: 190, low: 200, high: 960, giants: 0.2 },
];

/** Share of a far thing's contrast and light that `metres` of air let through. Smog leaves nothing beyond two kilometres. */
const through = (metres: N | number): N => exp(SKY.haze.mul(0.16).add(G.rain.mul(0.06)).add(G.night.oneMinus().mul(0.03).add(0.13)).add(misty().mul(0.25)).add(dusk().mul(0.14)).add(SKY.dust.mul(2.5)).mul((float as N)(metres)).div(-1000));

const flag = (c: N): N => c.select(float(1), float(0));

/** Which way a tower's wall faces at `x` metres from its middle, and where the corner between its two walls stands. */
const walls = (dir: N, x: N, half: N, street: N): { wall: N; edge: N } => {
  const turn: N = street.mul(0.8).add(0.38);
  const [c, s]: N[] = [turn.cos().toVar(), turn.sin().toVar()];
  const f: N = dir.xz.normalize().toVar();
  const t: N = vec2(f.y.negate(), f.x);
  const edge: N = half.mul(c!.sub(s!).div(c!.add(s!))).toVar();
  return { edge, wall: x.lessThan(edge).select(f.mul(c!).add(t.mul(s!)).negate(), t.mul(c!).sub(f.mul(s!))).toVar() };
};

/**
 * A far tower by day: storeys in one of eight rhythms, two tones of stone, plant floors, a crown and rain streaks.
 * `x`: metres from the corner. `side`: -1..1 across it. `y`, `top`: metres up. `scale`: how much coarser than life the pattern is, so that it still reads that far away; `px`: a pixel in such metres.
 */
const daylit = (noise: StorageTexture, x: N, side: N, y: N, top: N, px: N, scale: number, name: N, wall: N): N => {
  const look: N = hash33(vec3(name, 41, 5)).toVar();
  const manner: N = hash33(vec3(name, 67, 13)).toVar();
  const rhythm: N = manner.x.mul(8).floor().toVar();
  const is = (k: number): N => rhythm.equal(k);
  // Strips, piers, every fourth bay blank, slots, pairs, tall windows, wide bays, shifted floor by floor.
  const pitch: N = vec2(6.6, 5.6).mul(look.zx.mul(0.45).add(0.85)).mul(vec2(is(3).select(float(0.62), is(4).or(is(6)).select(float(1.7), float(1))), is(5).select(float(2), float(1)))).toVar();
  const p: N = vec2(x, y).div(pitch.mul(scale)).toVar();
  p.x.addAssign(is(7).and(p.y.floor().mod(2).equal(1)).select(float(0.5), float(0)));
  const cell: N = p.floor().toVar();
  const from: N = p.fract().sub(0.5).abs().toVar();
  from.x.assign(is(4).select(from.x.sub(0.23).abs(), from.x));
  const soft: N = px.div(pitch).mul(0.6).toVar();
  const open: N = vec2(is(4).select(float(0.13), is(6).select(float(0.42), float(0.27))), is(5).select(float(0.41), float(0.27))).toVar();
  const bars: N = smoothstep(soft.add(open), soft.negate().add(open), from).toVar();
  const glass: N = is(0).select(bars.y, bars.x.mul(is(1).select(float(0.85), bars.y))).mul(is(2).and(cell.x.mod(4).equal(0)).select(float(0), float(1)));
  const plant: N = flag(cell.y.add(look.z.mul(9).floor()).mod(9).lessThan(1).or(top.sub(y).lessThan(scale * 7))).toVar();
  // Its ends, its middle, its upper part or every fifth floor.
  const part: N = manner.y.mul(4).floor().toVar();
  const other: N = flag(part.equal(0).and(side.abs().greaterThan(0.64)).or(part.equal(1).and(side.abs().lessThan(0.36))).or(part.equal(2).and(y.greaterThan(top.mul(manner.z.mul(0.3).add(0.5))))).or(part.equal(3).and(cell.y.mod(5).lessThan(1))));
  const streaks: N = tile(noise, vec2(x.div(90).add(look.x.mul(7)), y.div(260)), 1).r.sub(0.5).mul(0.7).add(1);
  const tint: N = mix(vec3(0.17, 0.2, 0.24), vec3(0.54, 0.47, 0.38), look.y).mul(mix(vec3(1), manner.z.lessThan(0.5).select(vec3(0.5, 0.55, 0.62), vec3(1.6, 1.45, 1.28)), other)).mul(plant.mul(-0.35).add(1)).mul(streaks);
  const contrast: N = sculpted();
  const sky: N = skyIrradiance(vec3(wall.x, 0, wall.y)).mul(wall.dot(brightSide()).mul(0.6).add(1)).mul(contrast.x);
  const light: N = sky.add(G.sunColor.mul(wall.dot(G.sunDir.xz).max(0).mul(contrast.y).div(Math.PI)));
  return tint.mul(light).mul(glass.mul(-0.62).mul(plant.oneMinus()).add(1));
};

/** One row of distant towers with its lights. `up`: rise of the line of sight. `pixel`: its width. `sky`: colour of the haze. rgb is premultiplied by a. */
const skyline = (noise: StorageTexture, dir: N, up: N, pixel: N, row: Row, salt: number, sky: N): N => {
  const { far, towers } = row;
  const width = (Math.PI * 2 * far) / towers;
  const az: N = dir.z.atan(dir.x).div(Math.PI * 2).add(0.5).toVar();
  const y: N = cameraPosition.y.mul(0.9).add(up.mul(far)).toVar();
  const slot: N = az.mul(towers).toVar();
  const px: N = pixel.mul(far).clamp(0.3, 60).toVar();
  const id: N = slot.floor().toVar();
  const at: N = slot.fract().sub(0.5).mul(width).toVar();
  const r: N = hash21(vec2(id, salt + 3)).toVar();
  const s: N = hash21(vec2(id, salt + 71)).toVar();
  const q: N = hash21(vec2(id, salt + 137)).toVar();
  // Districts: the city swells and thins along the shore.
  const swell: N = smoothstep(0.3, 0.68, tile(noise, vec2(az.mul(3), salt * 0.013), 0).r).toVar();
  const giant: N = q.lessThan(row.giants).select(float(1), float(0)).toVar();
  const height: N = mix(float(row.low), float(row.high), r.pow(2.4)).mul(swell.mul(0.85).add(0.2)).mul(giant.mul(0.5).add(1)).toVar();
  const rise: N = y.div(height).toVar();
  // Slabs, some cut by a slot; steps back to one side, once or twice; roofs aslant, sides that lean in, spires. Colossi step back twice. Lower blocks close the gaps between them.
  const shy: N = s.mul(17).fract().toVar();
  const kind = (from: number, to: number): N => shy.greaterThanEqual(from).and(shy.lessThan(to));
  const crownAt: N = q.mul(3).fract().mul(0.3).add(0.55);
  const twice = (a: number, b: number): N => rise.lessThan(0.45).select(float(1), rise.lessThan(0.8).select(float(a), float(b)));
  const once: N = rise.greaterThan(crownAt).select(s.mul(0.25).add(0.5), float(1));
  const taper: N = giant.greaterThan(0).select(twice(0.74, 0.5), kind(0.28, 0.5).select(once, kind(0.5, 0.64).select(twice(0.78, 0.46), kind(0.76, 0.87).select(rise.clamp(0, 1).pow(2).mul(-0.5).add(1), shy.greaterThan(0.87).select(rise.greaterThan(crownAt).select(float(0.4), float(1)), float(1)))))).toVar();
  const whole: N = float(width).mul(mix(s.mul(0.2).add(0.16), float(0.4), giant)).toVar();
  const half: N = whole.mul(taper).toVar();
  const x: N = at.sub(whole.sub(half).mul(kind(0.28, 0.64).select(q.mul(5).fract().sub(0.5).sign(), float(0)))).toVar();
  const block = (off: N, reach: N, top: N): N => smoothstep(px, px.negate(), off.abs().sub(reach)).mul(smoothstep(px, px.negate(), y.sub(top)));
  const gap: N = kind(0.14, 0.28).select(smoothstep(px, px.negate(), x.abs().sub(half.mul(0.09))).mul(smoothstep(px.negate(), px, y.sub(height.mul(crownAt)))), float(0));
  const tower: N = block(x, half, height.mul(kind(0.64, 0.76).select(x.div(half).mul(0.09).add(0.91), float(1)))).mul(gap.oneMinus()).toVar();
  const annex: N = block(at, float(width * 0.51), height.min(row.high * 0.4).mul(q.mul(0.4).add(0.25)));
  const mask: N = tower.max(annex).toVar();
  const mast: N = smoothstep(px, 0, x.abs().sub(0.8)).mul(smoothstep(px, px.negate(), y.sub(height.mul(1.22)))).mul(shy.greaterThan(0.87).select(float(0.7), float(0)));
  // From high up the ground between the rows would show, so their feet are lost in the haze.
  const cover: N = mask.max(mast).mul(smoothstep(-8, smoothstep(50, 150, cameraPosition.y).mul(150).add(2), y)).toVar();

  const name: N = id.mul(13).mod(911).add(salt).toVar();
  const look: N = hash33(vec3(name, 83, 29)).toVar();
  // Neighbours in a row stand nearer and farther.
  const air: N = through(look.z.mul(0.36).add(0.8).mul(far)).mul(exp(exp(y.max(0).div(-60)).mul(SKY.dust.mul(2.2).add(0.6)).negate())).toVar();
  // Streets and quays at the foot of it all: a bright, dirty orange seam.
  const quay: N = exp(y.max(0).div(-14)).mul(smoothstep(0.36, 0.75, tile(noise, vec2(az.mul(23), salt * 0.01 + 0.3), 0).r)).mul(0.2);
  const blink: N = smoothstep(0.7, 1, G.time.mul(1.3).add(r.mul(20)).sin()).toVar();
  const crown: N = height.mul(shy.greaterThan(0.87).select(float(1.22), float(1)));
  const beacon: N = vec3(1, 0.09, 0.04).mul(smoothstep(px.mul(1.4).add(1.5), 0, vec2(x, y.sub(crown)).length())).mul(blink).mul(height.greaterThan(90).select(float(1.4), float(0)));
  const lamps: N = G.night.mul(1.05).sub(0.12).max(0).toVar();
  const glowing: N = vec3(1, 0.5, 0.2).mul(quay).mul(cover).mul(lamps).add(beacon.mul(G.night.mul(0.85).add(0.15))).toVar();
  const mass: N = vec3(0).toVar();
  If(cover.greaterThan(0), () => {
    const { wall, edge } = walls(dir, x, half, hash21(vec2(id.div(4).floor(), salt + 23)));
    // By night each house has its own darkness, and one of its walls looks into a brighter street.
    const side: N = wall.dot(brightSide()).mul(0.3).add(x.lessThan(edge).select(float(1.4), float(0.65)));
    mass.assign(sky.mul(0.2).add(G.skyZenith.mul(0.1)).mul(mix(vec3(0.62, 0.8, 1.1), vec3(1.3, 1, 0.75), look.x)).mul(look.y.mul(1.4).add(0.2)).mul(side));
    If(G.night.lessThan(0.97), () => {
      mass.assign(mix(daylit(noise, x.sub(edge), x.div(half), y, height, px.div(far / 2500), far / 2500, name, wall), mass, smoothstep(0.55, 0.97, G.night)));
    });
    If(lamps.greaterThan(0).and(mask.greaterThan(0)), () => {
      // Offices light a floor from here to there, flats a window at a time, stairs one column all the way up.
      const use: N = hash33(vec3(name, 3, 19)).toVar();
      const pitch: N = vec2(look.y.mul(7).fract().mul(4.6).add(3.6), look.z.mul(5).fract().mul(1.8).add(3.6)).toVar();
      const win: N = vec2(x, y).div(pitch).toVar();
      const cell: N = win.floor().toVar();
      const storey: N = hash33(vec3(name, cell.y, 7)).toVar();
      const asleep: N = look.x.mul(7).fract().lessThan(0.3).select(float(0.08), float(1)).toVar();
      const busy: N = use.x.mul(use.x).mul(0.6).add(0.06).mul(swell.mul(0.6).add(0.6)).mul(asleep).toVar();
      const run: N = storey.x.lessThan(busy).and(x.div(half).sub(storey.y.mul(1.4).sub(0.7)).abs().lessThan(storey.z.mul(0.7).add(0.25)));
      const flat: N = hash21(vec2(cell.x.add(name.mul(3)), 11)).mul(0.45).add(hash21(cell.add(vec2(name, 29))).mul(0.55)).lessThan(busy.mul(0.6).add(asleep.mul(0.12)));
      const stairs: N = cell.x.equal(use.z.sub(0.5).mul(half).div(pitch.x).round()).and(use.y.mul(7).fract().lessThan(0.16));
      const own: N = hash21(cell.add(vec2(name, 53))).toVar();
      const offices: N = use.y.lessThan(0.4).toVar();
      const on: N = offices.select(run.select(own.mul(0.35).add(0.35), float(0)), flat.select(own.mul(own).mul(0.8).add(0.12), float(0))).max(stairs.select(float(0.3), float(0)));
      const soft: N = px.div(pitch).mul(0.5).toVar();
      const frame: N = win.fract().sub(0.5).abs().toVar();
      // Slots, windows, or glass from pier to pier.
      const open: N = vec2(offices.select(float(0.46), look.x.mul(3).fract().mul(0.24).add(0.14)), look.y.mul(3).fract().mul(0.16).add(0.16)).toVar();
      const pane: N = smoothstep(soft.x.add(open.x), open.x.sub(soft.x), frame.x).mul(smoothstep(soft.y.add(open.y), open.y.sub(soft.y), frame.y));
      const grain: N = smoothstep(4.4, 2, px).toVar();
      const lit: N = mix(busy.mul(0.1), pane.mul(on), grain).mul(use.z.mul(0.7).add(0.5)).toVar();
      // A line of light under some roofs, washing down the wall.
      const drop: N = height.sub(y).toVar();
      lit.addAssign(smoothstep(px.add(1.6), 0, drop.sub(2.5).abs()).mul(0.5).add(exp(drop.max(0).div(-16)).mul(0.1)).mul(flag(look.z.mul(9).fract().lessThan(0.15))));
      // One kind of tube or bulb for the whole house.
      const lamp: N = use.z.mul(5).fract().toVar();
      const tone: N = lamp.lessThan(0.45).select(vec3(1, 0.62, 0.32), lamp.lessThan(0.7).select(vec3(1, 0.84, 0.62), lamp.lessThan(0.88).select(vec3(0.74, 0.9, 1), vec3(0.76, 1, 0.82))));
      glowing.addAssign(tone.mul(lit).mul(mask).mul(lamps));
    });
  });
  const body: N = mix(sky.mul(shallow(far)), mass, air);
  return vec4(body.mul(cover).add(glowing.mul(air)), cover);
};

/** Light adverts, hundreds of metres tall, standing in the haze between the towers. */
const adverts = (noise: StorageTexture, dir: N): N => {
  const flat: N = dir.xz.length().max(1e-3);
  const y: N = cameraPosition.y.mul(0.9).add(dir.y.div(flat).mul(FAR)).toVar();
  const az: N = dir.z.atan(dir.x).toVar();
  const slot: N = az.mul(6 / (Math.PI * 2)).add(0.13).floor().toVar();
  const r: N = hash21(vec2(slot, 41)).toVar();
  const x: N = az.sub(slot.add(0.37).add(r.sub(0.5).mul(0.4)).div(6 / (Math.PI * 2))).mul(FAR).toVar();
  const wide: N = r.mul(26).add(26).toVar();
  const uv: N = vec2(x.div(wide), y.sub(150).div(wide.mul(1.7))).toVar();
  const inside: N = smoothstep(1, 0.9, uv.x.abs()).mul(smoothstep(1, 0.92, uv.y.abs()));
  const glyph: N = tile(noise, vec2(uv.x.mul(0.05).add(r), uv.y.mul(0.09).sub(G.time.mul(0.004))), 0).r;
  const strokes: N = smoothstep(0.02, 0.0, glyph.mul(7).fract().sub(0.5).abs().sub(0.13));
  const ring: N = smoothstep(0.08, 0.02, uv.mul(vec2(1, 1.7)).length().sub(G.time.mul(0.35).add(r.mul(6)).sin().mul(0.12).add(0.55)).abs());
  const lines: N = y.mul(0.42).add(G.time.mul(2)).sin().mul(0.2).add(0.8);
  const color: N = mix(vec3(1, 0.13, 0.5), vec3(0.1, 0.8, 1), r.greaterThan(0.5).select(float(1), float(0)));
  const flicker: N = smoothstep(-0.96, -0.85, G.time.mul(0.7).add(r.mul(50)).sin().add(G.time.mul(17).sin().mul(0.03)));
  return color.mul(inside).mul(strokes.mul(0.5).add(ring).add(0.12)).mul(lines).mul(flicker).mul(G.night.mul(G.night)).mul(through(FAR)).mul(0.2);
};

/** Sky dome drawn at the far plane behind everything else. */
export class Backdrop {
  readonly mesh: Mesh;

  constructor(noise: StorageTexture, clouds: Clouds) {
    const m = new NodeMaterial();
    m.name = 'sky';
    m.side = BackSide;
    m.depthWrite = false;
    m.lights = false;
    m.fog = false;
    const clip: N = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1));
    m.vertexNode = vec4(clip.xy, clip.w.mul(0.999999), clip.w);
    const ray: N = varying(positionLocal);
    m.colorNode = F(() => {
      const dir: N = ray.normalize().toVar();
      const pixel: N = dir.dFdx().length().max(dir.dFdy().length()).clamp(1e-5, 0.02).toVar();
      const base: N = skyRadiance(dir).toVar();
      const color: N = base.toVar();
      If(dir.y.greaterThan(-0.2), () => {
        const cloud: N = clouds.sharp(dir).toVar();
        const clear: N = cloud.a.oneMinus().toVar();
        const air: N = smoothstep(0, 0.22, dir.y).mul(SKY.haze.mul(-0.6).add(1));
        const beyond: N = vec3(0).toVar();
        const starry: N = SKY.stars.mul(air).mul(clear.pow(4)).mul(smoothstep(0.3, 0.02, G.rain)).toVar();
        If(starry.greaterThan(0.004), () => {
          beyond.addAssign(stars(noise, dir, pixel).mul(starry));
        });
        const sunCos: N = dir.dot(SKY.sunPos).toVar();
        const sunArc: N = sunCos.clamp(-1, 1).oneMinus().mul(2).sqrt().toVar();
        // Shafts through the gaps: how open the deck is on the way from here to the sun.
        If(SKY.glow.r.greaterThan(0.03).and(sunArc.lessThan(1.3)).and(SKY.sunPos.y.greaterThan(-0.04)), () => {
          let open: N = float(0);
          for (let i = 1; i <= 6; i++) open = open.add(clouds.sample((mix as N)(dir, SKY.sunPos, float(i / 7)).normalize(), 2).a.min(1).oneMinus());
          const shaft: N = open.div(6).pow(2).mul(exp(sunArc.mul(-2.4))).mul(smoothstep(1.3, 0.8, sunArc));
          color.addAssign(SKY.glow.mul(shaft).mul(SKY.haze.mul(0.6).add(0.5)).mul(cloud.a.mul(-0.4).add(1)).mul(SKY.gloom.oneMinus()));
        });
        const veil: N = clear.pow(3).mul(0.98).add(0.004);
        beyond.addAssign(SKY.sunDisc.mul(smoothstep(0.0125, 0.011, sunArc)).mul(veil).mul(SKY.haze.mul(-0.7).add(1)).mul(smoothstep(-0.012, 0.02, dir.y)));
        beyond.addAssign(moonDisc(noise, dir).mul(clear.mul(clear).mul(0.97).add(0.03)).mul(SKY.haze.mul(-0.6).add(1)).mul(smoothstep(-0.02, 0.08, dir.y)));
        color.addAssign(base.mul(clear).sub(base).add(beyond).add(cloud.rgb).add(vec3(0.62, 0.72, 1).mul(clouds.flash(dir).mul(cloud.a).add(exp(dir.sub(SKY.strike.normalize()).length().mul(-3.2)).mul(G.flash).mul(0.22)))));
        const glow: N = cityGlow(noise, dir).toVar();
        color.addAssign(glow);
        color.addAssign(adverts(noise, dir).mul(smoothstep(-0.05, 0, dir.y)));
        If(dir.y.lessThan(0.3), () => {
          const mist: N = distantHaze(clouds, dir, glow).toVar();
          const up: N = dir.y.div(dir.xz.length().max(1e-3)).toVar();
          // Front to back, so that whatever is hidden or below the lines of sight costs nothing.
          const front: N = vec4(0, 0, 0, 1).toVar();
          ROWS.forEach((row, i) => {
            const highest = row.high * (row.giants ? 1.6 : 1.05) * 1.22 + 40;
            If(front.a.greaterThan(0.01).and(cameraPosition.y.mul(0.9).add(up.mul(row.far)).lessThan(highest)), () => {
              const s: N = skyline(noise, dir, up, pixel, row, (ROWS.length - 1 - i) * 211, mist).toVar();
              front.assign(vec4(front.rgb.add(s.rgb.mul(front.a)), front.a.mul(s.a.oneMinus())));
            });
          });
          color.assign(color.mul(front.a).add(front.rgb));
        });
      });
      return vec4(color.max(0), 1);
    })();
    this.mesh = new Mesh(new SphereGeometry(1, 48, 24), m);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }
}
