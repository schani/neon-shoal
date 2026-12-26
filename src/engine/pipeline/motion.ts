import { Matrix4, type Object3D } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { Fn, modelWorldMatrix, positionLocal, positionPrevious, uniform, vec3, vec4 } from './tsl';
import { clipToUv, depthOf, unproject, V } from './view';

interface Track {
  frame: number;
  now: Matrix4;
  before: Matrix4;
}
const tracks = new WeakMap<Object3D, Track>();

/** World matrix of the drawn object one frame ago. */
const modelBefore: N = uniform(new Matrix4()).onObjectUpdate(({ object }: { object: Object3D }, self: N) => {
  let t = tracks.get(object);
  if (!t) tracks.set(object, (t = { frame: -1, now: object.matrixWorld.clone(), before: object.matrixWorld.clone() }));
  if (t.frame !== G.frame.value) {
    t.before.copy(t.now);
    t.now.copy(object.matrixWorld);
    t.frame = G.frame.value;
  }
  self.value.copy(t.before);
});

/**
 * The `motion` output of the opaque pass (rgba16f).
 * xy: uv now − uv one frame ago, free of jitter, camera motion included. z: metres by which it was further away then.
 * w: 1 where a mover was drawn, 0 where nothing moves by itself; there, reproject from depth.
 *
 * A material takes part with `material.userData.moves = true`. Its `positionNode` must then assign `positionPrevious`,
 * last frame's position in the same space as the returned one; objects moved by their matrix alone need nothing more.
 */
export const motionOutput: N = Fn((_: N, builder: N) => {
  if (builder.material?.userData.moves !== true) return vec4(0);
  const now: N = V.cleanViewProj.mul(modelWorldMatrix.mul(vec4(positionLocal, 1))).toVarying();
  const before: N = V.prevViewProj.mul(modelBefore.mul(vec4(positionPrevious, 1))).toVarying();
  return vec4(clipToUv(now).sub(clipToUv(before)), before.w.sub(now.w), 1);
})();

/** Metres by which what is drawn at a world position has moved by itself since the last frame; `motion` as above. */
export const driftAt = (position: N, motion: N): N => {
  const now: N = V.cleanViewProj.mul(vec4(position, 1)).toVar();
  return motion.w.greaterThan(0.5).select(position.sub(unproject(V.invPrevViewProj, clipToUv(now).sub(motion.xy), depthOf(now.w.add(motion.z)))), vec3(0));
};
