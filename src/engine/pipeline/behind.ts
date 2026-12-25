import { FramebufferTexture, LinearFilter } from 'three/webgpu';
import { screenUV, viewportTexture } from 'three/tsl';
import type { N } from '../nodes';

const picture = new FramebufferTexture(1, 1);
picture.minFilter = picture.magFilter = LinearFilter;

/** The opaque picture behind transparent surfaces. One copy a frame, however often it is sampled; `viewportSharedTexture` makes one per sample. */
export const pictureBehind: N = (viewportTexture as N)(screenUV, null, picture);
