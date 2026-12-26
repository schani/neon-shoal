import { AdditiveBlending, BackSide, CylinderGeometry, Group, InstancedBufferGeometry, Mesh, MeshBasicNodeMaterial, PlaneGeometry, Sphere, type StorageTexture, Vector2, Vector3, Vector4 } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, Fn, instanceIndex, Loop, positionLocal, positionView, positionWorld, screenCoordinate, select, smoothstep, uniformArray, uv, varying, vec2, vec3 } from 'three/tsl';
import { G } from '../globals';
import { type N, u } from '../nodes';
import { tile } from '../sky/noise';
import type { FigureSpec } from './figure';
import { airBehind, depthFade } from './hologram';

const F = Fn as N;
/** Radius of a lens, metres. */
const LENS = 0.16;
const STEPS = 5;
/** Room for so many, so that every giant has the same shaders. */
const LENSES = 3;

/** What the projectors of a giant do to the air: cones of streaked light from the lenses, and rain that shines around the figure. */
export class Shafts {
  readonly root = new Group();
  /** Per lens: what it points at, and the radius of the light there. */
  private readonly aims = Array.from({ length: LENSES }, () => new Vector4(0, 1, 0, 1));
  private readonly lenses = this.aims.map(() => new Vector3());
  private readonly middle: N = u(new Vector3());
  /** Metres that the rain covers. */
  private readonly size: N = u(new Vector2());
  private readonly thrown: Mesh<InstancedBufferGeometry>;
  private readonly bounds = new Sphere();
  private height = 1;

  constructor(private readonly noise: StorageTexture, private readonly tint: N, private readonly presence: N) {
    this.root.name = 'holo:shafts';
    this.root.add((this.thrown = this.cones()), this.shower());
    for (const m of this.root.children) (m as Mesh).geometry.boundingSphere = this.bounds;
  }

  take({ height, lenses }: FigureSpec): void {
    this.height = height;
    this.size.value.set(height * 1.3, height * 1.5);
    lenses.slice(0, LENSES).forEach((l, i) => this.lenses[i]!.set(...l));
    this.thrown.geometry.instanceCount = Math.min(LENSES, lenses.length);
    this.thrown.visible = lenses.length > 0;
  }

  private material(): MeshBasicNodeMaterial {
    const m = new MeshBasicNodeMaterial();
    m.transparent = true;
    m.depthWrite = false;
    m.blending = AdditiveBlending;
    return m;
  }

  private cones(): Mesh<InstancedBufferGeometry> {
    const tube = new CylinderGeometry(1, 1, 1, 20, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', tube.getAttribute('position'));
    g.setIndex(tube.getIndex());
    g.instanceCount = LENSES;
    const from: N = (uniformArray as N)(this.lenses, 'vec3').element(instanceIndex);
    const to: N = (uniformArray as N)(this.aims, 'vec4').element(instanceIndex);
    const m = this.material();
    m.side = BackSide;
    m.depthTest = false;
    // Past the figure by a fifth.
    const reach: N = to.xyz.sub(from).length().mul(1.2);
    const axis: N = to.xyz.sub(from).normalize();
    const spread: N = to.w.sub(LENS).div(reach.div(1.2));
    m.positionNode = F(() => {
      const w: N = axis.toVar();
      const side: N = select(w.y.abs().greaterThan(0.95), vec3(1, 0, 0), vec3(0, 1, 0)).cross(w).normalize().toVar();
      const h: N = positionLocal.z.mul(reach).toVar();
      const r: N = h.mul(spread).add(LENS).mul(1.04);
      return from.add(w.mul(h)).add(side.mul(positionLocal.x).add(w.cross(side).mul(positionLocal.y)).mul(r));
    })();
    const [lens, ahead, wide, long] = [varying(from), varying(axis), varying(spread), varying(reach)] as [N, N, N, N];
    m.colorNode = F(() => {
      const u0: N = ahead.normalize().toVar();
      const ray: N = (positionWorld as N).sub(cameraPosition).toVar();
      const exit: N = ray.length().toVar();
      const d: N = ray.div(exit).toVar();
      // The cone's tip lies behind the lens.
      const tip: N = lens.sub(u0.mul(float(LENS).div(wide)));
      const o: N = (cameraPosition as N).sub(tip).toVar();
      const k: N = wide.mul(wide).add(1).toVar();
      const [du, ou] = [d.dot(u0).toVar(), o.dot(u0).toVar()] as [N, N];
      const a: N = float(1).sub(k.mul(du).mul(du)).toVar();
      const b: N = o.dot(d).sub(k.mul(du).mul(ou)).toVar();
      const c: N = o.dot(o).sub(k.mul(ou).mul(ou)).toVar();
      const root: N = b.mul(b).sub(a.mul(c)).max(0).sqrt().toVar();
      const safe: N = select(a.abs().lessThan(1e-5), float(1e-5), a).toVar();
      const first: N = b.negate().sub(root).div(safe).min(b.negate().add(root).div(safe)).max(0).min(exit);
      const enter: N = select(c.lessThan(0).and(ou.greaterThan(0)), float(0), first).toVar();
      // Whatever solid stands in the cone ends it.
      const back: N = (positionView as N).z.negate().max(0.01);
      const end: N = select((cameraPosition as N).y.lessThan(0), exit, exit.min(exit.mul(airBehind().add(back).div(back)).max(0)));
      const step: N = end.sub(enter).max(0).div(STEPS).toVar();
      const jitter: N = (screenCoordinate as N).dot(vec2(0.06711056, 0.00583715)).add(float(G.frame.bitAnd(63)).mul(0.0038)).fract().mul(52.9829189).fract();
      const sum: N = float(0).toVar();
      Loop(STEPS, ({ i }: { i: N }) => {
        const p: N = o.add(d.mul(enter.add(step.mul(float(i).add(jitter))))).toVar();
        const h: N = p.dot(u0).max(0.01).toVar();
        const off: N = p.sub(u0.mul(h)).div(h.mul(wide)).toVar();
        // The picture splits the light into rays.
        const rays: N = tile(this.noise, vec2(off.x.add(off.z).mul(0.19).add(G.time.mul(0.004)), off.y.sub(off.x).mul(0.23).sub(G.time.mul(0.003)))).g;
        const width: N = h.mul(wide);
        sum.addAssign(off.dot(off).mul(-2.4).exp().mul(smoothstep(0.42, 0.68, rays).mul(1.7).add(0.25)).div(width.mul(width).add(0.05)).mul(smoothstep(1, 0.55, h.div(long))));
      });
      const haze: N = G.fogDensity.mul(170).clamp(0.4, 1.4);
      return this.tint.mul(sum).mul(step).mul(haze).mul(0.7).mul(this.presence).clamp(0, 4);
    })();
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 7;
    return mesh;
  }

  /** Rain between the eye and the figure and behind it takes on its colour. */
  private shower(): Mesh {
    const m = this.material();
    const at: N = (attribute as N)('position', 'vec3').xy.mul(this.size);
    const across = (row: 'x' | 'y'): N => vec3((cameraViewMatrix as N).element(0)[row], (cameraViewMatrix as N).element(1)[row], (cameraViewMatrix as N).element(2)[row]);
    m.positionNode = this.middle.add(across('x').mul(at.x)).add(across('y').mul(at.y));
    m.colorNode = F(() => {
      const q: N = uv().sub(0.5).mul(2).toVar();
      const round: N = smoothstep(1, 0.1, q.length()).pow(2);
      const streaks = (scale: number, speed: number, shift: number): N => {
        const p: N = varying(at);
        const slant: N = p.x.add(p.y.mul(G.wind.x.mul(0.05)));
        return smoothstep(0.66, 0.84, tile(this.noise, vec2(slant.mul(scale), p.y.mul(0.011).add(G.time.mul(speed)).add(shift)), 0).b);
      };
      const rain: N = streaks(0.55, 0.16, 0).add(streaks(0.31, 0.21, 0.4).mul(0.8));
      return this.tint.mul(round).mul(rain.mul(G.rain).mul(0.2)).mul(depthFade(6)).mul(this.presence);
    })();
    const mesh = new Mesh(new PlaneGeometry(1, 1), m);
    mesh.renderOrder = 8;
    return mesh;
  }

  /** Follow the figure. */
  aim(chest: Vector3, skirt: Vector3): void {
    this.middle.value.lerpVectors(skirt, chest, 0.6);
    this.aims.forEach((a, i) => {
      const p = i % 2 ? skirt : chest;
      a.set(p.x, p.y, p.z, this.height * (i % 2 ? 0.15 : 0.12));
    });
    const { bounds, height, thrown } = this;
    bounds.center.copy(this.middle.value);
    bounds.radius = this.lenses.slice(0, thrown.geometry.instanceCount).reduce((r, l) => Math.max(r, l.distanceTo(bounds.center)), 0) + height;
  }
}
