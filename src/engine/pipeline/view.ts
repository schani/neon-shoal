import { Matrix4, type PerspectiveCamera, Vector2, Vector3, Vector4, WebGPUCoordinateSystem } from 'three/webgpu';
import { haltonSequence } from 'three/addons/math/Halton.js';
import { G } from '../globals';
import { type N, u } from '../nodes';
import { vec2, vec3, vec4 } from './tsl';

const JITTER = haltonSequence(2, 3, 32) as [number, number][];

/** Camera state of the frame being rendered, shared by every full-screen pass. */
export const V = {
  /** World → clip as rasterised this frame, sub-pixel jitter included. */
  viewProj: u(new Matrix4()),
  proj: u(new Matrix4()),
  /** Place on the picture → what lies one metre ahead there: xy times this and zw added, in view; `corner` + x `across` + y `down`, from the eye in the world. */
  lens: u(new Vector4()),
  corner: u(new Vector3()),
  across: u(new Vector3()),
  down: u(new Vector3()),
  view: u(new Matrix4()),
  invView: u(new Matrix4()),
  /** World → clip without jitter, for this frame and the one before. */
  cleanViewProj: u(new Matrix4()),
  prevViewProj: u(new Matrix4()),
  invPrevViewProj: u(new Matrix4()),
  /** Offset of the rasterised image in internal pixels. */
  jitter: u(new Vector2()),
  /** Which pixel of each block of four the passes at half resolution look at; another one each frame. */
  turn: u(new Vector2(), 'ivec2'),
  /** Internal and output resolution. */
  size: u(new Vector2(1, 1)),
  outSize: u(new Vector2(1, 1)),
  near: u(0.1),
  far: u(1000),
  position: u(new Vector3()),
  /** 1 when last frame's buffers belong to a continuous camera path. */
  continuous: u(0),
};

/** Metres along the view axis from a depth-buffer value. */
export const linearDepth = (d: N): N => V.near.mul(V.far).div(V.far.sub(d.mul(V.far.sub(V.near))));

/** The way back. */
export const depthOf = (z: N): N => V.far.mul(z.sub(V.near)).div(z.mul(V.far.sub(V.near)));

const ndc = (uv: N, depth: N): N => vec4(uv.x.mul(2).sub(1), uv.y.mul(-2).add(1), depth, 1);

export const unproject = (m: N, uv: N, depth: N): N => {
  const h: N = m.mul(ndc(uv, depth)).toVar();
  return h.xyz.div(h.w);
};
export const worldAt = (uv: N, depth: N): N => V.position.add(V.corner.add(V.across.mul(uv.x)).add(V.down.mul(uv.y)).mul(linearDepth(depth)));
export const viewAt = (uv: N, depth: N): N => vec3(uv.mul(V.lens.xy).add(V.lens.zw), -1).mul(linearDepth(depth));

/** Clip position → uv with the origin at the top left. */
export const clipToUv = (clip: N): N => clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5);

const encodeWrap = (v: N): N => v.yx.abs().oneMinus().mul(v.greaterThanEqual(0).select(vec2(1), vec2(-1)));

/** Unit vector → 0..1 octahedral pair and back. */
export const octEncode = (n: N): N => {
  const p: N = n.xy.div(n.x.abs().add(n.y.abs()).add(n.z.abs()));
  return n.z.greaterThanEqual(0).select(p, encodeWrap(p)).mul(0.5).add(0.5);
};
export const octDecode = (e: N): N => {
  const f: N = e.xy.mul(2).sub(1).toVar();
  const z: N = f.x.abs().add(f.y.abs()).oneMinus().toVar();
  const t: N = z.negate().max(0).toVar();
  return vec4(f.sub(f.greaterThanEqual(0).select(vec2(t), vec2(t.negate()))), z, 0).xyz.normalize();
};

/** Tracks one camera from frame to frame: jitter, history matrices and discontinuities. */
export class ViewTracker {
  private readonly projection = new Matrix4();
  private readonly projectionInverse = new Matrix4();
  private readonly viewProj = new Matrix4();
  private readonly last = new Matrix4();
  private readonly lastPosition = new Vector3();
  private readonly lastForward = new Vector3();
  private readonly forward = new Vector3();
  private readonly shift = new Matrix4();
  private index = 0;
  private started = false;

  /** Jitter the camera and publish its matrices. Pair with `end`. */
  begin(camera: PerspectiveCamera, width: number, height: number, outWidth: number, outHeight: number): void {
    if (camera.coordinateSystem !== WebGPUCoordinateSystem) {
      camera.coordinateSystem = WebGPUCoordinateSystem;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    this.projection.copy(camera.projectionMatrix);
    this.projectionInverse.copy(camera.projectionMatrixInverse);
    this.viewProj.multiplyMatrices(this.projection, camera.matrixWorldInverse);

    const position = V.position.value.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.forward);
    const cut = !this.started || position.distanceTo(this.lastPosition) > 12 || this.forward.dot(this.lastForward) < 0.8;
    V.continuous.value = cut ? 0 : 1;
    V.prevViewProj.value.copy(cut ? this.viewProj : this.last);
    V.invPrevViewProj.value.copy(V.prevViewProj.value).invert();
    V.cleanViewProj.value.copy(this.viewProj);

    const [hx, hy] = JITTER[this.index++ % JITTER.length]!;
    const x = hx - 0.5;
    const y = hy - 0.5;
    V.jitter.value.set(x, y);
    camera.projectionMatrix.premultiply(this.shift.makeTranslation((2 * x) / width, (-2 * y) / height, 0));
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    V.proj.value.copy(camera.projectionMatrix);
    V.view.value.copy(camera.matrixWorldInverse);
    V.invView.value.copy(camera.matrixWorld);
    V.viewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const p = camera.projectionMatrix.elements;
    const lens = V.lens.value.set(2 / p[0]!, -2 / p[5]!, (p[8]! - 1) / p[0]!, (p[9]! + 1) / p[5]!) as Vector4;
    V.across.value.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(lens.x);
    V.down.value.setFromMatrixColumn(camera.matrixWorld, 1).multiplyScalar(lens.y);
    V.corner.value.set(lens.z, lens.w, -1).applyMatrix4(camera.matrixWorld).sub(position);
    V.size.value.set(width, height);
    V.outSize.value.set(outWidth, outHeight);
    G.fine.value = width / outWidth;
    V.near.value = camera.near;
    V.far.value = camera.far;
  }

  end(camera: PerspectiveCamera): void {
    camera.projectionMatrix.copy(this.projection);
    camera.projectionMatrixInverse.copy(this.projectionInverse);
    this.last.copy(this.viewProj);
    this.lastPosition.copy(V.position.value);
    this.lastForward.copy(this.forward);
    this.started = true;
  }

  /** Forget the past, e.g. after a resize. */
  reset(): void {
    this.started = false;
  }
}
