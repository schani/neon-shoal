import type { MeshWriter } from '../../../../engine';
import type { DeckCtx, WallCtx } from '../../context';
import { streetDeck, standardQuay } from '../common';

/** Dark stone and clean asphalt. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  streetDeck(w, c);
}

export function quay(w: MeshWriter, c: WallCtx): void {
  standardQuay(w, c, { builds: ['granite', 'cast'], wall: 0x6a6c6d, coping: 0x7c8082 });
}
