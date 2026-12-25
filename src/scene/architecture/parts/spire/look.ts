import { Mat, type MeshWriter } from '../../../../engine';
import type { Swatch } from '../../../../model';

export type Scheme = 'fins' | 'grid' | 'bands' | 'lattice';

const SCHEMES: readonly Scheme[] = ['fins', 'grid', 'bands', 'fins', 'lattice', 'bands', 'lattice', 'grid'];

/** Colours and facade logic of one corporation. Chosen by hue so joined rooms of a colour read as one tower. */
export interface Look {
  scheme: Scheme;
  glass: number;
  frame: number;
  /** Pale stone or enamel for plinths, soffits and decks. */
  stone: number;
  neon: number;
  neon2: number;
}

export function lookOf(hue: number, s: Swatch): Look {
  const pale = hue === 1 || hue === 7;
  return {
    scheme: SCHEMES[hue]!,
    glass: pale ? 0x3a4c5c : s.wall,
    frame: pale ? s.wall : s.trim,
    stone: pale ? 0xc4cacf : 0x8a929a,
    neon: s.neon,
    neon2: s.neon2,
  };
}

/** LED strip surface. Thin lines carry the hue, so glow stays below clipping. */
export const led = (w: MeshWriter, color: number, glow = 0.34): MeshWriter => w.surface(Mat.neon, color, { glow });
export const frame = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.metal, k.frame, { wear: 0.05 });
export const stone = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.panel, k.stone, { wear: 0.05 });
export const dark = (w: MeshWriter): MeshWriter => w.surface(Mat.darkMetal, 0x23282e, { wear: 0.1 });
