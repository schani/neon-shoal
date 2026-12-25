import { InstancedMesh, Mesh, MeshLambertNodeMaterial, PlaneGeometry, type Scene, type StorageTexture } from 'three/webgpu';
import { attribute, cameraViewMatrix, exp, float, Fn, mix, normalGeometry, normalWorld, positionLocal, positionWorld, smoothstep, uv, vec2, vec3 } from 'three/tsl';
import { skyIrradiance } from '../gi/skylight';
import { G } from '../globals';
import type { N } from '../nodes';
import { hash21, tile } from '../sky/noise';
import { AXIS, drownedCity, GROUND, STREET } from './drownedCity';
import type { Shore } from './shore';

const F = Fn as N;
const RADIUS = 170;
/** Metres that put the tallest ruin under the sand. */
const BURIED = 24;

/** Depth of the sea floor (negative metres): a skirt of sand around quays, falling to the drowned streets. */
const floorY = (noise: StorageTexture, shore: Shore, xz: N): N => {
  const d: N = shore.distance(xz, 3).max(0).toVar();
  const lumps: N = tile(noise, xz.div(74), 2).r.sub(0.5).mul(3.4).add(tile(noise, xz.div(23), 1).g.sub(0.5).mul(1.1));
  const skirt: N = mix(float(-2.7), float(-6.5), smoothstep(1, 15, d));
  return mix(skirt, float(GROUND), smoothstep(11, 40, d)).add(lumps.mul(smoothstep(0, 9, d).mul(0.75).add(0.25)));
};

/** World position in the grid of the old streets. */
const streetGrid = (xz: N): N => vec2(xz.x.mul(AXIS.c).add(xz.y.mul(AXIS.s)), xz.y.mul(AXIS.c).sub(xz.x.mul(AXIS.s)));

/** Which neighbourhoods of the old town still have power, 0..1. */
const powered = (noise: StorageTexture, xz: N): N => smoothstep(0.5, 0.6, tile(noise, xz.div(310).add(0.13), 0).g);

/** Sea floor and the city that stood here before, seen through the water. */
export class Seabed {
  private readonly old: InstancedMesh;

  constructor(scene: Scene, noise: StorageTexture, shore: Shore) {
    this.old = this.ruins(noise);
    for (const mesh of [this.floor(noise, shore), this.old]) {
      // After the city, which hides most of it.
      mesh.renderOrder = 500;
      scene.add(mesh);
    }
  }

  /** 0..1: how far the old town stands out of the silt. */
  bare(share: number): void {
    this.old.position.y = (share - 1) * BURIED;
  }

  private floor(noise: StorageTexture, shore: Shore): Mesh {
    const m = new MeshLambertNodeMaterial();
    m.name = 'seabed';
    m.positionNode = F(() => {
      const p: N = positionLocal;
      return vec3(p.x, floorY(noise, shore, p.xz).sub(smoothstep(RADIUS * 0.8, RADIUS, p.xz.length()).mul(20)), p.z);
    })();
    const e = 1.5;
    m.normalNode = cameraViewMatrix.transformDirection(
      F(() => {
        const p: N = positionWorld.xz;
        const h: N = floorY(noise, shore, p).toVar();
        return vec3(h.sub(floorY(noise, shore, p.add(vec2(e, 0)))), e, h.sub(floorY(noise, shore, p.add(vec2(0, e))))).normalize();
      })(),
    );
    /** x: carriageway. y: lane marks. zw: along-street coordinate and offset from the kerb, for the lamps. */
    const roads: N = F(() => {
      const q: N = streetGrid(positionWorld.xz).toVar();
      const c: N = q.add(STREET / 2).mod(STREET).sub(STREET / 2).abs().toVar();
      const side: N = c.x.lessThan(c.y);
      const off: N = side.select(c.x, c.y).toVar();
      const along: N = side.select(q.y, q.x).toVar();
      const dash: N = smoothstep(0.35, 0.15, off).mul(smoothstep(0.3, 0.2, along.div(6).fract().sub(0.5).abs()));
      return vec3(smoothstep(4.6, 3.8, off), dash, 0).add(vec3(0, 0, smoothstep(1, 0, vec2(off.sub(4.6), along.div(15).fract().sub(0.5).mul(15)).length().div(3.2)).pow(2)));
    })().toVar();
    const deep: N = smoothstep(-10, -19, positionWorld.y);
    const albedo: N = F(() => {
      const p: N = positionWorld.xz;
      const sand: N = mix(vec3(0.075, 0.085, 0.07), vec3(0.15, 0.155, 0.12), tile(noise, p.div(31)).r);
      const weed: N = smoothstep(0.5, 0.62, tile(noise, p.div(47).add(0.2)).g.add(tile(noise, p.div(6)).r.sub(0.5).mul(0.35))).mul(smoothstep(0.7, 5, shore.distance(p, 1)));
      const bare: N = mix(sand, vec3(0.022, 0.045, 0.028), weed.mul(0.75)).toVar();
      const silt: N = tile(noise, p.div(19)).r.add(0.25).clamp(0, 1);
      const paved: N = mix(vec3(0.05, 0.075, 0.08), vec3(0.3, 0.32, 0.28), roads.y).toVar();
      return mix(bare, mix(vec3(0.1, 0.125, 0.115), paved, roads.x.mul(silt).add(roads.y.mul(0.5)).min(1)), deep);
    })().toVar();
    const lamps: N = F(() => {
      const q: N = streetGrid(positionWorld.xz);
      const post: N = hash21(q.div(15).round().add(77)).toVar();
      const on: N = post.greaterThan(0.32).select(float(1), float(0)).mul(smoothstep(-0.92, -0.8, G.time.mul(post.mul(0.5).add(0.2)).add(post.mul(70)).sin()));
      return vec3(3.3, 0.6, 0.12).mul(roads.z).mul(on).mul(powered(noise, positionWorld.xz)).mul(deep).mul(smoothstep(0.35, 0.9, G.night)).mul(1.5);
    })();
    m.colorNode = albedo;
    m.emissiveNode = skyIrradiance(vec3(0, 1, 0)).mul(albedo).add(lamps);
    const mesh = new Mesh(new PlaneGeometry(RADIUS * 2, RADIUS * 2, 170, 170).rotateX(-Math.PI / 2), m);
    mesh.name = 'seabed';
    mesh.frustumCulled = false;
    return mesh;
  }

  private ruins(noise: StorageTexture): InstancedMesh {
    const { geometry, matrices, count } = drownedCity();
    const m = new MeshLambertNodeMaterial();
    m.name = 'seabed';
    /** xyz: size in metres. w: 0 building, 1 roadway, 2 plain. */
    const size: N = attribute('size', 'vec4');
    const seed: N = attribute('seed', 'vec2');
    const top: N = normalGeometry.y.max(0);
    const face: N = uv().mul(vec2(normalGeometry.x.abs().greaterThan(0.5).select(size.z, size.x), size.y));
    const albedo: N = F(() => {
      const p: N = positionWorld;
      const crust: N = tile(noise, p.xz.add(p.y).div(13)).b;
      const base: N = mix(vec3(0.2, 0.235, 0.23), vec3(0.3, 0.27, 0.23), seed.x).toVar();
      const roof: N = uv().sub(0.5).abs().mul(size.xz).toVar();
      const parapet: N = smoothstep(0.75, 0.55, size.xz.mul(0.5).sub(roof).x.min(size.xz.mul(0.5).sub(roof).y));
      const lane: N = smoothstep(0.24, 0.12, roof.x).mul(smoothstep(0.28, 0.2, uv().y.mul(size.z).div(6).fract().sub(0.5).abs()));
      const deck: N = size.w.greaterThan(0.5).select(lane.mul(0.8).add(parapet.mul(0.4)).add(0.45), parapet.mul(tile(noise, p.xz.div(9)).r).mul(0.35).add(0.6));
      return mix(base.mul(mix(float(0.75), deck, top)), vec3(0.05, 0.14, 0.09), smoothstep(0.5, 0.75, crust).mul(0.6));
    })();
    const glow: N = F(() => {
      // Rows of windows; only some floors of some buildings still have power.
      const cell: N = face.div(vec2(1.3, 3)).toVar();
      const f: N = cell.fract().sub(0.5).abs();
      const pane: N = smoothstep(0.62, 0, f.mul(vec2(1.1, 1.7)).length()).pow(2);
      const r: N = hash21(cell.floor().add(seed.mul(911)).add(normalGeometry.xz.mul(31))).toVar();
      const storey: N = hash21(vec2(cell.y.floor(), seed.y.mul(733)));
      const alive: N = powered(noise, positionWorld.xz).mul(0.55).add(0.05);
      const lit: N = r.lessThan(smoothstep(0.5, 0.62, storey).mul(0.72).add(0.03)).and(seed.y.lessThan(alive)).select(float(1), float(0));
      const beat: N = smoothstep(-0.97, -0.9, G.time.mul(r.mul(0.6).add(0.15)).add(r.mul(80)).sin());
      const rooms: N = mix(vec3(3.9, 0.36, 0.07), vec3(1.1, 0.4, 0.5), r.mul(37).fract().greaterThan(0.75).select(float(1), float(0))).mul(pane.mul(lit).mul(beat)).mul(size.w.lessThan(0.5).select(top.oneMinus(), float(0)));
      // Driverless cars never noticed the flood.
      const at: N = seed.x.add(uv().y.oneMinus()).mul(9).toVar();
      const car = (speed: number, side: number, salt: number): N => {
        const lap: N = at.div(46).sub(G.time.mul(speed)).add(salt).toVar();
        const gone: N = hash21(vec2(lap.floor(), salt * 19)).greaterThan(0.45).select(float(1), float(0));
        return exp(lap.fract().sub(0.5).mul(46 / 1.3).pow(2).negate()).mul(smoothstep(1.3, 0, uv().x.sub(0.5).mul(size.x).sub(side).abs())).mul(gone);
      };
      const cars: N = vec3(3, 0.95, 0.6).mul(car(0.05, 1.7, 0.2)).add(vec3(5, 0.3, 0.3).mul(car(-0.042, -1.7, 0.7))).mul(size.w.sub(1).abs().lessThan(0.5).select(top, float(0)));
      return rooms.mul(0.7).add(cars.mul(1.1)).mul(smoothstep(0.35, 0.9, G.night));
    })();
    m.colorNode = albedo;
    m.emissiveNode = skyIrradiance(normalWorld).mul(albedo).add(glow);
    const mesh = new InstancedMesh(geometry, m, count);
    mesh.instanceMatrix.array.set(matrices);
    mesh.name = 'ruins';
    mesh.frustumCulled = false;
    return mesh;
  }
}
