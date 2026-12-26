import {
  type Camera, type Color, DepthTexture, type DirectionalLight, FloatType, LessEqualCompare, LinearFilter, MathUtils, Matrix4, type Mesh, NearestFilter, OrthographicCamera, RenderTarget, type Scene, UnsignedShortType, Vector3, Vector4, WebGPUCoordinateSystem, type WebGPURenderer,
} from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { castsMoving, castsStill, DepthPass } from './depthPass';
import { noiseAt } from './noise';
import { contactShadow } from './screenLight';
import { V } from './view';
import { bool, cos, float, Fn, If, int, ivec2, Loop, max, normalWorld, positionWorld, property, screenCoordinate, sin, sqrt, step, texture, uniform, vec2, vec3, vec4 } from './tsl';

const DEPTH = 700;
/** Half the width of the maps of whatever moves, drawn every frame: people one could touch, and the street around them. */
const MOVERS = [7, 26] as const;
/** From above the wide one covers what the camera looks at: this share of the way there, at most so many metres, and only in sun of this power. */
const ALOFT = { share: 0.65, most: 80, sun: 1 } as const;
/** Shadows on bodies are at least this soft, in metres, and those of whatever moves in pixels. */
const SOFT_BODY = 0.012;
const SOFT_PIXELS = 1.6;
/** A moon behind clouds: nothing that moves casts a shadow one could see. */
export const FAINT = 0.06;
/** Seconds after sunset until the movers' maps are given back. */
const LINGER = 5;
/** The sun shines through this much of an ear or a sleeve. */
const THIN = 0.012;
/** How much of the sun reaches this point past whatever stands in its way; the clouds are not counted. */
export const sunShade: N = property('float', 'sunShade');
/** Materials whose far side the light may reach. */
const rounded = (builder: N): boolean => builder.material?.userData.rounded === true;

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

  /** 16 bits are steps of a centimetre, too coarse only for what is `fine`. */
  constructor(name: string, size: number, fine = false) {
    this.map = new DepthTexture(size, size, fine ? FloatType : UnsignedShortType);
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
}

/**
 * Sun and moon shadows of the static city, rendered only when the city or the light changed.
 * A wide cascade covers the whole town, a tight one follows the point of interest. Penumbrae widen with distance to the blocker.
 */
export class CityShadows {
  private readonly wide = new Cascade('Shadow city', 4096);
  private readonly tight = new Cascade('Shadow focus', 2048);
  private readonly movers = MOVERS.map((_, i) => {
    const c = new Cascade(`Shadow movers ${i}`, 1, !i);
    // Read texel by texel: materials have no sampler to spare.
    c.map.compareFunction = null;
    c.map.minFilter = c.map.magFilter = NearestFilter;
    return c;
  });
  private readonly pass: DepthPass;
  private readonly taps: N = uniform(8);
  /** Tangent of the light's angular radius, exaggerated for softness. */
  private readonly softness: N = uniform(0);
  /** 1 when lamps outshine the light by far, so that nobody sees how soft its shadows are. */
  private readonly faint: N = uniform(0);
  private clock = 0;
  private readonly refresh: { at: number; cascade: Cascade }[] = [];
  private readonly bounds = { center: new Vector3(0, 20, 0), half: 40 };
  private boundsDirty = true;
  /** Texels across the movers' maps, and when the sun was last up to draw them. By night they take no memory. */
  private across = 2048;
  private sunny = -Infinity;

  constructor(
    renderer: WebGPURenderer,
    private readonly scene: Scene,
    light: DirectionalLight,
  ) {
    this.pass = new DepthPass(renderer, scene);
    light.castShadow = true;
    (light.shadow as unknown as { shadowNode: N }).shadowNode = this.node();
  }

  setQuality(size: number, taps: number): void {
    this.wide.resize(size);
    this.tight.resize((this.across = size / 2));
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
  update(dt: number, camera: Camera): void {
    const eye = camera.position;
    this.follow(camera);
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

    this.softness.value = MathUtils.lerp(0.009, 0.022, G.night.value);
    this.faint.value = Math.max(...(G.sunColor.value as Color).toArray()) < FAINT ? 1 : 0;
    const reach = Math.min(60, Math.max(22, eye.distanceTo(focus) * G.lens.value * 0.55));
    const useful = reach < this.bounds.half * 0.7;
    const drift = this.tight.center.distanceTo(focus);
    if (useful && (drift > this.tight.half * 0.3 || Math.abs(Math.log2(this.tight.half / reach)) > 0.5 || this.tight.dir.angleTo(dir) > 0.004)) this.tight.dirty = true;
    this.tight.info.value.z = useful && !this.tight.dirty ? 1 : useful ? this.tight.info.value.z : 0;

    const first = this.wide.info.value.z === 0;
    if (useful && this.tight.dirty && !first) this.draw(this.tight, focus, reach * 1.25, dir);
    else if (this.wide.dirty) this.draw(this.wide, this.bounds.center, this.bounds.half, dir);
  }

  /** Shadows of whatever moves near the camera, while the sun is up. */
  private follow(camera: Camera): void {
    const { r, g, b } = G.sunColor.value as Color;
    const power = Math.max(r, g, b);
    const up = power > FAINT;
    if (up) this.sunny = this.clock;
    const focus = G.focus.value as Vector3;
    const away = camera.position.distanceTo(focus);
    const aloft = away > MOVERS[1] * 2;
    const ahead = camera.getWorldDirection(new Vector3()).setY(0).normalize();
    this.movers.forEach((c, i) => {
      c.info.value.z = 0;
      c.resize(this.clock - this.sunny < LINGER ? this.across : 1);
      if (!up || (aloft && (!i || power < ALOFT.sun))) return;
      const half = aloft ? Math.min(ALOFT.most, away * ALOFT.share) : MOVERS[i]!;
      const center = aloft ? camera.position.clone().lerp(focus, 0.75) : ahead.clone().multiplyScalar(half * 0.8).add(camera.position);
      this.draw(c, center, half, G.sunDir.value as Vector3, castsMoving);
    });
  }

  /** Have the shaders of both kinds of map ready. */
  rehearse(): void {
    for (const { target, camera } of [this.wide, this.movers[0]!]) this.pass.rehearse(target, camera);
    this.wide.dirty = true;
  }

  private measure(): void {
    this.boundsDirty = false;
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    this.scene.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh || !castsStill(o)) return;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!;
      if (b.isEmpty()) return;
      const box = b.clone().applyMatrix4(mesh.matrixWorld);
      lo.min(box.min);
      hi.max(box.max);
    });
    if (lo.x === Infinity) return;
    const radius = lo.distanceTo(hi) / 2;
    this.bounds.half = Math.max(24, Math.ceil(radius / 8) * 8) + 4;
    this.bounds.center.copy(lo.add(hi).multiplyScalar(0.5));
    this.wide.dirty = true;
  }

  private draw(c: Cascade, center: Vector3, half: number, dir: Vector3, casts = castsStill): void {
    c.aim(center, half, dir);
    c.dirty = false;
    this.pass.draw(c.target, c.camera, casts);
  }

  private node(): N {
    /** `close`: for a map of things that touch what they shade. */
    const filtered = (c: Cascade, world: N, slope: N, noise: N, close = false): N => {
      const map: N = texture(c.map);
      return Fn((_: N, builder: N) => {
        const texel: N = c.info.x;
        const size: N = c.info.y;
        // The far side of something round lies in its own shadow, unless it is thin.
        const back: N = rounded(builder) ? normalWorld.dot(G.sunDir).lessThan(0) : bool(false);
        const p: N = c.coord(world.add(normalWorld.mul(texel.mul(slope.mul(1.6).add(0.7)).add(close ? 0.003 : 0.012)).mul(back.select(float(-1), float(1))))).toVar();
        if (close) p.z.subAssign(back.select(float(THIN / DEPTH), float(0)));
        const least: N = close ? max(float(1.1), V.position.distance(world).mul(2 * SOFT_PIXELS).div(V.proj.element(1).y.mul(V.size.y)).max(rounded(builder) ? SOFT_BODY : 0).div(texel)).toVar() : float(1.1);
        const spin: N = noise.x.mul(Math.PI * 2).toVar();
        const search: N = this.softness.mul(9).div(texel).clamp(least.max(2), 24).toVar();
        const gap: N = float(0).toVar();
        const found: N = float(0).toVar();
        const at = (i: N, n: number | N, radius: N): N => {
          const r: N = sqrt(float(i).add(noise.y).div(n)).mul(radius);
          const a: N = float(i).mul(2.39996323).add(spin);
          return p.xy.add(vec2(cos(a), sin(a)).mul(r).div(size));
        };
        const load = (q: N): N => map.load(ivec2(q.clamp(0, 0.9999).mul(size))).r;
        const lit: N = float(1).toVar();
        If(this.faint.greaterThan(0.5), () => {
          lit.assign(step(p.z.sub(texel.mul(slope.add(1)).mul(2).add(close ? 0.002 : 0.01).div(DEPTH)), load(at(0, 1, 3))));
        }).Else(() => {
          Loop(6, ({ i }: N) => {
            const z: N = load(at(i, 6, search)).toVar();
            const d: N = p.z.sub(z).mul(DEPTH).toVar();
            const blocks: N = step(texel.mul(1.5).add(close ? 0.002 : 0.03), d);
            gap.addAssign(d.mul(blocks));
            found.addAssign(blocks);
          });
        });
        If(found.greaterThan(0), () => {
          const penumbra: N = gap.div(found).mul(this.softness).div(texel).clamp(least, 24).toVar();
          const bias: N = penumbra.mul(texel).mul(slope.mul(0.9).add(0.15)).add(close ? 0.002 : 0.01).div(DEPTH);
          const sum: N = float(0).toVar();
          Loop({ start: int(0), end: int(this.taps), type: 'int', condition: '<' }, ({ i }: N) => {
            const q: N = at(i, this.taps, penumbra);
            sum.addAssign(close ? step(p.z.sub(bias), load(q)) : map.sample(q).compare(p.z.sub(bias)));
          });
          lit.assign(sum.div(this.taps));
        });
        return lit;
      })();
    };
    const [near, far] = this.movers as [Cascade, Cascade];
    return Fn((_: N, builder: N) => {
      const world: N = positionWorld.toVar();
      const facing: N = normalWorld.dot(G.sunDir).toVar();
      const slope: N = sqrt(facing.mul(facing).oneMinus().max(0)).div(max(facing.abs(), 0.12)).min(3).toVar();
      const noise: N = noiseAt(screenCoordinate.xy).toVar();
      const lit: N = float(1).toVar();
      If(rounded(builder) ? bool(true) : facing.greaterThan(0), () => {
        const q: N = this.tight.coord(world).toVar();
        // Maps give way to the next wider one dot by dot.
        const rim: N = float(0.49).sub(noise.y.mul(0.05)).toVar();
        const inTight: N = this.tight.info.z.greaterThan(0.5).and(q.xy.sub(0.5).abs().lessThan(rim).all());
        If(inTight, () => {
          lit.assign(filtered(this.tight, world, slope, noise));
        }).Else(() => {
          const w: N = this.wide.coord(world).toVar();
          If(this.wide.info.z.greaterThan(0.5).and(w.xy.sub(0.5).abs().lessThan(0.495).all()).and(w.z.lessThan(1)), () => {
            lit.assign(filtered(this.wide, world, slope, noise));
          });
        });
        If(lit.greaterThan(0.01).and(far.info.z.greaterThan(0.5)), () => {
          // Some things must not shade themselves.
          const lift: N | undefined = builder.material?.userData.lift;
          const above: N = lift ? world.add(G.sunDir.mul(lift)).toVar() : world;
          const inside = (c: Cascade): N => c.coord(above).xy.sub(0.5).abs().lessThan(rim).all();
          If(near.info.z.greaterThan(0.5).and(inside(near)), () => {
            lit.mulAssign(filtered(near, above, slope, noise, true));
          }).ElseIf(inside(far), () => {
            lit.mulAssign(filtered(far, above, slope, noise, true));
          });
        });
        lit.mulAssign(contactShadow());
      });
      sunShade.assign(lit);
      return lit;
    })();
  }
}
