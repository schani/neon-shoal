import type { StyleBuilder } from '../context';
import { plain as canopy } from './plain';
import { foundry } from './foundry';
import { spire } from './spire';
import { stacks } from './stacks';
import { vapor } from './vapor';
import { yokocho } from './yokocho';

/** Indexed by StyleId. */
export const STYLE_BUILDERS: readonly StyleBuilder[] = [stacks, yokocho, spire, foundry, canopy, vapor];
