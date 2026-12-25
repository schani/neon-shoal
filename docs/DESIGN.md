# Neon Shoal: design

Click the black sea and a platform rises. Click again and a building grows. Every room finds its own shape. A cozy toy first, a spatial puzzle second. Nothing can be lost.

## The toy

- One verb: put a room here. Left click adds, right click removes, dragging a stroke lays a whole street, undo is unlimited.
- Rooms react to neighbours: walls, roofs, arches, bridges and signs reshape around every edit.
- Every edit answers at once: squash-and-stretch pop, dust, a splash, and a note that rises with the floor in the district's scale.
- Then step inside and walk the streets you made.

## The game

The problem players get better at is **predicting what a shape will turn into, and fitting people with clashing needs into one small city**.

| Koster's point | Here |
| --- | --- |
| Toy, then goals | Sandbox is complete without goals; residents' wishes can be switched off |
| Uncertainty | 16 formations to discover; hints nudge, never give the recipe |
| Core loop | Guess → place → see what forms → revise |
| Something pushes back | Fields: glow and hush, height and view, density and green fight over the same cells |
| Feedback | Ghost shows the verb, pop + note confirms it, lenses show what changed, condition bars show if it helped |
| Escalation | Wishes gain conditions; earlier residents' homes constrain later ones |
| Pacing | New tier → spectacle → breather with easy wishes → harder mix |
| Loops of loops | Shapes make formations → formations make fields → fields house residents → residents raise the tier → the tier brings new life |
| Dressing | Neon is information: light, noise, plants and antennas are the fields |

### Formations

Found from geometry alone (`model/formations.ts`). A *stack* is a column of rooms standing on a platform.

| Kind | Rule | What it earns |
| --- | --- | --- |
| courtyard | 1–4 open deck cells fully walled in by buildings | Pocket garden under a grow-lamp |
| commons | 5+ open deck cells fully walled in | Park: grass, trees, path, pool, benches |
| lagoon | Sea cells cut off from open water by platforms (≤ 60) | Glowing pool, lotus, holographic koi |
| arch | Open deck cell under a room 1–3 floors up, stacks on two sides | Lantern passage with a noodle bar |
| skybridge | Run of hanging rooms at one level joining two stacks | Struts, cable lights, glazed flanks |
| canyon | Open deck cells between facing stacks of 4+ floors | Crossing cables, hanging signs, steam |
| crown | Stack of 10+ floors, 4+ above everything within two cells | Antenna mast, strobes, holo halo |
| relay | Island of ≤ 4 deck cells with a stack of 5+ | Sweeping lighthouse beam |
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

About thirty people with a trade, a voice and 1–4 conditions on a home (field thresholds, formations nearby, height, style). Up to three wish at a time. When any room fits, they move in, become a person you can meet on foot, and keep needing what they asked for. Break it and they turn *restless*: their window flickers and they say why. They never leave. Contented residents set the tier: Drift 0, Shoal 3, Sprawl 8, Arcology 15, Legend 24.

## Look

Cozy cyberpunk miniature. Rain-slick, warm windows, chunky readable shapes. Dense but legible, never grimdark.

- **Value hierarchy.** Sky and sea are mid-dark blue-teal, never black. Haze behind the city keeps silhouettes readable. Windows sit mid-high, neon is the brightest thing in frame.
- **Colour budget.** 70 % cool desaturated base, 20 % warm window light (2700 K), 10 % saturated neon. Neon keeps its hue in the core; it must not clip to white.
- **Shape.** Bevelled edges that catch light, slightly oversized props (1.2×), no hairline detail that shimmers from the diorama view.
- **Scale.** Doors 2.1 m, floors 3.4 m, people 1.7 m.
- **Time.** Dusk (about 20:00) is the hero light. Dawn smog, hazy noon, toxic golden hour, violet dusk and deep neon night must all look composed.

| District | Silhouette | Light |
| --- | --- | --- |
| Stacks | Stepped concrete tenements, caged balconies, AC units, laundry, water tanks | Blade signs in every colour |
| Yokocho | Timber frames, curved tile eaves, noren curtains, stacked lanes | Paper lanterns, warm spill |
| Spire | Chamfered black glass, fins, skygardens, crown lines | Thin white and cyan LED edges, logo holograms |
| Foundry | Tanks, pipes, trusses, chimneys, corrugated sheds | Sodium lamps, furnace glow, flare stacks |
| Canopy | Glasshouses, domes, vines, timber lattices, moss roofs | Magenta grow-lamps, bioluminescence |
| Vapor | Rounded deco corners, fins, porthole windows, rooftop pools, palms | Continuous pastel neon tubing |

## Interface

Station signage: matte enamel panels, off-white lettering, coloured line bullets, a dot-matrix clock. Short labels, no jargon. Never a wall of glowing cyan frames.
