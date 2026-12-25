import { BackSide, Mesh, NodeMaterial, SphereGeometry, type StorageTexture } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, mix, positionLocal, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import type { Clouds } from './clouds';
import { hash21, hash33, tile } from './noise';
import { skyRadiance } from './radiance';
import { SKY } from './skyState';

const F = Fn as N;
/** Distance of the skyline in metres. */
const FAR = 2300;

const stars = (dir: N, pixel: N): N => {
  const turn: N = G.hour.mul(Math.PI / 12);
  const c: N = turn.cos();
  const s: N = turn.sin();
  const q: N = vec3(dir.x.mul(c).sub(dir.y.mul(s)), dir.x.mul(s).add(dir.y.mul(c)), dir.z).mul(46).toVar();
  const cell: N = q.floor().toVar();
  const r: N = hash33(cell.add(200)).toVar();
  const at: N = cell.add(r.mul(0.6).add(0.2));
  const off: N = q.sub(at).sub(q.normalize().mul(q.sub(at).dot(q.normalize()))).length();
  const size: N = pixel.mul(46);
  const twinkle: N = G.time.mul(r.y.mul(3).add(1.2)).add(r.z.mul(40)).sin().mul(0.3).add(0.7);
  const bright: N = r.x.mul(r.y).pow(5).mul(26).add(0.05);
  return mix(vec3(0.6, 0.78, 1), vec3(1, 0.82, 0.66), r.z).mul(smoothstep(size.mul(1.5), 0, off)).mul(bright).mul(twinkle);
};

const moonDisc = (noise: StorageTexture, dir: N): N => {
  const m: N = SKY.moonPos;
  const side: N = m.cross(vec3(0, 1, 0)).normalize();
  const up: N = side.cross(m);
  const R = 0.05;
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

/** One row of distant towers. rgb is premultiplied by a. */
const skyline = (dir: N, layer: number, sky: N): N => {
  const flat: N = dir.xz.length().max(1e-3);
  const dist = FAR + layer * 500;
  const y: N = cameraPosition.y.mul(0.9).add(dir.y.div(flat).mul(dist)).toVar();
  const x: N = dir.z.atan(dir.x).mul(dist).add(9000 + layer * 777).toVar();
  const px: N = x.dFdx().abs().add(x.dFdy().abs()).clamp(0.2, 40).toVar();
  const width = 34 + layer * 14;
  const id: N = x.div(width).floor().toVar();
  const at: N = x.div(width).fract().sub(0.5).mul(width).toVar();
  const r: N = hash21(vec2(id, 3 + layer * 5)).toVar();
  const s: N = hash21(vec2(id, 71 + layer * 9)).toVar();
  const cluster: N = smoothstep(0.35, 0.95, id.mul(0.09 - layer * 0.02).add(layer * 2.3).sin().mul(id.mul(0.031).sin()).mul(0.5).add(0.62));
  const height: N = r.mul(r).mul(150 + layer * 70).add(14).mul(cluster).add(layer * 10).toVar();
  const half: N = float(width).mul(s.mul(0.24).add(0.2)).mul(y.greaterThan(height.mul(0.72)).select(s.mul(0.4).add(0.5), float(1))).toVar();
  const mask: N = smoothstep(px, px.negate(), at.abs().sub(half)).mul(smoothstep(1.6, -1.6, y.sub(height))).toVar();
  const spire: N = smoothstep(px, 0, at.abs().sub(0.8)).mul(smoothstep(2, -2, y.sub(height.mul(1.28)))).mul(r.greaterThan(0.6).select(float(1), float(0)));
  const cover: N = mask.max(spire.mul(0.8)).mul(smoothstep(-6, 4, y)).toVar();

  const win: N = vec2(at.div(4.6).add(id.mul(17)), y.div(5.2)).toVar();
  const w: N = hash21(win.floor().add(id.mul(3))).toVar();
  const pane: N = smoothstep(0.5, 0.3, win.x.fract().sub(0.5).abs()).mul(smoothstep(0.5, 0.25, win.y.fract().sub(0.5).abs()));
  const hue: N = hash21(vec2(id, 19)).toVar();
  const lamp: N = mix(vec3(1, 0.62, 0.3), hue.greaterThan(0.72).select(vec3(1, 0.2, 0.62), vec3(0.25, 0.9, 1)), smoothstep(0.55, 0.62, hue));
  const lights: N = lamp.mul(pane).mul(w.greaterThan(r.mul(0.2).add(0.74)).select(w, float(0))).mul(G.night).mul(0.5);
  const blink: N = smoothstep(0.75, 1, G.time.mul(1.6).add(r.mul(20)).sin());
  const beacon: N = vec3(1, 0.1, 0.06).mul(smoothstep(px.mul(1.6).add(1.6), 0, vec2(at, y.sub(height.mul(r.greaterThan(0.6).select(float(1.28), float(1))))).length())).mul(blink).mul(G.night.mul(0.9).add(0.1)).mul(2.2);

  // Haze pools at the water line and thickens with distance.
  const air: N = float(0.45 + layer * 0.17).add(SKY.haze.mul(0.4)).add(exp(y.max(0).mul(-0.022)).mul(0.4)).clamp(0, 0.985).toVar();
  const body: N = mix(sky.mul(0.32), sky, air).add(lights.mul(air.oneMinus()).mul(1.5));
  return vec4(body.mul(cover).add(beacon.mul(air.oneMinus())), cover);
};

/** Light adverts standing in the haze above the skyline. */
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
        const beyond: N = stars(dir, pixel).mul(SKY.stars).add(megastructure(dir, pixel)).mul(air).mul(clear).toVar();
        const sunCos: N = dir.dot(SKY.sunPos).toVar();
        const sunArc: N = sunCos.clamp(-1, 1).oneMinus().mul(2).sqrt().toVar();
        const veil: N = clear.mul(0.94).add(0.06);
        const strata: N = smoothstep(-0.2, 0.55, dir.y.mul(230).sin().add(dir.y.mul(26)));
        beyond.addAssign(SKY.sunDisc.mul(smoothstep(0.034, 0.031, sunArc)).mul(strata.mul(0.75).add(0.25)).mul(veil).mul(SKY.haze.mul(-0.7).add(1)));
        beyond.addAssign(moonDisc(noise, dir).mul(clear.mul(0.9).add(0.1)).mul(SKY.haze.mul(-0.6).add(1)).mul(smoothstep(-0.02, 0.08, dir.y)));
        const flash: N = exp(dir.sub(SKY.strike.normalize()).length().mul(-2.2)).mul(G.flash).mul(3.2);
        color.assign(base.mul(clear).add(beyond).add(cloud.rgb).add(vec3(0.62, 0.72, 1).mul(flash).mul(cloud.a.mul(0.9).add(0.1))));
        color.addAssign(adverts(noise, dir).mul(smoothstep(-0.05, 0, dir.y)));
        for (const layer of [2, 1, 0]) {
          const s: N = skyline(dir, layer, base).toVar();
          color.assign(color.mul(s.a.oneMinus()).add(s.rgb));
        }
      });
      return vec4(color.max(0), 1);
    })();
    this.mesh = new Mesh(new SphereGeometry(1, 48, 24), m);
    this.mesh.name = 'sky';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000;
  }
}
