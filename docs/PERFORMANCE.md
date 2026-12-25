# Performance

Targets on an M2 Max, 'metropolis' (2 000 rooms) in the rain at night with full crowd and traffic:

| | High | Ultra | Performance |
| --- | --- | --- | --- |
| Output | 2560×1440 | 2560×1440 | 1920×1080 |
| Frame | 60 fps, GPU ≤ 14 ms at any distance | ≥ 45 fps | GPU ≤ 8 ms, so that a base M1 holds 60 fps |
| Graphics memory | ≤ 2.3 GB | ≤ 2.5 GB | ≤ 1.2 GB, aim 700 MB |

CPU ≤ 4 ms a frame, one-room edit ≤ 8 ms, no frame over 25 ms, first picture ≤ 25 MB and 5 s with a warm cache.

Shares of the 14 ms: opaque 4.5, light and air 3.2, transparent 1.4, lens and glare 1.1, lamp shadows 0.9, sea mirror 0.7, everything else 2.2.

## Measuring

- `node tools/budget.mjs` fails when a part of the frame takes more than its share, or triangles, draws, bytes sent or memory held pass their limits. With `--base other/worktree` it also fails when a part got slower. Run it before pushing anything that draws.
- `node tools/bench.mjs` (options in its header) drives fixed cameras and paths, and prints GPU time per pass, CPU time per system, triangles, draws, uploads and pipelines compiled on the way. `--ab "js;;js"` toggles something and compares in the same run.

The GPU is usually shared. After every frame the bench times 20 G multiply-adds, 3 ms on an M2 Max nobody else uses, once as compute and once as a render pass, and a chain of passes that draw nothing. Others make work take longer (`×`) and every render pass wait for its turn (`wait`); both are taken out of all GPU times. Without that, short passes seem to cost a millisecond each. Absolute times are still rough: compare within one run; triangles, draws and bytes do not depend on the machine.

## Where the time goes

Milliseconds on the GPU, 'metropolis' at 21 h in a storm, M2 Max with nobody else on its GPU, 25 December, commit 901a5fc, load average 20–35:

| | High, 1440p: street | 46 m | 130 m | 190 m | Performance, 1080p: street | 46 m | 130 m | 190 m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opaque | 2.70 | 2.78 | 5.45 | 5.50 | 1.59 | 1.72 | 3.33 | 3.61 |
| Occlusion, reflections, lamps | 1.84 | 1.34 | 1.51 | 1.00 | 0.67 | 0.53 | 0.57 | 0.34 |
| Transparent, mostly the sea | 0.69 | 1.20 | 1.47 | 2.62 | 0.71 | 0.95 | 0.87 | 1.26 |
| Bounced light | 1.37 | 1.42 | 1.43 | 1.54 | 1.03 | 1.06 | 1.03 | 0.93 |
| Sea mirror | 0.45 | 0.51 | 0.88 | 1.08 | 0.37 | 0.33 | 0.69 | 0.92 |
| Upscaling | 0.80 | 0.83 | 0.88 | 1.00 | 0.44 | 0.46 | 0.44 | 0.45 |
| Air | 1.00 | 0.84 | 0.86 | 0.70 | 0.46 | 0.37 | 0.35 | 0.29 |
| Lens, glare, exposure | 1.02 | 0.64 | 0.63 | 0.73 | 0.61 | 0.61 | 0.40 | 0.48 |
| Develop | 0.65 | 0.52 | 0.61 | 0.62 | 0.39 | 0.36 | 0.29 | 0.29 |
| Shadows of sun and lamps | 0.49 | 0.52 | 0.46 | 0.50 | 0.36 | 0.41 | 0.26 | 0.28 |
| Fog | 0.46 | 0.33 | 0.43 | 0.50 | 0.41 | 0.32 | 0.39 | 0.38 |
| Everything else | 0.53 | 0.54 | 0.57 | 0.38 | 0.48 | 0.53 | 0.26 | 0.25 |
| **All** | **12.0** | **11.5** | **15.2** | **16.2** | **7.5** | **7.6** | **8.9** | **9.5** |

From afar most of the opaque pass is geometry: 1 ms for a million triangles, whatever the resolution.

What a smaller town does not make cheaper: fog, upscaling, lens and film (by pixels), lamp shadow maps (by lamps near the camera), the sea and its mirror (by what the camera sees of it), and about 45 passes that three.js has to set up.

## Rules that keep it fast

- Opaque materials write what they are, not how they are lit: `pipeline/lampPass.ts` lights every pixel once, afterwards.
- Geometry is thrown away on the GPU, by cluster (`scene-gpu/`) and by prop (`props/cull.ts`), also when it stood behind something in the last frame (`scene-gpu/depthGrid.ts`). Whoever takes away something large calls `DepthGrid.forget`.
- Under a drawn pixel lie small triangles, so every surface shader runs more than once per pixel: what cannot be seen from afar belongs into a branch on the distance.
- Buffers that only the GPU reads are handed over (`lend.ts`) and leave no copy in JavaScript.
- Of buffers written every frame only the used part is sent (`addUpdateRange`). `DynamicDrawUsage` sends all of it, every frame.
- `Math.hypot` takes ten times as long as a square root; not in anything done per person and frame.
- Texture arrays follow the quality level (`textures/textureArray.ts`), so shaders ask for `textureDimensions` instead of knowing sizes. New arrays are `counted` and told by `see` how near they are.
- Work caused by an edit asks `engine.spare` for time, which shares 2.5 ms a frame among all; what cannot wait, such as undoing a whole town, happens behind the curtain.
- Unpacking and converting files happens in workers, and pictures take only the GPU time that a frame leaves free (`textures/pictureQueue.ts`).
- A dispatch takes as long as its longest thread: a few long rays cost as much as many. Bounced light therefore does four frames' work in one (`gi/radianceVolume.ts`).
- Shadow maps are redrawn when something still changes. Whoever calls `invalidateShadows` without need pays a millisecond a frame.
- `compileAsync` cannot prepare shadow maps: every caster is drawn once behind the loading screen (`pipeline/depthPass.ts`).

Which technique lives where: [TECHNIQUES.md](TECHNIQUES.md).
