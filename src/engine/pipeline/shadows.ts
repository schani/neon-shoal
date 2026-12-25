import {
  DepthTexture, type DirectionalLight, FloatType, LessEqualCompare, LinearFilter, Matrix4, type Mesh, NoBlending, NodeMaterial, type Object3D, OrthographicCamera, RenderTarget, type Scene, Vector3, Vector4,
  WebGPUCoordinateSystem, type WebGPURenderer,
} from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { noiseAt } from './noise';
import { contactShadow } from './screenLight';
import { compileWithDepth } from './screenPass';
import { cos, float, Fn, If, int, ivec2, Loop, max, normalWorld, positionWorld, screenCoordinate, sin, sqrt, step, texture, uniform, vec2, vec3, vec4 } from './tsl';

const DEPTH = 700;
/** Static casters only: anything flagged `userData.dynamic` would leave its shadow behind in the cache. */
const casts = (o: Object3D): boolean => o.castShadow && !o.userData.dynamic;

/** One cached orthographic shadow map. */
class Cascade {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, DEPTH);
  readonly map: DepthTexture;
  readonly target: RenderTarget;
  readonly matrix: N = uniform(new Matrix4());
  /** x: metres per texel, y: texels across, z: 1 when valid. */
  readonly info: N = uniform(new Vector4(1, 1, 0, 0));
  readonly center = new Vector3(1e9, 0, 0);
  readonly dir = new Vector3();
  half = 0;
  dirty = true;

  constructor(name: string, size: number) {
    this.map = new DepthTexture(size, size, FloatType);
    this.map.name = name;
    this.map.compareFunction = LessEqualCompare;
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.target = new RenderTarget(size, size, { count: 0, depthTexture: this.map });
    this.camera.coordinateSystem = WebGPUCoordinateSystem;
    this.camera.layers.enableAll();
  }

  resize(size: number): void {
    if (this.target.width === size) return;
    this.target.setSize(size, size);
    this.dirty = true;
  }

  /** Frame a square of `half` metres around `center` as seen from the light, snapped to whole texels. */
  aim(center: Vector3, half: number, dir: Vector3): void {
    this.center.copy(center);
    this.half = half;
    this.dir.copy(dir);
    const cam = this.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.up.set(0, 1, 0);
    if (Math.abs(dir.y) > 0.99) cam.up.set(0, 0, 1);
    cam.position.copy(dir);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const texel = (half * 2) / this.target.width;
    const local = center.clone().applyMatrix4(cam.matrixWorldInverse);
    local.x = Math.round(local.x / texel) * texel;
    local.y = Math.round(local.y / texel) * texel;
    local.z += DEPTH / 2;
    cam.position.copy(local.applyMatrix4(cam.matrixWorld));
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    this.matrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.info.value.set(texel, this.target.width, 1, 0);
  }

  /** Shadow coordinates in uv and depth. */
  coord(world: N): N {
    const p: N = this.matrix.mul(vec4(world, 1));
    return vec3(p.xy.mul(vec2(0.5, -0.5)).add(0.5), p.z);
  }

  dispose(): void {
    this.target.dispose();
    this.map.dispose();
  }
}

/**
 * Sun and moon shadows of the static city, rendered only when the city or the light changed.
 * A wide cascade covers the whole town, a tight one follows the point of interest. Penumbrae widen with distance to the blocker.
 */
export class CityShadows {
  private readonly wide = new Cascade('Shadow city', 4096);
  private readonly tight = new Cascade('Shadow focus', 2048);
  private readonly material = new NodeMaterial();
  private readonly taps: N = uniform(8);
  /** Tangent of the light's angular radius, exaggerated for softness. */
  private readonly softness: N = uniform(0.022);
  private clock = 0;
  private readonly refresh: { at: number; cascade: Cascade }[] = [];
  private readonly bounds = { center: new Vector3(0, 20, 0), half: 40 };
  private boundsDirty = true;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    light: DirectionalLight,
  ) {
    const m = this.material;
    m.name = 'City shadow';
    m.colorNode = vec4(0, 0, 0, 1);
    m.blending = NoBlending;
    m.fog = false;
    (m as unknown as { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
    light.castShadow = true;
    (light.shadow as unknown as { shadowNode: N }).shadowNode = this.node();
  }

  setQuality(size: number, taps: number): void {
    this.wide.resize(size);
    this.tight.resize(size / 2);
    this.taps.value = taps;
  }

  /** The city changed. Shadows follow at once, and again while new rooms settle into place. */
  invalidate(): void {
    this.boundsDirty = true;
    this.refresh.length = 0;
    const t = this.clock;
    this.refresh.push({ at: t, cascade: this.tight }, { at: t, cascade: this.wide });
    for (const d of [0.08, 0.16, 0.3, 0.5]) this.refresh.push({ at: t + d, cascade: this.tight });
    this.refresh.push({ at: t + 0.22, cascade: this.wide }, { at: t + 1.3, cascade: this.tight }, { at: t + 1.35, cascade: this.wide });
  }

  /** Render whatever is stale: at most one cascade per frame unless nothing valid exists yet. */
  update(dt: number, eye: Vector3): void {
    this.clock += dt;
    if (this.boundsDirty) this.measure();
    const dir = G.sunDir.value as Vector3;
    const focus = G.focus.value as Vector3;

    for (let i = this.refresh.length - 1; i >= 0; i--) {
      if (this.refresh[i]!.at > this.clock) continue;
      this.refresh[i]!.cascade.dirty = true;
      this.refresh.splice(i, 1);
    }
    if (this.wide.dir.angleTo(dir) > 0.004) this.wide.dirty = true;

    const reach = Math.min(60, Math.max(22, eye.distanceTo(focus) * 0.55));
    const useful = reach < this.bounds.half * 0.7;
    const drift = this.tight.center.distanceTo(focus);
    if (useful && (drift > this.tight.half * 0.3 || Math.abs(Math.log2(this.tight.half / reach)) > 0.5 || this.tight.dir.angleTo(dir) > 0.004)) this.tight.dirty = true;
    this.tight.info.value.z = useful && !this.tight.dirty ? 1 : useful ? this.tight.info.value.z : 0;

    const first = this.wide.info.value.z === 0;
    if (useful && this.tight.dirty && !first) this.draw(this.tight, focus, reach * 1.25, dir);
    else if (this.wide.dirty) this.draw(this.wide, this.bounds.center, this.bounds.half, dir);
  }

  /** Pipelines used by the shadow pass. */
  async compile(): Promise<void> {
    await compileWithDepth(this.renderer, this.scene, this.wide.camera, () => this.prepare(this.wide));
  }

  dispose(): void {
    this.wide.dispose();
    this.tight.dispose();
    this.material.dispose();
  }

  private measure(): void {
    this.boundsDirty = false;
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || !casts(o)) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!;
      if (b.isEmpty()) return;
      const box = b.clone().applyMatrix4(mesh.matrixWorld);
      lo.min(box.min);
      hi.max(box.max);
    });
    if (lo.x === Infinity) return;
    const radius = lo.distanceTo(hi) / 2;
    const half = Math.max(24, Math.ceil(radius / 8) * 8);
    const center = lo.add(hi).multiplyScalar(0.5);
    if (half !== this.bounds.half || center.distanceTo(this.bounds.center) > 4) {
      this.bounds.half = half + 4;
      this.bounds.center.copy(center);
      this.wide.dirty = true;
    }
  }

  private draw(c: Cascade, center: Vector3, half: number, dir: Vector3): void {
    c.aim(center, half, dir);
    c.dirty = false;
    const restore = this.prepare(c);
    this.renderer.render(this.scene, c.camera);
    restore();
  }

  /** Set the renderer up for a depth-only pass over the static casters. Returns the way back. */
  private prepare(c: Cascade): () => void {
    const { renderer, scene } = this;
    const background = scene.backgroundNode;
    scene.backgroundNode = null;
    scene.overrideMaterial = this.material;
    renderer.setRenderTarget(c.target);
    renderer.setRenderObjectFunction((object: Object3D, ...rest: unknown[]) => {
      if (casts(object)) (renderer.renderObject as (...a: unknown[]) => void)(object, ...rest);
    });
    return () => {
      renderer.setRenderObjectFunction(null as never);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
      scene.backgroundNode = background;
    };
  }

  private node(): N {
    const filtered = (c: Cascade, world: N, slope: N, noise: N): N => {
      const map: N = texture(c.map);
      return Fn(() => {
        const texel: N = c.info.x;
        const size: N = c.info.y;
        const p: N = c.coord(world.add(normalWorld.mul(texel.mul(slope.mul(1.6).add(0.7)).add(0.012)))).toVar();
        const spin: N = noise.x.mul(Math.PI * 2).toVar();
        const search: N = this.softness.mul(9).div(texel).clamp(2, 24).toVar();
        const gap: N = float(0).toVar();
        const found: N = float(0).toVar();
        const at = (i: N, n: number | N, radius: N): N => {
          const r: N = sqrt(float(i).add(noise.y).div(n)).mul(radius);
          const a: N = float(i).mul(2.39996323).add(spin);
          return p.xy.add(vec2(cos(a), sin(a)).mul(r).div(size));
        };
        Loop(6, ({ i }: N) => {
          const z: N = map.load(ivec2(at(i, 6, search).clamp(0, 0.9999).mul(size))).r.toVar();
          const d: N = p.z.sub(z).mul(DEPTH).toVar();
          const blocks: N = step(texel.mul(1.5).add(0.03), d);
          gap.addAssign(d.mul(blocks));
          found.addAssign(blocks);
        });
        const lit: N = float(1).toVar();
        If(found.greaterThan(0), () => {
          const penumbra: N = gap.div(found).mul(this.softness).div(texel).clamp(1.1, 24).toVar();
          const bias: N = penumbra.mul(texel).mul(slope.mul(0.9).add(0.15)).add(0.01).div(DEPTH);
          const sum: N = float(0).toVar();
          Loop({ start: int(0), end: int(this.taps), type: 'int', condition: '<' }, ({ i }: N) => {
            sum.addAssign(map.sample(at(i, this.taps, penumbra)).compare(p.z.sub(bias)));
          });
          lit.assign(sum.div(this.taps));
        });
        return lit;
      })();
    };
    return Fn(() => {
      const world: N = positionWorld.toVar();
      const facing: N = normalWorld.dot(G.sunDir).toVar();
      const slope: N = sqrt(facing.mul(facing).oneMinus().max(0)).div(max(facing, 0.12)).min(3).toVar();
      const noise: N = noiseAt(screenCoordinate.xy).toVar();
      const lit: N = float(1).toVar();
      If(facing.greaterThan(0), () => {
        const q: N = this.tight.coord(world).toVar();
        const inTight: N = this.tight.info.z.greaterThan(0.5).and(q.xy.sub(0.5).abs().lessThan(0.47).all());
        If(inTight, () => {
          lit.assign(filtered(this.tight, world, slope, noise));
        }).Else(() => {
          const w: N = this.wide.coord(world).toVar();
          If(this.wide.info.z.greaterThan(0.5).and(w.xy.sub(0.5).abs().lessThan(0.495).all()).and(w.z.lessThan(1)), () => {
            lit.assign(filtered(this.wide, world, slope, noise));
          });
        });
        lit.mulAssign(contactShadow());
      });
      return lit;
    })();
  }
}
