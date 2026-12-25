import { type Camera, BufferAttribute, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshStandardNodeMaterial, Sphere, type StorageTexture, Vector3, Vector4 } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cos, float, Fn, Loop, mix, positionWorld, sin, smoothstep, uniformArray, varying, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { tile } from '../sky/noise';

const F = Fn as N;
const BLADES = 7;
const FEET = 12;

/** A clump of blades, each a bent strip of three quads and a tip. x: across the blade, y: 0..1 up it, z: blade number. */
function tuft(): { position: BufferAttribute; index: number[] } {
  const position: number[] = [];
  const index: number[] = [];
  for (let b = 0; b < BLADES; b++) {
    const base = position.length / 3;
    for (const [x, y] of [[-1, 0], [1, 0], [-0.86, 0.38], [0.86, 0.38], [-0.56, 0.74], [0.56, 0.74], [0, 1]] as const) position.push(x, y, b);
    for (const [i, j, k] of [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]] as const) index.push(base + i, base + j, base + k);
  }
  return { position: new BufferAttribute(new Float32Array(position), 3), index };
}

/** One lawn: tufts in random order, so drawing only the first part thins it evenly. */
export class GrassPatch {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly total: number;

  /** `tufts`: x, y, z, height in metres; `looks`: yaw, dryness 0..1, seed, flower colour (0 none, else 1 + index). */
  constructor(material: MeshStandardNodeMaterial, tufts: Float32Array, looks: Float32Array, centre: Vector3, radius: number) {
    const t = tuft();
    this.geometry.setAttribute('position', t.position);
    this.geometry.setIndex(t.index);
    this.geometry.setAttribute('place', new InstancedBufferAttribute(tufts, 4));
    this.geometry.setAttribute('look', new InstancedBufferAttribute(looks, 4));
    this.geometry.boundingSphere = new Sphere(centre, radius);
    this.total = tufts.length / 4;
    this.geometry.instanceCount = this.total;
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.name = 'grass';
    this.mesh.receiveShadow = true;
  }

  /** Thin out with distance; the shader widens what is left. */
  update(camera: Camera): void {
    const s = this.geometry.boundingSphere!;
    const d = Math.max(0, camera.position.distanceTo(s.center) - s.radius);
    const keep = Math.max(0.12, Math.min(1, 22 / (d + 8)));
    this.geometry.instanceCount = Math.ceil(this.total * keep);
    this.mesh.visible = d < 420;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

/** Shared look and movement of all lawns. */
export class Grass {
  readonly material = new MeshStandardNodeMaterial();
  private readonly feet = Array.from({ length: FEET }, () => new Vector4(0, -99, 0, 1));

  constructor(gi: RadianceVolume, noise: StorageTexture) {
    const m = this.material;
    m.side = DoubleSide;
    m.roughness = 0.72;
    const feet: N = (uniformArray as N)(this.feet, 'vec4');
    const place: N = attribute('place', 'vec4');
    const look: N = attribute('look', 'vec4');
    const shape: N = attribute('position', 'vec3');
    const up: N = varying(shape.y);
    const side: N = varying(shape.x);
    const seed: N = varying(look.z);
    const dry: N = varying(look.y);
    const petal: N = varying(look.w);
    const lean = F(() => {
      const b: N = shape.z;
      const r1: N = b.mul(0.618).add(look.z.mul(17)).fract();
      const r2: N = b.mul(0.377).add(look.z.mul(29)).fract();
      const yaw: N = look.x.add(b.mul(2.4)).toVar();
      const dist: N = (cameraPosition as N).sub(place.xyz).length();
      const tall: N = place.w.mul(r2.mul(0.55).add(0.6)).toVar();
      const root: N = place.xyz.add(vec3(cos(yaw.mul(3)), 0, sin(yaw.mul(3))).mul(r1.mul(0.17))).toVar();
      const facing: N = vec3(sin(yaw), 0, cos(yaw)).toVar();
      const across: N = vec3(cos(yaw), 0, sin(yaw).negate());
      // Gusts roll over the lawn, small leaves flutter on top.
      const wind: N = G.wind;
      const gust: N = tile(noise, root.xz.sub(wind.mul(G.time).mul(1.7)).mul(0.024), 0).r.toVar();
      const push: N = smoothstep(0.36, 0.72, gust).mul(wind.length().mul(0.26).add(0.12)).toVar();
      const flutter: N = sin(G.time.mul(r1.mul(3).add(4)).add(look.z.mul(60)).add(b)).mul(0.05).mul(push.mul(2).add(0.6));
      const bow: N = vec3(wind.x, 0, wind.y).normalize().mul(push).add(facing.mul(r1.mul(0.36).add(0.1).add(flutter))).toVar();
      const crush: N = float(1).toVar();
      Loop(FEET, ({ i }: { i: N }) => {
        const f: N = feet.element(i).toVar();
        const away: N = root.sub(f.xyz).toVar();
        const near: N = smoothstep(f.w, f.w.mul(0.25), away.xz.length()).mul(away.y.abs().lessThan(1.2).select(float(1), float(0)));
        bow.addAssign(vec3(away.x, 0, away.z).div(away.xz.length().max(0.05)).mul(near).mul(1.1));
        crush.mulAssign(near.mul(0.55).oneMinus());
      });
      const t: N = shape.y;
      const h: N = tall.mul(crush);
      const arc: N = bow.mul(t.mul(t)).mul(h);
      const drop: N = bow.dot(bow).mul(t.mul(t)).mul(0.42).min(0.8);
      const width: N = float(0.0125).add(r1.mul(0.006)).mul(dist.mul(0.085).add(1).min(9)).mul(place.w.mul(0.9).add(0.6));
      return root.add(across.mul(shape.x).mul(width)).add(arc).add(vec3(0, h.mul(t).mul(drop.oneMinus()), 0));
    });
    m.positionNode = lean();
    const face: N = varying(F(() => {
      const yaw: N = look.x.add(shape.z.mul(2.4));
      return vec3(sin(yaw), 0, cos(yaw));
    })());
    // Rounded blades that still shade like one soft lawn.
    const normal: N = F(() => {
      const across: N = vec3(face.z, 0, face.x.negate());
      return vec3(0, 1.35, 0).add(face.mul(0.35)).add(across.mul(side).mul(0.4)).normalize();
    })();
    m.normalNode = (cameraViewMatrix as N).transformDirection(normal);
    const albedo: N = F(() => {
      const drift: N = tile(noise, positionWorld.xz.mul(0.045)).g;
      const lush: N = mix(vec3(0.07, 0.27, 0.06), vec3(0.19, 0.42, 0.075), smoothstep(0.35, 0.65, drift));
      const hue: N = mix(lush, vec3(0.38, 0.4, 0.12), dry.mul(0.6));
      const root: N = hue.mul(0.4);
      const tip: N = hue.mul(1.55).add(vec3(0.03, 0.035, 0));
      const base: N = mix(root, tip, up.pow(1.3)).mul(seed.mul(0.35).add(0.82));
      const palette: N = mix(vec3(0.95, 0.42, 0.62), vec3(0.95, 0.75, 0.3), petal.sub(1).clamp(0, 1));
      const bloom: N = mix(palette, vec3(0.62, 0.55, 0.98), petal.sub(2).clamp(0, 1));
      return petal.greaterThan(0.5).select(mix(base, bloom, smoothstep(0.7, 0.84, up)), base);
    })().toVar();
    m.colorNode = albedo;
    m.emissiveNode = F(() => {
      const v: N = positionWorld.sub(cameraPosition).normalize();
      // Sun and lamps shine through the blades.
      const through: N = v.dot(G.sunDir).max(0).pow(4).mul(0.55).add(0.1).mul(up);
      const behind: N = gi.irradiance(positionWorld.add(vec3(0, 0.25, 0)), v).mul(0.45).mul(up);
      const ambient: N = gi.irradiance(positionWorld.add(vec3(0, 0.2, 0)), vec3(0, 1, 0)).mul(up.mul(0.7).add(0.3));
      const lamps = gi.lamps.shade({ position: positionWorld, normal, view: v.negate(), rough: float(0.55), f0: vec3(0.04), soft: float(0.7), open: up });
      // Under coloured lamps the lawn keeps a breath of its own green.
      const own: N = vec3(0.02, 0.085, 0.05).mul(up.mul(up)).mul(seed.mul(0.6).add(0.5)).mul(G.night);
      return albedo.mul(ambient.add(behind).add(lamps.diffuse).add(lamps.through).add(G.sunColor.mul(through).mul(0.35))).mul(vec3(1.02, 1.05, 0.85)).add(own.mul(0.6)).add(lamps.specular.mul(up));
    })();
  }

  /** Where feet press the grass down: x, y, z, radius. */
  tread(i: number, x: number, y: number, z: number, radius: number): void {
    if (i < FEET) this.feet[i]!.set(x, y, z, Math.max(0.05, radius));
  }

  static readonly feet = FEET;
}
