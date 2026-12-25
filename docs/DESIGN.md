# Neon Shoal: design

Click the black sea and a platform rises. Click again and a building grows. Every room finds its own shape. A cozy toy first, a spatial puzzle second. Nothing can be lost.

## The toy

- One verb: put a room here. Left click adds, right click removes, dragging a stroke lays a whole street, undo is unlimited.
- Rooms react to neighbours: walls, roofs, arches, bridges and signs reshape around every edit.
- Every edit answers at once and physically: a platform surfaces with water pouring off, a room is jacked up floor by floor, its scaffold falls away in sparks, its lights flicker on. A demolished room drops as rubble into the sea. A note rises with the floor in the district's scale.
- Then step inside and walk the streets you made.

## The game

The problem players get better at is **predicting what a shape will turn into, and fitting people with clashing needs into one small city**.

| Koster's point | Here |
| --- | --- |
| Toy, then goals | Sandbox is complete without goals; residents' wishes can be switched off |
| Uncertainty | 16 formations to discover; hints nudge, never give the recipe |
| Core loop | Guess → place → see what forms → revise |
| Something pushes back | Fields: glow and hush, height and view, density and green fight over the same cells |
| Feedback | A thin outline shows the verb, the rise and a note confirm it, lenses show what changed, condition bars show if it helped |
| Escalation | Wishes gain conditions; earlier residents' homes constrain later ones |
| Pacing | New tier → spectacle → breather with easy wishes → harder mix |
| Loops of loops | Shapes make formations → formations make fields → fields house residents → residents raise the tier → the tier brings new life |
| Dressing | Neon is information: light, noise, plants and antennas are the fields |

### The first minutes

Blue hour, fine rain, the megacity across the bay, a low camera that sways slowly. The first click raises a quay with a lamp and a mooring and lets the drowned town show through the water, the second a house with a lit door, a sign and a smoking stovepipe; its resident comes by boat, under an umbrella, walks in, and spends the evening in sight: at the stall, on a chair, in the doorway, smoking by the water. A small town is *homely* (`model/size.ts`): most windows lit, a lamp on every corner, fading to the dark majority of a big city by 200 rooms. The camera stays as close as the town is small.

The third lesson is the street: the coach asks for a drag over the water, an outline runs along the platforms it would lay (`game/lane.ts`), and Mirela's wish asks for the same. People, stalls and shop fronts need open deck, so a street pays back at once.

Nothing covers a new room: outline, hint and lesson stay away for 2.5 s after a placement (`game/focus.ts`), wish cards fold to a portrait after 6 s, the room under the pointer is named above the palette. The outline is in no still (`engine.guides`).

### Formations

Found from geometry alone (`model/formations.ts`). A *stack* is a column of rooms standing on a platform.

| Kind | Rule | What it earns |
| --- | --- | --- |
| courtyard | 1–4 open deck cells fully walled in by buildings | Pocket garden: moss, ferns, a stone lantern, a pond |
| commons | 5+ open deck cells fully walled in | Park: grass, trees, path, pool, benches |
| lagoon | Sea cells cut off from open water by platforms (≤ 60) | Dark water lit by sunken lamps, water lilies, carp, a moored boat |
| arch | Open deck cell under a room 1–3 floors up, stacks on two sides | Covered passage with a noodle bar and paper lanterns |
| skybridge | Run of hanging rooms at one level joining two stacks | Riveted truss, pipes and a gangway under sodium lamps |
| canyon | Open deck cells between facing stacks of 4+ floors | Crossing cables, hanging signs, steam |
| crown | Stack of 10+ floors, 4+ above everything within two cells | Broadcast mast with stays and red obstruction lights; one in town has a giant filmed performer instead |
| relay | Island of ≤ 4 deck cells with a stack of 5+ | Aerobeacon on a lattice tower, sweeping |
| nightmarket | 2+ joined open deck cells touching stacks of 3+ styles | Stalls, awnings, lantern strings |
| terrace | 1–4 roof cells at one level, walled in by taller rooms | Rooftop bath with steam |
| skyport | Flat roof with a full 2×2 at level 5+, not walled in | Landing pad, docking flyers |
| stair | 4+ neighbouring stacks each one floor higher | Cascading planters and a rain channel |
| pier | Open deck cell with one deck neighbour, sea elsewhere | Jetty, moored boats, fishers |
| stilt | Hanging room over sea held from one side only | Under-lamps, nets, hammock |
| monolith | 4+ joined stacks of equal height ≥ 8, same style and hue | Building-high advert |
| orbital | An island inside a lagoon | A holographic whale circles it |

### Fields

Per room and deck, 0..10 (`model/fields.ts`).

- **glow** — neon from yokocho, vapor and markets, spreading through open air.
- **hush** — 10 minus noise. Noise (foundry, markets, skyports, crowds) travels through open cells and stops at buildings, so courtyards are quiet.
- **green** — canopy rooms, gardens and stairs, within a few cells.
- **signal** — crowns and relays, by distance, halved behind taller buildings.
- **view** — share of the horizon visible from that room.

### Residents

About thirty people with a trade, a voice and 1–4 conditions on a home (field thresholds, formations nearby, height, style). Each is played by one avatar (`Character.body`); the photograph on the card is taken of it in the game (`tools/assets/ui/stills.mjs`). Up to three wish at a time. When any room fits, they move in, become a person you can meet on foot, and keep needing what they asked for. Break it and they turn *restless*: their window flickers and they say why. They never leave. Contented residents set the tier: Drift 0, Shoal 3, Sprawl 8, Arcology 15, Legend 24.

## Look

A film still from a near-future harbour city, photographed at night in the rain. Photoreal: scanned materials, scanned props, real people, motivated light. If a frame could pass for a game with stylised art, it is wrong.

- **Light first.** Every light has a visible source: a tube, a lantern, a shop window, a street lamp, the glow of the city on cloud. Pools of light with darkness between them. Shadows from practical lamps. Subjects are often silhouettes against haze or a bright shopfront.
- **Low key.** Most of the frame sits in the lower third of the range with detail still in the blacks. A few small areas are bright. Haze lifts the distance, never the foreground.
- **Colour.** Real materials are grey, brown, black and off-white; paint is faded and dirty. Colour comes from light: each scene has one dominant cast and one accent (sodium against cyan, tungsten against teal, red against fog). Neon burns white-hot in the core and colours what surrounds it.
- **Surfaces.** Real-world texture scale. Everything is weathered: rain streaks under ledges, grime at the base, rust at fixings, patched paint, wet ground with puddles in the low spots. Nothing is a flat colour; nothing is a clean pattern.
- **Scale.** Doors 2.1 m, floors 3.4 m, people 1.7 m, bricks 0.2 m, corrugation 0.076 m. Props at true size.
- **Detail.** Walls have depth: reveals, frames, sills, ledges, brackets, pipes, conduit, cable, air conditioners, vents, drips. Density gathers around doors, corners and service runs, and leaves plain wall between.
- **Camera.** A large-format cinema camera: 28–50 mm in the player's hands, 72 mm and as low as the houses allow for every view the game composes, so that a town larger than a block leaves the picture; shallow focus when close, anamorphic flare and oval bokeh, halation, fine grain. 24 fps is not imitated; motion blur is subtle.
- **Time.** Rainy night is the hero. Smog dawn, white overcast noon, amber dust at sunset and blue hour must each look graded by a colourist.

| District | Film reference | Built from | Light |
| --- | --- | --- | --- |
| Stacks | Kowloon walled city, Hong Kong estates | Stained cast concrete, mosaic tile, cages, AC units, pipes, laundry, shutters | Fluorescent white-green interiors, vertical signs, sodium street |
| Yokocho | Omoide Yokocho in rain | Dark weathered timber, plaster, grey roof tiles, cables, crates, noren | Tungsten and red lanterns, steam lit from behind |
| Spire | Blade Runner 2049 corporate blocks | Board-marked concrete, black glass, dark stone, steel fins | Cool white strips, one giant hologram, light shafts in haze |
| Foundry | Refinery at night | Rusted corrugated steel, girders, ducts, tanks, grating, pipes | Sodium flood lamps, furnace orange, flare stacks |
| Canopy | Overgrown conservatory, abandoned estate | Mossed concrete, rusted steel glasshouse frames, ferns, vines, wet leaves | Magenta grow-lamps through dirty glass, cool daylight |
| Vapor | Faded Miami Beach and Macau casino back streets | Rounded faded stucco, terrazzo, chrome, glass block | Warm-white and pink tube light, pool caustics |

## Interface

Station signage: matte enamel panels, off-white lettering, coloured line bullets, a dot-matrix clock. Short labels, no jargon. Never a wall of glowing cyan frames.
