/** What a vehicle's triangles are made of. Shared by the shader and tools/assets/vehicles. */
export const Coat = {
  /** Body colour of the copy, and its second colour. */
  paint: 0,
  paint2: 1,
  /** Black plastic and rubber. */
  trim: 2,
  rubber: 3,
  /** Blackened, galvanised and polished steel. */
  iron: 4,
  steel: 5,
  chrome: 6,
  /** Drawn with the transparent things. */
  glass: 7,
  /** Lamps: white ahead, red behind, amber, the copy's own glow. */
  head: 8,
  tail: 9,
  amber: 10,
  glow: 11,
  /** Lit pictures from the sign atlas. */
  sign: 12,
  cloth: 13,
  dash: 14,
  void: 15,
  wood: 16,
  canvas: 17,
  /** Ship's paint over steel, fouled at the waterline. */
  hull: 18,
  rust: 19,
  plate: 20,
  /** Shipping containers, painted by `tone`. */
  container: 21,
  decal: 22,
  skin: 23,
  /** Blinking: a slow beacon, police red and blue. */
  beacon: 24,
  strobe: 25,
  /** Cabin ceiling light. */
  cabin: 26,
  envelope: 27,
  rope: 28,
  /** Wheels and rotors, which may turn. */
  spin: 29,
  cream: 30,
  /** The airship's programme. */
  screen: 31,
} as const;
export type CoatName = keyof typeof Coat;
