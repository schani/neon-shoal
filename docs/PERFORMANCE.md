# Performance

Targets on an M2 Max, 'metropolis' (1 900 rooms) in the rain at night with full crowd and traffic:

| | High | Ultra | Performance |
| --- | --- | --- | --- |
| Output | 2560×1440 | 2560×1440 | 1920×1080 |
| Frame | 60 fps, GPU ≤ 14 ms at any distance | ≥ 45 fps | GPU ≤ 8 ms, so that a base M1 holds 60 fps |
| Graphics memory | ≤ 1.95 GB | ≤ 2.5 GB | ≤ 1.1 GB, aim 700 MB |

CPU ≤ 4 ms a frame, one-room edit ≤ 8 ms, no frame over 25 ms, first picture ≤ 25 MB and 5 s with a warm cache.

Shares of the 14 ms: opaque 4.5, light and air 2.8, transparent 1.7, lens, glare and motion blur 0.9, lamp shadows 0.3, sea mirror 0.8, everything else 3.0.

## Measuring

- `node tools/budget.mjs` fails when a part of the frame takes more than its share, when triangles, draws, bytes sent or memory held pass their limits, or when anything is compiled as day and night go by. With `--base other/worktree` it also fails when a part got slower. Run it before pushing anything that draws.
- `node tools/bench.mjs` (options in its header) drives fixed cameras and paths, and prints GPU time per pass, CPU time per system, triangles, draws, uploads and pipelines compiled on the way. `--ab "js;;js"` toggles something and compares in the same run.
- `node tools/sharp.mjs` tells how long after navigation the first street is sharp, and how many megabytes came before the first picture.

The GPU is usually shared. After every frame the bench times 20 G multiply-adds, 3 ms on an M2 Max nobody else uses, once as compute and once as a render pass, and a chain of passes that draw nothing. Others make work take longer (`×`) and every render pass wait for its turn (`wait`); both are taken out of all GPU times. Without that, short passes seem to cost a millisecond each. Absolute times are still rough: compare within one run; triangles, draws and bytes do not depend on the machine.

## Where the time goes

Milliseconds on the GPU, 'metropolis' at 21 h in a storm, M2 Max with nobody else on its GPU, 25 December, commit 573c4fb, load average 15 to 16. High at scale 0.67 of 1440p, Performance at 0.67 of 1080p, where a window that small starts:

| | High: street | 46 m | 130 m | 190 m | Performance: street | 46 m | 130 m | 190 m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opaque | 2.81 | 2.85 | 4.21 | 3.97 | 1.87 | 1.96 | 3.18 | 3.52 |
| Occlusion, reflections, lamps | 1.74 | 1.27 | 1.04 | 0.52 | 0.91 | 0.65 | 0.59 | 0.32 |
| Transparent, mostly the sea | 0.51 | 1.02 | 1.34 | 1.70 | 0.88 | 0.87 | 0.92 | 1.19 |
| Clouds | 0.52 | 0.04 | 0.50 | 0.49 | 0.06 | 0.23 | 0.02 | 0.20 |
| Bounced light | 0.25 | 0.28 | 0.14 | 0.22 | 0.27 | 0.26 | 0.28 | 0.21 |
| Sea mirror | 0.56 | 0.59 | 0.71 | 0.87 | 0.49 | 0.47 | 0.72 | 0.82 |
| Upscaling | 1.02 | 1.02 | 1.03 | 1.03 | 0.58 | 0.59 | 0.60 | 0.60 |
| Air | 0.97 | 0.82 | 0.73 | 0.57 | 0.54 | 0.48 | 0.43 | 0.35 |
| Lens, glare, exposure, motion blur | 0.93 | 0.63 | 0.63 | 0.63 | 0.65 | 0.42 | 0.43 | 0.43 |
| Develop | 0.35 | 0.34 | 0.34 | 0.34 | 0.19 | 0.18 | 0.19 | 0.19 |
| Fog | 0.50 | 0.39 | 0.36 | 0.36 | 0.31 | 0.23 | 0.26 | 0.24 |
| Everything else | 0.48 | 0.54 | 0.49 | 0.24 | 0.49 | 0.54 | 0.29 | 0.26 |
| **All** | **10.6** | **9.8** | **11.5** | **11.0** | **7.2** | **6.9** | **7.9** | **8.3** |

Clouds are drawn in every other frame of a steady sky, except while two pictures cross over, so 40 frames catch more or less of them. Whoever walks pays 0.1 to 0.2 ms more for the lens and motion blur.

What parts of the picture cost, each hidden and shown in turns: people at most 0.23 ms, vehicles 0.18, the far shore, splashes and the floodlights on roofs less than the noise of 0.1.

From afar most of the opaque pass is geometry: 1 ms for a million triangles, whatever the resolution.

What a smaller town does not make cheaper: fog, upscaling, lens and film (by pixels), lamp shadow maps (by lamps near the camera), the sea and its mirror (by what the camera sees of it), and about 45 passes that three.js has to set up.

Two walks of 60 seconds through all districts at High: none of 7 202 frames over 25 ms, the longest 16.7. Dawn and dusk, dry and cloudy: nothing compiled, no frame over 25 ms.

CPU: 5.4 to 6.8 ms a frame at High in the bench and 4.5 to 4.7 on the walks, where 4 are the aim. Meanwhile other programs used 1.6 to 6.9 of the 12 cores. three.js takes 2.5 to 3.0 (1 400 to 1 900 draws in about 45 passes), 442 people 1.4 to 2.0, everything else about 1, no part of it more than 0.3. Going on would mean fewer objects in the scene, or people in a worker.

Edits, 120 of them, one every fourth frame: the call takes 5 ms (p95 10), and 1 to 3 of 480 frames take more than 25 ms of script. The first edit after loading takes 16 on a busy machine (load 70): `Game.rehearse` runs most of its code behind the loading screen.

The title does not hold full resolution at 1440p: 60 fps at scale 0.86. Its passes take 9.6 ms at 0.67, 12.8 at 0.85 and 14.3 at 1. None of its first frames takes more than 25 ms (three runs, load 40 to 65).

Graphics memory: High 1 913 MB on a stormy night, about 25 more when sun or moon draw the shadows of whatever moves; Performance 1 051. While pictures come in, compressing them takes another 17.

First street, 1440p High: first picture after 5.1 s and 21.8 MB, everything within 15 m sharp after 8.3 s.

## Rules that keep it fast

- Opaque materials write what they are, not how they are lit: `pipeline/lampPass.ts` lights every pixel once, afterwards.
- Geometry is thrown away on the GPU, by cluster (`scene-gpu/`) and by prop (`props/cull.ts`), also when it stood behind something in the last frame (`scene-gpu/depthGrid.ts`). Whoever takes away something large calls `DepthGrid.forget`.
- Under a drawn pixel lie small triangles, so every surface shader runs more than once per pixel: what cannot be seen from afar belongs into a branch on the distance.
- Buffers that only the GPU reads are handed over (`lend.ts`) and leave no copy in JavaScript.
- Of buffers written every frame only the used part is sent (`addUpdateRange`). `DynamicDrawUsage` sends all of it, every frame.
- `Math.hypot` takes ten times as long as a square root; not in anything done per person and frame.
- Indices take 16 bits: a draw starts at its own first vertex (`props/library.ts`), or a level has its own buffers (`vehicles/fleet.ts`).
- Texture arrays follow the quality level (`textures/textureArray.ts`), so shaders ask for `textureDimensions` instead of knowing sizes. New arrays are `counted` and told by `see` how near they are.
- Work caused by an edit asks `engine.spare` for time, which shares 2.5 ms a frame among all; what cannot wait, such as undoing a whole town, happens behind the curtain (`Engine.hidden`), where frames may take long. The loading screen opens and the curtain rises once `CityScene.settled`.
- Matrices are worked out once a frame, before `Pipeline.render` (`engine.ts`), however many pictures are drawn of the scene.
- A shader that discards pixels makes the chip shade what lies hidden behind a surface too: whatever has holes gets a material of its own and is drawn last (`vehicles/fleet.ts`, `actors/people/crowd.ts`).
- A `StorageTexture` or `Storage3DTexture` has mip levels, and three.js fills those of flat ones after every write: `generateMipmaps = false` where nobody reads them.
- Steps of a frame that need a picture only one after the other share it (`over` in `pipeline/computed.ts`). Pictures made on the GPU that stay are compressed like any other (`PictureQueue.pack`), and arrays whose layers a town may never use have `grows` (17 MB less in 'metropolis').
- What the first picture does not show is fetched after it: wait for `PictureQueue.shown`. What they do show may be `PASSABLE` times too coarse.
- Unpacking and converting files happens in workers, and pictures take only the GPU time that a frame leaves free (`textures/pictureQueue.ts`).
- A dispatch takes as long as its longest thread: a few long rays cost as much as many. Bounced light therefore does four frames' work in one (`gi/radianceVolume.ts`).
- Shadow maps are redrawn when something still changes. Whoever calls `invalidateShadows` without need pays a millisecond a frame.
- `compileAsync` cannot prepare shadow maps: every caster is drawn once behind the loading screen (`pipeline/depthPass.ts`).
- three.js keeps one pipeline per object and material: drawn into targets of two formats in turn, an object needs a material for each, or every change of target compiles.

Which technique lives where: [TECHNIQUES.md](TECHNIQUES.md).
