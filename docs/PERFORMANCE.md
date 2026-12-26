# Performance

Targets on an M2 Max, 'metropolis' (1 900 rooms) in the rain at night with full crowd and traffic:

| | High | Ultra | Performance |
| --- | --- | --- | --- |
| Output | 2560×1440 | 2560×1440 | 1920×1080 |
| Frame | 60 fps, GPU ≤ 14 ms at any distance | ≥ 45 fps | GPU ≤ 8 ms, so that a base M1 holds 60 fps |
| Graphics memory | ≤ 1.85 GB, aim 1.3 | ≤ 2.5 GB | ≤ 1.05 GB, aim 700 MB |

CPU ≤ 4 ms a frame, one-room edit ≤ 8 ms, no frame over 25 ms, first picture ≤ 25 MB and 5 s with a warm cache.

Shares of the 14 ms: opaque 4.5, light and air 2.8, transparent 1.7, lens, glare and motion blur 0.9, lamp shadows 0.3, sea mirror 0.8, everything else 3.0.

## Measuring

- `node tools/budget.mjs` fails when a part of the frame takes more than its share, when triangles, draws, bytes sent or memory held pass their limits, or when a shader is written or a pipeline compiled after the first picture, whatever the weather, the hour and the player do. With `--base other/worktree` it also fails when a part got slower. Run it before pushing anything that draws.
- `node tools/bench.mjs` (options in its header) drives fixed cameras and paths, and prints GPU time per pass, CPU time per system, triangles, draws, uploads and pipelines compiled on the way. `--ab "js;;js"` toggles something and compares in the same run.
- `node tools/pace.mjs` tells what a player gets: the game in a window of any size on an emulated screen of any rate, with the governor at work: frame rate, how even it is, scale, GPU and script time.
- `node tools/cpu.mjs` profiles the main thread per function, file and part of the game, tells what the longest frames did (`--longest`) and who allocates (`--heap`). `--ab "js;;js"` changes sides every four frames: the only difference to trust while other programs run.
- `node tools/start.mjs` tells what happens from navigation to the first picture on a second visit: steps, files, pipelines, the main thread by function, and with `--memory 40` who holds how much graphics memory.
- `node tools/sharp.mjs` tells how long after navigation the first street is sharp, and how many megabytes came before the first picture.

The GPU is usually shared. After every frame the bench times 20 G multiply-adds, 3 ms on an M2 Max nobody else uses, once as compute and once as a render pass, and a chain of passes that draw nothing. Others make work take longer (`×`) and every render pass wait for its turn (`wait`); both are taken out of all GPU times. Without that, short passes seem to cost a millisecond each. Absolute times are still rough: compare within one run; triangles, draws and bytes do not depend on the machine.

## Where the time goes

Milliseconds on the GPU, 'metropolis' at 21 h in a storm, M2 Max with nobody else on its GPU, 26 December, commit 622ffca5. High at scale 0.67 of 1440p, Performance at 0.67 of 1080p, where a window that small starts:

| | High: street | 46 m | 130 m | 190 m | Performance: street | 46 m | 130 m | 190 m |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Opaque | 2.90 | 3.18 | 3.87 | 3.72 | 1.86 | 2.13 | 2.54 | 2.76 |
| Occlusion, reflections, lamps | 1.69 | 1.45 | 1.03 | 0.64 | 0.89 | 0.75 | 0.57 | 0.32 |
| Transparent, mostly the sea and rain | 1.28 | 0.92 | 1.20 | 1.75 | 0.91 | 0.75 | 0.87 | 0.98 |
| Upscaling | 1.25 | 1.25 | 1.26 | 1.69 | 0.76 | 0.72 | 0.80 | 0.72 |
| Lens, glare, exposure, motion blur | 0.94 | 0.62 | 0.60 | 0.77 | 0.62 | 0.42 | 0.41 | 0.41 |
| Air | 0.92 | 0.93 | 0.72 | 0.59 | 0.54 | 0.55 | 0.42 | 0.34 |
| Fog | 0.70 | 0.50 | 0.42 | 0.43 | 0.47 | 0.31 | 0.30 | 0.29 |
| Clouds | 0.49 | 0.41 | 0.47 | 0.59 | 0.05 | 0.23 | 0.01 | 0.19 |
| Sea mirror | 0.48 | 0.55 | 0.65 | 0.71 | 0.35 | 0.44 | 0.58 | 0.61 |
| Develop | 0.40 | 0.40 | 0.40 | 0.40 | 0.22 | 0.21 | 0.21 | 0.21 |
| Bounced light | 0.24 | 0.27 | 0.07 | 0.22 | 0.26 | 0.24 | 0.28 | 0.21 |
| Everything else | 0.55 | 0.53 | 0.51 | 0.29 | 0.63 | 0.53 | 0.30 | 0.26 |
| **All** | **11.8** | **11.0** | **11.2** | **11.8** | **7.6** | **7.3** | **7.3** | **7.3** |

Clouds are drawn in every other frame of a steady sky, except while two pictures cross over, so 40 frames catch more or less of them. Whoever walks pays 0.1 to 0.2 ms more for the lens and motion blur.

What parts of the picture cost, each hidden and shown in turns (commit 573c4fb): people at most 0.23 ms, vehicles 0.18, the far shore, splashes and the floodlights on roofs less than the noise of 0.1. The ferry of a new game takes 0.13 (commit b839f353).

From afar most of the opaque pass is geometry: 1 ms for a million triangles, whatever the resolution.

What a smaller town does not make cheaper: fog, upscaling, lens and film (by pixels), lamp shadow maps (by lamps near the camera), the sea and its mirror (by what the camera sees of it), and about 45 passes that three.js has to set up.

Two walks of 60 seconds through all districts at High: none of 7 202 frames over 25 ms, the longest 16.7. In play nothing is compiled.

CPU: 5.1 to 6.2 ms a frame at High in the bench, 4.7 to 6.1 at Performance (commit b839f353), where 4 are the aim, while other programs kept 2 to 8 of the 12 cores busy: too high by an unknown amount. three.js takes 2.2 to 2.5 (1 400 to 2 000 draws in about 45 passes), people 1.3 to 2.0, everything else about 1.5, no part of it more than 0.2. Going on would mean fewer objects in the scene, or people in a worker.

Edits, 120 of them, one every fourth frame: the call takes 4 ms (p95 9), and 3 of 480 frames take more than 25 ms of script. The first edit after loading takes 13, 22 with the rest of its frame: `Game.rehearse` runs most of its code behind the loading screen.

The title does not hold full resolution at 1440p: 60 fps at scale 0.86. Its passes take 9.5 ms at 0.67, 12.2 at 0.85 and 13.9 at 1. In three runs one of the first 900 frames took more than 25 ms.

A new game: 7.9 ms with 34 rooms, 7.6 with 71.

Graphics memory: High 1 790 MB on a stormy night, about 25 more when sun or moon draw the shadows of whatever moves; Performance 1 000. While pictures come in, compressing them takes another 17.

First picture at 1440p High, commit b839f353, other programs on 2 to 8 cores: 'metropolis' after 5.5 s and 21 MB, the title after 6.3 to 7.1 s and 23.2 MB. Until then the main thread is hardly ever idle and draws rooms for almost half of the time. In a street everything within 15 m was sharp 4 s after the first picture (commit 622ffca5).

## Rules that keep it fast

- Opaque materials write what they are, not how they are lit: `pipeline/lampPass.ts` lights every pixel once, afterwards.
- Geometry is thrown away on the GPU, by cluster and triangle (`scene-gpu/`) and by prop (`props/cull.ts`), clusters and props also when they stood behind something in the last frame (`scene-gpu/depthGrid.ts`). Whoever takes away something large calls `DepthGrid.forget`.
- Under a drawn pixel lie small triangles, so every surface shader runs more than once per pixel: what cannot be seen from afar belongs into a branch on the distance.
- Buffers that only the GPU reads are handed over (`lend.ts`) and leave no copy in JavaScript.
- Of buffers written every frame only the used part is sent (`addUpdateRange`). `DynamicDrawUsage` sends all of it, every frame.
- three.js compares everything about an object each time it draws it. `pipeline/renderer.ts` compares versions instead, which saves 0.2 ms a frame: raise `needsUpdate` or `version` for whatever changes. Nodes with `updateBefore` or `updateAfter` take the long way, and the `matrix` of a texture does nothing.
- Every object that three.js draws costs script, some 10 µs a pass, also with nothing in it: what shares a material shares its buffers too, and one object draws it all (`vehicles/hangar.ts`, `scene-gpu/cityGeometry.ts`).
- Of people further off than 30 m half are looked at in each frame, for level, parts and arms; everybody's place and step are up to date in every frame (`actors/people/crowd.ts`).
- `Math.hypot` takes ten times as long as a square root, and `[a, b] = [c, d]` makes arrays: neither in anything done per person, lamp or cell and frame.
- Indices take 16 bits: a draw starts at its own first vertex (`props/library.ts`); models with more vertices are cut into runs of triangles (`vehicles/assets.ts`).
- What the first frames took of pictures is kept in a file of the browser's own, compressed as the GPU takes it (`textures/pantry.ts`): the next visit neither fetches, decodes nor compresses it. Its version is made from the assets and the encoder (`vite.config.ts`). Without such files everything is fetched as before.
- Whole towns are drawn on another thread (`scene/architecture/drafter.ts`), edits on this one.
- What is only sharp from close by is not held for all: props share a few large places (`textures/places.ts`), vehicles fetch their fine levels when they come near (`vehicles/hangar.ts`).
- Texture arrays follow the quality level (`textures/textureArray.ts`), so shaders ask for `textureDimensions` instead of knowing sizes. New arrays are `counted` and told by `see` how near they are.
- An edit redraws the room it built at once and those around it in the next frames, before anything else (`Architecture.pressing`). Other work caused by an edit asks `engine.spare` for time, which shares 2.5 ms a frame among all; what cannot wait, such as undoing a whole town, happens behind the curtain (`Engine.hidden`), where frames may take long. The loading screen opens and the curtain rises once `CityScene.settled`.
- Matrices are worked out once a frame, before `Pipeline.render` (`engine.ts`), however many pictures are drawn of the scene.
- A shader that discards pixels makes the chip shade what lies hidden behind a surface too: whatever has holes gets a material of its own and is drawn last (`vehicles/fleet.ts`, `actors/people/crowd.ts`).
- A `StorageTexture` or `Storage3DTexture` has mip levels, and three.js fills those of flat ones after every write: `generateMipmaps = false` where nobody reads them.
- Steps of a frame that need a picture only one after the other share it (`over` in `pipeline/computed.ts`). Pictures made on the GPU that stay are compressed like any other (`PictureQueue.pack`), and arrays whose layers a town may never use have `grows` (17 MB less in 'metropolis').
- What the first picture does not show is fetched after it: wait for `PictureQueue.shown`. What they do show may be `PASSABLE` times too coarse.
- Unpacking and converting files happens in workers, and pictures take only the GPU time that a frame leaves free (`textures/pictureQueue.ts`).
- A dispatch takes as long as its longest thread: a few long rays cost as much as many. Bounced light therefore does four frames' work in one (`gi/radianceVolume.ts`).
- Shadow maps are redrawn when something still changes. Whoever calls `invalidateShadows` without need pays a millisecond a frame.
- `compileAsync` cannot prepare shadow maps: every caster is drawn once behind the loading screen (`pipeline/depthPass.ts`).
- What leaves the scene loses its shaders, and a new material has new ones (2 to 8 ms each). What comes and goes stays in the scene unseen and is lent out (`holo/index.ts`), and what is drawn many times counts in `geometry.instanceCount`: a mesh first drawn with a `count` above one gets a shader of its own.
- A picture stays for a whole number of the screen's beats, the same for all (`pipeline/pace.ts`). The governor (`pipeline/quality.ts`) gives up pictures down to 50 a second, then resolution, then features. It reads for how long the GPU is busy (`pipeline/frameClock.ts`), so a slow script costs pictures and no sharpness.
- three.js keeps one pipeline per object and material: drawn into targets of two formats in turn, an object needs a material for each, or every change of target compiles.

Which technique lives where: [TECHNIQUES.md](TECHNIQUES.md).
