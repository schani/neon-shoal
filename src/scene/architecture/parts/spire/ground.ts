import { Mat, type MeshWriter } from '../../../../engine';
import type { DeckCtx, QuayCtx } from '../../context';
import { standardDeck, standardQuay } from '../common';
import { COOL } from './look';

/** Stone plaza. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  standardDeck(w, c, { ground: Mat.stonePaving, color: 0x63676a, kerb: 0x7c8082, light: COOL, lamp: COOL, railing: 0x4a4f53 });
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { wall: 0x5a5f62, coping: 0x7c8082, light: COOL });
}
