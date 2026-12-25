import type { PropName } from './catalog';

interface Kit {
  straight: PropName;
  /** Length of the straight piece. */
  length: number;
  elbow?: PropName;
  /** From the corner of the path back to the elbow's entry, and on to its exit. */
  reach: readonly [number, number];
}

/** Kits for MeshWriter.run(): straight pieces repeated and stretched to fit, an elbow at every corner. */
export const KITS = {
  pipe: { straight: 'pipe_straight', length: 2, elbow: 'pipe_elbow', reach: [0.2, 0.2] },
  pipe_thin: { straight: 'pipe_thin_straight', length: 2, elbow: 'pipe_thin_elbow', reach: [0.1, 0.1] },
  pipe_pvc: { straight: 'pipe_pvc_straight', length: 2, elbow: 'pipe_pvc_elbow', reach: [0.2, 0.2] },
  pipe_flange: { straight: 'pipe_flange_straight', length: 1.95, elbow: 'pipe_flange_elbow', reach: [0.341, 0.321] },
  duct_round: { straight: 'duct_round_straight', length: 1.42, elbow: 'duct_round_elbow', reach: [0.237, 0.237] },
  duct_rect: { straight: 'duct_rect_straight', length: 1.8, elbow: 'duct_rect_elbow', reach: [0.5, 0.5] },
  conduit: { straight: 'conduit_straight', length: 0.61, elbow: 'conduit_elbow', reach: [0.207, 0.2] },
  downpipe: { straight: 'downpipe', length: 1, reach: [0, 0] },
  gutter: { straight: 'gutter', length: 1.51, reach: [0, 0] },
} as const satisfies Record<string, Kit>;

export type RunKit = keyof typeof KITS;
export const kit = (k: RunKit): Kit => KITS[k];
