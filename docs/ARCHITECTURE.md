# Architecture

TypeScript, Vite, three.js `WebGPURenderer` with TSL shaders. Surfaces, props and people are scans under `public/assets` (sources and licences in `public/assets/LICENSES.md`); buildings, signs, vehicles and sound are generated.

## Layers

`ui → game → scene → engine`, each importing only the next one down. `model` is pure data and rules, usable by all. `tests/layers.test.ts` enforces it.

| Layer | Owns |
| --- | --- |
| `model/` | Grid, rooms, wall shapes, picking, formations, fields, city codes. No three.js, no DOM. |
| `engine/` | GPU and audio. All shaders live here. Knows voxels, emitters and vertex streams, not towns. |
| `scene/` | Turns a town into engine objects: architecture, formations, life, sound, cameras. |
| `game/` | Session: input, tools, wishes, codex, saves, photo. The only layer that edits the town. |
| `ui/` | DOM. Reads `GameView`, calls `GameApi`. |

## Conventions

- Metres, y up, sea at y = 0, deck at 1.6, floors 3.4 high (`model/dims.ts`).
- A *part* is one room: `cell * LEVELS + level`.
- Randomness in geometry comes from `hash()` with stable salts, so an edit never reshuffles its neighbours.
- Geometry goes through `MeshWriter`. `prop()` places a scanned model, `light()` records a lamp that lights surfaces directly, `emit()` adds light to the GI only.
- Surfaces are named by what they are (`Mat` in `meshWriter.ts`); `materials/library.ts` says which scan stands behind each and how it takes tint, water and wear. Walls and slopes map from world position, so rooms join without seams. `decal()` and `groundDecal()` lay leaks, posters and road paint over anything already drawn.
- Streets come from `StreetPlan`: lanes, kerbs and pavements follow from the cells sharing a corner. Lanes lie below the deck, so anything that walks adds `Architecture.ground.relief()`. Whatever stands there records `block` anchors, and `ground.aside()` and `clear()` lead walkers round them. On ground, a surface's `seed` is standing water.
- Panes are one quad each. `Mat.window`, `shopWindow` and `glassFrosted` take uv 0..1, `glass`, `glassBlock` and `glasshouse` uv in metres; `seed` decides when it is lit, `glow` > 0 keeps it on.
- `signSlot(shape, seed, wish)` picks a sign; `wallSign`, `bladeSign`, `signStack`, `roofSign`, `screen` (`parts/common`) build its box, brackets, cable and light. To add one: name it in `signage/signList.ts`, draw it in `tools/assets/windows/signs/designs.js`, run `signs.mjs`.
- Pictures reach the GPU through `TextureArray` (`engine/textures/`): small tier first, block-compressed by compute, the full tier later without a recompile.
- Vents, doors, lamps, seats and other points of interest are recorded with `anchor()` and read back through `Architecture.anchors(...kinds)`.
- Room geometry is cached: a style may look only at its context and at rooms within one level and one shared vertex.
- Transparent materials apply `fog.transparent()` themselves; opaque ones are fogged in post.
- Anything that moves by itself writes motion vectors: `material.userData.moves = true`, and `positionPrevious` assigned in its `positionNode` (`engine/pipeline/motion.ts`). The opaque pass outputs them as `motion`: xy = uv now − uv one frame ago, z = view depth one frame ago, w = 1 for movers.
- Meshes on `LAYER_REFLECT` also appear in the sea's planar reflection.

## Props

- `engine/props/catalog.ts` (generated) lists every model: mount, size, description. Placed with `w.prop()`; pipes, ducts and conduits with `w.run()`.
- `engine.props.set(group, refs)` replaces one chunk's models and uploads nothing else.
- Per view a compute pass (`cull.ts`) drops what is outside, behind buildings or below a pixel, and picks one of four levels; all draws are indirect, one mesh per pipeline.
- A far tree is one card that turns to the viewer and shows the scan from the nearest of 60 sides (`trees.mjs`, `propView`).
- Models load when first placed, the two coarsest levels and small pictures first.
- Built by `tools/assets/props/`: `fetch`, `art`, `build`, `textures`, `catalog`, `licenses`, in that order. `recipe.mjs` is the list to edit; models without a scan are in `models.mjs` and `vehicles.mjs`.

## People

- `scene/life/people.ts` plays the cast: vendors, residents, sailors, whoever sits. `scene/life/throng.ts` steers thousands of walkers over the squares of `pavement.ts`. `cast.ts` decides what somebody looks like and has on, `wardrobe.ts` and `lookalikes.ts` that neighbours differ.
- `engine/actors/people/crowd.ts` draws both. Up to 1024 bodies are posed on the GPU (`poser.ts`: clips, blends, reach of hands and feet) and drawn in six levels from one set of buffers; everybody smaller is a picture taken at start (`far.ts`). In a throng simpler bodies begin nearer, which keeps the triangles within `BUDGET`.
- Shadows come from the simplest body, within `DETAILED` metres from a finer one.
- `material.ts` is skin, cloth, hair, coats and belongings in one shader; `close.ts` streams the finest pictures of whoever stands near.
- Built by `tools/assets/people/`: `fetch`, then `build` with `motion`, `bodies`, `textures`, `shared`, `beasts`. `textures` adds to what `bodies` wrote.

## Light

Units and typical values are in `engine/lights/light.ts`: scene-linear 1 = 100 nits, lamps in candela or nits.

- **Direct**: `w.light()` or `engine.lights.set(group, lights)`. Lamps that move go to `engine.lights.dynamic` every frame (64 at most, nearest first), or once to `engine.lights.floating` if they last. A world grid of 3 m cells lists the lamps that reach each cell; walls in between are looked up in *veils*, distance maps traced through the voxel city. The most important lamps near the camera also get shadow maps.
- **Bounce**: `gi.irradiance()`. Lamps feed it by themselves; what a lamp sends beyond its `range` arrives this way. `w.emit()` is for glow without a lamp.
- **Air**: froxels scatter the same lamps with the same shadows.
- **Materials**: `lit(gi, { albedo, rough, … })` gives sun, lamps, bounce and reflections; a `SurfaceMaterial` with `surfaceVars()` does so for custom shaders. Skin, cloth and hair pass a `Body` (`flesh`, `strand`, `along`) to `CityLighting`. Particles and other things without a surface use `gi.lamps.air(position, ray, size)`.
- **Casting**: `mesh.castShadow = true`; whatever moves adds `userData.dynamic = true`, or its shadow stays behind in the cached maps.

## Sound

- Everything is synthesised: `engine/audio/bake/` renders loops (`beds.ts`) and one-shots (`foley.ts`) in a worker, `space.ts` gives the loudest emitters a voice with distance, walls and reverb.
- `scene/soundscape.ts` decides what sounds where. `scene/voices.ts` listens to the crowd: conversations in five invented tongues nearby (`bake/voices.ts`), murmur from four sides, a roar for the whole street, shoes, umbrellas, sellers.

## An edit, end to end

`Town.apply` → `CityScene.onEdits` → formations and fields recomputed → dirty columns rebuilt (`Architecture`) → chunks merged → voxels and emitters committed to `RadianceVolume` → shadows refreshed → rise, splash, note.

The rise is `engine.raise(part, foot, height, delay)`: a vertex offset per part, with its lamps and lit windows waking a moment later. Water, sparks, falling scaffold and rubble around it come from `scene/site.ts`.
