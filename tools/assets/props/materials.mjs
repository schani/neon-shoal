/** Which scan pictures make up each texture layer, and what kind of surface it is. */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { KIND } from './lods.mjs';

/** Opacity pictures by material name; glTF exports leave them out. */
const ALPHA = {
  exterior_aircon_unit_02: 'exterior_aircon_unit_01_opacity.png',
  exterior_aircon_unit_rusted_02: 'exterior_aircon_unit_rusted_02_opacity.png',
  anthurium_botany_01: 'anthurium_botany_01_Alpha.png',
  calathea_orbifolia_01: 'calathea_orbifolia_01_Alpha.png',
  fern_02: 'fern_02_Alpha.png',
  grass_medium_01: 'grass_medium_01_Alpha.png',
  grass_medium_02: 'grass_medium_02_Alpha.png',
  korean_fire_extinguisher_01_paper: 'korean_fire_extinguisher_01_paper_opacity.png',
  modular_chainlink_fence_wire: 'modular_chainlink_fence_wire_alpha.png',
  island_tree_01_leaves: 'island_tree_01_leaves_alpha.png',
  island_tree_02_leaves: 'island_tree_02_leaves_alpha.png',
  tree_small_02_leaves: 'tree_small_02_leaves_alpha.png',
  plastic_crate_02: 'plastic_crate_02_Alpha.png',
  pachira_aquatica_01_leaves: 'pachira_aquatica_01_leaves_alpha.png',
  potted_plant_01_leaves: 'potted_plant_01_leaves_alpha.png',
  potted_plant_02_leaves: 'potted_plant_02_leaves_alpha.png',
  searsia_lucida_leaves: 'searsia_lucida_Alpha.png',
  searsia_lucida_twigs: 'searsia_lucida_Alpha.png',
  shrub_02: 'shrub_02_Alpha.png',
  sofa_03_fringe: 'sofa_03_opacity.png',
  weed_plant_02: 'weed_plant_02_Alpha.png',
  wine_bottles_01_seal_cork: 'wine_bottles_01_Alpha.png',
  wine_bottles_01_ftero_vinea_02: 'wine_bottles_01_label_ftero_vinea_01_alpha.png',
  wine_bottles_01_clearwater: 'wine_bottles_01_label_clearwater_crystals_01_alpha.png',
};
/** Pictures to use instead of the exported ones. */
const COLOR = { exterior_aircon_unit_02: 'textures/exterior_aircon_unit_01_diff_2k.jpg', exterior_aircon_unit_rusted_02: 'textures/exterior_aircon_unit_rusted_01_diff_2k.jpg' };
/** Glass drawn as an opaque dark surface, linear colour: the scans leave it to transparency. */
const BOTTLE = { wine_bottles_01_glass_orange: [0.028, 0.011, 0.004], wine_bottles_01_glass_yellow: [0.012, 0.042, 0.014] };
const SOLID = /modern_ceiling_lamp_01_glass|hanging_industrial_lamp_glass$/;
const BULB = /_bulb$|_globe$|fluorescent_lights_glass$|security_light_glass$|wall_lamp_glass$/;

/** Layers that make do with 512 px although their model has larger ones. */
export const HALF = new Set([
  'potted_plant_01_pot', 'searsia_lucida', 'island_tree_01_branches', 'island_tree_02_branches', 'tree_small_02_branch', 'modular_electric_cables', 'modular_street_seating_armrests',
  'modular_street_seating_supports', 'modular_street_seating_timber', 'CoffeeCart_01_props', 'flat_CoffeeCart_01_mugs', 'potted_plant_02_pot', 'modular_pipes_pvc', 'old_military_compressor', 'street_lamp_02',
  'pachira_aquatica_01_bark', 'root_cluster_02', 'overhead_crane_trim', 'lateral_sea_marker', 'chinese_chandelier', 'sofa_03', 'sofa_03_cut', 'utility_box_02', 'rock_moss_set_02', 'namaqualand_boulder_03',
  'dead_tree_trunk_02', 'quiver_tree_02', 'ocean_buoy', 'overhead_crane', 'modular_industrial_pipes_01_group01', 'modular_industrial_pipes_01_group02', 'modular_electric_cables_boxes', 'modular_chainlink_fence_posts', 'modular_electricity_poles_pieces', 'modular_airduct_rectangular_01_parts02', 'concrete_road_barrier_02', 'exterior_aircon_unit_rusted_01_cut', 'island_tree_01', 'island_tree_02',
]);

/** Small things share a layer, a quarter each: reading order. */
const SHEETS = {
  goods_a: ['cassette_player_baked', 'retro_multimeter', 'gamepad', 'film_camera_baked'],
  goods_b: ['alarm_clock_baked', 'screwdrivers_02', 'spray_paint_bottles', 'spray_paint_bottles_dirty'],
  goods_c: ['game_console_baked', 'jug_01', 'plastic_thermos'],
};

/** Layer and quarter of a picture that shares one. */
export const shared = (key) => {
  const [sheet, tiles] = Object.entries(SHEETS).find(([, t]) => t.includes(key)) ?? [];
  return sheet ? { key: sheet, tile: tiles.indexOf(key) } : {};
};

/** Texture coordinates within one quarter of a shared layer. */
export function quarter(uv, tile) {
  const low = [0, 1].map((k) => Math.floor(uv.reduce((least, v, i) => (i % 2 === k ? Math.min(least, v) : least), Infinity) + 0.01));
  return uv.map((v, i) => (Math.min(0.998, Math.max(0.002, v - low[i % 2])) + (i % 2 ? tile >> 1 : tile & 1)) / 2);
}

/** Default light of lamps: linear colour × nits / 100 at glow 1. */
const warm = [1, 0.62, 0.3];
const cool = [0.82, 0.95, 1];
const sodium = [1, 0.46, 0.1];
export const LAMP = {
  industrial_wall_lamp: [warm, 22], industrial_wall_lamp_glass: [warm, 14], industrial_caged_sconce: [warm, 24], industrial_wall_sconce: [warm, 40], flood_lights: [[1, 0.93, 0.82], 70],
  security_light: [[0.7, 1, 0.85], 24], street_lamp_01: [warm, 60], street_lamp_02: [warm, 60], caged_hanging_light: [cool, 50], hanging_industrial_lamp: [[1, 0.8, 0.55], 45],
  modern_ceiling_lamp_01: [warm, 12], mounted_fluorescent_lights: [cool, 60], ocean_buoy: [[1, 0.12, 0.05], 40], kit_lamp_sodium: [sodium, 90], kit_lamp_warm: [warm, 60], kit_paper: [[1, 0.55, 0.25], 7], kit_vending: [[0.9, 0.97, 1], 6],
};

/** → { key, tile?, kind, cut, files, factor, lamp } for one glTF material. */
export function material(raw, source, m, leaf) {
  if (BOTTLE[m.name]) return { key: `flat_${m.name}`, kind: KIND.solid, cut: false, files: {}, factor: BOTTLE[m.name], metal: 0, rough: 0.08, tex: 256 };
  const file = (u) => (u ? join(raw, source, u) : null);
  const bulb = BULB.test(m.name);
  const alpha = ALPHA[m.name];
  let kind = KIND.solid;
  if (bulb) kind = KIND.bulb;
  else if (alpha) kind = leaf?.test(m.name) ? KIND.leaf : KIND.wire;
  else if (/glass/.test(m.name) && !SOLID.test(m.name)) kind = KIND.glass;
  const alphaFile = alpha ? join(raw, source, 'textures', alpha) : null;
  if (alphaFile && !existsSync(alphaFile)) throw new Error(`missing ${alphaFile}`);
  const cut = kind === KIND.leaf || kind === KIND.wire;
  const files = { color: file(COLOR[m.name] ?? m.color), normal: file(m.normal), arm: file(m.arm), emissive: file(m.emissive), alpha: alphaFile };
  const key = files.color ? files.color.split('/').at(-1).replace(/_(diff|color|col)?_?2k\.jpg$/, '') + (cut ? '_cut' : '') : `flat_${m.name}`;
  const lamp = LAMP[m.name] ?? LAMP[source];
  return { key, ...shared(key), kind, cut, files, factor: m.factor, metal: m.metal, rough: m.rough, lamp: lamp && lamp[0].map((c) => c * lamp[1]) };
}
