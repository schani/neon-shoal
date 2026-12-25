/** Measured by tools/assets/surfaces/build.py from the scans in sets.py. Do not edit. */
export interface SurfaceSet {
  /** 2K, otherwise 1K. */
  hi: boolean;
  /** Metres one tile covers. */
  size: readonly [number, number];
  /** Cells per tile that a shifted copy keeps to: 0 locks the axis, −1 leaves it free. */
  grid: readonly [number, number];
  /** Depth of the height map, metres. */
  relief: number;
  /** The third mask channel marks paint; otherwise it marks bare metal. */
  painted: boolean;
  metal: boolean;
  /** Typical linear colour outside the paint. */
  mean: readonly [number, number, number];
  rough: number;
  /** Slope variance of the whole tile, and the mip level at which half of it is averaged away. */
  spread: number;
  blend: number;
}

export const SURFACE_SETS = {
  concrete: { hi: true, size: [2.2, 2.2], grid: [-1, -1], relief: 0.004, painted: false, metal: false, mean: [0.2433, 0.2281, 0.2014], rough: 0.773, spread: 0.0057, blend: 2 },
  castConcrete: { hi: true, size: [2.7, 2.7], grid: [2, 2], relief: 0.006, painted: false, metal: false, mean: [0.2502, 0.2388, 0.2228], rough: 0.736, spread: 0.0029, blend: 2 },
  stainedConcrete: { hi: true, size: [2, 2], grid: [-1, -1], relief: 0.006, painted: false, metal: false, mean: [0.165, 0.1431, 0.1224], rough: 0.77, spread: 0.0905, blend: 2 },
  mossConcrete: { hi: true, size: [1.8, 1.8], grid: [-1, -1], relief: 0.008, painted: false, metal: false, mean: [0.2511, 0.2322, 0.2003], rough: 0.853, spread: 0.0162, blend: 2 },
  plaster: { hi: true, size: [2, 2], grid: [-1, -1], relief: 0.003, painted: true, metal: false, mean: [0.5, 0.5, 0.5], rough: 0.878, spread: 0.006, blend: 2 },
  brick: { hi: true, size: [1, 1], grid: [5, 7], relief: 0.02, painted: false, metal: false, mean: [0.1451, 0.0798, 0.0636], rough: 0.531, spread: 0.1108, blend: 3 },
  asphalt: { hi: true, size: [2, 2], grid: [-1, -1], relief: 0.006, painted: false, metal: false, mean: [0.0417, 0.0409, 0.0408], rough: 0.831, spread: 0.0404, blend: 2 },
  crackedAsphalt: { hi: true, size: [2.2, 2.2], grid: [-1, -1], relief: 0.01, painted: false, metal: false, mean: [0.0512, 0.0447, 0.0411], rough: 0.925, spread: 0.0317, blend: 2 },
  paving: { hi: true, size: [1.8, 1.8], grid: [2, 3], relief: 0.012, painted: false, metal: false, mean: [0.1388, 0.1306, 0.1205], rough: 0.938, spread: 0.0419, blend: 3 },
  stonePaving: { hi: true, size: [3, 3], grid: [1, 1], relief: 0.02, painted: false, metal: false, mean: [0.2318, 0.2164, 0.1849], rough: 0.814, spread: 0.0292, blend: 2 },
  cobble: { hi: true, size: [2, 2], grid: [-1, -1], relief: 0.035, painted: false, metal: false, mean: [0.2152, 0.2046, 0.1825], rough: 0.577, spread: 0.3793, blend: 3 },
  planks: { hi: true, size: [2, 2], grid: [9, -1], relief: 0.01, painted: false, metal: false, mean: [0.0745, 0.0577, 0.0493], rough: 0.735, spread: 0.1702, blend: 3 },
  timberWall: { hi: true, size: [1.8, 1.8], grid: [4, 11], relief: 0.03, painted: false, metal: false, mean: [0.0075, 0.0075, 0.008], rough: 0.925, spread: 0.0953, blend: 2 },
  wood: { hi: true, size: [1.8, 1.8], grid: [-1, 13], relief: 0.008, painted: false, metal: false, mean: [0.105, 0.0738, 0.0532], rough: 0.653, spread: 0.0803, blend: 3 },
  corrugated: { hi: true, size: [4.6, 3.2], grid: [61, -1], relief: 0.018, painted: true, metal: false, mean: [0.4999, 0.4999, 0.4999], rough: 0.756, spread: 0.3529, blend: 4 },
  rustCorrugated: { hi: true, size: [4.6, 3.2], grid: [61, -1], relief: 0.018, painted: false, metal: false, mean: [0.0721, 0.0213, 0.0148], rough: 0.935, spread: 0.326, blend: 4 },
  chippedPaint: { hi: true, size: [2, 2], grid: [-1, -1], relief: 0.002, painted: true, metal: false, mean: [0.0606, 0.0209, 0.0087], rough: 0.703, spread: 0.0283, blend: 2 },
  metal: { hi: true, size: [2.5, 2.5], grid: [-1, -1], relief: 0.002, painted: true, metal: false, mean: [0.4999, 0.4999, 0.4999], rough: 0.284, spread: 0.0011, blend: 4 },
  peelingPlaster: { hi: false, size: [1.5, 1.5], grid: [-1, -1], relief: 0.006, painted: true, metal: false, mean: [0.2189, 0.2005, 0.1545], rough: 0.522, spread: 0.037, blend: 3 },
  stucco: { hi: false, size: [1.8, 1.8], grid: [-1, -1], relief: 0.006, painted: false, metal: false, mean: [0.4298, 0.4284, 0.4128], rough: 0.889, spread: 0.1029, blend: 2 },
  paintedBrick: { hi: false, size: [1.8, 1.8], grid: [7, 11], relief: 0.02, painted: true, metal: false, mean: [0.0323, 0.0342, 0.0257], rough: 0.935, spread: 0.1895, blend: 3 },
  mosaic: { hi: false, size: [2, 2], grid: [20, 20], relief: 0.004, painted: false, metal: false, mean: [0.2411, 0.2054, 0.1691], rough: 0.575, spread: 0.0245, blend: 2 },
  whiteTile: { hi: false, size: [1.3, 1.3], grid: [33, 10], relief: 0.004, painted: false, metal: false, mean: [0.6678, 0.6518, 0.6025], rough: 0.244, spread: 0.0224, blend: 2 },
  grimyTile: { hi: false, size: [1.8, 1.8], grid: [12, 12], relief: 0.006, painted: false, metal: false, mean: [0.5584, 0.5953, 0.5843], rough: 0.349, spread: 0.0238, blend: 2 },
  boxProfile: { hi: false, size: [2, 2], grid: [10, -1], relief: 0.035, painted: true, metal: false, mean: [0.5, 0.5, 0.5], rough: 0.448, spread: 0.3367, blend: 5 },
  container: { hi: false, size: [2.2, 2.2], grid: [8, -1], relief: 0.045, painted: true, metal: false, mean: [0.4905, 0.4904, 0.4904], rough: 0.824, spread: 0.0977, blend: 7 },
  shutter: { hi: false, size: [2, 2], grid: [-1, 31], relief: 0.014, painted: true, metal: false, mean: [0.4998, 0.4998, 0.4998], rough: 0.634, spread: 0.1969, blend: 3 },
  rust: { hi: false, size: [2.2, 2.2], grid: [-1, -1], relief: 0.002, painted: false, metal: false, mean: [0.0806, 0.0362, 0.0214], rough: 0.779, spread: 0.0051, blend: 1 },
  darkMetal: { hi: false, size: [1.5, 1.5], grid: [-1, -1], relief: 0.002, painted: false, metal: true, mean: [0.0672, 0.0731, 0.0786], rough: 0.53, spread: 0.0015, blend: 1 },
  galvanised: { hi: false, size: [1, 1], grid: [-1, -1], relief: 0.001, painted: false, metal: true, mean: [0.3467, 0.3622, 0.3634], rough: 0.514, spread: 0.0024, blend: 1 },
  steel: { hi: false, size: [0.8, 0.8], grid: [-1, -1], relief: 0.0005, painted: false, metal: true, mean: [0.4599, 0.4809, 0.5024], rough: 0.47, spread: 0.0013, blend: 1 },
  diamondPlate: { hi: false, size: [1, 1], grid: [-1, -1], relief: 0.004, painted: false, metal: true, mean: [0.289, 0.2907, 0.3061], rough: 0.469, spread: 0.0696, blend: 3 },
  grate: { hi: false, size: [0.8, 0.8], grid: [16, 16], relief: 0.03, painted: false, metal: true, mean: [0.0482, 0.0467, 0.0467], rough: 0.376, spread: 0.1635, blend: 2 },
  timber: { hi: false, size: [1.2, 0.6], grid: [-1, -1], relief: 0.006, painted: false, metal: false, mean: [0.1429, 0.1235, 0.1022], rough: 0.512, spread: 0.037, blend: 3 },
  paintedWood: { hi: false, size: [1.5, 1.5], grid: [1, -1], relief: 0.008, painted: true, metal: false, mean: [0.0038, 0.0057, 0.0042], rough: 0.52, spread: 0.0255, blend: 3 },
  plywood: { hi: false, size: [1, 0.7], grid: [-1, -1], relief: 0.001, painted: false, metal: false, mean: [0.2001, 0.126, 0.0705], rough: 0.75, spread: 0.0032, blend: 1 },
  roofTile: { hi: false, size: [3, 3], grid: [16, 10], relief: 0.05, painted: false, metal: false, mean: [0.1103, 0.1087, 0.1066], rough: 0.52, spread: 0.2331, blend: 5 },
  clayTile: { hi: false, size: [2, 2], grid: [17, 11], relief: 0.05, painted: false, metal: false, mean: [0.2494, 0.1684, 0.0822], rough: 0.8, spread: 0.3006, blend: 5 },
  bitumen: { hi: false, size: [2.1, 2.1], grid: [-1, -1], relief: 0.004, painted: false, metal: false, mean: [0.0647, 0.0645, 0.0608], rough: 0.864, spread: 0.0054, blend: 2 },
  terrazzo: { hi: false, size: [0.9, 0.9], grid: [-1, -1], relief: 0.0003, painted: false, metal: false, mean: [0.7014, 0.6667, 0.6314], rough: 0.25, spread: 0.0035, blend: 1 },
  polishedStone: { hi: false, size: [2.3, 2.3], grid: [5, 5], relief: 0.002, painted: false, metal: false, mean: [0.042, 0.0419, 0.0428], rough: 0.545, spread: 0.0036, blend: 2 },
  marble: { hi: false, size: [1.6, 1.6], grid: [-1, -1], relief: 0.0003, painted: false, metal: false, mean: [0.4486, 0.4517, 0.4837], rough: 0.066, spread: 0, blend: 1 },
  moss: { hi: false, size: [0.5, 0.5], grid: [-1, -1], relief: 0.02, painted: false, metal: false, mean: [0.124, 0.1241, 0.0576], rough: 0.516, spread: 0.3119, blend: 2 },
  soil: { hi: false, size: [1.3, 1.3], grid: [-1, -1], relief: 0.03, painted: false, metal: false, mean: [0.0724, 0.0563, 0.0365], rough: 0.952, spread: 0.2875, blend: 2 },
  gravel: { hi: false, size: [2, 2], grid: [-1, -1], relief: 0.02, painted: false, metal: false, mean: [0.073, 0.0726, 0.0707], rough: 0.782, spread: 0.6046, blend: 2 },
  rock: { hi: false, size: [2.4, 2.4], grid: [-1, -1], relief: 0.08, painted: false, metal: false, mean: [0.0132, 0.0112, 0.0103], rough: 0.799, spread: 0.187, blend: 4 },
  bark: { hi: false, size: [1, 1], grid: [-1, -1], relief: 0.03, painted: false, metal: false, mean: [0.1189, 0.0948, 0.0472], rough: 0.904, spread: 0.3321, blend: 3 },
  fabric: { hi: false, size: [0.5, 0.5], grid: [-1, -1], relief: 0.001, painted: false, metal: false, mean: [0.491, 0.491, 0.491], rough: 0.829, spread: 0.2073, blend: 2 },
  tarp: { hi: false, size: [1.6, 1.6], grid: [-1, -1], relief: 0.004, painted: false, metal: false, mean: [0.4621, 0.4735, 0.4851], rough: 0.852, spread: 0.0014, blend: 2 },
  plastic: { hi: false, size: [1, 1], grid: [-1, -1], relief: 0.0005, painted: false, metal: false, mean: [0.1878, 0.1878, 0.1878], rough: 0.428, spread: 0.0166, blend: 1 },
  leather: { hi: false, size: [0.5, 0.5], grid: [-1, -1], relief: 0.001, painted: false, metal: false, mean: [0.0143, 0.0143, 0.0143], rough: 0.451, spread: 0.0089, blend: 1 },
  concreteFloor: { hi: false, size: [2.5, 2.5], grid: [-1, -1], relief: 0.004, painted: false, metal: false, mean: [0.1373, 0.1277, 0.114], rough: 0.786, spread: 0.0095, blend: 2 },
  ceiling: { hi: false, size: [3.6, 3.6], grid: [6, 6], relief: 0.006, painted: false, metal: false, mean: [0.7373, 0.7373, 0.7373], rough: 0.692, spread: 0.0131, blend: 1 },
} as const satisfies Record<string, SurfaceSet>;
export type SurfaceSetName = keyof typeof SURFACE_SETS;
