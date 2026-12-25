import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, MeshLambertNodeMaterial, Object3D, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraViewMatrix, float, Fn, mix, normalWorld, positionLocal, positionWorld, smoothstep, uv, vec2, vec3 } from 'three/tsl';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash21, tile } from '../sky/noise';
import type { Shore } from './shore';

const F = Fn as N;
const RADIUS = 150;

/** Depth of the sea floor (negative metres): a skirt of rubble around quays, falling to the drowned streets. */
const floorY = (noise: StorageTexture, shore: Shore, xz: N): N => {
  const d: N = shore.distance(xz, 3).max(0);
  const lumps: N = tile(noise, xz.div(74), 2).r.sub(0.5).mul(5).add(tile(noise, xz.div(23), 1).g.sub(0.5).mul(1.6));
  return mix(float(-2.7), float(-13.5), smoothstep(1, 30, d)).add(lumps.mul(smoothstep(0, 9, d).mul(0.75).add(0.25)));
};

/** Sea floor and the city that stood here before, seen through the water. */
export class Seabed {
  constructor(scene: Scene, gi: RadianceVolume, noise: StorageTexture, shore: Shore) {
    scene.add(this.floor(gi, noise, shore), this.ruins(gi, noise));
  }

  private floor(gi: RadianceVolume, noise: StorageTexture, shore: Shore): Mesh {
    const m = new MeshLambertNodeMaterial();
    m.positionNode = F(() => {
      const p: N = positionLocal;
      return vec3(p.x, floorY(noise, shore, p.xz).sub(smoothstep(RADIUS * 0.86, RADIUS, p.xz.length()).mul(14)), p.z);
    })();
    const e = 1.5;
    m.normalNode = cameraViewMatrix.transformDirection(
      F(() => {
        const p: N = positionWorld.xz;
        const h: N = floorY(noise, shore, p).toVar();
        return vec3(h.sub(floorY(noise, shore, p.add(vec2(e, 0)))), e, h.sub(floorY(noise, shore, p.add(vec2(0, e))))).normalize();
      })(),
    );
    const albedo: N = F(() => {
      const p: N = positionWorld.xz;
      const sand: N = mix(vec3(0.05, 0.13, 0.12), vec3(0.13, 0.24, 0.2), tile(noise, p.div(31)).r);
      const grain: N = tile(noise, p.div(11)).g.mul(0.9).add(0.55);
      const weed: N = smoothstep(0.46, 0.66, tile(noise, p.div(58).add(0.2)).g.add(tile(noise, p.div(7)).r.sub(0.5).mul(0.3)));
      // Streets of the old town show as straight, paler bands with worn lane marks.
      const q: N = vec2(p.x.mul(0.94).add(p.y.mul(0.34)), p.y.mul(0.94).sub(p.x.mul(0.34))).toVar();
      const lane = (a: N, b: N) => {
        const c: N = a.add(11).mod(34).sub(17).abs();
        return smoothstep(3.4, 2.9, c).mul(0.5).add(smoothstep(0.22, 0.1, c).mul(smoothstep(0.5, 0.45, b.div(3).fract())).mul(0.9));
      };
      const deep: N = smoothstep(-6, -10, positionWorld.y);
      const street: N = lane(q.x, q.y).max(lane(q.y, q.x)).mul(deep).mul(tile(noise, p.div(17)).r.add(0.35).clamp(0, 1));
      return mix(sand.mul(grain), vec3(0.015, 0.075, 0.05), weed.mul(0.8)).mul(street.mul(0.9).add(1)).mul(deep.mul(-0.25).add(1));
    })();
    m.colorNode = albedo;
    m.emissiveNode = gi.irradiance(positionWorld, vec3(0, 1, 0)).mul(albedo);
    const g = new PlaneGeometry(RADIUS * 2, RADIUS * 2, 150, 150).rotateX(-Math.PI / 2);
    const mesh = new Mesh(g, m);
    mesh.name = 'seabed';
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  private ruins(gi: RadianceVolume, noise: StorageTexture): InstancedMesh {
    const spots = layout();
    const m = new MeshLambertNodeMaterial();
    const seed: N = attribute('seed', 'vec3');
    const albedo: N = F(() => {
      const p: N = positionWorld;
      const crust: N = tile(noise, p.xz.add(p.y).div(9)).b;
      const base: N = mix(vec3(0.17, 0.2, 0.19), vec3(0.26, 0.22, 0.2), seed.x);
      return mix(base, vec3(0.05, 0.15, 0.1), smoothstep(0.42, 0.7, crust).mul(normalWorld.y.mul(0.35).add(0.6))).mul(crust.mul(0.6).add(0.6));
    })();
    const glow: N = F(() => {
      const size: N = vec2(seed.z.mul(3).add(4).floor(), 4);
      const cell: N = uv().mul(size);
      const f: N = cell.fract().sub(0.5).abs();
      const pane: N = smoothstep(0.3, 0.16, f.x).mul(smoothstep(0.32, 0.18, f.y));
      const r: N = hash21(cell.floor().add(seed.xy.mul(911))).toVar();
      // Something down there still has power, now and then.
      const beat: N = G.time.mul(r.mul(0.35).add(0.1)).add(r.mul(80)).sin();
      const buzz: N = G.time.mul(23).add(r.mul(60)).sin().mul(G.time.mul(7.3).sin()).greaterThan(0.2).select(float(1), float(0.45));
      const on: N = r.greaterThan(0.93).select(smoothstep(-0.2, 0.3, beat).mul(buzz), float(0));
      const side: N = smoothstep(0.5, 0.2, normalWorld.y.abs());
      const hue: N = mix(vec3(1, 0.55, 0.22), vec3(0.2, 1, 0.85), r.mul(37).fract().greaterThan(0.6).select(float(1), float(0)));
      const tube: N = seed.y.greaterThan(1.5).select(buzz.mul(smoothstep(-0.9, -0.7, beat)), float(0));
      return hue.mul(pane.mul(on).mul(side).mul(1.5)).mul(G.night.mul(0.8).add(0.2)).add(seed.x.greaterThan(0.5).select(vec3(1, 0.1, 0.45), vec3(0.08, 0.85, 1)).mul(tube).mul(G.night.mul(1.8).add(0.1)));
    })();
    m.colorNode = albedo;
    m.emissiveNode = gi.irradiance(positionWorld, normalWorld).mul(albedo).add(glow);
    const g = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const seeds = new Float32Array(spots.length * 3);
    g.setAttribute('seed', new InstancedBufferAttribute(seeds, 3));
    const mesh = new InstancedMesh(g, m, spots.length);
    spots.forEach((s, i) => {
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.tilt, s.yaw, s.lean, 'YXZ');
      dummy.scale.set(s.w, s.h, s.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      seeds.set([s.r, s.glow ? 2 : s.s, s.t], i * 3);
    });
    mesh.name = 'ruins';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    return mesh;
  }
}

interface Block {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  yaw: number;
  tilt: number;
  lean: number;
  r: number;
  s: number;
  t: number;
  glow?: boolean;
}

/** Blocks between the old streets, denser towards the centre, some toppled, with roof clutter and dead signs. */
function layout(): Block[] {
  const out: Block[] = [];
  let state = 4711;
  const rnd = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const [c, s] = [0.94, 0.34];
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++)
      for (let k = 0; k < 4; k++) {
        const u = i * 34 + 23 + (k % 2 ? 6.3 : -6.3) + (rnd() - 0.5) * 2;
        const v = j * 34 + 23 + (k > 1 ? 6.3 : -6.3) + (rnd() - 0.5) * 2;
        const x = u * c - v * s;
        const z = u * s + v * c;
        const r = Math.hypot(x, z);
        if (r > 128 || rnd() > 1.15 - r / 150) continue;
        const w = 7.5 + rnd() * 4;
        const d = 7.5 + rnd() * 4;
        const h = 2.5 + rnd() ** 2 * 7.5 * (1.15 - r / 160);
        const wreck = rnd() < 0.14;
        const yaw = -Math.atan2(s, c) + (rnd() - 0.5) * 0.08;
        const tilt = wreck ? (rnd() - 0.5) * 0.5 : (rnd() - 0.5) * 0.04;
        const lean = wreck ? (rnd() - 0.5) * 0.5 : (rnd() - 0.5) * 0.04;
        const seed = { r: rnd(), s: rnd(), t: rnd() };
        const base = { x, y: -15.5, z, yaw, tilt, lean, ...seed };
        const tall = h + 2.5;
        out.push({ ...base, w, h: tall, d });
        out.push({ ...base, y: base.y + tall * 0.995, w: w * 0.45, h: 0.9 + rnd() * 1.4, d: d * 0.5, x: x + (rnd() - 0.5) * 2.5, z: z + (rnd() - 0.5) * 2.5 });
        if (rnd() < 0.5) out.push({ ...base, y: base.y + tall, w: 0.16, h: 2.4 + rnd() * 3, d: 0.16, x: x + (rnd() - 0.5) * 5, z: z + (rnd() - 0.5) * 5, lean: lean + (rnd() - 0.5) * 0.6 });
        if (rnd() < 0.2) out.push({ ...base, y: base.y + tall * 0.55, x: x + c * w * 0.56, z: z + s * w * 0.56, w: 0.3, h: 3.4, d: 1.1, lean: lean + (rnd() - 0.5) * 0.7, glow: true });
      }
  return out;
}

const dummy = new Object3D();
