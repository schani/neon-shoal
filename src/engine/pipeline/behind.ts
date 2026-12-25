import { DepthTexture, FramebufferTexture } from 'three/webgpu';
import { cameraFar, cameraNear, perspectiveDepthToViewZ, screenUV } from 'three/tsl';
import type { N } from '../nodes';
import { input } from './screenPass';

/** The opaque picture behind transparent surfaces and its depth. The frame copies both once, before it draws the first of them. */
export const behind = { picture: input(new FramebufferTexture(1, 1)), depth: input(new DepthTexture(1, 1)) };

/** View-space z of the nearest opaque surface. */
export const zBehind = (at: N = screenUV): N => perspectiveDepthToViewZ(behind.depth.sample(at).r, cameraNear, cameraFar);
