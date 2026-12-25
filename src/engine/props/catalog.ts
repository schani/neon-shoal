/**
 * The prop library. Sizes are metres: width (x), height (y), depth (z); the front is +z.
 *
 * floor    origin at the centre of the footprint, on the ground
 * wall     origin at the centre of the back, +z out of the wall: hang it at (x, sill + height / 2)
 * ceiling  origin at the top centre, hanging down
 * run      piece of a pipe, duct or cable kit: starts at the origin and runs along +y; an elbow turns to +x. Use MeshWriter.run()
 *
 * Exceptions are given in the description. `tint` recolours painted parts only; lamps glow with `glow`.
 */
export type Mount = 'floor' | 'wall' | 'ceiling' | 'run';
type Entry = readonly [mount: Mount, category: string, size: readonly [number, number, number], description: string];

const MODELS = {
  // <models>
  ac_unit: ['wall', 'service', [0.8, 0.93, 0.37], 'Split air conditioner on wall brackets'],
  ac_unit_rusty: ['wall', 'service', [0.8, 0.93, 0.37], 'Same, stained and rusting'],
  ac_condenser: ['floor', 'service', [1, 1.15, 1.09], 'Rooftop condenser block, fan on top'],
  duct_round_straight: ['run', 'duct', [0.37, 1.42, 0.37], 'Spiral duct, 0.37 m wide'],
  duct_round_elbow: ['run', 'duct', [0.42, 0.42, 0.37], 'Quarter bend of spiral duct'],
  vent_fan: ['wall', 'duct', [0.54, 0.54, 0.15], 'Round extractor fan in a square flange'],
  vent_fan_box: ['wall', 'duct', [0.55, 0.42, 0.11], 'Rectangular extractor fan'],
  duct_rect_straight: ['run', 'duct', [0.66, 1.8, 0.51], 'Rectangular sheet-metal duct with flanges'],
  duct_rect_elbow: ['run', 'duct', [0.83, 0.83, 0.51], 'Quarter bend across the wide side'],
  vent_grille: ['wall', 'duct', [0.55, 0.42, 0.06], 'Louvred air grille'],
  pipe_straight: ['run', 'pipe', [0.1, 2, 0.1], 'Painted steel pipe, 0.10 m'],
  pipe_elbow: ['run', 'pipe', [0.25, 0.25, 0.11], 'Quarter bend, 0.10 m'],
  pipe_thin_straight: ['run', 'pipe', [0.06, 2, 0.06], 'Steel pipe, 0.06 m'],
  pipe_thin_elbow: ['run', 'pipe', [0.13, 0.13, 0.06], 'Quarter bend, 0.06 m'],
  pipe_pvc_straight: ['run', 'pipe', [0.1, 2, 0.1], 'Grey PVC waste pipe, 0.10 m'],
  pipe_pvc_elbow: ['run', 'pipe', [0.25, 0.25, 0.11], 'Quarter bend of PVC pipe'],
  pipe_flange_straight: ['run', 'pipe', [0.21, 1.95, 0.21], 'Cast flanged pipe, 0.21 m'],
  pipe_flange_elbow: ['run', 'pipe', [0.42, 0.44, 0.21], 'Flanged quarter bend'],
  conduit_straight: ['run', 'cable', [0.04, 0.61, 0.03], 'Surface conduit with clips'],
  conduit_elbow: ['run', 'cable', [0.22, 0.21, 0.03], 'Bend of surface conduit'],
  switch_box: ['wall', 'cable', [0.15, 0.38, 0.05], 'Isolator switch with lever'],
  meter_electric: ['wall', 'service', [0.17, 0.27, 0.13], 'Electricity meter behind glass'],
  meter_row: ['wall', 'service', [1.2, 0.9, 0.15], 'Board with six electricity meters and conduit'],
  electric_box: ['wall', 'service', [0.46, 0.5, 0.4], 'Breaker panel, door open'],
  electric_cabinet: ['floor', 'service', [0.52, 1.12, 0.43], 'Blue power cabinet'],
  electric_cabinet_wide: ['floor', 'service', [0.92, 1.12, 0.43], 'Green double power cabinet'],
  water_tank: ['floor', 'service', [1.37, 2.48, 1.41], 'Stainless rooftop water tank on legs'],
  water_tank_wood: ['floor', 'service', [2.59, 4.24, 2.52], 'Timber stave water tower with conical cap'],
  satellite_dish: ['wall', 'service', [0.76, 0.83, 0.78], 'Satellite dish on a wall arm'],
  antenna_tv: ['floor', 'service', [1.2, 2.4, 0.98], 'Yagi television aerial on a mast'],
  hose_coil: ['wall', 'service', [0.47, 0.56, 0.25], 'Garden hose on a bracket'],
  fire_escape_landing: ['wall', 'stairs', [4.07, 1.49, 1.18], 'Balcony of a fire escape with railing; y is its floor'],
  fire_escape_stairs: ['wall', 'stairs', [2.55, 3.4, 1.17], 'Flight joining two landings one floor (3.4 m) apart; y is the lower floor'],
  step_ladder: ['floor', 'stairs', [0.96, 1.33, 0.5], 'Paint-spattered wooden steps'],
  wall_lamp_bulkhead: ['wall', 'lamp', [0.27, 0.43, 0.14], 'Caged oval bulkhead'],
  wall_lamp_caged: ['wall', 'lamp', [0.21, 0.38, 0.21], 'Caged jar on a pipe elbow'],
  wall_lamp_caged_triple: ['wall', 'lamp', [0.56, 0.38, 0.33], 'Three caged jars on one pipe'],
  wall_lamp_shade: ['wall', 'lamp', [0.15, 0.34, 0.25], 'Black enamel shade on a timber back'],
  flood_light_wall: ['wall', 'lamp', [0.27, 0.18, 0.28], 'Halogen flood light on a bracket'],
  flood_light_floor: ['floor', 'lamp', [0.28, 0.42, 0.22], 'Halogen work light'],
  flood_light_stand: ['floor', 'lamp', [0.78, 1.79, 1.28], 'Two work lights on a yellow tripod'],
  security_light: ['wall', 'lamp', [0.32, 0.53, 0.42], 'Mercury yard light with ribbed skirt'],
  street_lamp_tall: ['floor', 'lamp', [0.7, 3.87, 0.39], 'Cast-iron street lamp'],
  hanging_lamp_industrial: ['ceiling', 'lamp', [0.55, 1.36, 0.55], 'Enamel bay lamp on a chain'],
  tube_light: ['ceiling', 'lamp', [0.91, 0.04, 0.04], 'Fluorescent batten, 0.9 m'],
  bulb_bare: ['ceiling', 'lamp', [0.08, 0.5, 0.08], 'Bare bulb in its socket'],
  lantern_wood: ['floor', 'lamp', [0.22, 0.53, 0.23], 'Wooden candle lantern'],
  lantern_oil: ['floor', 'lamp', [0.12, 0.29, 0.1], 'Brass hurricane lamp'],
  lantern_paper: ['ceiling', 'lamp', [0.34, 0.42, 0.34], 'Ribbed paper lantern; tint colours the paper'],
  lantern_paper_long: ['ceiling', 'lamp', [0.28, 0.8, 0.28], 'Tall ribbed paper lantern; tint colours the paper'],
  cctv_box: ['wall', 'street', [0.17, 0.29, 0.55], 'Camera in a weather housing'],
  cctv_small: ['wall', 'street', [0.14, 0.21, 0.39], 'Small camera on an arm'],
  hydrant: ['floor', 'street', [0.27, 0.8, 0.32], 'Fire hydrant, chipped paint'],
  fire_extinguisher: ['floor', 'street', [0.28, 0.66, 0.37], 'Extinguisher in a red stand'],
  payphone: ['wall', 'street', [0.4, 0.74, 0.3], 'Korean card payphone'],
  vending_machine: ['floor', 'street', [1, 1.83, 0.75], 'Drinks machine with a lit front'],
  scooter: ['floor', 'street', [0.69, 1.24, 1.79], 'Delivery scooter with a rear box'],
  bicycle: ['floor', 'street', [0.61, 1.03, 1.8], 'City bicycle with basket'],
  manhole_cover: ['floor', 'street', [0.69, 0.07, 0.69], 'Cast-iron cover in its frame'],
  traffic_cone: ['floor', 'street', [0.38, 0.7, 0.38], 'Dirty road cone'],
  barrier_concrete: ['floor', 'street', [1.57, 1.11, 0.44], 'Concrete block barrier'],
  barrier_striped: ['floor', 'street', [1.55, 0.83, 0.64], 'Concrete barrier with worn stripes'],
  bollard: ['floor', 'street', [0.34, 0.6, 0.34], 'Cast mooring bollard'],
  wet_floor_sign: ['floor', 'street', [0.3, 0.63, 0.36], 'Yellow folding sign'],
  chalkboard: ['floor', 'street', [0.92, 1.51, 0.76], 'Pavement board'],
  umbrella: ['floor', 'street', [1.02, 0.93, 1.02], 'Clear plastic umbrella, open; the handle is the origin'],
  parasol: ['floor', 'street', [2.41, 2.5, 2.41], 'Market parasol with a faded canopy'],
  crate_plastic_red: ['floor', 'goods', [0.3, 0.26, 0.41], 'Red bottle crate'],
  crate_plastic_yellow: ['floor', 'goods', [0.51, 0.25, 0.41], 'Yellow market crate'],
  crate_plastic_pink: ['floor', 'goods', [0.48, 0.27, 0.26], 'Faded pink milk crate'],
  crate_wood: ['floor', 'goods', [0.83, 0.35, 0.41], 'Lidded timber crate'],
  crate_wood_long: ['floor', 'goods', [1.17, 0.46, 0.53], 'Long stencilled timber crate'],
  crate_metal: ['floor', 'goods', [0.82, 0.3, 0.54], 'Olive ammunition crate'],
  cardboard_box: ['floor', 'goods', [0.39, 0.34, 0.52], 'Taped cardboard box'],
  cardboard_flat: ['floor', 'goods', [0.97, 0.16, 0.85], 'Bundle of flattened boxes, lying'],
  styrofoam_box: ['floor', 'goods', [0.6, 0.32, 0.4], 'White fish box with lid'],
  container_plastic: ['floor', 'goods', [0.46, 0.42, 0.63], 'Blue attached-lid container'],
  trash_bag: ['floor', 'rubbish', [0.53, 0.57, 0.46], 'Black rubbish bag'],
  trash_bag_pile: ['floor', 'rubbish', [1.4, 0.89, 0.98], 'Heap of five rubbish bags'],
  trash_can: ['floor', 'rubbish', [0.78, 0.91, 0.56], 'Galvanised dustbin with lid'],
  trash_can_rusty: ['floor', 'rubbish', [0.77, 0.91, 0.55], 'Rusty dustbin'],
  barrel_steel: ['floor', 'goods', [0.63, 0.93, 0.64], 'Blue oil drum'],
  barrel_rusty: ['floor', 'goods', [0.59, 0.86, 0.59], 'Burnt-out open drum'],
  barrel_plastic: ['floor', 'goods', [0.49, 0.88, 0.48], 'Blue plastic drum with clamp lid'],
  barrel_wood: ['floor', 'goods', [0.74, 0.87, 0.76], 'Hooped oak barrel'],
  gas_bottle: ['floor', 'goods', [0.34, 0.55, 0.34], 'Red propane bottle'],
  gas_bottle_round: ['floor', 'goods', [0.41, 0.64, 0.41], 'Round scratched gas bottle'],
  tyre: ['floor', 'goods', [0.6, 0.16, 0.6], 'Old tyre lying flat'],
  pallet: ['floor', 'goods', [1.2, 0.15, 0.8], 'Euro pallet'],
  cement_bag: ['floor', 'goods', [0.46, 0.18, 0.7], 'Bag of cement'],
  jerrycan: ['floor', 'goods', [0.27, 0.32, 0.34], 'Red plastic jerrycan'],
  canister: ['floor', 'goods', [0.17, 0.27, 0.13], 'Yellowed plastic canister'],
  hand_truck: ['floor', 'workshop', [0.59, 1.4, 0.69], 'Red sack truck'],
  cart_storage: ['floor', 'workshop', [1.6, 1.38, 1.1], 'Green workshop trolley with doors'],
  tool_cart: ['floor', 'workshop', [1.27, 0.96, 0.75], 'Two-shelf trolley'],
  tool_chest: ['floor', 'workshop', [0.69, 0.65, 0.41], 'Red tool chest, lid open'],
  generator: ['floor', 'workshop', [0.82, 0.58, 0.56], 'Portable generator'],
  compressor: ['floor', 'workshop', [1.68, 1.18, 0.6], 'Old wheeled air compressor'],
  welding_cart: ['floor', 'workshop', [0.84, 1.56, 0.65], 'Oxygen and acetylene cart'],
  rack_metal: ['floor', 'workshop', [0.92, 1.9, 0.6], 'Worn steel rack'],
  shelves_steel: ['floor', 'workshop', [2.35, 2.31, 0.72], 'Wide shop shelving with drawers'],
  stool_bar: ['floor', 'seat', [0.35, 0.88, 0.35], 'Bar stool, leather top on a steel frame'],
  stool_metal: ['floor', 'seat', [0.45, 0.46, 0.47], 'Low stool, plywood seat'],
  stool_wood: ['floor', 'seat', [0.43, 0.44, 0.44], 'Three-legged wooden stool'],
  stool_painted: ['floor', 'seat', [0.38, 0.58, 0.41], 'Stool with flaking white paint'],
  stool_tea: ['floor', 'seat', [0.6, 0.63, 0.51], 'Dark lacquered square stool'],
  stool_plastic: ['floor', 'seat', [0.32, 0.45, 0.32], 'Stackable plastic stool of the night markets'],
  chair_plastic: ['floor', 'seat', [0.64, 0.88, 0.63], 'White monobloc chair'],
  chair_school: ['floor', 'seat', [0.57, 1.01, 0.68], 'Blue moulded chair'],
  chair_bistro: ['floor', 'seat', [0.57, 0.86, 0.66], 'Folding slatted chair'],
  table_bistro: ['floor', 'table', [0.69, 0.73, 0.69], 'Folding slatted table'],
  table_round: ['floor', 'table', [0.8, 0.75, 0.8], 'Round pedestal table'],
  table_picnic: ['floor', 'table', [2.24, 0.75, 3.02], 'Timber table with fixed benches'],
  bench_street: ['floor', 'seat', [2.45, 0.87, 0.67], 'Slatted street bench with a back'],
  sofa: ['floor', 'seat', [2.13, 0.87, 0.72], 'Worn brocade sofa'],
  stove: ['floor', 'kitchen', [0.5, 0.86, 0.65], 'White electric cooker'],
  wok_burner: ['floor', 'kitchen', [0.66, 0.81, 0.64], 'Gas ring with a blackened wok'],
  steamer: ['floor', 'kitchen', [0.37, 0.42, 0.37], 'Stack of bamboo steamers'],
  microwave: ['floor', 'kitchen', [0.59, 0.29, 0.41], 'Wood-grain microwave'],
  pot_brass: ['floor', 'kitchen', [0.3, 0.29, 0.3], 'Lidded brass pot'],
  pot_enamel: ['floor', 'kitchen', [0.26, 0.18, 0.18], 'Enamel stew pot'],
  bowl_noodle: ['floor', 'kitchen', [0.23, 0.1, 0.18], 'Porcelain bowl'],
  teapot: ['floor', 'kitchen', [0.16, 0.16, 0.27], 'White porcelain teapot'],
  teacup: ['floor', 'kitchen', [0.11, 0.07, 0.13], 'Teacup'],
  plate: ['floor', 'kitchen', [0.19, 0.02, 0.19], 'Dinner plate'],
  bottle_dark: ['floor', 'kitchen', [0.07, 0.3, 0.07], 'Dark glass bottle'],
  bottle_green: ['floor', 'kitchen', [0.07, 0.33, 0.07], 'Tall green glass bottle'],
  cash_register: ['floor', 'kitchen', [0.6, 0.62, 0.62], 'Mechanical till'],
  coffee_cart: ['floor', 'kitchen', [2.17, 1.72, 1.07], 'Steel street cart with machines and mugs'],
  fruit_pears: ['floor', 'food', [0.32, 0.18, 0.27], 'Heap of pears, 0.4 × 0.3 m'],
  fruit_limes: ['floor', 'food', [0.38, 0.18, 0.28], 'Heap of limes, 0.4 × 0.3 m'],
  fruit_lychees: ['floor', 'food', [0.34, 0.12, 0.27], 'Heap of lychees, 0.4 × 0.3 m'],
  veg_onions: ['floor', 'food', [0.37, 0.19, 0.3], 'Heap of onions, 0.4 × 0.3 m'],
  veg_sweet_potatoes: ['floor', 'food', [0.35, 0.2, 0.3], 'Heap of sweet potatoes, 0.4 × 0.3 m'],
  cans: ['floor', 'food', [0.52, 0.24, 0.11], 'Tins and a milk carton'],
  basket: ['floor', 'goods', [0.38, 0.12, 0.3], 'Wicker tray'],
  bucket: ['floor', 'goods', [0.37, 0.55, 0.34], 'Wooden pail with handle'],
  boombox: ['floor', 'goods', [0.54, 0.35, 0.14], 'Radio cassette recorder with carrying handle'],
  cassette_player: ['floor', 'goods', [0.17, 0.04, 0.13], 'Portable cassette player, lid open, and a cassette'],
  multimeter: ['floor', 'goods', [0.22, 0.28, 0.2], 'Bench multimeter with its leads'],
  game_console: ['floor', 'goods', [0.33, 0.1, 0.32], 'Home console'],
  gamepad: ['floor', 'goods', [0.36, 0.02, 0.39], 'Wired gamepad'],
  laptop: ['floor', 'goods', [0.36, 0.3, 0.27], 'Thick old laptop, open'],
  film_camera: ['floor', 'goods', [0.07, 0.14, 0.13], 'Hand-held Super 8 camera'],
  radio_transceiver: ['floor', 'goods', [0.32, 0.14, 0.26], 'Amateur radio set'],
  alarm_clock: ['floor', 'goods', [0.13, 0.17, 0.06], 'Clockwork alarm clock with bells'],
  thermos: ['floor', 'kitchen', [0.14, 0.32, 0.11], 'Plastic vacuum flask'],
  kettle_electric: ['floor', 'kitchen', [0.26, 0.24, 0.2], 'Old electric kettle'],
  tea_set: ['floor', 'kitchen', [0.39, 0.16, 0.27], 'Teapot and two cups'],
  jug: ['floor', 'kitchen', [0.28, 0.21, 0.17], 'Glazed jug'],
  bananas: ['floor', 'food', [0.46, 0.19, 0.25], 'Three bunches of bananas'],
  basket_round: ['floor', 'goods', [0.35, 0.2, 0.25], 'Woven bamboo basket with its lid beside it'],
  tv_wood: ['floor', 'goods', [0.6, 0.46, 0.47], 'Wooden cabinet television'],
  tv_crt: ['floor', 'goods', [0.4, 0.41, 0.35], 'Small cathode-ray television'],
  statue_whale: ['floor', 'statue', [0.93, 1.07, 1.37], 'Bronze whale on a wave'],
  statue_cat: ['floor', 'statue', [0.15, 0.28, 0.25], 'Weathered concrete cat'],
  shrine: ['floor', 'statue', [0.84, 1.7, 0.86], 'Street shrine: timber house on a stone plinth, lit inside'],
  potted_plant_tall: ['floor', 'plant', [0.59, 1.35, 0.63], 'Shrub in a terracotta urn'],
  potted_plant_broad: ['floor', 'plant', [0.7, 0.84, 0.66], 'Caladium in a round clay pot'],
  potted_plant_small: ['floor', 'plant', [0.17, 0.27, 0.18], 'Succulent in a white pot'],
  planter_box: ['floor', 'plant', [0.91, 0.42, 0.41], 'Empty timber planter'],
  planter_box_long: ['floor', 'plant', [1.25, 0.45, 0.47], 'Long empty timber planter'],
  plant_pot: ['floor', 'plant', [0.27, 0.22, 0.26], 'Empty clay pot'],
  pachira_small: ['floor', 'plant', [0.5, 0.74, 0.61], 'Young money tree, 0.75 m'],
  pachira: ['floor', 'plant', [0.98, 1.15, 0.92], 'Broad money tree, 1.15 m'],
  pachira_tall: ['floor', 'plant', [1.05, 1.9, 1], 'Tall money tree, 1.9 m'],
  anthurium: ['floor', 'plant', [0.9, 0.5, 1.14], 'Spreading glossy clump'],
  anthurium_small: ['floor', 'plant', [0.6, 0.36, 0.66], 'Compact glossy clump'],
  calathea: ['floor', 'plant', [0.6, 0.42, 0.53], 'Round striped leaves'],
  fern_large: ['floor', 'plant', [0.99, 0.43, 0.89], 'Fern, 1 m across'],
  fern: ['floor', 'plant', [0.55, 0.29, 0.61], 'Fern, 0.6 m across'],
  shrub_dry: ['floor', 'plant', [1.31, 1.69, 1.64], 'Wiry half-bare shrub, 2 m'],
  shrub: ['floor', 'plant', [1.1, 1.42, 0.95], 'Evergreen bush, 1.4 m'],
  shrub_tall: ['floor', 'plant', [1.81, 2.34, 1.97], 'Evergreen bush, 2.3 m'],
  weeds: ['floor', 'plant', [0.35, 0.12, 0.47], 'Low weeds for cracks and gutters'],
  grass_clump: ['floor', 'plant', [0.32, 0.15, 0.33], 'Short grass tuft, 0.3 m'],
  grass_tall: ['floor', 'plant', [0.5, 0.56, 0.61], 'Tall grass tuft'],
  ivy_hanging: ['wall', 'plant', [0.67, 1.78, 0.16], 'Ivy trailing 1.8 m down from the origin'],
  tree_broad: ['floor', 'tree', [4.76, 5.03, 4.82], 'Spreading tree, 5 m'],
  tree_gnarled: ['floor', 'tree', [4.21, 3.41, 4.07], 'Leaning gnarled tree, 3.4 m'],
  tree_slender: ['floor', 'tree', [2.92, 4.56, 4.29], 'Slender street tree, 4.5 m'],
  tree_aloe: ['floor', 'tree', [1.74, 2.94, 1.76], 'Quiver tree, palm-like, 2.9 m'],
  boulder: ['floor', 'rock', [2.52, 1.9, 2.5], 'Rounded boulder, 2.5 m'],
  boulder_block: ['floor', 'rock', [2.41, 1.47, 3.07], 'Angular boulder, 3 m'],
  rock_mossy_a: ['floor', 'rock', [1.95, 1.31, 1.53], 'Mossy rock, 2 m'],
  rock_mossy_b: ['floor', 'rock', [1.58, 0.74, 1.44], 'Mossy slab, 1.6 m'],
  rock_mossy_c: ['floor', 'rock', [1.21, 0.53, 0.98], 'Mossy stone, 1.2 m'],
  roots: ['floor', 'plant', [1.45, 0.19, 2.28], 'Exposed roots on earth, 2.3 m'],
  rubble: ['floor', 'rock', [1.73, 0.69, 1.54], 'Heap of broken concrete with rebar, 1.6 m'],
  pier_section: ['floor', 'harbour', [2.51, 3.84, 3.39], 'Jetty section, 2.5 × 3.4 m; y = 0 is the walking surface'],
  pier_section_worn: ['floor', 'harbour', [2.46, 4.16, 3.16], 'Jetty section with missing planks'],
  pier_gantry: ['floor', 'harbour', [3.1, 7, 0.46], 'Tall end frame of a jetty; y = 0 is the walking surface'],
  buoy: ['floor', 'harbour', [1.07, 2.66, 0.95], 'Red lattice buoy; y = 0 is the waterline'],
  lifebuoy: ['wall', 'harbour', [0.78, 0.84, 0.16], 'Lifebuoy with rope'],
  rope_coil: ['floor', 'harbour', [0.6, 0.2, 0.57], 'Coil of mooring rope'],
  boat: ['floor', 'harbour', [1.46, 0.88, 4.08], 'Clinker rowing boat, 4 m; y = 0 is the waterline'],
  // </models>
} as const satisfies Record<string, Entry>;

/** Name of a scanned model, as listed in the catalogue. */
export type PropName = keyof typeof MODELS;

export interface PropModel {
  mount: Mount;
  category: string;
  size: readonly [number, number, number];
  description: string;
}

export const CATALOG = Object.fromEntries(
  Object.entries(MODELS).map(([name, [mount, category, size, description]]) => [name, { mount, category, size, description }]),
) as unknown as Readonly<Record<PropName, PropModel>>;

/** A scanned model placed in the world. */
export interface PropRef {
  name: PropName;
  x: number;
  y: number;
  z: number;
  /** Rotation as a quaternion. */
  q: readonly [number, number, number, number];
  scale: number;
  /** Stretch along the model's own y; 1 for all but pieces of a run. */
  stretch: number;
  /** sRGB hex multiplied into the paint; white leaves the scan as it is. */
  tint: number;
  /** 0..1 variation. */
  seed: number;
  /** 0 clean → 1 filthy. */
  wear: number;
  /** Light from bulbs, tubes and lit panels: 0 off, 1 as bright as a normal lamp. */
  glow: number;
  /** 1 follows the night and dies with the power, 0 always on, 2 flickers. */
  mode: 0 | 1 | 2;
  part: number;
}
