import { AdditiveBlending, DoubleSide, Mesh, NodeMaterial, type PerspectiveCamera, PlaneGeometry, type Scene, type StorageTexture, Vector3 } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, instanceIndex, max, mix, screenSize, smoothstep, uniform, uv, varying, vec2, vec3, vec4, vertexIndex } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22, hash33, tile } from '../sky/noise';
import { SKY } from '../sky/skyState';
import type { Roofs } from './roofs';

const F = Fn as N;
const u = uniform as N;

/** A quad with corners at ±0.5 whose fragments only ever add light. */
function lightMaterial(name: string): NodeMaterial {
  const m = new NodeMaterial();
  m.name = name;
  m.transparent = true;
  m.depthWrite = false;
  m.lights = false;
  m.fog = false;
  m.blending = AdditiveBlending;
  m.side = DoubleSide;
  m.forceSinglePass = true;
  return m;
}

const HIDDEN: N = vec4(0, 0, -2, 1);
/** The corner both triangles of a quad begin with. What it finds out goes for the whole quad, so a drop looks up its light once. */
const FIRST = 1;
const first: N = vertexIndex.equal(FIRST);
const perDrop = (): N => (varying as N)(vec3(0)).setInterpolation('flat');
/** Share of a splash's clock its droplets fly, as a divisor. */
const CROWN = 9;
/** Metres within which lamps light drops one by one, and how many of them do. */
const LAMPS = 18;
const FEW = 5;
/** Metres a second that rain falls. */
const FALL = 9;
/** Seconds the shutter stays open. */
const SHUTTER = 1 / 50;
/** Moments of rain a still goes round, how many of them have any, and the seconds between them. */
export const SHOWERS = 16;
const SEEN = 4;
const BETWEEN = 0.137;
/** Strength below which there is no rain worth drawing. */
const FAINT = 0.0166;
const seedOf = (salt: number): N => hash33(vec3(float(instanceIndex.mod(4096)), float(instanceIndex.div(4096)).add(salt), salt * 1.7));

/**
 * Clip-space ribbon from a to b. Two pixels wide at least, so that a tent across it lights every pixel row alike and a thin line stays unbroken.
 * `thin`: share of that width the drop really fills.
 */
const ribbon = (a: N, b: N, width: N, pixel: N, t: N, s: N): { clip: N; thin: N } => {
  const pa: N = cameraViewMatrix.mul(vec4(a, 1)).xyz.toVar();
  const pb: N = cameraViewMatrix.mul(vec4(b, 1)).xyz.toVar();
  const at: N = mix(pa, pb, t).toVar();
  const side: N = pb.sub(pa).cross(at).normalize();
  const px: N = at.z.negate().max(0.1).mul(pixel).toVar();
  const w: N = max(width, px.mul(2)).toVar();
  return { clip: cameraProjectionMatrix.mul(vec4(at.add(side.mul(w.mul(s))), 1)), thin: width.div(w) };
};

/** Drops out of the picture need no light. */
const inPicture = (p: N): N => {
  const at: N = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1))).toVar();
  return at.w.greaterThan(0).and(at.xy.abs().lessThan(at.w.mul(1.2)).all());
};

/** Brightness across a ribbon. */
const tent = (): N => uv().x.sub(0.5).abs().mul(-2).add(1);

/** Falling streaks, splashes where they land, and drips from the eaves. */
export class Rain {
  private readonly parts: { mesh: Mesh; count: number; strength: N }[] = [];
  private readonly view: N = u(0.6);
  /** Radians per pixel. */
  private readonly pixel: N = this.view.div(screenSize.y);
  /** Distance fallen by a drop since the start. */
  private readonly fallen: N = u(new Vector3());
  private readonly ahead: N = u(new Vector3());
  /** Seconds a still has moved the rain on. */
  private later = 0;
  /** Half-size of the box of far streaks; moves in octaves so zooming does not stir the rain. */
  private readonly reach: N = u(64);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly noise: StorageTexture,
    private readonly roofs: Roofs,
  ) {
    this.add(scene, this.streaks(false), 40000);
    this.add(scene, this.streaks(true), 30000);
    this.add(scene, this.splashes(), 6000);
    this.add(scene, this.drips(), 2600);
  }

  private add(scene: Scene, m: NodeMaterial, count: number): void {
    const quad = new PlaneGeometry(1, 1);
    quad.setIndex([FIRST, 0, 2, FIRST, 2, 3]);
    const mesh = new Mesh(quad, m);
    mesh.count = count;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 40;
    mesh.name = m.name;
    scene.add(mesh);
    this.parts.push({ mesh, count, strength: m.userData.strength });
  }

  /** Light a drop catches: at night little but the lamps near it, by day the sky and the sun behind it. `lamps`: street lamps and signs one by one. */
  private light(p: N, lamps = true): N {
    const toEye: N = cameraPosition.sub(p).normalize();
    const back: N = toEye.dot(G.sunDir).negate().max(0).pow(6).mul(0.5).add(0.05);
    const glow: N = vec3(0).toVar();
    if (lamps) {
      const gap: N = cameraPosition.distance(p);
      If(gap.lessThan(LAMPS), () => {
        glow.assign(this.gi.lamps.air(p, toEye.negate(), float(0.4), FEW).mul(smoothstep(LAMPS, LAMPS * 0.6, gap)).mul(9));
      });
    }
    return this.gi.inscatter(p).mul(lamps ? 0.2 : 5).add(glow).add(G.skyHorizon.mul(G.night.mul(-0.29).add(0.3))).add(G.sunColor.mul(back).mul(0.3)).add(vec3(0.6, 0.7, 1).mul(G.flash).mul(0.6));
  }

  private streaks(far: boolean): NodeMaterial {
    const m = lightMaterial(far ? 'rain-far' : 'rain-near');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = perDrop();
    m.vertexNode = F(() => {
      const r: N = seedOf(far ? 11 : 3).toVar();
      const s: N = seedOf(far ? 29 : 17).toVar();
      const half: N = far ? this.reach : float(9);
      const tall: N = far ? half.mul(1.1) : float(13);
      const size: N = vec3(half.mul(2), tall, half.mul(2)).toVar();
      const centre: N = cameraPosition.add(this.ahead.mul(half.mul(far ? 1.15 : 0.7))).toVar();
      const low: N = far ? centre.y.sub(tall.mul(0.5)).max(0) : cameraPosition.y.sub(6).max(0);
      const speed: N = s.x.mul(0.35).add(0.85);
      const drift: N = this.fallen.mul(vec3(1, speed, 1));
      const origin: N = vec3(centre.x.sub(half), low, centre.z.sub(half)).toVar();
      const p: N = r.mul(size).add(drift).sub(origin).mod(size).add(origin).toVar();
      const v: N = vec3(G.wind.x.mul(0.75), speed.mul(-FALL), G.wind.y.mul(0.75)).normalize();
      const dist: N = p.sub(cameraPosition).length().toVar();
      const length: N = speed.mul(FALL * SHUTTER).max(dist.mul(this.pixel).mul(s.y.mul(5).add(5))).toVar();
      const { clip, thin } = ribbon(p, p.sub(v.mul(length)), float(0.0045), this.pixel, uv().y, uv().x.sub(0.5));
      const open: N = p.y.sub(length).greaterThan(this.roofs.at(p.xz).add(0.05));
      const fade: N = exp(dist.mul(G.fogDensity).mul(-1.4)).mul(smoothstep(1.2, 3.2, dist));
      // Gusts drive the rain in sheets.
      const sheet: N = smoothstep(0.34, 0.68, tile(this.noise, p.xz.sub(SKY.drift.mul(1.6)).div(far ? 310 : 74), 0).r).mul(0.8).add(0.75);
      const seen: N = thin.mul(far ? 8 : 2).min(1).mul(s.z.pow(4).mul(0.85).add(0.15)).mul(sheet);
      const shown: N = open.and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(this.light(p, !far).mul(fade).mul(seen).mul(strength));
      });
      tone.assign(lit);
      return shown.select(clip, HIDDEN);
    })();
    const along: N = uv().y;
    m.colorNode = vec4(tone.mul(smoothstep(0, 0.25, along).mul(smoothstep(1, 0.5, along)).mul(tent()).mul(0.85)), 1);
    return m;
  }

  /** Droplets thrown up where a drop lands, for a frame or two, wherever a lamp catches them. */
  private splashes(): NodeMaterial {
    const m = lightMaterial('rain-splash');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = perDrop();
    const life: N = varying(float(0));
    const seed: N = varying(vec3(0));
    m.vertexNode = F(() => {
      const r: N = seedOf(41).toVar();
      const clock: N = G.time.mul(r.y.mul(1.6).add(1.6)).add(r.x.mul(9)).toVar();
      const age: N = clock.fract().toVar();
      const j: N = hash22(vec2(float(instanceIndex), clock.floor().mod(83))).toVar();
      const half = 17;
      const centre: N = cameraPosition.xz.add(this.ahead.xz.mul(half * 0.75)).toVar();
      const xz: N = centre.add(j.sub(0.5).mul(half * 2)).toVar();
      const y: N = this.roofs.at(xz).toVar();
      const dist: N = vec3(xz.x, y, xz.y).sub(cameraPosition).length().toVar();
      const real: N = j.x.mul(29).fract().pow(3).mul(0.13).add(0.03).toVar();
      const size: N = real.max(dist.mul(this.pixel).mul(4)).toVar();
      const base: N = cameraViewMatrix.mul(vec4(xz.x, y.add(0.015), xz.y, 1)).xyz;
      const corner: N = vec3(uv().x.sub(0.5).mul(1.6), uv().y, 0).mul(size);
      life.assign(age.mul(CROWN));
      seed.assign(vec3(j, r.x));
      const at: N = vec3(xz.x, y.add(0.1), xz.y).toVar();
      const shown: N = y.lessThan(cameraPosition.y.add(0.5)).and(dist.lessThan(LAMPS)).and(age.lessThan(1 / CROWN)).and(inPicture(at)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(this.gi.lamps.air(at, at.sub(cameraPosition).normalize(), float(0.3), FEW).mul(smoothstep(LAMPS, LAMPS * 0.6, dist)).mul(9));
      });
      tone.assign(lit.mul(strength).mul(real.div(size).pow(1.5)));
      return shown.select(cameraProjectionMatrix.mul(vec4(base.add(corner), 1)), HIDDEN);
    })();
    m.colorNode = F(() => {
      const p: N = vec2(uv().x.sub(0.5).mul(1.6), uv().y).toVar();
      const sum: N = float(0).toVar();
      for (let i = 0; i < 4; i++) {
        const q: N = seed.mul(vec3(17 + i * 5.3, 31 + i * 7.9, 11 + i * 3.7)).fract().toVar();
        // The stretch of its path a droplet covers while the shutter is open.
        const aim: N = vec2(q.x.sub(0.5).mul(1.1), q.y.mul(0.5).add(0.4)).toVar();
        const from: N = aim.mul(life.mul(0.55).add(0.06)).toVar();
        const along: N = aim.mul(0.36).toVar();
        const t: N = p.sub(from).dot(along).div(along.dot(along)).clamp(0, 1).toVar();
        const off: N = p.sub(from).sub(along.mul(t)).length().div(q.z.mul(0.035).add(0.03));
        sum.addAssign(exp(off.mul(off).negate()).mul(t.mul(-0.7).add(1)).mul(q.z.mul(0.8).add(0.2)));
      }
      return vec4(tone.mul(sum).mul(life.oneMinus().max(0)), 1);
    })();
    return m;
  }

  private drips(): NodeMaterial {
    const m = lightMaterial('rain-drip');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = perDrop();
    m.vertexNode = F(() => {
      const r: N = seedOf(61).toVar();
      const s: N = seedOf(67).toVar();
      const half = 16;
      // Fixed spots in the world, wrapped around the viewer.
      const origin: N = cameraPosition.xz.add(this.ahead.xz.mul(half * 0.7)).sub(half);
      const xz: N = r.xy.mul(half * 2).sub(origin).mod(half * 2).add(origin).toVar();
      const a: N = s.x.mul(6.2832);
      const out: N = vec2(a.cos(), a.sin());
      const eave: N = this.roofs.at(xz).toVar();
      const at: N = xz.add(out.mul(0.75)).toVar();
      const ground: N = this.roofs.at(at).toVar();
      const height: N = eave.sub(0.35).sub(ground).toVar();
      const t: N = G.time.mul(s.y.mul(0.5).add(0.6)).add(s.z.mul(20)).fract().mul(1.4).toVar();
      const y: N = eave.sub(0.35).sub(t.mul(t).mul(4.9)).toVar();
      const p: N = vec3(at.x, y, at.y).toVar();
      const stretch: N = t.mul(9.8 * SHUTTER).add(0.03);
      const { clip, thin } = ribbon(p, p.add(vec3(0, stretch, 0)), float(0.011), this.pixel, uv().y, uv().x.sub(0.5));
      const dist: N = p.sub(cameraPosition).length();
      const shown: N = height.greaterThan(1.2).and(y.greaterThan(ground)).and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(this.light(p).mul(strength).mul(thin.mul(3).min(1)).mul(smoothstep(half * 1.6, half * 0.8, dist)));
      });
      tone.assign(lit);
      return shown.select(clip, HIDDEN);
    })();
    m.colorNode = vec4(tone.mul(tent()).mul(smoothstep(0, 0.2, uv().y)).mul(uv().y.oneMinus()), 1);
    return m;
  }

  /**
   * For a still, which goes round `SHOWERS` moments: rain at a few of them, `BETWEEN` seconds apart, and none at the others.
   * Single drops are too quick to show at their full brightness.
   */
  shower(moment: number): void {
    const later = Math.min(moment, SEEN - 1) * BETWEEN;
    this.fall(later - this.later);
    this.later = later;
    for (const p of this.parts) p.mesh.visible = moment < SEEN && p.strength.value > FAINT;
  }

  private fall(dt: number): void {
    const fall = this.fallen.value as Vector3;
    fall.x += G.wind.value.x * 0.75 * dt;
    fall.y -= FALL * dt;
    fall.z += G.wind.value.y * 0.75 * dt;
    // The longest box is a few hundred metres; wrap well before precision suffers.
    if (fall.y < -60000) fall.y += 60000;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const rain = G.rain.value as number;
    const wet = G.wet.value as number;
    this.fall(dt);
    this.later = 0;
    this.view.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    const ahead = camera.getWorldDirection(this.ahead.value as Vector3);
    const hit = ahead.y < -0.05 ? camera.position.y / -ahead.y : 120;
    this.reach.value = 2 ** Math.round(Math.log2(Math.min(200, Math.max(24, hit * 0.62))));
    const shares = [rain, rain, rain, Math.max(0, wet - 0.25)];
    this.parts.forEach((p, i) => {
      const k = shares[i]!;
      p.mesh.count = Math.max(1, Math.floor(p.count * Math.min(1, k * 0.95 + 0.05)));
      p.strength.value = Math.min(1, k * 3) * (0.55 + 0.45 * k);
      p.mesh.visible = p.strength.value > FAINT;
    });
  }
}
