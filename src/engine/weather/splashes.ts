import { type PerspectiveCamera, type Scene, Vector3 } from 'three/webgpu';
import { cameraPosition, float, Fn, If, instanceIndex, smoothstep, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash22 } from '../sky/noise';
import { caught, crownCorner, crownShape, crownVaryings, FAINT, first, HIDDEN, inPicture, LAMPS, LASTS, lightMaterial, perDrop, ribbon, seedOf, shine, smear, soaked, swarm, tent } from './drops';
import { HIGH, type Roofs } from './roofs';

const F = Fn as N;
const u = uniform as N;

/** Half the side of the square in front of the viewer where drops land one by one. */
const NEAR = 10;
/** Drops that land on a square metre each second in a downpour. */
const RATE = 60;
const LANDINGS = Math.ceil(RATE * LASTS * (2 * NEAR) ** 2);
/** Half the side of the square with dripping edges, places tried in it, and how far from an edge a place may be. */
const EAVES = 16;
const PLACES = 4000;
const STRETCH = 0.9;
/** Least and greatest height of an edge above what is below it. Water from further up starts there. */
const FALLS = [1.1, 7] as const;
/** The open sea has rings of its own. */
const SEA = 0.5;

/** Drops landing around the viewer, and water that runs off edges. */
export class Splashes {
  private readonly landings;
  private readonly drips;
  private readonly ahead: N = u(new Vector3());
  private readonly strength: N = u(0);

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly roofs: Roofs,
  ) {
    this.landings = swarm(this.landing(), LANDINGS);
    this.drips = swarm(this.dripping(), PLACES);
    scene.add(this.landings, this.drips);
  }

  /** Every drop has its own spot, and the next time another. */
  private landing() {
    const m = lightMaterial('rain-splash');
    const tone: N = perDrop();
    const crown = crownVaryings();
    m.vertexNode = F(() => {
      const r: N = seedOf(41).toVar();
      const clock: N = G.time.div(LASTS).add(r.x.mul(97)).toVar();
      const j: N = hash22(vec2(float(instanceIndex), clock.floor().mod(4093))).toVar();
      const origin: N = cameraPosition.xz.add(this.ahead.xz.mul(NEAR * 0.75)).sub(NEAR);
      const xz: N = j.mul(2 * NEAR).sub(origin).mod(2 * NEAR).add(origin).toVar();
      const p: N = vec3(xz.x, this.roofs.at(xz), xz.y).toVar();
      const dist: N = p.distance(cameraPosition).toVar();
      const shown: N = p.y.greaterThan(SEA).and(p.y.lessThan(cameraPosition.y.add(1))).and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(caught(this.gi, p.add(vec3(0, 0.05, 0))).mul(this.strength).mul(smoothstep(LAMPS, LAMPS * 0.6, dist)).mul(r.z.mul(r.z).mul(0.8).add(0.2)));
      });
      tone.assign(lit);
      const which: N = vec3(j, j.x.mul(37).add(j.y.mul(91)).fract()).toVar();
      return shown.select(crownCorner(crown, p, clock.fract().mul(LASTS), which.dot(vec3(7.1, 3.7, 5.3)).fract().pow(3).mul(0.9).add(0.5), which), HIDDEN);
    })();
    m.colorNode = shine(tone, () => crownShape(crown));
    return m;
  }

  /** Fixed places in the world, wrapped around the viewer. Those next to an edge let go of a drop now and then, which falls and bursts. */
  private dripping() {
    const { roofs } = this;
    const m = lightMaterial('rain-drip');
    const tone: N = perDrop();
    const landed: N = perDrop(float(0));
    const crown = crownVaryings();
    m.vertexNode = F(() => {
      const r: N = seedOf(61).toVar();
      const s: N = seedOf(67).toVar();
      const origin: N = cameraPosition.xz.add(this.ahead.xz.mul(EAVES * 0.7)).sub(EAVES);
      const xz: N = r.xy.mul(2 * EAVES).sub(origin).mod(2 * EAVES).add(origin).toVar();
      const top: N = roofs.at(xz).toVar();
      // The way down is where the ground drops off the most.
      const out: N = vec2(0).toVar();
      const least: N = top.sub(FALLS[0]).toVar();
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const y: N = roofs.at(xz.add(vec2(x, z).mul(STRETCH))).toVar();
        If(y.lessThan(least), () => {
          least.assign(y);
          out.assign(vec2(x, z));
        });
      }
      const [on, off]: N[] = [float(0).toVar(), float(STRETCH).toVar()];
      const middle: N = top.add(least).mul(0.5).toVar();
      for (let i = 0; i < 5; i++) {
        const half: N = on.add(off).mul(0.5).toVar();
        const over: N = roofs.at(xz.add(out.mul(half))).greaterThan(middle).toVar();
        on.assign(over.select(half, on));
        off.assign(over.select(off, half));
      }
      const lip: N = roofs.at(xz.add(out.mul(on)));
      const place: N = xz.add(out.mul(off.add(0.02))).toVar();
      const ground: N = roofs.at(place).toVar();
      const fall: N = lip.sub(ground).min(FALLS[1]).toVar();
      const lasts: N = fall.div(4.9).max(0).sqrt().toVar();
      const every: N = lasts.add(LASTS).add(s.x.mul(s.x).mul(2.5));
      const clock: N = G.time.div(every).add(s.y.mul(31)).toVar();
      const t: N = clock.fract().mul(every).toVar();
      const y: N = ground.add(fall).sub(t.mul(t).mul(4.9));
      landed.assign(t.greaterThan(lasts).select(float(1), float(0)));
      const p: N = vec3(place.x, landed.greaterThan(0.5).select(ground, y), place.y).toVar();
      const { long, left } = smear(t.mul(9.8));
      const line = ribbon(p, p.add(vec3(0, long, 0)), float(0.005), uv().y, uv().x.sub(0.5));
      const dist: N = p.distance(cameraPosition);
      const shown: N = out.dot(out).greaterThan(0).and(ground.greaterThan(SEA)).and(t.lessThan(lasts.add(LASTS))).and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(caught(this.gi, p.add(vec3(0, 0.05, 0))).mul(this.strength).mul(smoothstep(LAMPS, LAMPS * 0.6, dist)));
        lit.mulAssign(landed.greaterThan(0.5).select(float(1), line.thin.min(1).mul(left).mul(1.7)));
      });
      tone.assign(lit);
      const burst: N = crownCorner(crown, p, t.sub(lasts), s.z.mul(0.5).add(1.3), vec3(r.z, s.z, clock.floor().mul(0.37).fract()));
      return shown.select(landed.greaterThan(0.5).select(burst, line.clip), HIDDEN);
    })();
    m.colorNode = shine(tone, () => {
      const s: N = tent().mul(smoothstep(0, 0.2, uv().y)).mul(uv().y.oneMinus()).toVar();
      If(landed.greaterThan(0.5), () => {
        s.assign(crownShape(crown));
      });
      return s;
    });
    return m;
  }

  update(camera: PerspectiveCamera): void {
    const rain = G.rain.value as number;
    camera.getWorldDirection(this.ahead.value as Vector3);
    this.strength.value = soaked();
    this.landings.count = Math.max(1, Math.round(LANDINGS * Math.min(1, rain) ** 0.35));
    this.landings.visible = rain > FAINT && camera.position.y < HIGH;
    this.drips.visible = this.landings.visible && (G.wet.value as number) > 0.3;
  }
}
