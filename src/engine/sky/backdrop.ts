import { BackSide, Mesh, NodeMaterial, SphereGeometry, type StorageTexture } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, mix, positionLocal, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from './clouds';
import { hash21, hash33, tile } from './noise';
import { cityGlow, skyRadiance } from './radiance';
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
  { far: 2500, towers: 640, low: 24, high: 190, giants: 0 },
  { far: 3300, towers: 400, low: 50, high: 430, giants: 0 },
  { far: 4700, towers: 150, low: 80, high: 640, giants: 0.1 },
  { far: 7200, towers: 90, low: 200, high: 1000, giants: 0.24 },
];

/** One row of distant towers with its lights. rgb is premultiplied by a. */
const skyline = (noise: StorageTexture, dir: N, row: Row, salt: number, sky: N): N => {
  const { far, towers } = row;
  const width = (Math.PI * 2 * far) / towers;
  const az: N = dir.z.atan(dir.x).div(Math.PI * 2).add(0.5).toVar();
  const y: N = cameraPosition.y.mul(0.9).add(dir.y.div(dir.xz.length().max(1e-3)).mul(far)).toVar();
  const slot: N = az.mul(towers).toVar();
  const px: N = dir.y.fwidth().mul(far).clamp(0.3, 60).toVar();
  const id: N = slot.floor().toVar();
  const at: N = slot.fract().sub(0.5).mul(width).toVar();
  const r: N = hash21(vec2(id, salt + 3)).toVar();
  const s: N = hash21(vec2(id, salt + 71)).toVar();
  const q: N = hash21(vec2(id, salt + 137)).toVar();
  // Districts: the city swells and thins along the shore.
  const swell: N = smoothstep(0.3, 0.68, tile(noise, vec2(az.mul(3), salt * 0.013), 0).r).toVar();
  const giant: N = q.lessThan(row.giants).select(float(1), float(0)).toVar();
  const height: N = mix(float(row.low), float(row.high), r.pow(2.2)).mul(swell.mul(0.85).add(0.2)).mul(giant.mul(0.75).add(1)).toVar();
  const rise: N = y.div(height).toVar();
  // Most are plain slabs, some step back once, a few run out in a spire; colossi lean in like ziggurats.
  const shy: N = s.mul(17).fract().toVar();
  const crownAt: N = shy.mul(0.25).add(0.62);
  const steps: N = shy.lessThan(0.5).select(float(1), rise.greaterThan(crownAt).select(shy.greaterThan(0.85).select(float(0.4), s.mul(0.25).add(0.6)), float(1)));
  const taper: N = mix(steps, rise.mul(7).floor().div(7).mul(-0.62).add(1), giant);
  const half: N = float(width).mul(mix(s.mul(0.24).add(0.24), float(0.5), giant)).mul(taper).toVar();
  const mask: N = smoothstep(px, px.negate(), at.abs().sub(half)).mul(smoothstep(px, px.negate(), y.sub(height))).toVar();
  const mast: N = smoothstep(px, 0, at.abs().sub(0.8)).mul(smoothstep(px, px.negate(), y.sub(height.mul(1.22)))).mul(shy.greaterThan(0.85).select(float(0.7), float(0)));
  const cover: N = mask.max(mast).mul(smoothstep(-8, 2, y)).toVar();

  // Lit rooms: grains a pixel or two wide, thinning out to an even glow where they get smaller than that.
  const pitch: N = vec2(7.5, 6.2);
  const win: N = vec2(at, y).div(pitch).toVar();
  const w: N = hash21(win.floor().add(vec2(id.mul(13).mod(911), salt))).toVar();
  const spot: N = smoothstep(0.62, 0.12, win.fract().sub(0.5).mul(vec2(1, 0.9)).length());
  const busy: N = hash21(vec2(id, win.y.div(5).floor().add(salt))).mul(0.5).add(0.09).mul(s.mul(0.8).add(0.5)).toVar();
  const grain: N = smoothstep(9, 3.5, px).toVar();
  const lit: N = mix(busy.mul(0.16), spot.mul(w.lessThan(busy).select(w.mul(61).fract().pow(5).mul(2.1).add(0.13), float(0))), grain).toVar();
  const tone: N = hash21(vec2(w.mul(977).floor(), 5)).toVar();
  const lamp: N = tone.lessThan(0.66).select(vec3(1, 0.56, 0.24), tone.lessThan(0.93).select(vec3(0.72, 0.9, 1), vec3(1, 0.22, 0.2)));
  // Streets and quays at the foot of it all: a bright, dirty orange seam.
  const quay: N = exp(y.max(0).div(-14)).mul(smoothstep(0.36, 0.75, tile(noise, vec2(az.mul(23), salt * 0.01 + 0.3), 0).r)).mul(0.5);
  const blink: N = smoothstep(0.7, 1, G.time.mul(1.3).add(r.mul(20)).sin()).toVar();
  const crown: N = height.mul(shy.greaterThan(0.85).select(float(1.22), float(1)));
  const beacon: N = vec3(1, 0.09, 0.04).mul(smoothstep(px.mul(1.4).add(1.5), 0, vec2(at, y.sub(crown)).length())).mul(blink).mul(height.greaterThan(90).select(float(1.4), float(0)));

  const air: N = exp(float(-far / 3400).mul(SKY.haze.mul(1.5).add(G.rain.mul(0.7)).add(0.55)).sub(exp(y.max(0).div(-70)).mul(0.35))).toVar();
  const glowing: N = lamp.mul(lit).mul(mask).add(vec3(1, 0.5, 0.2).mul(quay).mul(cover)).mul(G.night.mul(1.05).sub(0.12).max(0)).add(beacon.mul(G.night.mul(0.85).add(0.15)));
  const body: N = mix(sky, sky.mul(0.12).add(G.skyZenith.mul(0.1)), air);
  return vec4(body.mul(cover).add(glowing.mul(air.mul(1.1).add(0.12)).mul(1.5)), cover);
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
  return color.mul(inside).mul(strokes.mul(0.5).add(ring).add(0.12)).mul(lines).mul(flicker).mul(G.night.mul(G.night)).mul(SKY.haze.mul(0.09).add(0.075));
};

/** An orbital ring and the tether that hangs from it. */
const megastructure = (dir: N, pixel: N): N => {
  const axis: N = vec3(0.46, 0.64, 0.615).normalize();
  const lane: N = dir.dot(axis).sub(0.24).toVar();
  const along: N = dir.x.mul(2.1).sub(dir.z).toVar();
  const strand = (at: number, w: number) => smoothstep(pixel.mul(1.2).add(w), pixel.mul(0.3).add(w * 0.4), lane.sub(at).abs());
  const segments: N = smoothstep(0.1, 0.16, along.mul(60).fract()).mul(0.35).add(0.65);
  const ring: N = strand(0, 0.0022).mul(segments).add(strand(0.0065, 0.0007).mul(0.6));
  const sparks: N = smoothstep(0.93, 1, along.mul(420).add(G.time.mul(0.6)).sin()).mul(strand(0.0065, 0.0009)).mul(G.night);
  const tether: N = vec2(-0.55, -0.835);
  const side: N = dir.x.mul(tether.y).sub(dir.z.mul(tether.x)).abs().toVar();
  const ahead: N = smoothstep(0, 0.2, dir.x.mul(tether.x).add(dir.z.mul(tether.y)));
  const cable: N = smoothstep(pixel.mul(1.1).add(0.0004), 0, side).mul(ahead).mul(smoothstep(0.002, 0.0, lane.max(0)));
  const climber: N = smoothstep(0.965, 1, dir.y.mul(26).sub(G.time.mul(0.12)).fract().sub(0.5).abs().mul(-2).add(1)).mul(cable);
  const tone: N = mix(G.skyZenith.mul(0.9).add(G.skyHorizon.mul(0.35)), vec3(0.42, 0.62, 0.8).mul(0.22), G.night);
  return tone.mul(ring.mul(0.55).add(cable.mul(0.5))).add(vec3(0.5, 0.9, 1).mul(sparks.add(climber.mul(1.4))).mul(0.5)).mul(smoothstep(0.03, 0.2, dir.y)).mul(SKY.haze.mul(-0.75).add(1));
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
        const beyond: N = megastructure(dir, pixel).mul(air).mul(clear).toVar();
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
        color.addAssign(cityGlow(noise, dir, 0));
        color.addAssign(adverts(noise, dir).mul(smoothstep(-0.05, 0, dir.y)));
        If(dir.y.lessThan(0.3), () => {
          const mist: N = color.toVar();
          [...ROWS].reverse().forEach((row, i) => {
            const s: N = skyline(noise, dir, row, i * 211, mist).toVar();
            color.assign(color.mul(s.a.oneMinus()).add(s.rgb));
          });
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
