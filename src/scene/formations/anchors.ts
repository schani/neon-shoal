/**
 * Places a formation offers to people and vehicles.
 * pad: landing pad centre. stand: room for a parked car, nose along yaw. berth: water beside a pier, boat parallel to yaw. seat: bench, stool or bath, facing yaw.
 * stall: vendor behind a stall, facing customers. counter: cook behind a bar. browse: customer standing at a stall.
 * angler: fisher at the end of a pier, facing the water. pool: open water with koi. stage: open lawn to linger on.
 */
export type AnchorKind = 'pad' | 'stand' | 'berth' | 'seat' | 'stall' | 'counter' | 'browse' | 'angler' | 'pool' | 'stage';

export interface Anchor {
  kind: AnchorKind;
  /** Stable while the formation stands. */
  id: string;
  /** Feet, keel or seat surface, in world metres. */
  x: number;
  y: number;
  z: number;
  /** Facing direction is (-sin yaw, 0, -cos yaw), as for the walk camera. */
  yaw: number;
  /** Free space around it in metres. */
  radius: number;
}
