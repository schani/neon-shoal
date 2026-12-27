# TODO

State on 26 December 2026. Work stopped in the middle of a round that answers the first play session.

`main` holds everything that was merged. Unfinished work is on `wip/*` branches: untested, some of it half done.

    npm ci --ignore-scripts
    npm run build && npm run preview      # needs a browser with WebGPU
    npm test                              # short tests
    npm run test:long                     # long simulations

## Checks on `main`

Types and build pass. Two play-throughs in Chrome (build, undo, tools, camera, photo, reload) end without errors.

Short tests: 1 057 pass, 6 fail. All six are about how many people are out, and how they move:

- [ ] `abroad` (2): a little too many people on a dock with one house (20, limit 18.7) and in a hamlet (89, limit 85.4).
- [ ] `aloft` (1): 32 people in the evening in a lump of 40 rooms, 40 wanted. Pulls against `abroad`: decide which rule holds.
- [ ] `crowdDry` (1), `crowdRain` (2): two overlaps in the Spire where one is allowed; people too close to the camera in Spire and Vapor.

- [ ] Long tests: not run on this version. Open from before: `held` 3 failures, `crowd` 5, `layering` 1.
- [ ] `node tools/budget.mjs` on a quiet machine. The frame-time targets in `docs/PERFORMANCE.md` are not proven for this version.
- [ ] Films of streets, harbour and small towns (`tools/play/film.mjs`). Judge what moves in motion, never by stills, and also at the governor's lowest resolution.

## First play session

| # | Complaint | State |
| --- | --- | --- |
| 1, 2 | Paws in the pavement, cat in the wood | Done: paws within 4 mm of the ground. People still walk through animals up to 5 % of the time |
| 3 | Steam looks unnatural | Better on `main`; steam in wind is on `wip/surfaces` |
| 4, 8 | People walk erratically and get stuck; use a ready-made system | **Open.** Steering is Recast's crowd. Overlaps up to 20 s and jams remain. Motion-captured legs were pulled again: treading on the spot, lunges |
| 5 | Ships move unnaturally | Done, except rowing boats at quays, which do not move |
| 6 | Ferry without reflection | Done |
| 7 | People do not look cyberpunk | **Open.** Outfits exist, not on `main` |
| 9 | Flickering boat canopy | Better: 0.23–0.46 % of points flicker, limit 0.5. Other places are above it, see Light |
| 10 | Text overlap on the title | Done |
| 11 | Docks packed though few houses | Done, also after Continue |
| 12 | Cannot build right of a block | Cause not proven. Menu > Cities > "Copy a report of a fault" records the refused clicks |
| 13 | Resident moved into a machine | Done |
| 14 | Performance | **Open**, see Performance |

## Next, in this order

### 1. Outfits: `wip/casting`, `wip/people`, `wip/outfits-assets`

- [ ] Merge. Conflicts: `people.ts`, `wardrobe.ts`, `tools/assets/people/build.mjs`. `wip/outfits-assets` is `main` plus the built models and their credits; it needs the code of the other two.
- [ ] Dyed hair on one head in four at most, no two alike in view, hardly any in the Spire.
- [ ] White shin and boot pieces look like toy armour.
- [ ] Faces lit green.
- [ ] Ponchos and raincoats tear while walking; leave them out until fixed.
- [ ] Proof: ten people per district cut out of the picture and shown to somebody who is told nothing. Eight must be placed in a cyberpunk future.

### 2. Performance: `wip/light` → `wip/fast-screen` → `wip/fast-geometry`, then `wip/perf`, `wip/fast-script`

| Branch | Gain measured so far | Missing |
| --- | --- | --- |
| `fast-screen` | GPU −1.0 ms High, −0.55 Performance | Pictures before and after |
| `fast-geometry` | GPU −0.6 to −1.4 ms opaque, −0.2 to −0.4 mirror | In motion, without 16-bit shaders, Performance, cold compile |
| `fast-script` | CPU −0.15 to −0.2 ms | Walking makes 12–14 MB of garbage a frame in `footwork.ts` and `legs.ts` |
| `perf` | Heap 481 → 97 MB; governor puts 60 fps before sharpness | Tests; fewer than 5 % uneven frames |

- [ ] All of it was measured beside other programs. Repeat on a quiet machine at 3456×2234: town of 40 rooms and metropolis, still, turning, building.
- [ ] `wip/perf` and `wip/fast-script` conflict in `tools/budget.mjs`.

### 3. Walking: `wip/crowd`, `wip/motion`

- [ ] Bar: speed 0 or at least 0.6 m/s, turns at most 200°/s, overlaps at most 0.05 s, nobody stuck.
- [ ] `wip/motion` was reverted on `main`, so a plain merge brings only part of it back: first revert the reverts, `b4c013e8`, `3c42a050`, `6eb70960`, `93359a26`, in this order.
- [ ] People go round animals (`Animals.discs`).

### 4. Light: `wip/light`

- [ ] Flicker, share of points, limit 0.5 %: Foundry in rain 2.9, Canopy in rain 1.8, harbour 1.1–1.8, Vapor in rain 1.3, Yokocho in rain 1.1, from the air 0.8–1.2, Foundry at night 0.7. Meter: `tools/flicker.mjs`.
- [ ] Lamp fixes may cost 0.2 ms of GPU at most; not measured.
- [ ] The remedy for thin lines is written, not tested.

### 5. The rest

- [ ] `wip/surfaces`: steam in wind. Conflicts in `engine.ts`, `pipeline.ts`, `fleet.ts`, `wgsl/city.ts`.
- [ ] `wip/water`: wake and stern foam.
- [ ] `wip/vehicles`: rowing boat. Move those at quays or remove them. No boat calls in the title town, whose quays are too short.
- [ ] `wip/arch3`: Yokocho, Canopy and Vapor should read as houses.
- [ ] `wip/play`: patience of residents, coach, captions. Buoy lamps, the walk to the new door, cards and Credits have not been seen in a browser.
- [ ] `wip/scout`: scripts for hoods, belts, implants and coats, and `SCOUT.md`, a list of free models with licences.
- [ ] Docks still look like a forest of poles.
- [ ] Remove `beasts.*`, `dog*.avif`, `fur*.avif` from `public/assets/people` and their mention in `LICENSES.md`, if nothing loads them.
- [ ] Skin and the light on people are the weakest part of the picture. The last blind comparison with the best earlier pictures: 35 of 54.

## Working on a branch

- `wip/*` branches hold no assets except `wip/outfits-assets`. Merge `main` into them first.
- Sources of the models (14 GB) are not here. `fetch.mjs` in the folders of `tools/assets` downloads most of them; the clothes in `SCOUT.md` were fetched by hand.
- Every script that opens the game must replace `requestPointerLock`, or it takes the real cursor. `tools/shot.mjs` and `tools/play` do.

      node tools/play/play.mjs http://127.0.0.1:4173/ out a
      node tools/play/film.mjs http://127.0.0.1:4173/ out "name=street&demo=metropolis&walk=-52.0,1.7,-9.9,-2.214,0.0"

## Undecided

- [ ] A licence for the code. Until there is one, nobody else may use it. Assets keep theirs (`LICENSES.md` in each folder of `public/assets`).
