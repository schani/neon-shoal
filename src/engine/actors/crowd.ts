import { DoubleSide, MeshStandardNodeMaterial, type Camera, type Scene, type WebGPURenderer } from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, mix, normalWorld, positionWorld, sin, vec3 } from 'three/tsl';
import type { Fog } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import type { ContactShadows } from './contact';
import type { View } from './fleet';
import { bowlGeometry, distantGeometry, EYE_Y, type Outfit, outfitGeometry, OUTFITS, phoneGeometry, UMBRELLA, umbrellaCanopy, umbrellaFrame } from './humanMeshes';
import { HUMAN_BONES, HUMAN_POSE } from './poses';
import { Costume, RigPool } from './rigPool';
import { Kind } from './sculpt';
import { actorMaterial, blink, chatter } from './surface';

export const CROWD_MAX = 340;
/** Motion channels; see HUMAN_POSE. */
export const Move = { place: 0, gait: 1, look: 2, poseA: 3, poseB: 4, poseC: 5 } as const;
const CHANNELS = 6;
const NEAR = 48;

/** Everyone on foot. Fill `rig`, then `update`. */
export class Crowd {
  readonly rig: RigPool;
  readonly outfit = new Uint8Array(CROWD_MAX);
  private readonly near: Costume[];
  private readonly far: Costume;
  private readonly frame: Costume;
  private readonly canopy: Costume;
  private readonly phone: Costume;
  private readonly bowl: Costume;

  constructor(renderer: WebGPURenderer, scene: Scene, gi: RadianceVolume, fog: Fog) {
    this.rig = new RigPool(renderer, CROWD_MAX, CHANNELS, HUMAN_BONES, HUMAN_POSE);
    const kind: N = (attribute('surf', 'uvec4') as N).x.toFloat().toVarying('actorKind');
    const ao: N = (attribute('surf', 'uvec4') as N).y.toFloat().div(255).toVarying('actorAo');
    const seed: N = this.rig.channel(Move.gait).w.toVarying('actorSeed');
    const surface = () => actorMaterial(gi, { tint: this.rig.tint().rgb.toVarying('actorTint'), kind, ao, seed });

    const skinMat = surface() as MeshStandardNodeMaterial;
    const face = (p: N): N =>
      Fn(() => {
        const k: N = (attribute('surf', 'uvec4') as N).x;
        const s: N = this.rig.channel(Move.gait).w;
        const lid: N = float(1).sub(blink(s).mul(0.92));
        const jaw: N = float(1).add(chatter(s).mul(this.rig.channel(Move.poseA).z).mul(3.2));
        const eye: N = vec3(p.x, p.y.sub(EYE_Y).mul(lid).add(EYE_Y), p.z);
        const lips: N = vec3(p.x, p.y.sub(1.372).mul(jaw).add(1.372), p.z);
        return k.equal(Kind.eye).select(eye, k.equal(Kind.mouth).select(lips, p));
      })();
    skinMat.positionNode = this.rig.skin(face);
    this.near = OUTFITS.map((o) => new Costume(scene, outfitGeometry(o), skinMat, CROWD_MAX, `crowd:${o}`));

    const farMat = surface() as MeshStandardNodeMaterial;
    farMat.positionNode = this.rig.skin();
    this.far = new Costume(scene, distantGeometry(), farMat, CROWD_MAX, 'crowd:far');
    this.phone = new Costume(scene, phoneGeometry(), farMat, CROWD_MAX, 'crowd:phone');
    this.bowl = new Costume(scene, bowlGeometry(), farMat, CROWD_MAX, 'crowd:bowl');

    // Umbrellas furl along the shaft: the radius closes while the rim drops.
    const furl = (p: N): N =>
      Fn(() => {
        const open: N = this.rig.channel(Move.poseB).z.clamp(0, 1).toVar();
        const r: N = p.xz.length().div(UMBRELLA.radius);
        const drop: N = r.mul(open.oneMinus()).mul(0.42);
        const wide: N = p.y.greaterThan(0.45).select(mix(float(0.1), float(1), open), float(1));
        return vec3(p.x.mul(wide), p.y.sub(drop), p.z.mul(wide));
      })();
    const frameMat = surface() as MeshStandardNodeMaterial;
    frameMat.positionNode = this.rig.skin(furl);
    this.frame = new Costume(scene, umbrellaFrame(), frameMat, CROWD_MAX, 'crowd:umbrella');

    const film = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.12 });
    film.positionNode = this.rig.skin(furl);
    const tint: N = this.rig.tint().rgb.toVarying('actorTint');
    const n: N = normalWorld;
    const view: N = (cameraPosition as N).sub(positionWorld).normalize();
    const edge: N = n.dot(view).abs().oneMinus().pow(2.2);
    const beads: N = sin((positionWorld as N).x.mul(71)).mul(sin((positionWorld as N).z.mul(67).add((G.time as N).mul(1.7)))).smoothstep(0.75, 0.95).mul(G.rain);
    const light: N = gi.irradiance(positionWorld, vec3(0, 1, 0));
    film.colorNode = vec3(0);
    film.emissiveNode = fog.transparent(light.mul(tint.mul(0.6).add(0.4)).mul(edge.mul(1.4).add(0.25).add(beads)).add(tint.mul(edge).mul(mix(float(0.1), float(0.9), G.night))), positionWorld);
    film.opacityNode = edge.mul(0.5).add(0.16).add(beads.mul(0.3)).clamp(0, 0.85);
    this.canopy = new Costume(scene, umbrellaCanopy(), film, CROWD_MAX, 'crowd:canopy');
  }

  /** Pose and draw the first `count` people. */
  update(count: number, camera: Camera, view: View, contact: ContactShadows): void {
    this.rig.update(count);
    const all = [...this.near, this.far, this.frame, this.canopy, this.phone, this.bowl];
    for (const c of all) c.begin();
    const { motion: m } = this.rig;
    const eye = camera.position;
    for (let i = 0; i < count; i++) {
      const k = i * CHANNELS * 4;
      const [x, y, z] = [m[k]!, m[k + 1]!, m[k + 2]!];
      const here = m[k + 23]!;
      if (here < 0.02) continue;
      if (!view.sees(x, y + 1, z, 1.6)) continue;
      const d = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
      (d < NEAR ? this.near[this.outfit[i]!]! : this.far).add(i);
      if (m[k + 18]! > 0.02) {
        this.frame.add(i);
        this.canopy.add(i);
      }
      if (d < NEAR) {
        if (m[k + 19]! > 0.4) this.phone.add(i);
        if (m[k + 15]! > 0.4) this.bowl.add(i);
      }
      const dangling = m[k + 21]! > 0.5;
      if (d < 160 && !dangling) contact.add(x, y, z, m[k + 3]!, 0.42 * m[k + 10]!, 0.46 * m[k + 10]!, 0.62 * here);
    }
    for (const c of all) c.end();
  }
}

export const outfitId = (o: Outfit): number => OUTFITS.indexOf(o);
