import { NodeMaterial, type StorageTexture, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, dot, exp, float, Fn, If, mix, mrt, normalGeometry, output, positionGeometry, positionWorld, property, reflect, screenSize, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from '../sky/clouds';
import { hash21, hash33, tile } from '../sky/noise';
import { skyRadiance } from '../sky/radiance';
import { SKY } from '../sky/skyState';
import { REACH, Skin, TALLEST } from './kit';
import { NAMES } from './names';

const F = Fn as N;
/** Metres along a ray to the sun at which the map of heights is asked. */
const STEPS = [5, 12, 23, 40, 66, 105, 165] as const;
/** Haze between here and there on top of the frame's own, per metre: nothing over there may compete with the town. */
const VEIL = 0.0007;

/** Metres over which smog takes two thirds of what is left of a mass: thinner than the frame's, or nothing would be. */
const SMOG = 380;
/** The part of a colour below zero, which three.js would cut off. It takes back some of the fog that the frame adds. */
const debt: N = property('vec3', 'farShoreDebt');

const linear = (c: N): N => c.mul(c.mul(c.mul(0.305306011).add(0.682171111)).add(0.012522878));
const flag = (c: N): N => c.select(float(1), float(0));
const is = (skin: N, ...any: Skin[]): N => any.map((k) => skin.equal(k)).reduce((a: N, b: N) => a.or(b));
/** 1 inside ±`half` of the middle of a cell, with edges as soft as a pixel. */
const inside = (x: N, half: N | number, soft: N): N => smoothstep(soft.add(half), float(half).sub(soft), x);

/** Everything on the far shore: storeys, windows, steel, roads and lamps drawn on plain bodies. */
export function facadeMaterial(noise: StorageTexture, clouds: Clouds, fog: Fog, heights: Texture, names: Texture, away: N): NodeMaterial {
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
      p.addAssign(normalGeometry.mul(lampSize.sub(own.z).mul(Math.sqrt(3) / 2)));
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
      glow.assign(tint.mul(seed.div(255)).mul(share).mul(beat).mul(40));
      albedo.assign(vec3(0.1));
    })
      .ElseIf(is(skin, Skin.flats, Skin.offices, Skin.glass, Skin.piers).and(top.not()), () => {
        const flats: N = is(skin, Skin.flats).toVar();
        const curtain: N = is(skin, Skin.glass).toVar();
        const piers: N = is(skin, Skin.piers).toVar();
        const use: N = hash33(vec3(seed, 3, 19)).toVar();
        const small: N = id.z.mul(-0.55).add(1);
        const pitch: N = flats.select(use.x.mul(1.2).add(2.9), curtain.select(float(1.9), use.x.mul(1.4).add(3.4))).mul(small);
        const storey: N = flats.select(float(3), float(3.9));
        const grid: N = vec2(wall.x.div(pitch).round().max(1), wall.y.div(storey).round().max(1)).toVar();
        const size: N = wall.div(grid).toVar();
        const cell: N = at.div(size).toVar();
        const c: N = cell.floor().toVar();
        const f: N = cell.fract().sub(0.5).toVar();
        const s: N = soft.div(size).mul(0.6).toVar();
        const half: N = flats.select(vec2(use.y.mul(0.14).add(0.24), 0.25), curtain.select(vec2(0.465, 0.44), piers.select(vec2(0.31, 0.38), vec2(0.485, 0.27)))).toVar();
        const seen: N = inside(f.x.abs(), half.x, s.x).mul(inside(f.y.abs(), half.y, s.y)).toVar();
        // Pixels that take in whole windows see their mean.
        const blurred: N = smoothstep(0.5, 1.1, s.x.max(s.y)).toVar();
        const mean: N = half.x.mul(half.y).mul(4);
        const open: N = mix(seen, mean, blurred).toVar();
        const own2: N = hash33(vec3(c, name)).toVar();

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
          const busy: N = use.y.pow(1.6).mul(smoothstep(0.34, 0.68, tile(noise, vec2(P.x.div(290), P.z.div(290)), 0).g).mul(1.1).add(0.12)).mul(0.75).add(0.02).toVar();
          const across: N = at.x.div(wall.x).sub(0.5);
          const run: N = floorR.x.lessThan(busy).and(across.sub(floorR.y.sub(0.5).mul(0.8)).abs().lessThan(floorR.z.mul(0.4).add(0.08)));
          const single: N = own2.x.lessThan(busy.mul(0.75).add(0.03));
          const stairs: N = c.x.equal(use.z.mul(grid.x).floor()).and(use.x.lessThan(0.3));
          const on: N = flats.select(flag(single).mul(own2.y.pow(3).mul(1.1).add(0.13)), flag(run.or(own2.x.lessThan(0.015))).mul(own2.y.mul(0.25).add(0.4))).max(flag(stairs).mul(0.3)).toVar();
          const lampR: N = flats.select(own2.z, use.z.mul(5).fract());
          const tone: N = lampR.lessThan(0.55).select(vec3(1, 0.58, 0.28), lampR.lessThan(0.86).select(vec3(1, 0.82, 0.58), vec3(0.68, 0.86, 1)));
          // Blocks reached by open galleries show a lamp on every floor.
          const gallery: N = flag(flats.and(use.z.greaterThan(0.62))).mul(inside(f.y.sub(0.36).abs(), 0.05, s.y)).mul(inside(f.x.abs(), 0.3, s.x)).mul(flag(bay.greaterThan(0.45)));
          // Ceilings are brighter than floors.
          const room: N = f.y.mul(0.9).add(0.95);
          const shops: N = flag(c.y.lessThan(1)).mul(flag(hash21(vec2(c.x.div(2).floor(), name)).lessThan(0.4)));
          glow.addAssign(tone.mul(mix(open.mul(on).mul(room), busy.mul(mean).mul(0.2), blurred)).add(vec3(0.72, 0.95, 0.86).mul(gallery).mul(0.3)).add(vec3(1, 0.66, 0.36).mul(shops).mul(open.max(0.3)).mul(0.7)).mul(rail.mul(-0.6).add(1)));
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
        const c: N = vec2(at.x.div(top.select(float(12.4), wall.x.greaterThan(8).select(float(6.1), float(2.45)))), at.y.div(top.select(float(2.45), float(2.6)))).toVar();
        // Boxes of one line stand together, more or less.
        const stray: N = hash21(c.floor().add(vec2(name, seed))).toVar();
        const r: N = stray.lessThan(0.4).select(stray.mul(2.5), hash21(vec2(c.x.div(3).floor().add(name), seed))).toVar();
        const one: N = r.lessThan(0.3).select(vec3(0.17, 0.034, 0.026), r.lessThan(0.55).select(vec3(0.035, 0.075, 0.14), r.lessThan(0.72).select(vec3(0.055, 0.105, 0.085), r.lessThan(0.84).select(vec3(0.27, 0.26, 0.24), vec3(0.26, 0.115, 0.035)))).mul(stray.mul(0.6).add(0.7)));
        const seam: N = c.fract().sub(0.5).abs();
        albedo.assign(one.mul(inside(seam.x.max(seam.y), 0.47, soft.x.max(soft.y).mul(0.3)).mul(0.55).add(0.45)));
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
    albedo.mulAssign(G.wet.mul(top.select(float(-0.45), float(-0.18))).add(1));

    const crowd: N = heightAt(P.xz.add(nn.xz.mul(22)), 4.5).toVar();
    const closed: N = smoothstep(-12, 34, crowd.sub(P.y)).toVar();
    const open: N = closed.mul(-0.78).add(1).mul(smoothstep(-2, 12, P.y).mul(0.3).add(0.7)).toVar();
    const light: N = skyIrradiance(nn).mul(open).toVar();
    const L: N = G.sunDir;
    const facing: N = nn.dot(L).max(0).toVar();
    const direct: N = vec3(0).toVar();
    If(facing.greaterThan(0).and(G.night.lessThan(0.98)), () => {
      const from: N = P.add(nn.mul(2.2)).toVar();
      const hidden: N = float(0).toVar();
      for (const t of STEPS) {
        const q: N = from.add(L.mul(t));
        hidden.assign(hidden.max(smoothstep(-1, 1 + t * 0.05, heightAt(q.xz, Math.max(0, Math.log2(t / 22))).sub(q.y))));
      }
      direct.assign(G.sunColor.mul(clouds.shadow(P)).mul(hidden.oneMinus()).mul(1 / Math.PI));
    });
    light.addAssign(direct.mul(facing));
    // The sunlit ground lights what stands on it.
    light.addAssign(G.sunColor.mul(L.y.max(0)).mul(nn.y.mul(-0.5).add(0.5)).mul(0.03).mul(open));
    // Street lamps wash the feet of the houses, district by district.
    const district: N = smoothstep(0.36, 0.66, tile(noise, P.xz.div(620), 0).r).toVar();
    light.addAssign(mix(vec3(1, 0.5, 0.2), vec3(0.75, 0.9, 1), smoothstep(0.55, 0.6, tile(noise, P.xz.div(480).add(0.4), 0).g)).mul(exp(P.y.sub(3).max(0).div(-9))).mul(district.mul(0.8).add(0.2)).mul(lights).mul(1.7));
    light.addAssign(vec3(0.86, 0.94, 1).mul(id.w).mul(exp(P.y.div(-55))).mul(smoothstep(0.36, 0.7, tile(noise, vec2(P.x.add(P.y.mul(0.3)), P.z).div(97), 0).g).mul(1.1).add(0.1)).mul(lights).mul(0.5));

    const color: N = albedo.mul(light).toVar();
    If(glass.greaterThan(0.002).or(top.and(G.wet.greaterThan(0.1))), () => {
      const normal: N = nn.add(vec3(pane.x, pane.y, pane.x)).normalize().toVar();
      const R: N = reflect(V, normal).toVar();
      const fresnel: N = mirror.add(mirror.oneMinus().mul(dot(V, normal).abs().oneMinus().pow(5))).toVar();
      const shown: N = skyRadiance(vec3(R.x, R.y.abs().max(0.02), R.z)).mul(closed.mul(-0.75).add(1)).toVar();
      shown.addAssign(direct.mul(Math.PI).mul(smoothstep(0.9988, 0.9999, R.dot(L))).mul(3));
      const share2: N = top.select(G.wet.mul(0.35), glass).toVar();
      color.assign(mix(color, color.mul(top.select(float(1), float(0.1))).add(shown.mul(fresnel)), share2));
    });
    const lit: N = glow.mul(lights).mul(SKY.dust.mul(-0.35).add(0.58)).toVar();

    // Air: masses pale by day and sink into the dark by night; lights carry further.
    const thick: N = SKY.haze.min(0.4).mul(VEIL);
    const kept: N = exp(far.sub(150).max(0).mul(thick).negate()).toVar();
    const level: N = vec3(V.x, 0.012, V.z).normalize();
    const air: N = skyRadiance(level).toVar();
    const seen: N = mix(air, color, kept).add(lit.mul(kept.sqrt())).toVar();
    // Not in the sea's mirror, whose eye is under water.
    If(SKY.dust.greaterThan(0).and(cameraPosition.y.greaterThan(0)), () => {
      const smog: N = fog.before(P).toVar();
      const left: N = smog.a.clamp(0.01, 0.99).toVar();
      const more: N = exp(far.div(-SMOG)).mul(SKY.dust).sub(left).max(0).toVar();
      seen.assign(seen.mul(left.add(more)).sub(smog.rgb.mul(more).div(left.oneMinus())).div(left));
    });
    debt.assign(seen.min(0));
    return seen.max(0);
  })();
  m.mrtNode = mrt({ output: vec4((output as N).rgb.add(debt), (output as N).a) });
  return m;
}
