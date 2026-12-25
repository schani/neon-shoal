import { type Scene, Vector4 } from 'three/webgpu';
import { cameraPosition, cos, float, Fn, If, instanceIndex, sin, smoothstep, storage, uint, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import type { N } from '../../nodes';
import { hash22 } from '../../sky/noise';
import { caught, crownCorner, crownShape, crownVaryings, FAINT, first, HIDDEN, inPicture, LAMPS, LASTS, lightMaterial, perDrop, ribbon, shine, smear, soaked, swarm, tent } from '../../weather/drops';
import { CHANNELS, type Poser, Socket } from './poser';

/** Umbrellas that shed water one drop at a time, the nearest first, and how near they have to be. */
const MOST = 20;
const NEAR = 12;
/** Drops on each at any time: one at the tip of every rib, and those that burst on the cloth. */
const RIBS = 8;
const EACH = RIBS + 10;
/** The dome; see tools/assets/people/wardrobe.mjs. */
const [REACH, TOP, DEPTH, BEND] = [0.54, 0.88, 0.27, 1.12];

/** Rain on open umbrellas and what runs off them. */
export class BrollyWater {
  private readonly mesh;
  /** Slot of each, and how strongly it shows. */
  private readonly slots: N = (uniformArray as N)(Array.from({ length: MOST }, () => new Vector4()));
  private readonly strength: N = (uniform as N)(0);
  private near: { slot: number; d: number }[] = [];

  constructor(
    scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly poser: Poser,
  ) {
    this.mesh = swarm(this.material(), MOST * EACH);
    scene.add(this.mesh);
  }

  private material() {
    const { poser } = this;
    const m = lightMaterial('people:water');
    const bones: N = (storage as N)(poser.bones, 'vec4').toReadOnly();
    const people: N = (storage as N)(poser.people, 'vec4').toReadOnly();
    const tone: N = perDrop();
    const falling: N = perDrop(float(0));
    const crown = crownVaryings();
    m.vertexNode = (Fn as N)(() => {
      const who: N = instanceIndex.div(EACH);
      const k: N = instanceIndex.mod(EACH).toVar();
      const slot: N = uint(this.slots.element(who).x).toVar();
      const row: N = slot.mul(poser.rows).add((poser.boneCount + Socket.umbrella) * 3).add(poser.now).toVar();
      const [x, y, z] = [0, 1, 2].map((r) => bones.element(row.add(r)).toVar()) as [N, N, N];
      const at = (p: N): N => vec3(x.xyz.dot(p).add(x.w), y.xyz.dot(p).add(y.w), z.xyz.dot(p).add(z.w));
      /** A point of the dome: round the pole, and from there to the rim. */
      const cloth = (a: N, t: N): N => {
        const s: N = t.mul(BEND);
        const r: N = sin(s).mul(REACH / Math.sin(BEND));
        const y: N = cos(s).oneMinus().mul(-DEPTH / (1 - Math.cos(BEND))).add(TOP);
        return at((vec3 as N)(cos(a).mul(r), y, sin(a).mul(r)));
      };
      const channel = (i: number): N => people.element(slot.mul(CHANNELS).add(i));
      const place: N = channel(0).toVar();
      const pace: N = vec3(sin(place.w), 0, cos(place.w)).mul(channel(5).x);
      const h: N = hash22(vec2(float(k).add(1), float(slot).mul(3.7).add(11))).toVar();
      const p: N = vec3(0).toVar();
      const since: N = float(-1).toVar();
      const speed: N = float(0).toVar();
      const which: N = vec3(h, h.x.mul(37).add(h.y.mul(91)).fract()).toVar();
      falling.assign(0);
      If(k.lessThan(RIBS), () => {
        // Let go by a rib, it keeps the pace of whoever walks below until it lands.
        const tip: N = cloth(float(k).mul((Math.PI * 2) / RIBS), float(1.02)).toVar();
        const lasts: N = tip.y.sub(place.y).max(0.1).div(4.9).sqrt().toVar();
        const every: N = lasts.add(LASTS).add(h.x.mul(0.5));
        const t: N = G.time.div(every).add(h.y.mul(31)).fract().mul(every).toVar();
        If(t.lessThan(lasts), () => {
          falling.assign(1);
          speed.assign(t.mul(9.8));
          p.assign(tip.sub(vec3(0, t.mul(t).mul(4.9), 0)));
        }).Else(() => {
          since.assign(t.sub(lasts));
          p.assign(vec3(tip.x, place.y.add(0.01), tip.z).sub(pace.mul(since)));
        });
      }).Else(() => {
        const clock: N = G.time.div(LASTS * 0.7).add(h.x.mul(97)).toVar();
        const j: N = hash22(vec2(float(instanceIndex), clock.floor().mod(4093))).toVar();
        which.assign(vec3(j, h.y));
        since.assign(clock.fract().mul(LASTS));
        p.assign(cloth(j.x.mul(Math.PI * 2), j.y.sqrt()));
      });
      const { long, left } = smear(speed);
      const line = ribbon(p, p.add(vec3(0, long, 0)), float(0.005), uv().y, uv().x.sub(0.5));
      const shown: N = channel(6).w.greaterThan(0.9).and(falling.greaterThan(0.5).or(since.greaterThanEqual(0).and(since.lessThan(LASTS)))).and(inPicture(p)).toVar();
      const lit: N = vec3(0).toVar();
      If(shown.and(first), () => {
        lit.assign(caught(this.gi, p.add(vec3(0, 0.05, 0))).mul(this.strength).mul(smoothstep(LAMPS, LAMPS * 0.6, p.distance(cameraPosition))));
        lit.mulAssign(falling.greaterThan(0.5).select(line.thin.min(1).mul(left).mul(1.7), float(0.7)));
      });
      tone.assign(lit);
      return shown.select(falling.greaterThan(0.5).select(line.clip, crownCorner(crown, p, since, k.lessThan(RIBS).select(float(1), float(0.55)), which, k.lessThan(RIBS).select(float(0.07), float(0)))), HIDDEN);
    })();
    m.colorNode = shine(tone, () => {
      const s: N = tent().mul(smoothstep(0, 0.2, uv().y)).mul(uv().y.oneMinus()).toVar();
      If(falling.lessThan(0.5), () => {
        s.assign(crownShape(crown));
      });
      return s;
    });
    return m;
  }

  /** Somebody under an umbrella is drawn from this slot, `d` metres away. */
  add(slot: number, d: number): void {
    if (d < NEAR) this.near.push({ slot, d });
  }

  end(): void {
    const { near, mesh } = this;
    near.sort((a, b) => a.d - b.d).length = Math.min(near.length, MOST);
    near.forEach(({ slot }, i) => ((this.slots.array as Vector4[])[i]!.x = slot));
    mesh.count = Math.max(1, near.length * EACH);
    mesh.visible = near.length > 0 && (G.rain.value as number) > FAINT;
    this.strength.value = soaked();
    this.near = [];
  }
}
