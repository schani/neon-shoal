import { createGrid, Town } from '../../model';
import type { Commission } from './architecture';
import { drafts } from './drafts';

/** Milliseconds from one delivery to the next. */
const EVERY = 60;

const town = new Town(createGrid());

onmessage = ({ data }: MessageEvent<Commission>) => {
  for (const { part, buffer } of drafts(town, data, EVERY)) (postMessage as (m: unknown, t: Transferable[]) => void)(part, [buffer]);
};
