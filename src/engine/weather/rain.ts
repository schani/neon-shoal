import { AdditiveBlending, DoubleSide, Mesh, NodeMaterial, type PerspectiveCamera, PlaneGeometry, type Scene, type StorageTexture, Vector3 } from 'three/webgpu';
import { cameraPosition, cameraProjectionMatrix, cameraViewMatrix, exp, float, Fn, If, instanceIndex, max, mix, screenSize, smoothstep, uniform, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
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
  return m;
}

const HIDDEN: N = vec4(0, 0, -2, 1);
const seedOf = (salt: number): N => hash33(vec3(float(instanceIndex.mod(4096)), float(instanceIndex.div(4096)).add(salt), salt * 1.7));

/** Clip-space ribbon from a to b, at least `minPx` wide so it never shimmers. Returns (clip, how much of a pixel it covers). */
const ribbon = (a: N, b: N, width: N, pixel: N, t: N, s: N): { clip: N; thin: N } => {
  const pa: N = cameraViewMatrix.mul(vec4(a, 1)).xyz.toVar();
  const pb: N = cameraViewMatrix.mul(vec4(b, 1)).xyz.toVar();
  const at: N = mix(pa, pb, t).toVar();
  const side: N = pb.sub(pa).cross(at).normalize();
  const px: N = at.z.negate().max(0.1).mul(pixel).toVar();
  const w: N = max(width, px.mul(1.25)).toVar();
  return { clip: cameraProjectionMatrix.mul(vec4(at.add(side.mul(w.mul(s))), 1)), thin: width.div(w) };
};

/** Falling streaks, splashes where they land, and drips from the eaves. */
export class Rain {
  private readonly parts: { mesh: Mesh; count: number; strength: N }[] = [];
  private readonly view: N = u(0.6);
  /** Radians per pixel. */
  private readonly pixel: N = this.view.div(screenSize.y);
  /** Distance fallen by a drop since the start. */
  private readonly fallen: N = u(new Vector3());
  private readonly ahead: N = u(new Vector3());
  /** Half-size of the box of far streaks; moves in octaves so zooming does not stir the rain. */
  private readonly reach: N = u(64);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly noise: StorageTexture,
    private readonly roofs: Roofs,
  ) {
    this.add(scene, this.streaks(false), 13000);
    this.add(scene, this.streaks(true), 20000);
    this.add(scene, this.splashes(), 6000);
    this.add(scene, this.drips(), 2600);
  }

  private add(scene: Scene, m: NodeMaterial, count: number): void {
    const mesh = new Mesh(new PlaneGeometry(1, 1), m);
    mesh.count = count;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 40;
    mesh.name = m.name;
    scene.add(mesh);
    this.parts.push({ mesh, count, strength: m.userData.strength });
  }

  /** Light a drop catches: whatever hangs in the air there, plus the moon or sun behind it. `lamps`: street lamps and signs one by one. */
  private light(p: N, lamps = true): N {
    const toEye: N = cameraPosition.sub(p).normalize();
    const back: N = toEye.dot(G.sunDir).negate().max(0).pow(6).mul(0.5).add(0.05);
    const glow: N = vec3(0).toVar();
    if (lamps) {
      const gap: N = cameraPosition.distance(p);
      If(gap.lessThan(15), () => {
        glow.assign(this.gi.lamps.air(p, toEye.negate(), float(0.4)).mul(smoothstep(15, 10, gap)).mul(5));
      });
    }
    return this.gi.inscatter(p).mul(2.6).add(glow).add(G.skyHorizon.mul(0.4)).add(G.sunColor.mul(back).mul(0.3)).add(vec3(0.6, 0.7, 1).mul(G.flash).mul(0.6));
  }

  private streaks(far: boolean): NodeMaterial {
    const m = lightMaterial(far ? 'rain-far' : 'rain-near');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = varying(vec3(0));
    m.vertexNode = F(() => {
      const r: N = seedOf(far ? 11 : 3).toVar();
      const s: N = seedOf(far ? 29 : 17).toVar();
      const half: N = far ? this.reach : float(13);
      const tall: N = far ? half.mul(1.1) : float(22);
      const size: N = vec3(half.mul(2), tall, half.mul(2)).toVar();
      const centre: N = cameraPosition.add(this.ahead.mul(half.mul(far ? 1.15 : 0.7))).toVar();
      const low: N = far ? centre.y.sub(tall.mul(0.5)).max(0) : cameraPosition.y.sub(9).max(0);
      const speed: N = s.x.mul(0.35).add(0.85);
      const drift: N = this.fallen.mul(vec3(1, speed, 1));
      const origin: N = vec3(centre.x.sub(half), low, centre.z.sub(half)).toVar();
      const p: N = r.mul(size).add(drift).sub(origin).mod(size).add(origin).toVar();
      const v: N = vec3(G.wind.x.mul(0.75), speed.mul(-15), G.wind.y.mul(0.75)).normalize();
      const dist: N = p.sub(cameraPosition).length().toVar();
      const length: N = far ? dist.mul(this.pixel).mul(s.y.mul(14).add(12)) : s.y.mul(0.5).add(0.5);
      const { clip, thin } = ribbon(p, p.sub(v.mul(length)), float(0.0045), this.pixel, uv().y, uv().x.sub(0.5));
      const open: N = p.y.sub(length).greaterThan(this.roofs.at(p.xz).add(0.05));
      const fade: N = exp(dist.mul(G.fogDensity).mul(-1.4)).mul(smoothstep(0.6, 2, dist));
      // Gusts drive the rain in sheets.
      const sheet: N = smoothstep(0.34, 0.68, tile(this.noise, p.xz.sub(SKY.drift.mul(1.6)).div(far ? 310 : 74), 0).r).mul(1.3).add(0.4);
      const seen: N = thin.mul(far ? 8 : 4).min(1).mul(s.z.mul(s.z).mul(0.8).add(0.2)).mul(sheet);
      tone.assign(this.light(p, !far).mul(fade).mul(seen).mul(strength));
      return open.select(clip, HIDDEN);
    })();
    const along: N = uv().y;
    m.colorNode = vec4(tone.mul(smoothstep(0, 0.25, along).mul(smoothstep(1, 0.5, along)).mul(uv().x.sub(0.5).abs().mul(-2).add(1).mul(1.6).min(1))), 1);
    return m;
  }

  private splashes(): NodeMaterial {
    const m = lightMaterial('rain-splash');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = varying(vec3(0));
    const life: N = varying(float(0));
    m.vertexNode = F(() => {
      const r: N = seedOf(41).toVar();
      const clock: N = G.time.mul(r.y.mul(0.8).add(2.2)).add(r.x.mul(9)).toVar();
      const age: N = clock.fract().toVar();
      const j: N = hash22(vec2(float(instanceIndex), clock.floor().mod(83))).toVar();
      const half = 17;
      const centre: N = cameraPosition.xz.add(this.ahead.xz.mul(half * 0.75)).toVar();
      const xz: N = centre.add(j.sub(0.5).mul(half * 2)).toVar();
      const y: N = this.roofs.at(xz).toVar();
      const dist: N = vec3(xz.x, y, xz.y).sub(cameraPosition).length().toVar();
      const size: N = r.z.mul(0.09).add(0.06).mul(age.mul(0.9).add(0.35)).max(dist.mul(this.pixel).mul(1.5));
      const base: N = cameraViewMatrix.mul(vec4(xz.x, y.add(0.015), xz.y, 1)).xyz;
      const corner: N = vec3(uv().x.sub(0.5).mul(2.1), uv().y, 0).mul(size);
      life.assign(age);
      tone.assign(this.light(vec3(xz.x, y.add(0.25), xz.y)).mul(strength).mul(smoothstep(half * 1.7, half, dist)).mul(exp(dist.mul(G.fogDensity).negate())));
      return y.lessThan(cameraPosition.y.add(0.5)).select(cameraProjectionMatrix.mul(vec4(base.add(corner), 1)), HIDDEN);
    })();
    m.colorNode = F(() => {
      // A ring seen at a slant, widening, with beads flung up from it.
      const p: N = vec2(uv().x.sub(0.5).mul(2), uv().y);
      const wide: N = life.sqrt().mul(0.85).add(0.1).toVar();
      const rim: N = smoothstep(0.22, 0.02, vec2(p.x.div(wide), p.y.sub(0.14).mul(7).div(wide.add(0.2))).length().sub(1).abs());
      const arc: N = life.mul(life.oneMinus()).mul(3.4).toVar();
      const bead = (x: number, h: number): N => smoothstep(0.09, 0.02, vec2(p.x.sub(life.mul(x)), p.y.sub(arc.mul(h).add(0.12))).length());
      return vec4(tone.mul(rim.mul(0.35).add(bead(-0.7, 0.6)).add(bead(0.25, 0.9)).add(bead(0.8, 0.45))).mul(life.oneMinus()).mul(1.3), 1);
    })();
    return m;
  }

  private drips(): NodeMaterial {
    const m = lightMaterial('rain-drip');
    const strength: N = u(0);
    m.userData.strength = strength;
    const tone: N = varying(vec3(0));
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
      const stretch: N = t.mul(0.32).add(0.03);
      const { clip, thin } = ribbon(p, p.add(vec3(0, stretch, 0)), float(0.011), this.pixel, uv().y, uv().x.sub(0.5));
      const dist: N = p.sub(cameraPosition).length();
      tone.assign(this.light(p).mul(strength).mul(thin.mul(3).min(1)).mul(smoothstep(half * 1.6, half * 0.8, dist)));
      return height.greaterThan(1.2).and(y.greaterThan(ground)).select(clip, HIDDEN);
    })();
    m.colorNode = vec4(tone.mul(smoothstep(0.5, 0.1, uv().x.sub(0.5).abs())).mul(uv().y.oneMinus().mul(0.8).add(0.2)), 1);
    return m;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const rain = G.rain.value as number;
    const wet = G.wet.value as number;
    const fall = this.fallen.value as Vector3;
    fall.x += G.wind.value.x * 0.75 * dt;
    fall.y -= 15 * dt;
    fall.z += G.wind.value.y * 0.75 * dt;
    // The longest box is a few hundred metres; wrap well before precision suffers.
    if (fall.y < -60000) fall.y += 60000;
    this.view.value = 2 * Math.tan((camera.fov * Math.PI) / 360);
    const ahead = camera.getWorldDirection(this.ahead.value as Vector3);
    const hit = ahead.y < -0.05 ? camera.position.y / -ahead.y : 120;
    this.reach.value = 2 ** Math.round(Math.log2(Math.min(200, Math.max(24, hit * 0.62))));
    const shares = [rain, rain, rain, Math.max(0, wet - 0.25)];
    this.parts.forEach((p, i) => {
      const k = shares[i]!;
      p.mesh.visible = k > 0.01;
      p.mesh.count = Math.max(1, Math.floor(p.count * Math.min(1, k * 0.85 + 0.15)));
      p.strength.value = Math.min(1, k * 3) * (0.55 + 0.45 * k);
    });
  }
}
