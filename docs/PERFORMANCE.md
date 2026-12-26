# Performance

Targets on an M2 Max, 'metropolis' (2 000 rooms) in the rain at night with full crowd and traffic:

| | High | Ultra | Performance |
| --- | --- | --- | --- |
| Output | 2560×1440 | 2560×1440 | 1920×1080 |
| Frame | 60 fps, GPU ≤ 14 ms at any distance | ≥ 45 fps | GPU ≤ 8 ms, so that a base M1 holds 60 fps |
| Graphics memory | ≤ 2.0 GB | ≤ 2.5 GB | ≤ 1.2 GB, aim 700 MB |

CPU ≤ 4 ms a frame, one-room edit ≤ 8 ms, no frame over 25 ms, first picture ≤ 25 MB and 5 s with a warm cache.

Shares of the 14 ms: opaque 4.5, light and air 2.8, transparent 1.4, lens and glare 0.9, lamp shadows 0.6, sea mirror 0.8, everything else 3.0.

## Measuring

- `node tools/budget.mjs` fails when a part of the frame takes more than its share, when triangles, draws, bytes sent or memory held pass their limits, or when anything is compiled as day and night go by. With `--base other/worktree` it also fails when a part got slower. Run it before pushing anything that draws.
- `node tools/bench.mjs` (options in its header) drives fixed cameras and paths, and prints GPU time per pass, CPU time per system, triangles, draws, uploads and pipelines compiled on the way. `--ab "js;;js"` toggles something and compares in the same run.
- `node tools/sharp.mjs` tells how long after navigation the first street is sharp, and how many megabytes came before the first picture.

The GPU is usually shared. After every frame the bench times 20 G multiply-adds, 3 ms on an M2 Max nobody else uses, once as compute and once as a render pass, and a chain of passes that draw nothing. Others make work take longer (`×`) and every render pass wait for its turn (`wait`); both are taken out of all GPU times. Without that, short passes seem to cost a millisecond each. Absolute times are still rough: compare within one run; triangles, draws and bytes do not depend on the machine.

## Where the time goes

Milliseconds on the GPU, 'metropolis' at 21 h in a storm, M2 Max with nobody else on its GPU, 25 December, commit 1b86722, load average 62–80. High at scale 0.67 of 1440p, Performance at 0.67 of 1080p, where a window that small starts:

| | High: street | 46 m | 130 m | 190 m | Performance: street | 46 m | 130 m | 190 m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opaque | 2.86 | 2.80 | 4.84 | 4.49 | 1.95 | 1.91 | 3.67 | 3.89 |
| Occlusion, reflections, lamps | 1.64 | 1.28 | 1.09 | 0.53 | 0.86 | 0.71 | 0.60 | 0.31 |
| Transparent, mostly the sea | 0.78 | 0.89 | 0.88 | 1.60 | 0.71 | 0.75 | 0.62 | 1.00 |
| Clouds | 1.14 | 0.71 | 0.35 | 0.63 | 0.10 | 0.22 | 0.05 | 0.20 |
| Bounced light | 0.19 | 0.24 | 0.06 | 0.18 | 0.23 | 0.24 | 0.19 | 0.18 |
| Sea mirror | 0.45 | 0.59 | 0.81 | 0.98 | 0.43 | 0.49 | 0.76 | 0.90 |
| Upscaling | 1.04 | 1.04 | 1.04 | 1.09 | 0.60 | 0.59 | 0.59 | 0.60 |
| Air | 0.96 | 0.84 | 0.81 | 0.61 | 0.52 | 0.47 | 0.45 | 0.35 |
| Lens, glare, exposure | 0.86 | 0.50 | 0.50 | 0.51 | 0.58 | 0.36 | 0.35 | 0.36 |
| Develop | 0.66 | 0.53 | 0.55 | 0.54 | 0.39 | 0.26 | 0.29 | 0.28 |
| Fog | 0.42 | 0.42 | 0.38 | 0.42 | 0.51 | 0.39 | 0.46 | 0.43 |
| Everything else | 0.38 | 0.44 | 0.49 | 0.26 | 0.42 | 0.40 | 0.25 | 0.24 |
| **All** | **11.4** | **10.3** | **11.8** | **11.9** | **7.3** | **6.8** | **8.3** | **8.7** |

Clouds take 2 ms (Performance 0.6) in every other frame for two of about 2.6 seconds: 0.8 (0.25) on average, which 40 frames catch more or less of. Whoever walks or turns pays for motion blur on top: about 1 ms on a busy machine, not yet measured on a quiet one.

From afar most of the opaque pass is geometry: 1 ms for a million triangles, whatever the resolution.

What a smaller town does not make cheaper: fog, upscaling, lens and film (by pixels), lamp shadow maps (by lamps near the camera), the sea and its mirror (by what the camera sees of it), and about 45 passes that three.js has to set up.

Of four walks of 60 seconds at High, three had 0, 1 and 2 frames over 25 ms. The fourth had 42 within four seconds, where the repeat had none; presumably something else held the GPU.

CPU: 4.8 to 5.8 ms a frame at High on that busy machine, where 4 are the aim. three.js takes 2.3 to 2.9 (1 400 to 1 900 draws in about 45 passes), 445 people 1.2 to 2.0, everything else about 1, no part of it more than 0.2. Going on would mean fewer objects in the scene, or people in a worker.

The title does not hold full resolution at 1440p: its passes take 9.5 ms at scale 0.67, 12.4 at 0.85 and 14.5 at 1, and live frames 1 to 3 more.

Graphics memory, commit c7c24c2: High 1 915 MB on a stormy night, 1 940 by day and on a clear night, when sun or moon draw the shadows of whatever moves; Performance 1 143.

First street, 1440p High: page ready after 5.0 to 6.1 s and 22 MB, everything within 15 m sharp after 10.7 to 12.7 s.

## Rules that keep it fast

- Opaque materials write what they are, not how they are lit: `pipeline/lampPass.ts` lights every pixel once, afterwards.
- Geometry is thrown away on the GPU, by cluster (`scene-gpu/`) and by prop (`props/cull.ts`), also when it stood behind something in the last frame (`scene-gpu/depthGrid.ts`). Whoever takes away something large calls `DepthGrid.forget`.
- Under a drawn pixel lie small triangles, so every surface shader runs more than once per pixel: what cannot be seen from afar belongs into a branch on the distance.
- Buffers that only the GPU reads are handed over (`lend.ts`) and leave no copy in JavaScript.
- Of buffers written every frame only the used part is sent (`addUpdateRange`). `DynamicDrawUsage` sends all of it, every frame.
- `Math.hypot` takes ten times as long as a square root; not in anything done per person and frame.
- Texture arrays follow the quality level (`textures/textureArray.ts`), so shaders ask for `textureDimensions` instead of knowing sizes. New arrays are `counted` and told by `see` how near they are.
- Work caused by an edit asks `engine.spare` for time, which shares 2.5 ms a frame among all; what cannot wait, such as undoing a whole town, happens behind the curtain.
- A `StorageTexture` or `Storage3DTexture` has mip levels, and three.js fills those of flat ones after every write: `generateMipmaps = false` where nobody reads them.
- Steps of a frame that need a picture only one after the other share it (`over` in `pipeline/computed.ts`). Pictures made on the GPU that stay are compressed like any other (`PictureQueue.pack`), and arrays whose layers a town may never use have `grows` (17 MB less in 'metropolis').
- What the first frames do not show is fetched after them: wait for `PictureQueue.shown`. What they do show may be `PASSABLE` times too coarse.
- Unpacking and converting files happens in workers, and pictures take only the GPU time that a frame leaves free (`textures/pictureQueue.ts`).
- A dispatch takes as long as its longest thread: a few long rays cost as much as many. Bounced light therefore does four frames' work in one (`gi/radianceVolume.ts`).
- Shadow maps are redrawn when something still changes. Whoever calls `invalidateShadows` without need pays a millisecond a frame.
- `compileAsync` cannot prepare shadow maps: every caster is drawn once behind the loading screen (`pipeline/depthPass.ts`).
- three.js keeps one pipeline per object and material: drawn into targets of two formats in turn, an object needs a material for each, or every change of target compiles.

Which technique lives where: [TECHNIQUES.md](TECHNIQUES.md).
