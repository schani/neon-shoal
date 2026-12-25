/**
 * Every model of the prop library: where it comes from and how it is cut, turned and scaled.
 * p(name, mount, category, description, source, options)
 *   source   Poly Haven id, or 'code' for models built in models.mjs
 *   parts    regular expression over the glTF node names; default all
 *   drop     regular expression over material names to leave out
 *   move     [expression over node names, x y z] each, for parts that the scan sets apart
 *   turn     Euler degrees applied before the origin is set: [x, y, z]
 *   scale    factor on the real size
 *   bend     for elbows: width and depth of the straight piece, in place of turn and origin
 *   mirror   adds a mirror image across the far end along this direction
 *   origin   overrides the mount's origin, metres in the turned frame
 *   tris     triangles of the first level (default 6000)
 *   last     triangles of the last level (default 110)
 *   bake     1 for dense detail on few triangles: pictures of the scan from five sides (bake.mjs)
 *   tex      texture edge in pixels (default 512)
 *   paint    1 where `tint` recolours paint
 */
export const LIST = [];
const p = (name, mount, category, description, source, options = {}) => LIST.push({ name, mount, category, description, source, ...options });

// ---- air, water, power -------------------------------------------------------------------------------------------
const AC = 'exterior_aircon_unit';
p('ac_unit', 'wall', 'service', 'Split air conditioner on wall brackets', AC, { parts: /unit$/, tex: 1024, tris: 7000, paint: 1 });
p('ac_unit_rusty', 'wall', 'service', 'Same, stained and rusting', AC, { parts: /rusted/, tex: 1024, tris: 7000, paint: 1 });
p('ac_condenser', 'floor', 'service', 'Rooftop condenser block, fan on top', 'code', { tris: 8000 });
const DR = 'modular_airduct_circular_01';
p('duct_round_straight', 'run', 'duct', 'Spiral duct, 0.37 m wide', DR, { parts: /circular_triple/, turn: [-90, 0, 0], tex: 1024 });
p('duct_round_short', 'run', 'duct', 'Short length of spiral duct', DR, { parts: /circular_single/, turn: [-90, 0, 0], tex: 1024 });
p('duct_round_elbow', 'run', 'duct', 'Quarter bend of spiral duct', DR, { mirror: [0, -1, 1], bend: [0.37, 0.37], parts: /circular_bend_half/, tex: 1024 });
p('duct_round_brace', 'wall', 'duct', 'Bracket holding a round duct to a wall', DR, { parts: /circular_brace$/, turn: [90, 0, 0], tex: 1024 });
p('vent_fan', 'wall', 'duct', 'Round extractor fan in a square flange', DR, { parts: /circular_fan/, tex: 1024 });
p('vent_fan_box', 'wall', 'duct', 'Rectangular extractor fan', DR, { parts: /rectangular_vent_fan/, tex: 1024 });
const DQ = 'modular_airduct_rectangular_01';
p('duct_rect_straight', 'run', 'duct', 'Rectangular sheet-metal duct with flanges', DQ, { parts: /tripple/, turn: [-90, 0, 0], tex: 1024, tris: 2500 });
p('duct_rect_short', 'run', 'duct', 'Short rectangular duct', DQ, { parts: /single_01/, turn: [-90, 0, 0], tex: 1024, tris: 2500 });
p('duct_rect_elbow', 'run', 'duct', 'Quarter bend across the wide side', DQ, { bend: [0.66, 0.51], parts: /corner_02/, tex: 1024, tris: 2500 });
p('vent_grille', 'wall', 'duct', 'Louvred air grille', DQ, { parts: /vent_02/, tex: 1024, tris: 540 });
const PI = 'modular_pipes';
p('pipe_straight', 'run', 'pipe', 'Painted steel pipe, 0.10 m', PI, { parts: /^modular_pipe_200cm_metal|^pipe_200cm_metal/, tex: 1024, paint: 1 });
p('pipe_elbow', 'run', 'pipe', 'Quarter bend, 0.10 m', PI, { bend: [0.1, 0.1], parts: /pipe_turn_long_metal/, tex: 1024, paint: 1 });
p('pipe_valve', 'run', 'pipe', 'Hand-wheel valve in a 0.10 m pipe', PI, { parts: /valve_large_metal/, tex: 1024, paint: 1 });
p('pipe_bracket', 'wall', 'pipe', 'Clamp for a 0.10 m pipe', PI, { parts: /pipe_support_metal/, turn: [0, 180, 0], tex: 1024, paint: 1 });
p('pipe_thin_straight', 'run', 'pipe', 'Steel pipe, 0.06 m', PI, { parts: /thin_200cm_metal/, turn: [0, 0, 90], tex: 1024, paint: 1 });
p('pipe_thin_elbow', 'run', 'pipe', 'Quarter bend, 0.06 m', PI, { bend: [0.06, 0.06], parts: /thin_turn_short_metal/, tex: 1024, paint: 1 });
p('pipe_thin_valve', 'run', 'pipe', 'Tap in a 0.06 m pipe', PI, { parts: /thin_valve_1_metal/, tex: 1024, paint: 1 });
p('pipe_pvc_straight', 'run', 'pipe', 'Grey PVC waste pipe, 0.10 m', PI, { parts: /pipe_200cm_pvc/, tex: 1024, paint: 1 });
p('pipe_pvc_elbow', 'run', 'pipe', 'Quarter bend of PVC pipe', PI, { bend: [0.1, 0.1], parts: /pipe_turn_long_pvc/, tex: 1024, paint: 1 });
const PF = 'modular_industrial_pipes_01';
p('pipe_flange_straight', 'run', 'pipe', 'Cast flanged pipe, 0.21 m', PF, { parts: /pipe02/, tex: 1024, paint: 1 });
p('pipe_flange_short', 'run', 'pipe', 'Short cast flanged pipe', PF, { parts: /pipe01/, tex: 1024, paint: 1 });
p('pipe_flange_elbow', 'run', 'pipe', 'Flanged quarter bend', PF, { bend: [0.208, 0.206], parts: /pipe04/, tex: 1024, paint: 1 });
p('pipe_flange_cross', 'run', 'pipe', 'Flanged junction', PF, { parts: /pipe07/, tex: 1024, paint: 1 });
p('pipe_flange_valve', 'run', 'pipe', 'Flanged gate valve with red wheel', PF, { parts: /pipe08/, tex: 1024, paint: 1 });
const CB = 'modular_electric_cables';
p('conduit_straight', 'run', 'cable', 'Surface conduit with clips', CB, { parts: /straight_long/, tex: 1024, tris: 1000 });
p('conduit_elbow', 'run', 'cable', 'Bend of surface conduit', CB, { bend: [0.012, 0.012], parts: /cable_turn_long/, tex: 1024, tris: 600 });
p('junction_box', 'wall', 'cable', 'Four-way conduit junction box', CB, { parts: /box_4way/, tex: 1024, tris: 1800 });
p('switch_box', 'wall', 'cable', 'Isolator switch with lever', CB, { parts: /cable_switch$/, tex: 1024, tris: 3300 });
p('socket_box', 'wall', 'cable', 'Outdoor sockets under a flap', CB, { parts: /plug_covered_2/, tex: 1024, tris: 1600 });
p('meter_electric', 'wall', 'service', 'Electricity meter behind glass', 'code');
p('meter_row', 'wall', 'service', 'Board with six electricity meters and conduit', 'code', { tris: 8000 });
p('electric_box', 'wall', 'service', 'Breaker panel, door open', 'power_box_01', { tris: 7000 });
p('electric_cabinet', 'floor', 'service', 'Blue power cabinet', 'utility_box_01', { tex: 1024, paint: 1 });
p('electric_cabinet_wide', 'floor', 'service', 'Green double power cabinet', 'utility_box_02', { tex: 1024, paint: 1 });
const EP = 'modular_electricity_poles';
p('electricity_pole', 'floor', 'cable', 'Timber pole with cross-arms, insulators and transformer', EP, { parts: /preset_01/, tris: 14000, tex: 1024, origin: [-2.5, 0, 0] });
p('transformer', 'wall', 'service', 'Pole transformer drum', EP, { parts: /(poles_|^)transformer_01$/, turn: [0, 90, 0], tex: 1024 });
p('cable_arm', 'wall', 'cable', 'Cross-arm with three insulators', EP, { parts: /(poles_|^)connection_large_02$/, tex: 1024 });
const GU = 'modular_metal_gutter';
p('gutter', 'run', 'pipe', 'Zinc eaves gutter, open side towards +z', GU, { parts: /gutter_gutter$|^modular_metal_gutter$/, turn: [0, 0, 90], tris: 740 });
p('downpipe', 'run', 'pipe', 'Zinc downpipe, 0.15 m', GU, { parts: /gutter_section/, tris: 900 });
p('downpipe_head', 'wall', 'pipe', 'Rainwater hopper', GU, { parts: /gutter_funnel/, tris: 1800 });
p('downpipe_shoe', 'wall', 'pipe', 'Outlet at the foot of a downpipe', GU, { parts: /gutter_outlet/, tris: 1400 });
p('water_tank', 'floor', 'service', 'Stainless rooftop water tank on legs', 'code', { tris: 8000 });
p('water_tank_wood', 'floor', 'service', 'Timber stave water tower with conical cap', 'code', { tris: 12000 });
p('satellite_dish', 'wall', 'service', 'Satellite dish on a wall arm', 'code');
p('antenna_tv', 'floor', 'service', 'Yagi television aerial on a mast', 'code');
p('hose_coil', 'wall', 'service', 'Garden hose on a bracket', 'garden_hose_wall_mounted_01', { turn: [0, 0, 0] });

// ---- openings, stairs, fences ------------------------------------------------------------------------------------
p('shutter_door', 'wall', 'opening', 'Roller shutter, door width', 'rollershutter_door', { parts: /door$/, tex: 1024, tris: 552, paint: 1 });
p('shutter_door_graffiti', 'wall', 'opening', 'Same, sprayed', 'rollershutter_door', { parts: /graffiti/, tex: 1024, tris: 552 });
p('shutter_wide', 'wall', 'opening', 'Roller shutter, shop width', 'rollershutter_window_01', { parts: /01$/, tex: 1024, tris: 552, paint: 1 });
p('shutter_wide_graffiti', 'wall', 'opening', 'Same, sprayed', 'rollershutter_window_01', { parts: /graffiti/, tex: 1024, tris: 552 });
p('shutter_window', 'wall', 'opening', 'Narrow roller shutter', 'rollershutter_window_03', { parts: /03$/, tex: 1024, tris: 560, paint: 1 });
p('shutter_window_graffiti', 'wall', 'opening', 'Same, sprayed', 'rollershutter_window_03', { parts: /graffiti/, tex: 1024, tris: 560 });
const FE = 'modular_fire_escape';
p('fire_escape_landing', 'wall', 'stairs', 'Balcony of a fire escape with railing; y is its floor', FE, { parts: /railing_middle|platform_middle/, move: [[/railing/, [0, -1, 0]]], scale: 0.85, tex: 1024, origin: [0, 4.12, -0.77] });
p('fire_escape_stairs', 'wall', 'stairs', 'Flight joining two landings one floor (3.4 m) apart; y is the lower floor', FE, { parts: /stairs/, scale: 0.85, tex: 1024, origin: [0, -0.9, -0.77] });
p('fire_escape_ladder', 'wall', 'stairs', 'Drop ladder', FE, { parts: /ladder/, scale: 0.85, tex: 1024 });
p('ladder', 'floor', 'stairs', 'Aluminium ladder, upright', 'ladder_sectioned_01', { tris: 5000 });
p('step_ladder', 'floor', 'stairs', 'Paint-spattered wooden steps', 'wooden_ladder', {});
const CF = 'modular_chainlink_fence';
p('fence_chainlink', 'floor', 'fence', 'Chain-link panel; repeat every 1.9 m', CF, { parts: /fence_double/, tex: 1024, tris: 1600 });
p('fence_gate', 'floor', 'fence', 'Chain-link gate in its frame', CF, { parts: /door_gate|door_latch|door_frame/, tex: 1024, tris: 5000 });
p('fence_post', 'floor', 'fence', 'Fence post with barbed-wire arm', CF, { parts: /chainlink_fence_post$/, tex: 1024, tris: 1100 });

// ---- lamps: the bulb glows when a glow is given --------------------------------------------------------------------
p('wall_lamp_bulkhead', 'wall', 'lamp', 'Caged oval bulkhead', 'industrial_wall_lamp', { tris: 4000 });
p('wall_lamp_caged', 'wall', 'lamp', 'Caged jar on a pipe elbow', 'industrial_caged_sconce', { parts: /sconce_a/, tris: 4000 });
p('wall_lamp_caged_triple', 'wall', 'lamp', 'Three caged jars on one pipe', 'industrial_caged_sconce', { parts: /sconce_c/, tris: 6000 });
p('wall_lamp_shade', 'wall', 'lamp', 'Black enamel shade on a timber back', 'industrial_wall_sconce', { tris: 5000 });
p('flood_light_wall', 'wall', 'lamp', 'Halogen flood light on a bracket', 'flood_lights', { parts: /wall_/, tris: 2400 });
p('flood_light_floor', 'floor', 'lamp', 'Halogen work light', 'flood_lights', { parts: /floor_single_a/, tris: 3500 });
p('flood_light_stand', 'floor', 'lamp', 'Two work lights on a yellow tripod', 'flood_lights', { parts: /standing_double_a/, tris: 7000 });
p('security_light', 'wall', 'lamp', 'Mercury yard light with ribbed skirt', 'security_light', { tris: 4500 });
p('street_lamp_tall', 'floor', 'lamp', 'Cast-iron street lamp', 'street_lamp_01', { tex: 1024, tris: 8000 });
p('street_lamp_wall', 'wall', 'lamp', 'Cast-iron lantern on a wall bracket', 'street_lamp_02', { tex: 1024, tris: 7000 });
p('street_lamp_modern', 'floor', 'lamp', 'Steel mast with a flat sodium head, 6.2 m', 'code');
p('hanging_lamp_industrial', 'ceiling', 'lamp', 'Enamel bay lamp on a chain', 'hanging_industrial_lamp', { tris: 6000 });
p('hanging_lamp_caged', 'ceiling', 'lamp', 'Caged twin tube on chains', 'caged_hanging_light', { tris: 8000 });
p('hanging_lamp_globe', 'ceiling', 'lamp', 'Opal globe on a rod', 'modern_ceiling_lamp_01', { tris: 3000 });
p('tube_light', 'ceiling', 'lamp', 'Fluorescent batten, 0.9 m', 'mounted_fluorescent_lights', { parts: /lights_c$/, tris: 2000 });
p('bulb_bare', 'ceiling', 'lamp', 'Bare bulb in its socket', 'code');
p('lantern_wood', 'floor', 'lamp', 'Wooden candle lantern', 'wooden_lantern_01', { tris: 4000 });
p('lantern_oil', 'floor', 'lamp', 'Brass hurricane lamp', 'Lantern_01', { tris: 6000 });
p('lantern_palace', 'ceiling', 'lamp', 'Six-sided timber lantern with tassels', 'chinese_chandelier', { tex: 1024, tris: 7000 });
p('lantern_paper', 'ceiling', 'lamp', 'Ribbed paper lantern; tint colours the paper', 'code');
p('lantern_paper_long', 'ceiling', 'lamp', 'Tall ribbed paper lantern; tint colours the paper', 'code');

// ---- street ------------------------------------------------------------------------------------------------------
p('cctv_box', 'wall', 'street', 'Camera in a weather housing', 'security_camera_01', { turn: [0, 0, 0], tris: 5000 });
p('cctv_small', 'wall', 'street', 'Small camera on an arm', 'security_camera_02', { tris: 4000 });
p('hydrant', 'floor', 'street', 'Fire hydrant, chipped paint', 'fire_hydrant', { parts: /aged/, tris: 8000 });
p('fire_extinguisher', 'floor', 'street', 'Extinguisher in a red stand', 'korean_fire_extinguisher_01', { tris: 5000 });
p('payphone', 'wall', 'street', 'Korean card payphone', 'korean_public_payphone_01', { tris: 8000 });
p('vending_machine', 'floor', 'street', 'Drinks machine with a lit front', 'code');
p('scooter', 'floor', 'street', 'Delivery scooter with a rear box', 'code', { tris: 22000, last: 240 });
p('bicycle', 'floor', 'street', 'City bicycle with basket', 'code', { tris: 10500 });
p('covered_car', 'floor', 'street', 'Car under a tarpaulin', 'covered_car', { tex: 1024, tris: 9000 });
p('manhole_cover', 'floor', 'street', 'Cast-iron cover in its frame', 'water_manhole_cover', { tris: 2500, last: 24 });
p('traffic_cone', 'floor', 'street', 'Dirty road cone', 'code');
p('barrier_concrete', 'floor', 'street', 'Concrete block barrier', 'concrete_road_barrier_02', { tex: 1024, tris: 6000 });
p('barrier_striped', 'floor', 'street', 'Concrete barrier with worn stripes', 'concrete_road_barrier', { tex: 1024, tris: 6000 });
p('bollard', 'floor', 'street', 'Cast mooring bollard', 'code');
p('wet_floor_sign', 'floor', 'street', 'Yellow folding sign', 'WetFloorSign_01', { tris: 228 });
p('chalkboard', 'floor', 'street', 'Pavement board', 'standing_chalkboard_01', { tris: 2300 });
p('umbrella', 'floor', 'street', 'Clear plastic umbrella, open; the handle is the origin', 'code');
p('parasol', 'floor', 'street', 'Market parasol with a faded canopy', 'code');

// ---- goods and rubbish -------------------------------------------------------------------------------------------
p('crate_plastic_red', 'floor', 'goods', 'Red bottle crate', 'plastic_crate_01', { tris: 7000, paint: 1 });
p('crate_plastic_yellow', 'floor', 'goods', 'Yellow market crate', 'plastic_crate_02', { tris: 4000, paint: 1 });
p('crate_plastic_pink', 'floor', 'goods', 'Faded pink milk crate', 'plastic_crate_03', { tris: 7000, paint: 1 });
p('crate_wood', 'floor', 'goods', 'Lidded timber crate', 'wooden_crate_01', {});
p('crate_wood_long', 'floor', 'goods', 'Long stencilled timber crate', 'wooden_crate_02', { turn: [0, 90, 0] });
p('crate_metal', 'floor', 'goods', 'Olive ammunition crate', 'old_military_crate', { parts: /_a$/, drop: /none/, tris: 5000 });
p('cardboard_box', 'floor', 'goods', 'Taped cardboard box', 'cardboard_box_01', { tris: 4000 });
p('cardboard_flat', 'floor', 'goods', 'Bundle of flattened boxes, lying', 'code');
p('styrofoam_box', 'floor', 'goods', 'White fish box with lid', 'code');
p('container_plastic', 'floor', 'goods', 'Blue attached-lid container', 'industrial_pastic_container', { paint: 1 });
p('trash_bag', 'floor', 'rubbish', 'Black rubbish bag', 'trashbag', { tris: 4400 });
p('trash_bag_pile', 'floor', 'rubbish', 'Heap of five rubbish bags', 'trashbag', { tris: 9000, heap: { each: 2200, at: [[-0.42, 0, 0.12, 20, 0, 1], [0.32, 0, 0.2, 140, 0, 1.06], [-0.05, 0, -0.26, 250, 4, 1.1], [0.52, 0, -0.24, 70, 0, 0.86], [0.1, 0.34, -0.02, 310, 14, 0.96]] } });
p('trash_can', 'floor', 'rubbish', 'Galvanised dustbin with lid', 'metal_trash_can', { parts: /can$|can_handle|can_lid/, tris: 6000 });
p('trash_can_rusty', 'floor', 'rubbish', 'Rusty dustbin', 'metal_trash_can', { parts: /rust/, tris: 6000 });
p('barrel_steel', 'floor', 'goods', 'Blue oil drum', 'barrel_03', { paint: 1 });
p('barrel_rusty', 'floor', 'goods', 'Burnt-out open drum', 'barrel_stove', { tris: 5000 });
p('barrel_plastic', 'floor', 'goods', 'Blue plastic drum with clamp lid', 'Barrel_02', { paint: 1 });
p('barrel_wood', 'floor', 'goods', 'Hooped oak barrel', 'wine_barrel_01', { tris: 6000 });
p('gas_bottle', 'floor', 'goods', 'Red propane bottle', 'propane_tank', { tris: 4000, paint: 1 });
p('gas_bottle_round', 'floor', 'goods', 'Round scratched gas bottle', 'small_lpg_tank', { tris: 5000, paint: 1 });
p('tyre', 'floor', 'goods', 'Old tyre lying flat', 'old_tyre', { turn: [-90, 0, 0], tris: 2800 });
p('pallet', 'floor', 'goods', 'Euro pallet', 'code');
p('cement_bag', 'floor', 'goods', 'Bag of cement', 'cement_bag', {});
p('jerrycan', 'floor', 'goods', 'Red plastic jerrycan', 'plastic_jerrycan', { tris: 4000, paint: 1 });
p('canister', 'floor', 'goods', 'Yellowed plastic canister', 'plastic_bottle_gallon', { tris: 3000 });

// ---- workshop ----------------------------------------------------------------------------------------------------
p('hand_truck', 'floor', 'workshop', 'Red sack truck', 'hand_truck', {});
p('cart_storage', 'floor', 'workshop', 'Green workshop trolley with doors', 'industrial_storage_cart', { tris: 9000 });
p('tool_cart', 'floor', 'workshop', 'Two-shelf trolley', 'tool_cart', { tris: 8000 });
p('tool_chest', 'floor', 'workshop', 'Red tool chest, lid open', 'metal_tool_chest', { tris: 6000 });
p('generator', 'floor', 'workshop', 'Portable generator', 'portable_generator', { tris: 9000 });
p('compressor', 'floor', 'workshop', 'Old wheeled air compressor', 'old_military_compressor', { tris: 12000, tex: 1024, turn: [0, 90, 0] });
p('welding_cart', 'floor', 'workshop', 'Oxygen and acetylene cart', 'portable_welding_cart', { tris: 9000 });
p('rack_metal', 'floor', 'workshop', 'Worn steel rack', 'worn_metal_rack', {});
p('shelves_steel', 'floor', 'workshop', 'Wide shop shelving with drawers', 'steel_frame_shelves_03', {});
p('crane_overhead', 'ceiling', 'workshop', 'Bridge crane, 12.2 m span; the rails are at the top', 'overhead_crane', { parts: /crane$/, tris: 15000, tex: 1024 });
p('crane_winch', 'ceiling', 'workshop', 'Winch, chains and hook of the bridge crane', 'overhead_crane', { parts: /winch/, tris: 14000, tex: 1024 });

// ---- seats and tables --------------------------------------------------------------------------------------------
p('stool_bar', 'floor', 'seat', 'Bar stool, leather top on a steel frame', 'metal_stool_01', { tris: 5000 });
p('stool_metal', 'floor', 'seat', 'Low stool, plywood seat', 'metal_stool_02', { tris: 4500 });
p('stool_wood', 'floor', 'seat', 'Three-legged wooden stool', 'wooden_stool_01', { tris: 4500 });
p('stool_painted', 'floor', 'seat', 'Stool with flaking white paint', 'painted_wooden_stool', {});
p('stool_tea', 'floor', 'seat', 'Dark lacquered square stool', 'chinese_stool', {});
p('stool_plastic', 'floor', 'seat', 'Stackable plastic stool of the night markets', 'code');
p('chair_plastic', 'floor', 'seat', 'White monobloc chair', 'plastic_monobloc_chair_01', { paint: 1 });
p('chair_school', 'floor', 'seat', 'Blue moulded chair', 'SchoolChair_01', { paint: 1 });
p('chair_bistro', 'floor', 'seat', 'Folding slatted chair', 'outdoor_table_chair_set_01', { parts: /chair_01/, turn: [0, 180, 0] });
p('table_bistro', 'floor', 'table', 'Folding slatted table', 'outdoor_table_chair_set_01', { parts: /table$/ });
p('table_round', 'floor', 'table', 'Round pedestal table', 'round_wooden_table_02', {});
p('table_picnic', 'floor', 'table', 'Timber table with fixed benches', 'wooden_picnic_table', { tris: 5000 });
const ST = 'modular_street_seating';
p('bench_street', 'floor', 'seat', 'Slatted street bench with a back', ST, { parts: /crossbar|legs_|back_support|arm_rest|seat$|seat_back/, tris: 7000, tex: 1024 });
p('sofa', 'floor', 'seat', 'Worn brocade sofa', 'sofa_03', { scale: 0.78, tex: 1024, tris: 6000 });

// ---- kitchen and stall -------------------------------------------------------------------------------------------
p('stove', 'floor', 'kitchen', 'White electric cooker', 'electric_stove', { tris: 7000 });
p('wok_burner', 'floor', 'kitchen', 'Gas ring with a blackened wok', 'code');
p('steamer', 'floor', 'kitchen', 'Stack of bamboo steamers', 'code');
p('microwave', 'floor', 'kitchen', 'Wood-grain microwave', 'vintage_microwave', { scale: 0.55, tris: 3500, parts: /microwave/ });
p('pot_brass', 'floor', 'kitchen', 'Lidded brass pot', 'brass_pot_01', {});
p('pot_enamel', 'floor', 'kitchen', 'Enamel stew pot', 'pot_enamel_01', { tris: 4000 });
p('bowl_noodle', 'floor', 'kitchen', 'Porcelain bowl', 'code', { tris: 8000 });
p('teapot', 'floor', 'kitchen', 'White porcelain teapot', 'tea_set_01', { parts: /teapot/, tris: 4000 });
p('teacup', 'floor', 'kitchen', 'Teacup', 'tea_set_01', { parts: /cup_small_01/, tris: 2000 });
p('plate', 'floor', 'kitchen', 'Dinner plate', 'tea_set_01', { parts: /plate_large_circular/, tris: 1200 });
p('bottle_dark', 'floor', 'kitchen', 'Dark glass bottle', 'wine_bottles_01', { parts: /bordeaux/, tris: 2500, drop: /wine_red|wine_light|wine_clear/ });
p('bottle_green', 'floor', 'kitchen', 'Tall green glass bottle', 'wine_bottles_01', { parts: /alsace/, tris: 2500, drop: /wine_red|wine_light|wine_clear/ });
p('cash_register', 'floor', 'kitchen', 'Mechanical till', 'CashRegister_01', {});
p('coffee_cart', 'floor', 'kitchen', 'Steel street cart with machines and mugs', 'CoffeeCart_01', { tris: 15000, tex: 1024 });
p('fruit_pears', 'floor', 'food', 'Heap of pears, 0.4 × 0.3 m', 'food_pears_asian_01', { heap: { parts: ['_a', '_b', '_c', '_d', '_e'], n: 34, each: 170, r: 0.045 }, tex: 512 });
p('fruit_limes', 'floor', 'food', 'Heap of limes, 0.4 × 0.3 m', 'food_lime_01', { heap: { n: 44, each: 200, r: 0.036 }, tex: 256 });
p('fruit_lychees', 'floor', 'food', 'Heap of lychees, 0.4 × 0.3 m', 'food_lychee_01', { heap: { n: 60, each: 90, r: 0.024 }, tex: 256 });
p('veg_onions', 'floor', 'food', 'Heap of onions, 0.4 × 0.3 m', 'yellow_onion', { heap: { n: 40, each: 130, r: 0.037 }, tex: 256 });
p('veg_sweet_potatoes', 'floor', 'food', 'Heap of sweet potatoes, 0.4 × 0.3 m', 'sweet_potato', { heap: { n: 40, each: 120, r: 0.036 }, tex: 256 });
p('cans', 'floor', 'food', 'Tins and a milk carton', 'long_life_food', { tris: 3000 });
p('basket', 'floor', 'goods', 'Wicker tray', 'wicker_basket_01', { tris: 5000 });
p('bucket', 'floor', 'goods', 'Wooden pail with handle', 'wooden_bucket_01', { tris: 4000 });
const SMALL = { tris: 600, last: 60 };
p('boombox', 'floor', 'goods', 'Radio cassette recorder with carrying handle', 'boombox', { ...SMALL, bake: 1, scale: 0.75 });
p('cassette_player', 'floor', 'goods', 'Portable cassette player, lid open, and a cassette', 'portable_cassette_player', { ...SMALL, bake: 1, drop: /glass/, turn: [-90, 0, 0] });
p('multimeter', 'floor', 'goods', 'Bench multimeter with its leads', 'retro_multimeter', { ...SMALL, drop: /glass/ });
p('game_console', 'floor', 'goods', 'Home console', 'gaming_console', { ...SMALL, bake: 1 });
p('gamepad', 'floor', 'goods', 'Wired gamepad', 'gamepad', { ...SMALL, scale: 0.9 });
p('laptop', 'floor', 'goods', 'Thick old laptop, open', 'classic_laptop', { ...SMALL, bake: 1, scale: 0.55 });
p('film_camera', 'floor', 'goods', 'Hand-held Super 8 camera', 'vintage_video_camera', { ...SMALL, bake: 1, drop: /glass/ });
p('radio_transceiver', 'floor', 'goods', 'Amateur radio set', 'vintage_radio_transceiver', { ...SMALL, tris: 3000, bake: 1, parts: /transceiver$|_dial$/ });
p('alarm_clock', 'floor', 'goods', 'Clockwork alarm clock with bells', 'alarm_clock_01', { ...SMALL, bake: 1, drop: /glass/i });
p('circuit_board', 'floor', 'goods', 'Computer mainboard, lying', 'circuit_board', { ...SMALL, scale: 0.6 });
p('screwdrivers', 'floor', 'goods', 'Two screwdrivers, lying', 'screwdrivers_02', SMALL);
p('spray_cans', 'floor', 'goods', 'Two spray paint cans', 'spray_paint_bottles', SMALL);
p('thermos', 'floor', 'kitchen', 'Plastic vacuum flask', 'plastic_thermos', SMALL);
p('kettle_electric', 'floor', 'kitchen', 'Old electric kettle', 'vintage_electric_kettle', { ...SMALL, scale: 0.8, drop: /glass/ });
p('tea_set', 'floor', 'kitchen', 'Teapot and two cups', 'tea_set_01', { ...SMALL, tris: 1600, parts: /teapot|cup_small/, move: [[/cup_small_01/, [-0.355, 0, -0.03]], [/cup_small_02/, [-0.5, 0, 0.07]]] });
p('jug', 'floor', 'kitchen', 'Glazed jug', 'jug_01', SMALL);
p('bananas', 'floor', 'food', 'Three bunches of bananas', 'bananas', { ...SMALL, parts: /bunch/, heap: { each: 200, at: [[-0.12, 0, 0, 0, 0, 1], [0.02, 0, 0.03, 200, 0, 0.95], [0.15, 0, -0.02, 80, 0, 1.05]] } });
p('basket_round', 'floor', 'goods', 'Woven bamboo basket with its lid beside it', 'wicker_basket_02', SMALL);
p('tv_wood', 'floor', 'goods', 'Wooden cabinet television', 'Television_01', {});
p('tv_crt', 'floor', 'goods', 'Small cathode-ray television', 'television_02', {});

// ---- monuments ---------------------------------------------------------------------------------------------------
p('statue_whale', 'floor', 'statue', 'Bronze whale on a wave', 'bronze_whale_statue', { tris: 3800 });
p('statue_cat', 'floor', 'statue', 'Weathered concrete cat', 'concrete_cat_statue', { tris: 6000 });
p('shrine', 'floor', 'statue', 'Street shrine: timber house on a stone plinth, lit inside', 'code', { tris: 12000 });

// ---- plants ------------------------------------------------------------------------------------------------------
p('potted_plant_tall', 'floor', 'plant', 'Shrub in a terracotta urn', 'potted_plant_01', { tris: 15000, tex: 1024, leaf: /leaves/ });
p('potted_plant_broad', 'floor', 'plant', 'Caladium in a round clay pot', 'potted_plant_02', { tris: 11000, tex: 1024, leaf: /leaves/ });
p('potted_plant_small', 'floor', 'plant', 'Succulent in a white pot', 'potted_plant_04', { tris: 5000 });
p('planter_box', 'floor', 'plant', 'Empty timber planter', 'planter_box_01', { tris: 3000 });
p('planter_box_long', 'floor', 'plant', 'Long empty timber planter', 'planter_box_02', { tris: 3000 });
p('plant_pot', 'floor', 'plant', 'Empty clay pot', 'planter_pot_clay', {});
const PA = 'pachira_aquatica_01';
p('pachira_small', 'floor', 'plant', 'Young money tree, 0.75 m', PA, { parts: /_b$/, tris: 4500, tex: 1024, leaf: /leaves/ });
p('pachira', 'floor', 'plant', 'Broad money tree, 1.15 m', PA, { parts: /_c$/, tris: 12000, tex: 1024, leaf: /leaves/ });
p('pachira_tall', 'floor', 'plant', 'Tall money tree, 1.9 m', PA, { parts: /_d$/, tris: 15000, tex: 1024, leaf: /leaves/ });
p('anthurium', 'floor', 'plant', 'Spreading glossy clump', 'anthurium_botany_01', { parts: /01_a/, tris: 9000, tex: 1024, leaf: /./ });
p('anthurium_small', 'floor', 'plant', 'Compact glossy clump', 'anthurium_botany_01', { parts: /01_c/, tris: 6000, tex: 1024, leaf: /./ });
p('calathea', 'floor', 'plant', 'Round striped leaves', 'calathea_orbifolia_01', { parts: /01_a/, tris: 5900, tex: 1024, leaf: /./ });
p('fern_large', 'floor', 'plant', 'Fern, 1 m across', 'fern_02', { parts: /_b/, tris: 2400, tex: 1024, leaf: /./ });
p('fern', 'floor', 'plant', 'Fern, 0.6 m across', 'fern_02', { parts: /_a/, tris: 800, tex: 1024, leaf: /./ });
p('shrub_dry', 'floor', 'plant', 'Wiry half-bare shrub, 2 m', 'shrub_02', { parts: /_a/, tris: 7600, leaf: /./ });
p('shrub', 'floor', 'plant', 'Evergreen bush, 1.4 m', 'searsia_lucida', { parts: /lucida_d/, tris: 14000, tex: 1024, leaf: /leaves|twigs/ });
p('shrub_tall', 'floor', 'plant', 'Evergreen bush, 2.3 m', 'searsia_lucida', { parts: /lucida_a/, tris: 15000, tex: 1024, leaf: /leaves|twigs/ });
p('weeds', 'floor', 'plant', 'Low weeds for cracks and gutters', 'weed_plant_02', { parts: /_a_/, scale: 1.6, tris: 1500, leaf: /./ });
p('grass_clump', 'floor', 'plant', 'Short grass tuft, 0.3 m', 'grass_medium_01', { parts: /large_a/, tris: 2600, leaf: /./ });
p('grass_tall', 'floor', 'plant', 'Tall grass tuft', 'grass_medium_02', { parts: /_e/, scale: 1.4, tris: 1600, leaf: /./ });
p('ivy_hanging', 'wall', 'plant', 'Ivy trailing 1.8 m down from the origin', 'code', { tris: 8200 });
p('ivy_wall', 'wall', 'plant', 'Ivy spread flat on a wall, 1.6 × 2 m', 'code', { tris: 10000 });
p('tree_broad', 'floor', 'tree', 'Spreading tree, 5 m', 'island_tree_01', { tex: 1024, leaf: /leaves/, tree: 1 });
p('tree_gnarled', 'floor', 'tree', 'Leaning gnarled tree, 3.4 m', 'island_tree_02', { tex: 1024, leaf: /leaves/, tree: 1 });
p('tree_slender', 'floor', 'tree', 'Slender street tree, 4.5 m', 'tree_small_02', { tex: 1024, leaf: /leaves/, tree: 1 });
p('tree_aloe', 'floor', 'tree', 'Quiver tree, palm-like, 2.9 m', 'quiver_tree_02', { scale: 2, tris: 9000, tex: 1024 });

// ---- rocks, roots, coast -----------------------------------------------------------------------------------------
p('boulder', 'floor', 'rock', 'Rounded boulder, 2.5 m', 'namaqualand_boulder_04', { tris: 6000, tex: 1024 });
p('boulder_block', 'floor', 'rock', 'Angular boulder, 3 m', 'namaqualand_boulder_03', { tris: 6000, tex: 1024 });
const RM = 'rock_moss_set_02';
p('rock_mossy_a', 'floor', 'rock', 'Mossy rock, 2 m', RM, { parts: /rock11/, tris: 4000, tex: 1024 });
p('rock_mossy_b', 'floor', 'rock', 'Mossy slab, 1.6 m', RM, { parts: /rock12/, tris: 4000, tex: 1024 });
p('rock_mossy_c', 'floor', 'rock', 'Mossy stone, 1.2 m', RM, { parts: /rock08/, tris: 3000, tex: 1024 });
p('rock_coast', 'floor', 'rock', 'Barnacled shore rock, 4 m', 'coast_rocks_05', { tris: 14000, tex: 1024 });
p('rock_ledge', 'floor', 'rock', 'Length of rocky shoreline, 10 m', 'coast_land_rocks_02', { tris: 15000, tex: 1024, turn: [0, 90, 0] });
p('roots', 'floor', 'plant', 'Exposed roots on earth, 2.3 m', 'root_cluster_02', { parts: /_a/, tris: 9000, tex: 1024 });
p('rubble', 'floor', 'rock', 'Heap of broken concrete with rebar, 1.6 m', 'code', { tris: 7500 });
p('driftwood', 'floor', 'coast', 'Bleached forked trunk, 4 m', 'dead_tree_trunk_02', { tris: 7000, tex: 1024 });
p('branch', 'floor', 'coast', 'Dry branch, 1.3 m', 'dry_branches_medium_01', { parts: /_a/, tris: 2500 });

// ---- harbour -----------------------------------------------------------------------------------------------------
const PR = 'modular_wooden_pier';
p('pier_section', 'floor', 'harbour', 'Jetty section, 2.5 × 3.4 m; y = 0 is the walking surface', PR, { parts: /section_02/, origin: [null, 2.67, null], tex: 1024, tris: 9000 });
p('pier_section_worn', 'floor', 'harbour', 'Jetty section with missing planks', PR, { parts: /section_04/, origin: [null, 2.67, null], tex: 1024, tris: 9000 });
p('pier_gantry', 'floor', 'harbour', 'Tall end frame of a jetty; y = 0 is the walking surface', PR, { parts: /section_05/, origin: [null, 2.67, null], tex: 1024, tris: 7000 });
p('buoy', 'floor', 'harbour', 'Red lattice buoy; y = 0 is the waterline', 'ocean_buoy', { origin: [null, -0.1, null], tex: 1024, tris: 7000 });
p('sea_marker', 'floor', 'harbour', 'Lateral marker, 6.8 m; y = 0 is the waterline', 'lateral_sea_marker', { origin: [null, -0.6, null], tex: 1024, tris: 7000 });
p('lifebuoy', 'wall', 'harbour', 'Lifebuoy with rope', 'lifebuoy', { tris: 5000 });
p('rope_coil', 'floor', 'harbour', 'Coil of mooring rope', 'code');
p('boat', 'floor', 'harbour', 'Clinker rowing boat, 4 m; y = 0 is the waterline', 'code', { tris: 8600 });
