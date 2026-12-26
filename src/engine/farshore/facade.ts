import { NodeMaterial, type StorageTexture, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, Fn, If, mix, mrt, normalGeometry, output, positionGeometry, positionWorld, property, reflect, screenSize, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from '../sky/clouds';
import { hash21, hash33, tile } from '../sky/noise';
import { blueHour, brightSide, cityGlow, distantHaze, dusk, sculpted, shallow, skyRadiance } from '../sky/radiance';
import { SKY } from '../sky/skyState';
import { HIGHEST, REACH, Skin, TALLEST } from './kit';
import { NAMES } from './names';

const F = Fn as N;
/** Metres along a ray to the sun at which the map of heights is asked. */
const STEPS = [5, 12, 23, 40, 66, 105, 165] as const;
/** Haze on top of the frame's own begins behind the quays, is full at the back of the city and thickest at the water: quay, streets and city stand apart. Metres. */
const CLEAR = 470;
const DEEP = 900;
const LOW = 35;
/** Depth of the night haze that lies on the bay itself and softens ships, moles and quays. */
const BANK = 28;

/** Metres over which clear day, night, mist and smog take two thirds of what is left of a mass: thinner than the frame's, or nothing would be. */
const DAY = 3400;
const NIGHT = 5000;
const MIST = 1000;
const SMOG = 380;
/** The part of a colour below zero, which three.js would cut off. It takes back some of the fog that the frame adds. */
const debt: N = property('vec3', 'farShoreDebt');

const linear = (c: N): N => c.mul(c.mul(c.mul(0.305306011).add(0.682171111)).add(0.012522878));
const flag = (c: N): N => c.select(float(1), float(0));
const is = (what: N, ...any: number[]): N => any.map((k) => what.equal(k)).reduce((a: N, b: N) => a.or(b));
/** 1 inside ±`half` of the middle of a cell, with edges as soft as a pixel. */
const inside = (x: N, half: N | number, soft: N): N => smoothstep(soft.add(half), float(half).sub(soft), x);

/** Everything on the far shore: storeys, windows, steel, roads and lamps drawn on plain bodies. */
export function facadeMaterial(noise: StorageTexture, clouds: Clouds, fog: Fog, heights: Texture, pools: Texture, names: Texture, away: N): NodeMaterial {
  const m = new NodeMaterial();
  m.name = 'far shore';
  m.lights = false;
  m.fog = false;

  /** x: skin. y: seed. z: beat. w: floodlight. */
  const look: N = attribute('look', 'vec4');
  const skinV: N = look.x.mul(255).round();
  const own: N = attribute('face', 'vec4');
  const lampSize: N = F(() => {
    const texel: N = positionGeometry.distance(cameraPosition).mul(2).div((cameraProjectionMatrix as N).element(1).y.mul(screenSize.y));
    return own.z.max(texel.mul(1.3));
  })();
  m.positionNode = F(() => {
    const p: N = positionGeometry.toVar();
    If(skinV.equal(Skin.lamp), () => {
      const row = (i: 'x' | 'y' | 'z'): N => vec3(...[0, 1, 2].map((c) => (cameraViewMatrix as N).element(c)[i]));
      p.addAssign(row('x').mul(normalGeometry.x).add(row('y').mul(normalGeometry.y)).mul(lampSize.div(2)).add(row('z').mul(own.z)));
    });
    // Whatever would stand between the eye and the town goes under.
    const near: N = p.xz.dot(away.xy).toVar();
    near.assign(smoothstep(150, 175, near).mul(smoothstep(55, 20, near.sub(away.z))).mul(smoothstep(165, 205, away.z)));
    p.y.assign(mix(p.y, p.y.min(0).sub(8), near));
    return p;
  })();

  const flat = (v: N): N => (varying(v) as N).setInterpolation('flat');
  const id: N = flat(look.mul(vec4(255, 255, 1, 1)).add(vec4(0.5, 0.5, 0, 0)));
  const tint: N = flat(linear(attribute('tint', 'vec4').xyz));
  const wall: N = flat(own.zw);
  const share: N = flat(own.z.div(lampSize).pow(2));
  const at: N = varying(own.xy);
  const n: N = varying(normalGeometry);

  const map: N = texture(heights);
  const heightAt = (xz: N, level: N | number): N => map.sample(xz.div(REACH * 2).add(0.5)).level(level).r.mul(TALLEST);

  m.colorNode = F(() => {
    const P: N = positionWorld.toVar();
    const skin: N = id.x.floor().toVar();
    const seed: N = id.y.floor().toVar();
    const to: N = P.sub(cameraPosition).toVar();
    const far: N = to.length().toVar();
    const V: N = to.div(far).toVar();
    const nn: N = n.normalize().toVar();
    const soft: N = at.fwidth().max(1e-4).toVar();
    const top: N = nn.y.greaterThan(0.6).toVar();
    const lights: N = smoothstep(0.35, 0.8, G.night).toVar();

    const albedo: N = tint.toVar();
    /** Share of glass, and how much it mirrors head on. */
    const glass: N = float(0).toVar();
    const mirror: N = float(0.05).toVar();
    const glow: N = vec3(0).toVar();
    const pane: N = vec2(0).toVar();
    const name: N = seed.add(wall.x.mul(3).floor()).add(nn.x.mul(2.4).round().mul(41)).add(nn.z.mul(2.4).round().mul(97)).add(300).toVar();
    const stain: N = tile(noise, vec2(P.x.add(P.z).div(61), P.y.div(47)), 1).r.toVar();

    If(is(skin, Skin.lamp), () => {
      const beat: N = mix(float(1), smoothstep(0.2, 0.6, G.time.mul(id.z.mul(5)).add(seed.mul(9)).add(P.x).sin()), flag(id.z.greaterThan(0.01)));
      glow.assign(tint.mul(seed.div(255)).mul(share).mul(beat).mul(smoothstep(1, 0.3, at.length()).mul(0.9).add(0.1)).mul(70));
      albedo.assign(vec3(0.1));
    })
      .ElseIf(is(skin, Skin.flats, Skin.offices, Skin.glass, Skin.piers).and(top.not()), () => {
        const flats: N = is(skin, Skin.flats).toVar();
        const curtain: N = is(skin, Skin.glass).toVar();
        const piers: N = is(skin, Skin.piers).toVar();
        const use: N = hash33(vec3(seed, 3, 19)).toVar();
        const manner: N = hash33(vec3(seed, 23, 5)).toVar();
        // Eight rhythms: even, in pairs, every fourth bay blank, two storeys at a time, shifted floor by floor, pairs far apart, slots, wide bays.
        const rhythm: N = manner.x.mul(8).floor().toVar();
        const paired: N = is(rhythm, 1, 5).and(curtain.not()).toVar();
        const small: N = id.z.mul(-0.55).add(1);
        const pitch: N = flats.select(use.x.mul(1.2).add(2.9), curtain.select(use.x.add(1.5), use.x.mul(1.8).add(3))).mul(is(rhythm, 5, 7).select(float(1.6), is(rhythm, 3, 6).select(float(0.72), float(1)))).mul(small);
        const storey: N = flats.select(float(3), float(3.9)).mul(rhythm.equal(3).and(flats.not()).select(float(2), float(1)));
        const grid: N = vec2(wall.x.div(pitch).round().max(1), wall.y.div(storey).round().max(1)).toVar();
        const size: N = wall.div(grid).toVar();
        const cell: N = at.div(size).toVar();
        const shifted: N = rhythm.equal(4).and(cell.y.floor().mod(2).equal(1)).toVar();
        cell.x.addAssign(shifted.select(float(0.5), float(0)));
        const c: N = cell.floor().toVar();
        const f: N = cell.fract().sub(0.5).toVar();
        const s: N = soft.div(size).mul(0.6).toVar();
        const half: N = flats.select(vec2(use.y.mul(0.14).add(0.24), 0.25), curtain.select(vec2(0.465, 0.44), piers.select(vec2(0.31, 0.38), vec2(0.485, 0.27)))).toVar();
        half.x.assign(paired.select(float(0.14), rhythm.equal(6).select(half.x.mul(0.6), rhythm.equal(7).select(half.x.max(0.42), half.x))));
        const blank: N = flag(rhythm.equal(2).and(c.x.add(use.x.mul(4).floor()).mod(4).equal(0)).or(shifted.and(c.x.lessThan(1).or(c.x.greaterThanEqual(grid.x)))));
        const seen: N = inside(paired.select(f.x.abs().sub(0.23).abs(), f.x.abs()), half.x, s.x).mul(inside(f.y.abs(), half.y, s.y)).mul(blank.oneMinus()).toVar();
        // Pixels that take in whole windows see their mean.
        const blurred: N = smoothstep(0.5, 1.1, s.x.max(s.y)).toVar();
        const mean: N = half.x.mul(half.y).mul(paired.select(float(8), float(4)));
        const open: N = mix(seen, mean, blurred).toVar();
        const own2: N = hash33(vec3(c, name)).toVar();

        // Two tones to a house: its ends, its middle, its upper part, every other pair of bays or every fifth floor in another stone.
        const part: N = manner.y.mul(5).floor().toVar();
        const aside: N = at.x.div(wall.x).sub(0.5).abs().toVar();
        const other: N = flag(part.equal(0).and(aside.greaterThan(0.34)).or(part.equal(1).and(aside.lessThan(0.17))).or(part.equal(2).and(at.y.div(wall.y).greaterThan(manner.z.mul(0.25).add(0.55)))).or(part.equal(3).and(c.x.div(2).floor().mod(2).equal(1))).or(part.equal(4).and(c.y.mod(5).equal(4))));
        albedo.mulAssign(mix(vec3(1), manner.z.lessThan(0.5).select(vec3(0.5, 0.54, 0.6), vec3(1.7, 1.55, 1.36)), other).mul(use.y.mul(0.75).add(0.6)));

        // Every few windows the wall steps back or carries balconies; plinths and a parapet close it off.
        const bay: N = hash21(vec2(c.x, seed.add(7))).toVar();
        const balcony: N = flag(flats.and(bay.lessThan(0.42))).toVar();
        const rail: N = balcony.mul(inside(f.y.add(0.34).abs(), 0.13, s.y)).toVar();
        const lid: N = balcony.mul(inside(f.y.sub(0.42).abs(), 0.08, s.y));
        albedo.mulAssign(balcony.mul(-0.22).add(1).mul(rail.mul(0.5).add(1)).mul(lid.mul(-0.45).add(1)));
        albedo.mulAssign(piers.select(inside(f.x.abs(), 0.36, s.x).mul(-0.3).add(1), float(1)));
        albedo.mulAssign(smoothstep(0.62, 0.05, f.y.add(0.5)).mul(smoothstep(0.45, 0.2, s.y)).mul(0.1).add(0.95));
        albedo.mulAssign(flag(c.y.lessThan(1)).mul(-0.4).add(1));
        const crown: N = flag(c.y.greaterThan(grid.y.sub(1.5))).mul(flag(curtain.not()));
        glass.assign(open.mul(crown.mul(flag(use.z.greaterThan(0.5))).oneMinus()).mul(rail.mul(0.8).oneMinus()));
        mirror.assign(curtain.select(float(0.26), float(0.09)));
        pane.assign(own2.xy.sub(0.5).mul(0.02));
        // Blinds are down in some rooms.
        const blind: N = flag(own2.z.lessThan(0.3)).mul(inside(f.y.sub(0.2).abs(), own2.x.mul(0.25).add(0.05), s.y)).mul(glass);
        albedo.assign(mix(albedo, vec3(0.42, 0.4, 0.36), blind.mul(0.5)));
        glass.mulAssign(blind.mul(-0.5).add(1));

        If(lights.greaterThan(0), () => {
          // Offices light a floor from here to there, flats a window at a time, stairs one column all the way up.
          const floorR: N = hash33(vec3(name, c.y, 7)).toVar();
          // Some houses sleep, some are full, and neighbours are alike.
          const asleep: N = manner.z.mul(7).fract().lessThan(0.28).select(float(0.06), float(1.35));
          const busy: N = asleep.mul(use.y.pow(1.6).mul(smoothstep(0.34, 0.68, tile(noise, vec2(P.x.div(290), P.z.div(290)), 0).g).mul(1.1).add(0.12)).mul(0.75).add(0.02)).toVar();
          const across: N = at.x.div(wall.x).sub(0.5);
          const run: N = floorR.x.lessThan(busy).and(across.sub(floorR.y.sub(0.5).mul(0.8)).abs().lessThan(floorR.z.mul(0.4).add(0.08)));
          const single: N = own2.x.lessThan(busy.mul(0.75).add(0.03));
          const stairs: N = c.x.equal(use.z.mul(grid.x).floor()).and(use.x.lessThan(0.3));
          const on: N = flats.select(flag(single).mul(own2.y.pow(3).mul(1.1).add(0.13)), flag(run.or(own2.x.lessThan(0.015))).mul(own2.y.mul(0.25).add(0.4))).max(flag(stairs).mul(0.3)).toVar();
          // One kind of lamp to a house, with a few strangers among its flats.
          const lampR: N = flats.and(own2.z.mul(7).fract().lessThan(0.3)).select(own2.z, use.z.mul(5).fract());
          const tone: N = lampR.lessThan(0.45).select(vec3(1, 0.58, 0.28), lampR.lessThan(0.7).select(vec3(1, 0.82, 0.58), lampR.lessThan(0.88).select(vec3(0.68, 0.86, 1), vec3(0.74, 1, 0.8)))).toVar();
          // Some tall ones wear a line of light under the roof, and it washes down the wall.
          const drop: N = wall.y.sub(at.y).toVar();
          const crest: N = smoothstep(soft.y.add(1), float(1).sub(soft.y), drop.sub(0.6).abs()).mul(flag(manner.y.mul(9).fract().lessThan(0.07))).mul(0.6).add(exp(drop.div(-7)).mul(0.2)).mul(flag(wall.y.greaterThan(38).and(manner.y.mul(9).fract().lessThan(0.18))));
          // Blocks reached by open galleries show a lamp on every floor.
          const gallery: N = flag(flats.and(use.z.greaterThan(0.62))).mul(inside(f.y.sub(0.36).abs(), 0.05, s.y)).mul(inside(f.x.abs(), 0.3, s.x)).mul(flag(bay.greaterThan(0.45)));
          // Ceilings are brighter than floors.
          const room: N = mix(float(0.3), float(1.5), smoothstep(-0.25, 0.4, f.y)).mul(flats.select(float(1), smoothstep(-0.25, 0.05, f.y).mul(0.85).add(0.15))).mul(own2.z.mul(0.9).add(0.45));
          const shops: N = flag(c.y.lessThan(1)).mul(flag(hash21(vec2(c.x.div(2).floor(), name)).lessThan(0.4)));
          glow.addAssign(tone.mul(mix(open.mul(on).mul(room), busy.mul(mean).mul(0.2), blurred).add(crest)).add(vec3(0.72, 0.95, 0.86).mul(gallery).mul(0.3)).add(vec3(1, 0.66, 0.36).mul(shops).mul(open.max(0.3)).mul(0.7)).mul(rail.mul(-0.6).add(1)));
        });
      })
      .ElseIf(is(skin, Skin.shed).and(top.not()), () => {
        const rib: N = at.x.mul(0.8).fract().sub(0.5).abs();
        albedo.mulAssign(mix(rib.mul(0.5).add(0.86), float(0.98), smoothstep(0.25, 0.6, soft.x)));
        const c: N = vec2(at.x.div(9), at.y.div(wall.y)).toVar();
        const strip: N = inside(c.x.fract().sub(0.5).abs(), 0.44, soft.x.div(9)).mul(inside(c.y.sub(0.82).abs(), 0.055, soft.y.div(wall.y))).toVar();
        const gate: N = flag(hash21(vec2(c.x.floor(), name)).lessThan(0.3)).mul(inside(c.x.fract().sub(0.5).abs(), 0.32, soft.x.div(9))).mul(smoothstep(7.2, 6.8, at.y)).toVar();
        glass.assign(strip);
        albedo.assign(mix(albedo, vec3(0.03), gate));
        glow.addAssign(vec3(1, 0.78, 0.5).mul(strip.mul(0.28).add(gate.mul(0.3))).mul(flag(hash21(vec2(c.x.floor().div(3).floor(), name)).lessThan(0.6))));
      })
      .ElseIf(is(skin, Skin.boxes), () => {
        const long: N = wall.x.sub(12.2).abs().lessThan(0.1).toVar();
        const tier: N = at.y.div(top.select(wall.y.div(wall.y.div(2.5).round().max(1)), float(2.6))).toVar();
        // Some are one long box, some two short ones; the ends show their doors.
        const wide: N = long.or(top).select(flag(hash21(vec2(tier.floor(), name)).lessThan(0.35)).mul(-6.1).add(12.2), wall.x.div(wall.x.div(2.5).round().max(1))).toVar();
        const c: N = vec2(at.x.div(wide), tier).toVar();
        const size: N = vec2(wide, 2.6).toVar();
        const one: N = hash33(vec3(c.floor(), name)).toVar();
        // A stack belongs to one line, more or less.
        const line: N = one.x.lessThan(0.5).select(one.x.mul(2), hash21(vec2(name, 5))).toVar();
        const paint: N = line.lessThan(0.27).select(vec3(0.125, 0.034, 0.026), line.lessThan(0.5).select(vec3(0.032, 0.056, 0.095), line.lessThan(0.66).select(vec3(0.046, 0.078, 0.066), line.lessThan(0.82).select(vec3(0.21, 0.205, 0.19), line.lessThan(0.93).select(vec3(0.17, 0.082, 0.034), vec3(0.34, 0.34, 0.32)))))).toVar();
        const f: N = c.fract().sub(0.5).abs().toVar();
        const gap: N = soft.max(0.09).toVar();
        const seam: N = smoothstep(size.x.mul(0.5).sub(gap.x.mul(2)), size.x.mul(0.5), f.x.mul(size.x)).mul(float(0.09).div(gap.x)).max(smoothstep(float(1.3).sub(gap.y.mul(2)), 1.3, f.y.mul(2.6)).mul(float(0.09).div(gap.y))).toVar();
        const ribs: N = tile(noise, vec2(at.x.div(2.7).add(one.y), 0.3), 0).r.sub(0.5).mul(0.5).add(at.x.mul((Math.PI * 2) / 0.28).sin().mul(smoothstep(0.12, 0.04, soft.x)).mul(0.25));
        const grime: N = tile(noise, vec2(at.x.div(13).add(one.z), at.y.div(37)), 0).g;
        albedo.assign(paint.mul(one.y.mul(0.7).add(0.62)).mul(ribs.add(1)).mul(grime.mul(0.7).add(0.62)));
        // The name of the line, a pale block from here.
        albedo.assign(mix(albedo, vec3(0.3), flag(long.and(one.z.lessThan(0.2)).and(top.not())).mul(inside(f.x, 0.23, soft.x.div(size.x))).mul(inside(f.y, 0.16, soft.y.div(2.6))).mul(0.55)));
        albedo.mulAssign(seam.min(0.85).oneMinus());
        // Little light falls between the bays.
        albedo.mulAssign(long.or(top).select(float(1), float(0.45)));
      })
      .ElseIf(is(skin, Skin.hull), () => {
        const [y, deck] = [at.y, wall.y];
        const up: N = y.div(deck).toVar();
        const wear: N = tile(noise, vec2(at.x.div(53).add(seed), y.div(23)), 0).toVar();
        const run: N = tile(noise, vec2(at.x.div(29).add(seed.mul(0.7)), y.div(210)), 0).toVar();
        const strake: N = y.div(2.3).toVar();
        const joint: N = inside(strake.fract().sub(0.5).abs(), 0.47, soft.y.div(2.3)).mul(inside(at.x.div(8.6).add(strake.floor().mul(0.37)).fract().sub(0.5).abs(), 0.49, soft.x.div(8.6)));
        // White paint shows less of it.
        albedo.mulAssign(joint.mul(0.25).add(0.75).mul(mix(smoothstep(0.25, 0.75, wear.r).mul(1.3).add(0.4), float(0.95), tint.g.mul(1.6).min(0.8))));
        // Paint goes chalky where the sun gets at it.
        albedo.addAssign(smoothstep(0.35, 1.1, up).mul(wear.g).mul(0.05));
        If(id.z.greaterThan(0.01), () => {
          const place: N = vec2(at.x.sub(at.x.sign().mul(wall.x).mul(0.52)).div(deck.mul(5.2)), up.sub(0.62).div(0.42)).toVar();
          const which: N = id.z.mul(16).round().sub(1);
          const letters: N = (texture(names) as N).sample(vec2(place.x.add(0.5).clamp(0.01, 0.99), place.y.negate().add(0.5).clamp(0.03, 0.97).add(which).div(NAMES.length))).a;
          albedo.assign(mix(albedo, vec3(0.42, 0.41, 0.38), letters.mul(flag(place.x.abs().max(place.y.abs()).lessThan(0.5))).mul(wear.b.mul(0.5).add(0.4))));
        });
        // Rust runs down from scuppers and from the anchor.
        const anchor: N = inside(at.x.abs().div(wall.x).sub(0.925).abs(), 0.004, soft.x.div(wall.x)).mul(smoothstep(0.86, 0.7, up));
        const rust: N = smoothstep(0.55, 0.74, run.r).mul(smoothstep(-0.2, 0.9, up)).mul(wear.b.mul(0.8).add(0.35)).add(anchor.mul(0.7)).min(0.85);
        albedo.assign(mix(albedo, vec3(0.26, 0.115, 0.05), rust.mul(smoothstep(12, 60, wall.x))));
        // Marks of her draught, white strokes fore, aft and amidships.
        const mark: N = at.x.abs().div(wall.x).toVar();
        const near: N = mark.sub(0.045).abs().min(mark.sub(0.5).abs()).min(mark.sub(0.93).abs()).mul(wall.x);
        albedo.assign(mix(albedo, vec3(0.5), inside(near, 0.35, soft.x).mul(inside(y.fract().sub(0.5).abs(), 0.2, soft.y)).mul(flag(up.lessThan(0.72))).mul(0.5)));
        const line: N = deck.mul(0.17).add(wear.g.sub(0.5).mul(0.7));
        albedo.assign(mix(albedo, vec3(0.085, 0.027, 0.02).mul(wear.r.add(0.45)), smoothstep(soft.y.add(line), line.sub(soft.y), y)));
        // Wet and weedy at the water, whose edge never lies still.
        const lap: N = tile(noise, vec2(at.x.div(19), G.time.mul(0.03)), 0).g.sub(0.5).mul(2.4).toVar();
        albedo.mulAssign(smoothstep(lap.sub(0.2), lap.add(1.7), y).mul(0.86).add(0.14));
      })
      .ElseIf(is(skin, Skin.cabin), () => {
        const wheel: N = id.z.greaterThan(0.5).toVar();
        const size: N = vec2(wheel.select(float(1.15), float(1.9)), wall.y.div(wall.y.div(2.8).round().max(1))).toVar();
        const cell: N = at.div(size).toVar();
        const c: N = cell.floor().toVar();
        const one: N = hash33(vec3(c.x, c.y.add(P.y.sub(at.y).round()), name)).toVar();
        // Small panes with round corners; the bridge has large ones side by side.
        const off: N = cell.fract().sub(vec2(0.5, 0.58)).mul(size).abs().sub(wheel.select(vec2(0.38, 0.5), vec2(0.12, 0.17))).toVar();
        const edge: N = off.max(0).length().sub(0.13).toVar();
        const blur: N = soft.x.max(soft.y).mul(0.6).toVar();
        const pane2: N = smoothstep(blur, blur.negate(), edge).mul(smoothstep(1.4, 0.5, blur)).mul(flag(wheel.or(one.z.lessThan(0.86)))).toVar();
        const dirt: N = tile(noise, vec2(at.x.div(17), at.y.div(60).add(seed)), 0).r;
        albedo.mulAssign(dirt.mul(0.6).add(0.62));
        // The deck above throws a shadow on the wall.
        albedo.mulAssign(smoothstep(1, 0.7, cell.y.fract()).mul(0.5).add(0.5));
        glass.assign(pane2);
        mirror.assign(0.06);
        const on: N = flag(one.x.lessThan(seed.div(255)));
        glow.assign(wheel.select(vec3(0.16, 0.34, 0.3).mul(0.12), mix(vec3(1, 0.62, 0.3), vec3(0.85, 0.95, 1), flag(one.y.greaterThan(0.6))).mul(on).mul(one.y.mul(0.8).add(0.5))).mul(pane2));
      })
      .ElseIf(is(skin, Skin.road), () => {
        const lane: N = at.x.sub(wall.x.mul(0.5)).toVar();
        const dash: N = inside(lane.abs().sub(3.4).abs(), 0.1, soft.x).mul(inside(at.y.div(9).fract().sub(0.5).abs(), 0.2, soft.y.div(9))).add(inside(lane.abs().sub(0.3).abs(), 0.1, soft.x));
        albedo.assign(mix(vec3(0.05), vec3(0.4), dash.mul(0.6)));
        // Traffic: white towards us on one side, red on the other.
        const side: N = lane.sign();
        const slow: N = at.y.div(27).add(G.time.mul(side).mul(0.55)).add(flag(lane.abs().greaterThan(3.4)).mul(0.37)).toVar();
        const there: N = flag(hash21(vec2(slow.floor().mod(997), side.add(3))).lessThan(0.55));
        const body: N = inside(slow.fract().sub(0.5).abs(), 0.08, soft.y.div(27)).mul(inside(lane.abs().sub(3.4).abs().sub(1.7).abs(), 0.9, soft.x)).mul(there);
        albedo.assign(mix(albedo, vec3(0.16, 0.17, 0.18), body));
        glow.assign(vec3(1, 0.55, 0.24).mul(0.12).add(side.greaterThan(0).select(vec3(1.6, 1.5, 1.3), vec3(1.7, 0.09, 0.04)).mul(body)));
      })
      .ElseIf(is(skin, Skin.sign), () => {
        const place: N = at.div(wall).toVar();
        const letters: N = (texture(names) as N).sample(vec2(place.x, place.y.oneMinus().clamp(0.03, 0.97).add(id.z.mul(16).round()).div(NAMES.length))).a;
        albedo.assign(vec3(0.02));
        glow.assign(tint.mul(letters.mul(1.9).add(0.03)));
      })
      .ElseIf(is(skin, Skin.ground), () => {
        const lot: N = tile(noise, P.xz.div(91), 1).toVar();
        albedo.mulAssign(lot.g.mul(0.9).add(0.55));
        glow.assign(vec3(1, 0.52, 0.22).mul(smoothstep(0.35, 0.75, lot.r)).mul(0.06));
      })
      .Else(() => {
        // Roofs, concrete and steel: panels a storey high, rust and rain on them.
        const joint: N = inside(at.y.div(top.select(float(6), float(4))).fract().sub(0.5).abs(), 0.485, soft.y.div(4)).mul(0.14).add(0.86);
        albedo.mulAssign(joint);
      });

    albedo.mulAssign(stain.sub(0.5).mul(0.7).add(1));
    // Distance takes most of a colour, and dusk nearly all of it: what is left is shape and light.
    albedo.assign(mix(albedo, albedo.dot(vec3(0.2126, 0.7152, 0.0722)).mul(vec3(0.94, 1, 1.07)), G.night.mul(0.6).add(0.2)));
    albedo.mulAssign(G.wet.mul(top.select(float(-0.45), float(-0.18))).add(1));

    const crowd: N = heightAt(P.xz.add(nn.xz.mul(22)), 4.5).toVar();
    const closed: N = smoothstep(-12, 34, crowd.sub(P.y)).toVar();
    const open: N = closed.mul(-0.78).add(1).mul(smoothstep(-2, 12, P.y).mul(0.3).add(0.7)).toVar();
    const contrast: N = sculpted().toVar();
    const light: N = skyIrradiance(nn).mul(open).mul(nn.xz.dot(brightSide()).mul(G.night.mul(0.2).add(0.6)).add(1)).mul(contrast.x).mul(mix(float(1), smoothstep(520, 700, far).mul(-0.45).add(1), G.night)).toVar();
    const L: N = G.sunDir;
    const facing: N = nn.dot(L).max(0).toVar();
    const direct: N = vec3(0).toVar();
    If(facing.greaterThan(0).and(G.night.lessThan(0.98)), () => {
      const start: N = P.add(nn.mul(2.2)).toVar();
      const hidden: N = float(0).toVar();
      for (const t of STEPS) {
        const q: N = start.add(L.mul(t));
        hidden.assign(hidden.max(smoothstep(-1, 1 + t * 0.05, heightAt(q.xz, Math.max(0, Math.log2(t / 22))).sub(q.y))));
      }
      direct.assign(G.sunColor.mul(clouds.shadow(P)).mul(hidden.oneMinus()).mul(1 / Math.PI));
    });
    light.addAssign(direct.mul(facing).mul(contrast.y));
    // The sunlit ground lights what stands on it.
    light.addAssign(G.sunColor.mul(L.y.max(0)).mul(nn.y.mul(-0.5).add(0.5)).mul(0.03).mul(open));
    // Street lamps wash the feet of the houses, district by district.
    const district: N = smoothstep(0.36, 0.66, tile(noise, P.xz.div(620), 0).r).toVar();
    const ashore: N = flag(is(skin, Skin.hull, Skin.cabin).or(is(skin, Skin.plain, Skin.boxes).and(id.z.greaterThan(0.5))).not());
    light.addAssign(mix(vec3(1, 0.5, 0.2), vec3(0.75, 0.9, 1), smoothstep(0.55, 0.6, tile(noise, P.xz.div(480).add(0.4), 0).g)).mul(exp(P.y.sub(3).max(0).div(-9))).mul(district.mul(0.8).add(0.2)).mul(lights).mul(ashore));
    // Lamps throw pools of light on the quays, up the stacks and on the legs of the cranes.
    const pool: N = (texture(pools) as N).sample(P.xz.add(nn.xz.mul(2.5)).div(REACH * 2).add(0.5)).toVar();
    const under: N = pool.a.mul(HIGHEST).sub(P.y).toVar();
    light.addAssign(pool.rgb.mul(pool.rgb).mul(smoothstep(-1, 3, under)).mul(exp(under.max(0).div(-22))).mul(nn.y.mul(0.35).add(0.65).max(0)).mul(id.w.mul(0.3).add(0.7)).mul(lights).mul(3.6));

    const color: N = albedo.mul(light).toVar();
    If(glass.greaterThan(0.002).or(top.and(G.wet.greaterThan(0.1))), () => {
      const normal: N = nn.add(vec3(pane.x, pane.y, pane.x)).normalize().toVar();
      const R: N = reflect(V, normal).toVar();
      const fresnel: N = mirror.add(mirror.oneMinus().mul(dot(V, normal).abs().oneMinus().pow(5))).toVar();
      const shown: N = skyRadiance(vec3(R.x, R.y.abs().max(0.02), R.z)).mul(closed.mul(-0.75).add(1)).toVar();
      // By day panes look dark in a pale wall and bright in a dark one.
      shown.mulAssign(mix(mix(float(2), contrast.x, smoothstep(0.1, 0.22, albedo.g)), float(1), G.night));
      shown.addAssign(direct.mul(Math.PI).mul(smoothstep(0.9988, 0.9999, R.dot(L))).mul(3));
      const share2: N = top.select(G.wet.mul(0.35), glass).toVar();
      color.assign(mix(color, color.mul(top.select(float(1), float(0.1))).add(shown.mul(fresnel)), share2));
    });
    const lit: N = glow.mul(lights).mul(SKY.dust.mul(-0.35).add(0.58)).toVar();

    // Air: masses pale by day and sink into the dark by night; lights carry further.
    const beyond: N = far.sub(CLEAR).max(0).div(DEEP - CLEAR).pow(2).mul(exp(P.y.max(0).div(-LOW)).mul(G.night.mul(1.2).add(2)).add(G.night.mul(-0.45).add(0.6)));
    const high: N = exp(P.y.max(0).div(-BANK)).oneMinus().toVar();
    const bank: N = smoothstep(240, 420, far).mul(high.oneMinus()).mul(smoothstep(0.5, 0.85, G.night)).mul(SKY.haze.min(0.4).mul(1.8).add(blueHour().mul(1.5)).add(0.25));
    const kept: N = exp(beyond.mul(SKY.haze.min(0.4).mul(0.7).add(dusk().mul(0.5)).add(G.night.mul(0.1)).add(0.25)).add(bank).negate()).toVar();
    const seen: N = mix(distantHaze(clouds, V, cityGlow(noise, V).mul(high), high.mul(0.08).add(0.012)).mul(mix(vec3(1), shallow(far), high)), color, kept).add(lit.mul(kept.sqrt())).toVar();
    // Not in the sea's mirror, whose eye is under water.
    If(cameraPosition.y.greaterThan(0), () => {
      const frame: N = fog.before(P).toVar();
      const left: N = frame.a.clamp(0.01, 0.99).toVar();
      const clear: N = smoothstep(0.32, 0.14, SKY.haze).mul(smoothstep(0.9, 0.4, G.night));
      // Mist among the blocks thicker than at night lies before this shore as before the water.
      const more: N = exp(far.div(mix(mix(mix(float(-MIST), float(-NIGHT), G.night), float(-DAY), clear), float(-SMOG), SKY.dust))).sub(left).max(0).mul(smoothstep(0.05, 0.028, SKY.murk)).toVar();
      seen.assign(seen.mul(left.add(more)).sub(frame.rgb.mul(more).div(left.oneMinus())).div(left));
    });
    debt.assign(seen.min(0));
    return seen.max(0);
  })();
  m.mrtNode = mrt({ output: vec4((output as N).rgb.add(debt), (output as N).a) });
  return m;
}
