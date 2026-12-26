# Techniques

Every rendering, animation, audio, world-building and performance technique on the client's list, checked against the code.
*Yes*: in use. *Partly*: the note says what is missing. *No*: the note says why. A file next to a *no* shows what stands in.
Of 345 techniques: **208 yes, 50 partly, 87 no**.

## Lighting

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Global Illumination (GI)<br>Real-time GI | yes | [radianceVolume.ts](../src/engine/gi/radianceVolume.ts) | Voxel city, 1.5 m cells, relit on the GPU |
| Baked GI<br>Lightmaps | no |  | The city is rebuilt while you play |
| Light Probes<br>Irradiance Volumes | yes | [probeField.ts](../src/engine/gi/probeField.ts) | 3 m grid of probes |
| DDGI (Dynamic Diffuse Global Illumination) | partly | [probeField.ts](../src/engine/gi/probeField.ts) | Probes trace rays and keep history; no visibility maps per probe |
| Radiance Cache | yes | [glowField.ts](../src/engine/gi/glowField.ts) | Lit radiance per voxel |
| Surfel GI | no |  | Voxels and probes do this |
| Voxel GI (VXGI) | yes | [voxelField.ts](../src/engine/gi/voxelField.ts), [glowField.ts](../src/engine/gi/glowField.ts) | Cone marching for glossy light; probes for diffuse |
| Screen-Space GI (SSGI) | no |  | Bounces finer than a voxel are missing |
| Lumen-style Hybrid GI | partly | [screenLight.ts](../src/engine/pipeline/screenLight.ts) | Screen traces over voxels for reflections only, not diffuse |
| Multi-Bounce Indirect Light | yes | [probeField.ts](../src/engine/gi/probeField.ts) | Rays that hit a wall read the probes there |
| Color Bleeding | yes | [voxelField.ts](../src/engine/gi/voxelField.ts) | Voxels store albedo |
| Sky Light | yes | [skylight.ts](../src/engine/gi/skylight.ts) |  |
| Skylight Occlusion | yes | [probeField.ts](../src/engine/gi/probeField.ts) | Probe rays that escape see the sky |
| Bent Normals | no |  | GTAO keeps one visibility value |
| Spherical Harmonics (SH) Lighting | yes | [sh.ts](../src/engine/gi/sh.ts) | First order |
| Image-Based Lighting (IBL) | partly | [skylight.ts](../src/engine/gi/skylight.ts), [radiance.ts](../src/engine/sky/radiance.ts) | Light from the drawn sky; no prefiltered map |
| HDRI Environment Lighting | no |  | Sky follows clock and weather |
| Physical Sun & Sky | partly | [environment.ts](../src/engine/environment.ts), [radiance.ts](../src/engine/sky/radiance.ts) | Colours keyed by hour, no scattering model |
| Directional Light | yes | [engine.ts](../src/engine/engine.ts) | Sun or moon |
| Point / Spot / Rect / Area Lights<br>LTC Area Lights | yes | [lamps.wgsl.ts](../src/engine/lights/lamps.wgsl.ts), [lights.ts](../src/engine/lights/lights.ts) |  |
| IES Light Profiles | partly | [lamps.wgsl.ts](../src/engine/lights/lamps.wgsl.ts) | Analytic beam shapes, no measured files |
| Light Functions / Gobos / Cookies | partly | [lamps.wgsl.ts](../src/engine/lights/lamps.wgsl.ts), [clouds.ts](../src/engine/sky/clouds.ts) | Pool ripples, flicker, cloud shade; no cookie textures |
| Emissive Lighting | yes | [voxelField.ts](../src/engine/gi/voxelField.ts), [lightTree.ts](../src/engine/gi/lightTree.ts) | Signs and windows light the street |
| Practical Lights<br>Motivated Lighting | yes | [lamps.ts](../src/scene/formations/kit/lamps.ts), [lampPosts.ts](../src/scene/architecture/parts/common/lampPosts.ts), [doorLights.ts](../src/scene/architecture/parts/common/doorLights.ts) | Street lamps, door lamps, stall bulbs |
| Three-Point Lighting | no |  | The camera roams; only the city lights it |
| Rim Light | partly | [deferred.wgsl.ts](../src/engine/lights/deferred.wgsl.ts), [lighting.ts](../src/engine/actors/people/lighting.ts) | Hair and wool glow at the edge; no rim lamps |
| Bounce Card / Fill Light | no |  | GI fills |
| Light Portals | no |  | Rooms behind panes are pictures |
| Clustered Forward / Deferred Lighting | yes | [lightGrid.ts](../src/engine/lights/lightGrid.ts), [lampPass.ts](../src/engine/pipeline/lampPass.ts) | 3 m world cells, 23 strongest lamps each |
| Tiled Lighting | no |  | World cells serve every view |
| Many-Light Sampling | partly | [lightTree.ts](../src/engine/gi/lightTree.ts) | Light tree sums far lamps for GI; no random sampling |
| ReSTIR<br>MegaLights-style Stochastic Lighting | no |  | Lamps per cell are capped instead |
| Light Leaking Prevention | yes | [veils.ts](../src/engine/lights/veils.ts), [probeField.ts](../src/engine/gi/probeField.ts) | Lamps are blocked by traced voxels |
| Physically Based Light Units (Lux, Lumens, Candela) | yes | [light.ts](../src/engine/lights/light.ts) | Nits and candela; 1 = 100 nits |
| Kelvin Color Temperature | partly | [environment.ts](../src/engine/environment.ts) | Sun and moon only; lamps carry RGB |
| Time-of-Day Lighting | yes | [environment.ts](../src/engine/environment.ts) |  |

## Shadows & Occlusion

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Shadow Maps | yes | [shadows.ts](../src/engine/pipeline/shadows.ts), [lampShadows.ts](../src/engine/lights/lampShadows.ts) | Sun or moon, and the most important lamps |
| Cascaded Shadow Maps (CSM) | partly | [shadows.ts](../src/engine/pipeline/shadows.ts) | Whole-city map plus focus map, not split by distance |
| Cascade Blending | no | [shadows.ts](../src/engine/pipeline/shadows.ts) | Hard switch at the edge of the focus map |
| Virtual Shadow Maps | no |  | Two cached maps cover the town |
| PCF Soft Shadows<br>PCSS (Percentage-Closer Soft Shadows) | yes | [shadows.ts](../src/engine/pipeline/shadows.ts), [lamps.wgsl.ts](../src/engine/lights/lamps.wgsl.ts) |  |
| Contact Shadows<br>Screen-Space Shadows | yes | [occlusion.ts](../src/engine/pipeline/occlusion.ts), [lampPass.ts](../src/engine/pipeline/lampPass.ts) |  |
| Distance Field Shadows | no |  | Voxels block lamps that have no map |
| Capsule Shadows | no | [contact.ts](../src/engine/actors/contact.ts) | Soft dark patches underfoot instead |
| Ray-Traced Shadows | no |  | WebGPU has no hardware rays |
| Cloud Shadows | yes | [clouds.ts](../src/engine/sky/clouds.ts), [sky.ts](../src/engine/sky/sky.ts) |  |
| Shadow Bias / Slope Bias | yes | [shadows.ts](../src/engine/pipeline/shadows.ts) |  |
| Ambient Occlusion (AO)<br>GTAO<br>Horizon-Based Occlusion | yes | [occlusion.ts](../src/engine/pipeline/occlusion.ts) | Half resolution, denoised |
| SSAO<br>HBAO+ | no |  | GTAO replaces them |
| Ray-Traced AO (RTAO)<br>Distance Field AO | no |  | GTAO near, probes far |
| Baked AO | yes | [textures.mjs](../tools/assets/props/textures.mjs), [net.c](../tools/assets/vehicles/net.c), [pack.mjs](../tools/assets/people/pack.mjs) | Props, vehicles, people; not buildings |
| Specular Occlusion<br>Micro-Shadowing | yes | [cityLighting.ts](../src/engine/materials/cityLighting.ts) |  |

## Reflections

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Screen-Space Reflections (SSR) | yes | [reflections.ts](../src/engine/pipeline/reflections.ts) |  |
| Hi-Z SSR | no | [reflections.ts](../src/engine/pipeline/reflections.ts) | Plain march, no depth pyramid |
| Reflection Probes<br>Reflection Captures<br>Box-Projected / Parallax-Corrected Cubemaps | no |  | Voxel cones answer everywhere |
| Planar Reflections | yes | [reflection.ts](../src/engine/water/reflection.ts) | Sea only |
| Ray-Traced Reflections | no |  | WebGPU has no hardware rays |
| Hybrid Reflections (SSR + RT Fallback) | partly | [screenLight.ts](../src/engine/pipeline/screenLight.ts) | Falls back to voxel cones, not RT |
| Stochastic SSR<br>Glossy Reflections | yes | [reflections.ts](../src/engine/pipeline/reflections.ts) | Rays follow roughness, history cleans up |
| Fresnel<br>Specular Highlights | yes | [cityLighting.ts](../src/engine/materials/cityLighting.ts), [water.ts](../src/engine/water/water.ts) |  |
| Specular Anti-Aliasing | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts), [prop.ts](../src/engine/materials/wgsl/prop.ts) | Detail lost to distance turns into roughness |

## Ray Tracing & Path Tracing

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Hardware Ray Tracing<br>Ray Queries / Inline Ray Tracing<br>TLAS / BLAS | no |  | Not in WebGPU |
| BVH (Bounding Volume Hierarchy) | no | [lightTree.ts](../src/engine/gi/lightTree.ts) | Rays march voxels; only lamps form a tree |
| RT Global Illumination (RTGI) | partly | [probeField.ts](../src/engine/gi/probeField.ts) | Compute rays through voxels, not triangles |
| RT Reflections<br>RT Shadows<br>RT Translucency<br>RT Caustics | no |  | Screen, voxel and map methods stand in |
| Path Tracing | no | [pipeline.ts](../src/engine/pipeline/pipeline.ts) | Photos average many frames instead |
| Denoising | yes | [occlusion.ts](../src/engine/pipeline/occlusion.ts), [reflections.ts](../src/engine/pipeline/reflections.ts) |  |
| SVGF / Temporal Denoiser | partly | [reflections.ts](../src/engine/pipeline/reflections.ts) | Temporal and spatial, without variance guidance |
| NRD-style Denoising | no |  | Two small denoisers suffice |
| Importance Sampling | yes | [reflections.ts](../src/engine/pipeline/reflections.ts) | One GGX-distributed ray per pixel |
| Blue Noise Sampling | yes | [noise.ts](../src/engine/pipeline/noise.ts) |  |

## Materials & Surfaces

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| PBR (Physically Based Rendering)<br>Metallic / Roughness Workflow | yes | [lit.ts](../src/engine/materials/lit.ts), [cityLighting.ts](../src/engine/materials/cityLighting.ts) |  |
| Albedo / Base Color<br>Normal Maps<br>Roughness Maps<br>Height Maps | yes | [library.ts](../src/engine/materials/library.ts), [textured.ts](../src/engine/materials/wgsl/textured.ts) | Scanned sets |
| Detail Normal Maps | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts), [material.ts](../src/engine/actors/people/material.ts) | Walls; threads and pores on people |
| Parallax Occlusion Mapping (POM) | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts) | Deep surfaces near the camera |
| Displacement | partly | [water.ts](../src/engine/water/water.ts), [seabed.ts](../src/engine/water/seabed.ts) | Sea and seabed only |
| Tessellation<br>Micro-Displacement | no |  | WebGPU has no tessellation; POM does it |
| Triplanar Mapping | partly | [shade.wgsl.ts](../src/engine/vehicles/shade.wgsl.ts), [city.ts](../src/engine/materials/wgsl/city.ts) | Vehicles: one dithered axis per pixel; walls: one world plane |
| Layered Materials<br>Material Blending<br>Height-Based Blending | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts) | Dirt, moss and water settle by height |
| Vertex Color Blending | yes | [meshWriter.ts](../src/engine/geometry/meshWriter.ts), [city.ts](../src/engine/materials/wgsl/city.ts) | Tint and wear per vertex |
| Clear Coat | yes | [light.ts](../src/engine/lights/light.ts), [deferred.wgsl.ts](../src/engine/lights/deferred.wgsl.ts), [cityLighting.ts](../src/engine/materials/cityLighting.ts) | Sharp lacquer over a broad lobe of flakes; vehicles |
| Anisotropy | yes | [body.wgsl.ts](../src/engine/lights/body.wgsl.ts) | Hair only |
| Sheen | partly | [deferred.wgsl.ts](../src/engine/lights/deferred.wgsl.ts), [lighting.ts](../src/engine/actors/people/lighting.ts) | Edge glow on cloth, no sheen lobe |
| Thin-Film Iridescence | yes | [water.ts](../src/engine/materials/wgsl/water.ts), [textured.ts](../src/engine/materials/wgsl/textured.ts) | Oil on wet asphalt |
| Subsurface Scattering (SSS) | partly | [lighting.ts](../src/engine/actors/people/lighting.ts), [body.wgsl.ts](../src/engine/lights/body.wgsl.ts) | Skin softens the terminator; no diffusion profile |
| Screen-Space Subsurface Scattering | no |  | No blur pass for skin |
| Translucency<br>Two-Sided Foliage Shading | yes | [leaf.ts](../src/engine/materials/wgsl/leaf.ts), [prop.ts](../src/engine/materials/wgsl/prop.ts) |  |
| Transmission | partly | [water.ts](../src/engine/water/water.ts), [pools.ts](../src/engine/holo/pools.ts) | Water refracts; panes do not bend light |
| Multi-Scatter Energy Compensation<br>GGX / Microfacet BRDF | yes | [cityLighting.ts](../src/engine/materials/cityLighting.ts) |  |
| Detail Textures | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts) |  |
| Texture Atlases | yes | [markSets.ts](../src/engine/materials/markSets.ts), [print.mjs](../tools/assets/street/print.mjs), [drawArt.mjs](../tools/assets/vehicles/drawArt.mjs) | Decal sheets, printed goods, vehicle art |
| Trim Sheets | no | [meshWriter.ts](../src/engine/geometry/meshWriter.ts) | Mouldings are modelled, surfaces tile |
| Tileable Textures<br>Texture Bombing / Anti-Tiling | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts) |  |
| Stochastic Texturing | partly | [textured.ts](../src/engine/materials/wgsl/textured.ts) | Two shifted copies, no histogram preservation |
| Decals<br>Mesh Decals | yes | [decals.ts](../src/engine/materials/wgsl/decals.ts), [cityMaterial.ts](../src/engine/materials/cityMaterial.ts) |  |
| Deferred Decals | partly | [cityMaterial.ts](../src/engine/materials/cityMaterial.ts) | Quads blend into the G-buffer; none are projected |
| Wear & Tear / Edge Wear<br>Weathering<br>Grime / Dirt Masks | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts), [grime.mjs](../tools/assets/vehicles/grime.mjs), [shade.wgsl.ts](../src/engine/vehicles/shade.wgsl.ts) | Flying cars: streaks, runs and soot baked from each hull |
| Curvature Maps | partly | [net.c](../tools/assets/vehicles/net.c), [shade.wgsl.ts](../src/engine/vehicles/shade.wgsl.ts) | Per vertex, vehicles only |
| Wetness / Rain Puddles | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts), [water.ts](../src/engine/materials/wgsl/water.ts) |  |
| Snow Accumulation | no |  | The climate is rain |
| Moss / Age Layers<br>Procedural Materials | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts) |  |

## Geometry & Detail

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Level of Detail (LOD) | yes | [pick.wgsl.ts](../src/engine/scene-gpu/pick.wgsl.ts), [cull.ts](../src/engine/props/cull.ts), [crowd.ts](../src/engine/actors/people/crowd.ts), [fleet.ts](../src/engine/vehicles/fleet.ts) | Rooms, props, people, vehicles |
| HLOD (Hierarchical LOD) | no |  | Distant rooms and props are not merged |
| Virtual Geometry (Nanite-style) | partly | [pick.wgsl.ts](../src/engine/scene-gpu/pick.wgsl.ts) | GPU picks clusters; level per room, no cluster hierarchy |
| Meshlets / Cluster Culling | yes | [clusters.ts](../src/engine/scene-gpu/clusters.ts), [pick.wgsl.ts](../src/engine/scene-gpu/pick.wgsl.ts) | 64 triangles; frustum, size and backface cone |
| GPU-Driven Rendering<br>Indirect Draw | yes | [cityGeometry.ts](../src/engine/scene-gpu/cityGeometry.ts), [cull.ts](../src/engine/props/cull.ts) |  |
| Instancing | yes | [props.ts](../src/engine/props/props.ts), [crowd.ts](../src/engine/actors/people/crowd.ts), [fleet.ts](../src/engine/vehicles/fleet.ts) |  |
| Hierarchical Instanced Meshes | no |  | The GPU tests every prop |
| Impostors | yes | [propMaterial.ts](../src/engine/props/propMaterial.ts), [far.ts](../src/engine/actors/people/far.ts) | Far trees and walkers |
| Octahedral Impostors | no | [trees.mjs](../tools/assets/props/trees.mjs) | 60 fixed views on one turning card |
| Billboards | yes | [fires.ts](../src/engine/weather/fires.ts), [bursts.ts](../src/engine/weather/bursts.ts) |  |
| Mesh Simplification | yes | [simplify.ts](../src/engine/scene-gpu/simplify.ts), [lods.mjs](../tools/assets/props/lods.mjs) | Rooms at run time, props beforehand |
| Bevel / Chamfer Edges | yes | [meshWriter.ts](../src/engine/geometry/meshWriter.ts), [shapes.ts](../src/scene/architecture/parts/common/shapes.ts), [shapes.mjs](../tools/assets/props/shapes.mjs) |  |
| Weighted Normals<br>Smoothing Groups | yes | [shapes.mjs](../tools/assets/props/shapes.mjs) | Weighted by area, split by crease angle |
| Silhouette Detail | yes | [massing.ts](../src/scene/architecture/plan/massing.ts), [roofscape.ts](../src/scene/architecture/plan/roofscape.ts) |  |
| Kitbashing | yes | [kit.mjs](../tools/assets/props/kit.mjs), [kit.mjs](../tools/assets/vehicles/kit.mjs) |  |
| Modular Assets | yes | [runs.ts](../src/engine/props/runs.ts), [catalog.ts](../src/engine/props/catalog.ts), [stalls.ts](../src/scene/architecture/parts/common/stalls.ts) | Pipes, ducts, conduits; stalls from builds and trades |
| Frustum Culling<br>Distance Culling | yes | [pick.wgsl.ts](../src/engine/scene-gpu/pick.wgsl.ts), [cull.ts](../src/engine/props/cull.ts) | Distance by size in pixels |
| Occlusion Culling | yes | [depthGrid.ts](../src/engine/scene-gpu/depthGrid.ts) | Rooms and props behind last frame's picture |
| Hi-Z Occlusion | partly | [depthGrid.ts](../src/engine/scene-gpu/depthGrid.ts) | One 64×36 grid of farthest depth, no pyramid |
| Streaming | yes | [library.ts](../src/engine/props/library.ts) | Models load when first placed, coarse levels first |
| Virtual Texturing<br>Runtime Virtual Texturing | no |  | Texture arrays suffice |
| Mipmapping | yes | [textureArray.ts](../src/engine/textures/textureArray.ts) |  |
| Texture Streaming | yes | [sight.ts](../src/engine/textures/sight.ts), [pictureQueue.ts](../src/engine/textures/pictureQueue.ts), [close.ts](../src/engine/actors/people/close.ts) | Small tier first; full size for what comes near |

## Atmosphere & Sky

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Physical Sky Atmosphere<br>Rayleigh Scattering | partly | [radiance.ts](../src/engine/sky/radiance.ts) | Lobes fitted by hand, nothing integrated |
| Mie Scattering | partly | [air.ts](../src/engine/fog/air.ts), [clouds.ts](../src/engine/sky/clouds.ts) | Henyey-Greenstein in fog and clouds, not in the sky |
| Aerial Perspective | yes | [fog.ts](../src/engine/fog/fog.ts), [froxels.ts](../src/engine/fog/froxels.ts) |  |
| Height Fog<br>Exponential Height Fog | yes | [air.ts](../src/engine/fog/air.ts) |  |
| Volumetric Fog<br>Froxel Fog | yes | [froxels.ts](../src/engine/fog/froxels.ts) | Lit by the lamps, with their shadows |
| God Rays / Light Shafts<br>Crepuscular Rays | yes | [froxels.ts](../src/engine/fog/froxels.ts), [backdrop.ts](../src/engine/sky/backdrop.ts), [beam.ts](../src/engine/holo/beam.ts) |  |
| Volumetric Clouds<br>Cloud Shadows | yes | [clouds.ts](../src/engine/sky/clouds.ts) |  |
| Sky Dome<br>Star Field / Night Sky<br>Moonlight | yes | [backdrop.ts](../src/engine/sky/backdrop.ts), [environment.ts](../src/engine/environment.ts) |  |
| Weather System | yes | [environment.ts](../src/engine/environment.ts), [weather.ts](../src/engine/weather/weather.ts) |  |
| Rain / Snow Particles | yes | [rain.ts](../src/engine/weather/rain.ts), [splashes.ts](../src/engine/weather/splashes.ts), [brollyWater.ts](../src/engine/actors/people/brollyWater.ts) | Rain only; it bursts on the ground and drips from edges and umbrellas |
| Wind System | yes | [environment.ts](../src/engine/environment.ts) | One wind for plants, rain, smoke, cloth |
| Dust / Haze | yes | [air.ts](../src/engine/fog/air.ts), [bursts.ts](../src/engine/weather/bursts.ts) |  |
| Heat Shimmer | yes | [exhaust.ts](../src/engine/vehicles/exhaust.ts) | Bends the picture behind engines |

## Water

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| FFT Ocean | partly | [waves.ts](../src/engine/water/waves.ts), [spectrum.ts](../src/engine/water/spectrum.ts) | Ocean spectrum, summed directly instead of by FFT |
| Gerstner Waves | no |  | The spectrum replaces them |
| Water Caustics | yes | [water.ts](../src/engine/water/water.ts), [pools.ts](../src/engine/holo/pools.ts) |  |
| Underwater Fog | partly | [water.ts](../src/engine/water/water.ts) | Absorption seen from above; the camera never dives |
| Refraction<br>Depth-Based Water Color | yes | [water.ts](../src/engine/water/water.ts), [pools.ts](../src/engine/holo/pools.ts) |  |
| Foam | yes | [foam.ts](../src/engine/water/foam.ts) |  |
| Shoreline Waves | partly | [shore.ts](../src/engine/water/shore.ts), [foam.ts](../src/engine/water/foam.ts) | Calmer near quays, foam against them; nothing breaks |
| Flow Maps | partly | [pools.ts](../src/engine/holo/pools.ts) | One flow direction per pool, no map |
| Water Reflections | yes | [reflection.ts](../src/engine/water/reflection.ts) |  |
| Wet Surfaces | yes | [textured.ts](../src/engine/materials/wgsl/textured.ts), [paving.ts](../src/scene/architecture/parts/common/paving.ts) | Paving says where water stands |
| Ripples | yes | [ripples.ts](../src/engine/water/ripples.ts) | Simulated; wakes and splashes |

## Foliage & Nature

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Foliage Wind Animation<br>Vertex Wind | yes | [propMaterial.ts](../src/engine/props/propMaterial.ts), [grass.ts](../src/engine/holo/grass.ts) |  |
| Pivot Painter | partly | [propMaterial.ts](../src/engine/props/propMaterial.ts) | One bend weight per vertex, no pivots |
| Grass Instancing | yes | [grass.ts](../src/engine/holo/grass.ts) |  |
| Grass Interaction | partly | [grass.ts](../src/engine/holo/grass.ts), [formationView.ts](../src/scene/formations/formationView.ts) | Bends under the player; residents leave no mark |
| Tree Impostors | yes | [propMaterial.ts](../src/engine/props/propMaterial.ts), [trees.mjs](../tools/assets/props/trees.mjs) |  |
| Foliage Translucency<br>Leaf Backlighting | yes | [leaf.ts](../src/engine/materials/wgsl/leaf.ts), [prop.ts](../src/engine/materials/wgsl/prop.ts), [grass.ts](../src/engine/holo/grass.ts) |  |
| Alpha-to-Coverage | no |  | No MSAA; dithering with TAA |
| Dithered LOD Transition | yes | [cull.ts](../src/engine/props/cull.ts), [prop.ts](../src/engine/materials/wgsl/prop.ts) | Cut-out props; solid ones switch |
| Procedural Scattering<br>Ground Cover<br>Rocks & Debris Scattering | yes | [garden.ts](../src/scene/formations/kit/garden.ts), [clutter.ts](../src/scene/architecture/parts/common/clutter.ts), [spread.ts](../src/scene/architecture/parts/common/spread.ts) | Drifts that keep clear of paths and water; groups on the pavement, no two alike nearby |
| Biome Rules | partly | [styles](../src/scene/architecture/styles), [cover.ts](../src/scene/architecture/parts/canopy/cover.ts) | District styles decide the planting; no climate map |
| Terrain Blending | partly | [garden.ts](../src/scene/formations/kit/garden.ts) | Paths sink into turf; materials meet at an edge |
| Landscape Layers | partly | [garden.ts](../src/scene/formations/kit/garden.ts) | Turf, path, mud are separate meshes, no weights |

## Post-Processing & Camera

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| HDR Rendering | yes | [frame.ts](../src/engine/pipeline/frame.ts) |  |
| Tone Mapping<br>Filmic Tone Curve | yes | [film.ts](../src/engine/pipeline/film.ts) | Own negative and print curve |
| ACES<br>AgX | no |  | The film curve replaces them |
| Color Grading | yes | [looks.ts](../src/engine/pipeline/looks.ts) | Film stocks |
| LUTs | yes | [film.ts](../src/engine/pipeline/film.ts) | Look baked to a 3D table |
| Auto-Exposure / Eye Adaptation | yes | [exposure.ts](../src/engine/pipeline/exposure.ts) | Luminance histogram on the GPU |
| EV100 Exposure | partly | [exposure.ts](../src/engine/pipeline/exposure.ts) | Stops of scene luminance, not calibrated EV100 |
| Local Exposure | yes | [localExposure.ts](../src/engine/pipeline/localExposure.ts) |  |
| Bloom<br>Lens Flare<br>Anamorphic Flare | yes | [glare.ts](../src/engine/pipeline/glare.ts), [develop.ts](../src/engine/pipeline/develop.ts) |  |
| Depth of Field (DoF)<br>Bokeh | yes | [depthOfField.ts](../src/engine/pipeline/depthOfField.ts), [autofocus.ts](../src/engine/pipeline/autofocus.ts) |  |
| Motion Blur<br>Per-Object Motion Blur | yes | [motionBlur.ts](../src/engine/pipeline/motionBlur.ts), [motion.ts](../src/engine/pipeline/motion.ts) | Stills: only vehicles, many exposures |
| Chromatic Aberration<br>Vignette<br>Film Grain<br>Lens Distortion<br>Sharpening | yes | [develop.ts](../src/engine/pipeline/develop.ts) |  |
| Physical Camera (Aperture, Shutter, ISO) | partly | [depthOfField.ts](../src/engine/pipeline/depthOfField.ts), [motionBlur.ts](../src/engine/pipeline/motionBlur.ts) | T-stop and shutter share; no ISO |
| Cine Camera<br>Focal Length / Sensor Size | yes | [depthOfField.ts](../src/engine/pipeline/depthOfField.ts), [orbitRig.ts](../src/scene/rig/orbitRig.ts), [photo.ts](../src/ui/parts/photo.ts) | Prime lenses, anamorphic frame |
| Camera Shake | yes | [director.ts](../src/scene/rig/director.ts) |  |
| White Balance | yes | [exposure.ts](../src/engine/pipeline/exposure.ts), [looks.ts](../src/engine/pipeline/looks.ts) |  |

## Anti-Aliasing & Upscaling

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| TAA (Temporal Anti-Aliasing)<br>TSR (Temporal Super Resolution)<br>Temporal Reprojection | yes | [temporal.ts](../src/engine/pipeline/temporal.ts) | Own upscaler |
| DLSS<br>XeSS | no |  | Not available to browsers |
| FSR | no |  | Own temporal upscaler instead |
| MSAA<br>FXAA<br>SMAA | no |  | TAA does it |
| Jitter<br>Motion Vectors | yes | [view.ts](../src/engine/pipeline/view.ts), [motion.ts](../src/engine/pipeline/motion.ts) |  |
| Dynamic Resolution | yes | [quality.ts](../src/engine/pipeline/quality.ts) | Follows measured GPU time |
| Frame Generation | no |  | Browsers cannot pace extra frames; adds lag |

## Animation & Characters

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Skeletal Animation | yes | [poser.ts](../src/engine/actors/people/poser.ts), [rigPool.ts](../src/engine/actors/rigPool.ts) | Recorded clips, posed on the GPU |
| Control Rig | partly | [poser.ts](../src/engine/actors/people/poser.ts) | Hand and foot rules in the shader, no authoring rig |
| IK (Inverse Kinematics) | yes | [poser.ts](../src/engine/actors/people/poser.ts) | Two-bone arms and legs |
| Full-Body IK | no |  | Limbs are solved one by one |
| Foot IK / Foot Placement | partly | [poser.ts](../src/engine/actors/people/poser.ts), [puppet.ts](../src/engine/actors/people/puppet.ts) | Standing feet stay put; not fitted to uneven ground |
| Motion Matching | no |  | Clips are chosen by activity |
| Animation Blending | yes | [puppet.ts](../src/engine/actors/people/puppet.ts) | Cross-fades, gaits in step, arms apart |
| Blend Spaces | no |  | One gait clip, scaled by speed |
| State Machines | yes | [acting.ts](../src/scene/life/acting.ts), [cats.ts](../src/scene/life/cats.ts) |  |
| Root Motion | no |  | The path moves people, clips follow |
| Motion Warping | no |  | Only hands reach for targets |
| Procedural Animation | yes | [animalPoses.ts](../src/engine/actors/animalPoses.ts), [poser.ts](../src/engine/actors/people/poser.ts) | Cats, dog, birds; breathing, glances |
| Additive Animation | yes | [poser.ts](../src/engine/actors/people/poser.ts) | Lean, stoop, glance over any clip |
| Ragdoll<br>Physical Animation | no |  | Nobody is knocked about |
| Cloth Simulation | partly | [folds.mjs](../tools/assets/people/folds.mjs), [poser.ts](../src/engine/actors/people/poser.ts) | No solver: folds of raincoats come from scans, hems follow thighs and wind by formula |
| Hair / Groom | partly | [hair.mjs](../tools/assets/people/hair.mjs), [material.ts](../src/engine/actors/people/material.ts) | Cards and shells of strands with anisotropic shine |
| Strand Hair | no |  | Too costly for a crowd |
| Facial Animation | yes | [poser.ts](../src/engine/actors/people/poser.ts) | Blinks, jaw, eye darts |
| Blend Shapes / Morph Targets | no |  | Bones move the face |
| Eye Shading | partly | [material.ts](../src/engine/actors/people/material.ts) | Gloss, lid shade, catchlight; no iris refraction |
| Skin Shading | yes | [material.ts](../src/engine/actors/people/material.ts), [lighting.ts](../src/engine/actors/people/lighting.ts) | Pores, two lobes, soft terminator |
| Secondary Motion | yes | [poser.ts](../src/engine/actors/people/poser.ts) | Hems lag, bags swing |
| Retargeting | yes | [clips.mjs](../tools/assets/people/clips.mjs), [poser.ts](../src/engine/actors/people/poser.ts) | One skeleton, scaled to each body |

## VFX & Physics

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Particle Systems | yes | [bursts.ts](../src/engine/weather/bursts.ts), [fires.ts](../src/engine/weather/fires.ts), [rain.ts](../src/engine/weather/rain.ts) |  |
| GPU Particles | yes | [bursts.ts](../src/engine/weather/bursts.ts) | Paths computed in the vertex shader |
| Niagara-style VFX | no |  | Effects are written in code |
| Flipbook Textures | partly | [far.ts](../src/engine/actors/people/far.ts) | Walk cycle of far people; steam is a flipbook of volumes |
| Soft Particles | yes | [plume.wgsl.ts](../src/engine/weather/plume.wgsl.ts), [sparks.ts](../src/engine/vehicles/sparks.ts) | Steam, smoke and sparks; bursts are not soft |
| Fluid Simulation | partly | [ripples.ts](../src/engine/water/ripples.ts) | Wave equation on the sea surface only |
| Smoke / Fire Simulation | yes | [simulate.py](../tools/assets/steam/simulate.py), [plumes.ts](../src/engine/weather/plumes.ts) | Steam and smoke solved offline, marched with baked six-way light; bursts are billboards |
| Destruction | partly | [site.ts](../src/scene/site.ts), [debris.ts](../src/engine/weather/debris.ts) | Rubble and dust; the mesh does not break |
| Fracture<br>Rigid Body Physics<br>Soft Body | no |  | Debris follows a formula |
| Vehicle Physics | no | [traffic.ts](../src/scene/life/traffic.ts) | Craft follow lanes and bank on springs |
| Debris | yes | [debris.ts](../src/engine/weather/debris.ts) |  |
| Impact Effects | yes | [site.ts](../src/scene/site.ts) | Splashes, sparks, dust |
| Screen-Space Effects | yes | [develop.ts](../src/engine/pipeline/develop.ts), [droplets.ts](../src/engine/pipeline/droplets.ts) | Drops on the lens |

## Game Feel

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Hit Stop | no |  | Nothing is hit |
| Screen Shake | yes | [director.ts](../src/scene/rig/director.ts) |  |
| Camera Lag / Smoothing | yes | [smooth.ts](../src/scene/rig/smooth.ts), [orbitRig.ts](../src/scene/rig/orbitRig.ts) |  |
| Camera Look-Ahead | yes | [orbitRig.ts](../src/scene/rig/orbitRig.ts) | Rises before a building arrives |
| Coyote Time<br>Input Buffering | yes | [walkBody.ts](../src/scene/rig/walkBody.ts) | 0.12 s and 0.14 s |
| Animation Canceling | yes | [orbitRig.ts](../src/scene/rig/orbitRig.ts), [puppet.ts](../src/engine/actors/people/puppet.ts) | Input stops camera flights; fades can be cut short |
| Juice | yes | [site.ts](../src/scene/site.ts), [ghost.ts](../src/scene/ghost.ts), [soundscape.ts](../src/scene/soundscape.ts) |  |
| Haptics / Rumble | yes | [pad.ts](../src/game/input/pad.ts), [game.ts](../src/game/game.ts) | Gamepad and phone |
| Responsive Controls | yes | [gestures.ts](../src/game/input/gestures.ts) | Acts on press |
| Easing Curves | yes | [smooth.ts](../src/scene/rig/smooth.ts), [partAnim.ts](../src/engine/materials/partAnim.ts) |  |
| Squash & Stretch | no |  | Buildings are rigid |
| Anticipation | yes | [partAnim.ts](../src/engine/materials/partAnim.ts) | A room lifts before it sinks |
| Follow-Through | yes | [walkRig.ts](../src/scene/rig/walkRig.ts), [site.ts](../src/scene/site.ts) | Landing dips; scaffold falls after the rise |

## Audio

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Spatial Audio<br>HRTF | yes | [space.ts](../src/engine/audio/space.ts) |  |
| Occlusion / Obstruction | yes | [soundscape.ts](../src/scene/soundscape.ts), [space.ts](../src/engine/audio/space.ts) | Walls muffle |
| Reverb Zones<br>Convolution Reverb | yes | [mixer.ts](../src/engine/audio/mixer.ts), [rooms.ts](../src/engine/audio/bake/rooms.ts) | Room chosen by rays around the listener |
| Ambisonics | no |  | Beds are stereo |
| Procedural Audio | yes | [foley.ts](../src/engine/audio/bake/foley.ts), [beds.ts](../src/engine/audio/bake/beds.ts) | Every sound is synthesised |
| Adaptive Music | yes | [composer.ts](../src/engine/audio/music/composer.ts) |  |
| Dynamic Mixing | yes | [mixer.ts](../src/engine/audio/mixer.ts) | Ducking |
| Footstep Surface Detection | yes | [soundscape.ts](../src/scene/soundscape.ts) |  |
| Doppler Effect | yes | [space.ts](../src/engine/audio/space.ts) | Flying craft only |
| Ambient Soundscapes | yes | [outdoors.ts](../src/engine/audio/outdoors.ts), [beds.ts](../src/engine/audio/beds.ts) |  |

## World Building

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| World Partition / Streaming<br>Open World Streaming | no |  | 288 m of city, all in memory |
| Procedural Content Generation (PCG) | yes | [index.ts](../src/scene/architecture/plan/index.ts) |  |
| Data Layers<br>Level Instances | no |  | No level files; code builds everything |
| Landscape Sculpting | no |  | Decks on the sea; garden mounds are computed |
| Spline Tools | partly | [garden.ts](../src/scene/formations/kit/garden.ts), [runs.ts](../src/engine/props/runs.ts) | Curves lay paths and pipes; no editor |
| Road Generation | yes | [streetPlan.ts](../src/scene/architecture/streetPlan.ts), [paving.ts](../src/scene/architecture/parts/common/paving.ts) | Lanes, kerbs and pavements from the grid |
| Set Dressing<br>Clutter / Props | yes | [clutter.ts](../src/scene/architecture/parts/common/clutter.ts), [kerbItems.ts](../src/scene/architecture/parts/common/kerbItems.ts), [roofscape.ts](../src/scene/architecture/plan/roofscape.ts) |  |
| Environmental Storytelling | yes | [facade.ts](../src/scene/architecture/plan/facade.ts) | Tenants alter their facades over sixty years |
| Composition | partly | [vantage.ts](../src/game/vantage.ts) | Scores where a walk starts; the rest is yours |
| Leading Lines | no |  | The player lays the streets |
| Value Hierarchy | partly | [looks.ts](../src/engine/pipeline/looks.ts), [localExposure.ts](../src/engine/pipeline/localExposure.ts) | By grading only, not planned per scene |
| Color Scripting | yes | [environment.ts](../src/engine/environment.ts), [looks.ts](../src/engine/pipeline/looks.ts) | Keyed by hour and weather |
| Silhouette Readability | yes | [massing.ts](../src/scene/architecture/plan/massing.ts), [roofscape.ts](../src/scene/architecture/plan/roofscape.ts) |  |
| Scale Reference | yes | [catalog.ts](../src/engine/props/catalog.ts) | People, doors and props in true metres |

## Performance

| Technique | Used | Where | Note |
| --- | --- | --- | --- |
| Frame Budget | yes | [quality.ts](../src/engine/pipeline/quality.ts), [budget.mjs](../tools/budget.mjs) | Lowers resolution, then features; a guard fails when a pass outgrows its share |
| GPU Profiling | yes | [pipeline.ts](../src/engine/pipeline/pipeline.ts), [bench.mjs](../tools/bench.mjs) | Per pass |
| Draw Call Batching | yes | [cityGeometry.ts](../src/engine/scene-gpu/cityGeometry.ts) | All rooms: one draw per material stream |
| Async Compute | no |  | WebGPU has one queue |
| Shader Caching | no |  | Left to the browser |
| PSO Precaching | yes | [engine.ts](../src/engine/engine.ts), [frame.ts](../src/engine/pipeline/frame.ts) | Compiled while loading |
| Variable Rate Shading | no |  | Not in WebGPU |
| Overdraw Reduction | partly | [pick.wgsl.ts](../src/engine/scene-gpu/pick.wgsl.ts), [lampPass.ts](../src/engine/pipeline/lampPass.ts) | Backface cones, deferred lamps; no depth prepass |
| Memory Streaming | partly | [library.ts](../src/engine/props/library.ts) | Loads on demand, never evicts |
| Bindless Rendering | no |  | Not in WebGPU; texture arrays |
| Render Graph | no | [frame.ts](../src/engine/pipeline/frame.ts) | Fixed order of passes |

## Worth doing next

Most gain first, judged from the code.

1. **HLOD.** From the air every room and prop is drawn singly, many of their triangles smaller than a pixel. Merge distant blocks.
2. **Screen-space GI and bent normals.** [occlusion.ts](../src/engine/pipeline/occlusion.ts) already walks the depth buffer; it could return bounce finer than a voxel and a direction for sky light.
3. **Stochastic lamp sampling.** [lightGrid.ts](../src/engine/lights/lightGrid.ts) keeps 23 lamps a cell and High shades 14, so dense neon loses its weaker lamps.
4. **Subsurface diffusion for skin.** Faces close up get a softened terminator, no scattering ([lighting.ts](../src/engine/actors/people/lighting.ts)).
5. **Cascade blending.** [shadows.ts](../src/engine/pipeline/shadows.ts) changes sharpness in one step at the edge of the focus map. A small fix.
6. **Grass under residents.** [cityScene.ts](../src/scene/cityScene.ts) asks `Life` for footprints it does not provide. A small fix.
