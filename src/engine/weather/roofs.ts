import { DataTexture, DepthTexture, NearestFilter, OrthographicCamera, type PerspectiveCamera, RedFormat, RenderTarget, type Scene, UnsignedByteType, UnsignedShortType, Vector3, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import { float, If, ivec2, mix, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { castsStill, DepthPass } from '../pipeline/depthPass';
import { MAP_SPAN, mapUv } from '../water/shore';

/** Metres and texels across the close picture, and the heights it covers. */
const SPAN = 56;
const TEXELS = 1024;
const TOP = 130;
const BOTTOM = -1;
/** Its middle is this far ahead of the viewer, who may stray so far before it is drawn anew. */
const AHEAD = 12;
const STRAY = 6;
/** From further up nobody sees what stays dry or where a drop lands. */
export const HIGH = 40;
/** Seconds after a change at which rooms have moved on or settled. */
const AGAIN = [0, 0.6, 1.5] as const;

/** Highest surface at every point of the map, so rain stops on roofs and leaves arcades dry. Around a viewer in the streets every awning, crate and kerb counts. */
export class Roofs {
  private map = new DataTexture(new Uint8Array(512 * 512), 512, 512, RedFormat, UnsignedByteType);
  private readonly step: N = (uniform as N)(0);
  private readonly base: N = (uniform as N)(0);
  private readonly close = new RenderTarget(TEXELS, TEXELS, { count: 0, depthTexture: new DepthTexture(TEXELS, TEXELS, UnsignedShortType) });
  private readonly camera = new OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 0, TOP - BOTTOM);
  /** xz of the middle of the close picture, and how much it counts. */
  private readonly middle: N = (uniform as N)(new Vector3());
  private readonly pass: DepthPass;
  private clock = 0;
  private due: number[] = [];

  constructor(renderer: WebGPURenderer, scene: Scene) {
    this.map.minFilter = this.map.magFilter = NearestFilter;
    this.map.needsUpdate = true;
    this.close.depthTexture!.name = 'Roofs nearby';
    this.camera.coordinateSystem = WebGPUCoordinateSystem;
    this.camera.layers.enableAll();
    this.camera.up.set(0, 0, -1);
    this.pass = new DepthPass(renderer, scene);
  }

  set(bytes: Uint8Array, size: number, step: number, base: number): void {
    if (size !== this.map.image.width) throw new Error(`roof map must be ${this.map.image.width}²`);
    (this.map.image.data as Uint8Array).set(bytes);
    this.map.needsUpdate = true;
    this.step.value = step * 255;
    this.base.value = base;
  }

  /** Have the shaders of the close picture ready. */
  rehearse(): void {
    this.aim(0, 0);
    this.pass.rehearse(this.close, this.camera);
  }

  /** The city changed. */
  invalidate(): void {
    this.due = AGAIN.map((s) => this.clock + s);
  }

  /** Keep the close picture around the viewer while anything is wet. */
  follow(dt: number, { position, matrixWorld }: PerspectiveCamera): void {
    const middle = this.middle.value as Vector3;
    this.clock += dt;
    if (G.wet.value < 0.02 || position.y > HIGH) {
      middle.z = 0;
      return;
    }
    const [x, z] = [position.x - matrixWorld.elements[8]! * AHEAD, position.z - matrixWorld.elements[10]! * AHEAD];
    const due = this.due.filter((t) => t > this.clock);
    if (due.length < this.due.length || !middle.z || Math.hypot(x - middle.x, z - middle.y) > STRAY) {
      this.aim(x, z);
      this.pass.draw(this.close, this.camera, castsStill);
    }
    this.due = due;
    middle.z = Math.min(1, middle.z + dt * 2);
  }

  /** Look down on a place, texel by texel, so that edges stay where they are when the picture moves on. */
  private aim(x: number, z: number): void {
    const texel = SPAN / TEXELS;
    const middle = this.middle.value as Vector3;
    middle.x = Math.round(x / texel) * texel;
    middle.y = Math.round(z / texel) * texel;
    this.camera.position.set(middle.x, TOP, middle.y);
    this.camera.lookAt(middle.x, 0, middle.y);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** Metres above the sea at a world position; 0 on open water. */
  at(xz: N): N {
    return this.within(xz).lessThan(0.495).and(this.middle.z.greaterThan(0)).select(this.nearby(xz), this.wide(xz));
  }

  /** Distance from the middle of the close picture; its edge is at 0.5. */
  private within(xz: N): N {
    const q: N = xz.sub(this.middle.xy).div(SPAN).abs().toVar();
    return q.x.max(q.y);
  }

  private nearby(xz: N): N {
    const d: N = (texture(this.close.depthTexture!) as N).load(ivec2(xz.sub(this.middle.xy).div(SPAN).add(0.5).mul(TEXELS))).r;
    return d.mul(BOTTOM - TOP).add(TOP).max(0);
  }

  private wide(xz: N): N {
    const b: N = (texture(this.map, mapUv(xz)) as N).level(0).r;
    return b.greaterThan(0.5 / 255).and(xz.abs().x.max(xz.abs().y).lessThan(MAP_SPAN / 2)).select(b.mul(this.step).add(this.base), float(0));
  }

  /** 1 where rain reaches a surface, 0 under a roof. */
  open(at: N, normal: N): N {
    const ahead: N = at.xz.add(normal.xz.mul(0.45)).toVar();
    const share: N = smoothstep(0.49, 0.42, this.within(ahead)).mul(this.middle.z).toVar();
    const out: N = float(0).toVar();
    const count = (above: (xz: N) => N, least: number): N => {
      const free = (x: number, z: number): N => above(ahead.add(vec2(x, z))).lessThan(at.y.add(least)).select(float(0.25), float(0));
      return free(0.3, 0.1).add(free(-0.1, 0.3)).add(free(-0.3, -0.1)).add(free(0.1, -0.3));
    };
    If(share.lessThan(1), () => {
      out.assign(count((xz) => this.wide(xz), 0.7));
    });
    If(share.greaterThan(0), () => {
      out.assign(mix(out, count((xz) => this.nearby(xz), 0.3), share));
    });
    return out;
  }
}
