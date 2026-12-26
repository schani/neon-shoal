import { type Mesh, type NodeMaterial, type PerspectiveCamera, type Scene, type StorageTexture, Vector3 } from 'three/webgpu';
import { cameraPosition, exp, float, Fn, If, smoothstep, uniform, uv, vec3, vec4 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';
import { SKY } from '../sky/skyState';
import { blown } from '../vehicles/wash';
import { caught, FAINT, first, HIDDEN, inPicture, lightMaterial, perDrop, pixel, ribbon, seedOf, SHUTTER, swarm, tent, view } from './drops';
import type { Roofs } from './roofs';

const F = Fn as N;
const u = uniform as N;

/** Metres a second that rain falls. */
const FALL = 9;
/** How fast wind drives it sideways at most, which slants it by less than 10 degrees, and the wind that gets it half as far. */
const ASIDE = 1.5;
const BREEZE = 2.5;
/** Lamps that light a near and a far drop. */
const LAMPS = [4, 2] as const;
/** Moments of rain a still goes round, how many of them have any, and the seconds between them. */
export const SHOWERS = 16;
const SEEN = 4;
const BETWEEN = 0.137;
/** How much brighter drops are in a still, where each has only one of its many exposures to show in. */
const BRIEF = 3;

/** Falling streaks. */
export class Rain {
  private readonly parts: { mesh: Mesh; count: number; strength: N }[] = [];
  /** Distance fallen by a drop since the start. */
  private readonly fallen: N = u(new Vector3());
  private readonly ahead: N = u(new Vector3());
  /** Metres a second sideways. */
  private readonly aside: N = u(new Vector3());
  /** How brightly drops show in the live view. */
  private might = 0;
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
    this.add(scene, this.streaks(true), 26000);
  }

  private add(scene: Scene, m: NodeMaterial, count: number): void {
    const mesh = swarm(m, count);
    scene.add(mesh);
    this.parts.push({ mesh, count, strength: m.userData.strength });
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
      const gust: N = blown(p).toVar();
      p.addAssign(gust.mul(vec3(2.2, 0.6, 2.2)));
      const v: N = this.aside.sub(vec3(0, speed.mul(FALL), 0)).add(gust.mul(FALL * 1.2)).normalize();
      const dist: N = p.sub(cameraPosition).length().toVar();
      const length: N = speed.mul(FALL * SHUTTER).max(dist.mul(pixel).mul(s.y.mul(14).add(12))).toVar();
      const { clip, thin } = ribbon(p, p.sub(v.mul(length)), float(0.0045), uv().y, uv().x.sub(0.5));
      const open: N = p.y.sub(length).greaterThan(this.roofs.at(p.xz).add(0.05));
      const fade: N = exp(dist.mul(G.fogDensity).mul(-1.4)).mul(smoothstep(1.2, 3.2, dist));
      // Gusts drive the rain in sheets.
      const sheet: N = smoothstep(0.34, 0.68, tile(this.noise, p.xz.sub(SKY.drift.mul(1.6)).div(far ? 310 : 74), 0).r).mul(0.8).add(0.75);
      const seen: N = thin.mul(far ? 8 : 2).min(1).mul(s.z.pow(far ? 1.5 : 3).mul(0.85).add(0.15)).mul(sheet);
      const shown: N = open.and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(caught(this.gi, p, LAMPS[far ? 1 : 0]).mul(fade).mul(seen).mul(strength));
      });
      tone.assign(lit);
      return shown.select(clip, HIDDEN);
    })();
    const along: N = uv().y;
    m.colorNode = vec4(tone.mul(smoothstep(0, 0.25, along).mul(smoothstep(1, 0.5, along)).mul(tent()).mul(far ? 0.9 : 0.85)), 0);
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
    for (const p of this.parts) {
      p.mesh.visible = moment < SEEN && this.might > FAINT;
      p.strength.value = this.might * BRIEF;
    }
  }

  private fall(dt: number): void {
    const fall = this.fallen.value as Vector3;
    fall.addScaledVector(this.aside.value, dt);
    fall.y -= FALL * dt;
    // The longest box is a few hundred metres; wrap well before precision suffers.
    if (fall.y < -60000) fall.y += 60000;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const rain = G.rain.value as number;
    const { x, y } = G.wind.value;
    (this.aside.value as Vector3).set(x, 0, y).multiplyScalar(ASIDE / (Math.hypot(x, y) + BREEZE));
    this.fall(dt);
    this.later = 0;
    view.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    const ahead = camera.getWorldDirection(this.ahead.value as Vector3);
    const hit = ahead.y < -0.05 ? camera.position.y / -ahead.y : 120;
    this.reach.value = 2 ** Math.round(Math.log2(Math.min(200, Math.max(24, hit * 0.62))));
    this.might = Math.min(1, rain * 5) * (0.55 + 0.45 * rain);
    for (const p of this.parts) {
      p.mesh.count = Math.max(1, Math.floor(p.count * Math.min(1, rain * 0.95 + 0.05)));
      p.strength.value = this.might;
      p.mesh.visible = this.might > FAINT;
    }
  }
}
