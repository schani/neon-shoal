"""The scanned surfaces of the city: which scan stands behind which texture layer, and how it is prepared.

Keys of a set:
  src      Poly Haven id, or an ambientCG id (starts with a capital)
  m        metres one tile covers (u, v), after turning
  hi       2K instead of 1K
  turn     quarter turns counter-clockwise, so that ribs and boards run the way Mat documents
  paint    how to tell paint from what lies under it, see `paint_mask`; paint is stored grey and takes the tint
  metal    'map' to keep the scan's metalness
  neutral  0..1, pull the colour cast of the scan towards grey
  flatten  0..1, take out light and dark patches that would give the repeat away
  calm     0..1, the same for patches of roughness
  patch    how wide such patches are, as a share of the tile; 0.11
  gain     multiplies the colour
  grid     cells per tile (u, v) that a shifted copy must respect; −1 or omitted where any offset will do
  relief   depth of the height map in metres
  ao       'height' to work occlusion out from the height map where the scan's own is wrong
"""

SETS = {
    # Close to the camera: 2K.
    'concrete': dict(src='concrete_wall_007', m=(2.2, 2.2), hi=1, neutral=0.6, flatten=0.4, relief=0.004),
    'castConcrete': dict(src='concrete_wall_008', m=(2.7, 2.7), hi=1, neutral=0.75, flatten=0.4, relief=0.006, grid=(2, 2)),
    'stainedConcrete': dict(src='concrete_wall_006', m=(2.0, 2.0), hi=1, neutral=0.45, flatten=0.35, gain=1.7, relief=0.006),
    'mossConcrete': dict(src='worn_mossy_plasterwall', m=(1.8, 1.8), hi=1, flatten=0.5, neutral=0.2, relief=0.008),
    'plaster': dict(src='blue_plaster_weathered', m=(2.0, 2.0), hi=1, paint=dict(hue=(0.33, 0.55, 0.55), soft=0.5), flatten=0.6, relief=0.003),
    'brick': dict(src='red_brick_03', m=(1.0, 1.0), hi=1, flatten=0.5, relief=0.02, grid=(5, 7)),
    'asphalt': dict(src='asphalt_pit_lane', m=(2.0, 2.0), hi=1, neutral=0.8, flatten=0.7, relief=0.006),
    'crackedAsphalt': dict(src='road_damaged_clean', m=(2.2, 2.2), hi=1, neutral=0.8, flatten=0.6, relief=0.01),
    'paving': dict(src='concrete_tiles_02', m=(1.8, 1.8), hi=1, neutral=0.4, flatten=0.5, relief=0.012, grid=(2, 3)),
    'stonePaving': dict(src='large_grey_tiles', m=(3.0, 3.0), hi=1, neutral=0.2, flatten=0.4, relief=0.02, grid=(1, 1)),
    'cobble': dict(src='cobblestone_floor_08', m=(2.0, 2.0), hi=1, neutral=0.3, flatten=0.5, gain=0.7, relief=0.035),
    'planks': dict(src='weathered_planks', m=(2.0, 2.0), hi=1, neutral=0.3, flatten=0.4, relief=0.01, grid=(9, -1)),
    'timberWall': dict(src='japanese_wooden_wall', m=(1.8, 1.8), hi=1, flatten=0.3, relief=0.03, grid=(4, 11)),
    'wood': dict(src='weathered_brown_planks', m=(1.8, 1.8), hi=1, neutral=0.35, flatten=0.5, relief=0.008, grid=(-1, 13)),
    'corrugated': dict(src='corrugated_iron_03', m=(4.6, 3.2), hi=1, paint=dict(ref='mode', soft=0.16), flatten=0.6, relief=0.018, grid=(61, -1)),
    'rustCorrugated': dict(src='rusty_corrugated_iron', m=(4.6, 3.2), hi=1, neutral=0.25, flatten=0.5, relief=0.018, grid=(61, -1)),
    'chippedPaint': dict(src='rusty_metal_04', m=(2.0, 2.0), hi=1, paint=dict(light=(0.29, 0.4)), flatten=0.4, relief=0.002),
    'metal': dict(src='blue_metal_plate', m=(2.5, 2.5), hi=1, paint=dict(ref='mode', soft=0.2), flatten=1, calm=1, patch=0.02, relief=0.002, grid=(0, -1)),
    # The rest: 1K.
    'peelingPlaster': dict(src='white_rough_plaster', m=(1.5, 1.5), paint=dict(light=(0.58, 0.7)), flatten=0.4, relief=0.006, ao='height'),
    'stucco': dict(src='white_stucco_02', m=(1.8, 1.8), flatten=0.6, relief=0.006),
    'paintedBrick': dict(src='painted_brick', m=(1.8, 1.8), paint=dict(ref='mode', soft=0.3), flatten=0.5, relief=0.02, grid=(7, 11)),
    'mosaic': dict(src='rounded_square_tiled_wall', m=(2.0, 2.0), neutral=0.5, flatten=0.5, relief=0.004, grid=(20, 20)),
    'whiteTile': dict(src='long_white_tiles', m=(1.3, 1.3), neutral=0.3, flatten=0.4, relief=0.004, grid=(33, 10)),
    'grimyTile': dict(src='Tiles133C', m=(1.8, 1.8), neutral=0.2, relief=0.006, grid=(12, 12)),
    'boxProfile': dict(src='box_profile_metal_sheet', m=(2.0, 2.0), paint=dict(ref='mode', soft=0.25), flatten=0.5, relief=0.035, grid=(10, -1)),
    'container': dict(src='rusty_painted_metal', m=(2.2, 2.2), paint=dict(ref='mode', soft=0.22), flatten=0.5, relief=0.045, grid=(8, -1)),
    'shutter': dict(src='painted_metal_shutter', m=(2.0, 2.0), paint=dict(ref='mode', soft=0.25), flatten=0.6, relief=0.014, grid=(-1, 31)),
    'rust': dict(src='rust_coarse_01', m=(2.2, 2.2), neutral=0.3, flatten=0.6, gain=0.8, relief=0.002),
    'darkMetal': dict(src='Metal021', m=(1.5, 1.5), neutral=0.5, metal='map', gain=0.6, flatten=0.3, relief=0.002),
    'galvanised': dict(src='Metal037', m=(1.0, 1.0), metal='map', gain=2.2, neutral=0.3, relief=0.001),
    'steel': dict(src='Metal009', m=(0.8, 0.8), metal='map', gain=1.6, relief=0.0005),
    'diamondPlate': dict(src='DiamondPlate008C', m=(1.0, 1.0), metal='map', gain=1.9, neutral=0.5, relief=0.004),
    'grate': dict(src='MetalWalkway001', m=(0.8, 0.8), metal='map', relief=0.03, grid=(16, 16)),
    'timber': dict(src='rough_wood', m=(1.2, 0.6), turn=1, flatten=0.5, neutral=0.2, relief=0.006),
    'paintedWood': dict(src='green_rough_planks', m=(1.5, 1.5), turn=1, paint=dict(ref='mode', soft=0.22), flatten=0.4, relief=0.008, grid=(1, -1)),
    'plywood': dict(src='plywood', m=(1.0, 0.7), neutral=0.2, flatten=0.4, relief=0.001),
    'roofTile': dict(src='grey_roof_tiles', m=(3.0, 3.0), neutral=0.8, flatten=0.3, relief=0.05, grid=(16, 10)),
    'clayTile': dict(src='roof_3', m=(2.0, 2.0), neutral=0.2, flatten=0.3, gain=0.8, relief=0.05, grid=(17, 11)),
    'bitumen': dict(src='gravel_concrete_03', m=(2.1, 2.1), neutral=0.6, flatten=0.3, gain=0.6, relief=0.004),
    'terrazzo': dict(src='Terrazzo005', m=(0.9, 0.9), neutral=0.2, relief=0.0003),
    'polishedStone': dict(src='granite_tile', m=(2.3, 2.3), neutral=0.3, flatten=0.4, gain=0.55, relief=0.002, grid=(5, 5)),
    'marble': dict(src='Marble012', m=(1.6, 1.6), neutral=0.4, relief=0.0003),
    'moss': dict(src='Moss001', m=(0.5, 0.5), flatten=0.4, gain=0.6, relief=0.02),
    'soil': dict(src='brown_mud_02', m=(1.3, 1.3), flatten=0.4, relief=0.03),
    'gravel': dict(src='gravel_stones', m=(2.0, 2.0), flatten=0.4, relief=0.02),
    'rock': dict(src='dark_rock', m=(2.4, 2.4), neutral=0.4, flatten=0.4, relief=0.08),
    'bark': dict(src='bark_brown_02', m=(1.0, 1.0), flatten=0.4, relief=0.03),
    'fabric': dict(src='Fabric036', m=(0.5, 0.5), relief=0.001),
    'tarp': dict(src='Fabric082A', m=(1.6, 1.6), relief=0.004),
    'plastic': dict(src='Plastic018B', m=(1.0, 1.0), neutral=0.5, relief=0.0005),
    'leather': dict(src='Leather027', m=(0.5, 0.5), gain=3, relief=0.001),
    'concreteFloor': dict(src='brushed_concrete', m=(2.5, 2.5), neutral=0.5, flatten=0.5, relief=0.004),
    'ceiling': dict(src='OfficeCeiling001', m=(3.6, 3.6), gain=0.8, relief=0.006, grid=(6, 6)),
}
