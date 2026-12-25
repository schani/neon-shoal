import type { MeshWriter } from '../../../../engine';
import type { Piece } from '../common/variety';
import { addition, runs } from './additions';
import { base } from './base';
import { bands, blank, crate, fins, terrace } from './concrete';
import { cap, closed, cradle, crown } from './crown';
import type { Scheme } from './design';
import { film, showing } from './film';
import { core, plant, sky } from './floors';
import { plane } from './look';
import { sweep } from './outline';
import { type Bay, type Family, type Front, lintels } from './shaft';
import { brace, capsule, glass } from './steel';

const FAMILIES: Record<Scheme, Family> = { glass, crate, fins, brace, blank, terrace, capsule, bands };

/** The make of this storey of this wall, unless there is no room for it. */
function make(f: Front): Family {
  const { zone } = f.t;
  if (zone === 'pavilion' || zone === 'lobby' || zone === 'gallery') return base;
  if (showing(f)) return film;
  if (f.core) return core;
  if (zone === 'plant') return plant;
  if (zone === 'sky' || zone === 'loft') return sky;
  if (zone === 'crown' && closed(f)) return crown;
  return FAMILIES[f.d.scheme];
}

/** All that will be built: openings, and what was added over them. */
export interface Elevation {
  family: Family;
  bays: readonly Bay[];
  added: readonly Piece[];
}

export function elevation(f: Front): Elevation {
  let family = make(f);
  let bays = family.plan(f);
  if (!bays.length) bays = (family = blank).plan(f);
  return { family, bays, added: family.face === undefined ? [] : runs(f) };
}

export function storey(w: MeshWriter, f: Front): void {
  const { family, bays, added } = elevation(f);
  const { zone, above } = f.t;
  family.draw(w, f, bays);
  if (!f.down && family.deep) sweep(plane(w, f.k), f.p, [[0.006, 0], [0.006, -family.deep]]);
  if (zone === 'shaft' && family !== core && family !== film) lintels(w, f);
  for (const o of added) addition(w, f, o, family.face!);
  if (zone === 'crown' || (zone === 'pavilion' && above === 0 && !f.c.town.has(f.c.cell, f.c.level + 1))) cap(w, f);
  cradle(w, f);
}
