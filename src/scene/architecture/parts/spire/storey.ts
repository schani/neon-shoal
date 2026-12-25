import type { MeshWriter } from '../../../../engine';
import { addition, additionAt } from './additions';
import { bandWall, blankWall, crateWall, finWall, terraceWall } from './concrete';
import type { Scheme } from './design';
import { fills } from './fills';
import { stairCore } from './floors';
import { type Front, lintels, modules } from './shaft';
import { braceWall, capsuleWall, glassWall } from './steel';

/** Each family's ordinary floor, and how far its front stands out: later additions are fixed there. */
const WALLS: Record<Scheme, readonly [draw: (w: MeshWriter, f: Front) => void, face: number]> = {
  glass: [glassWall, 0.1],
  crate: [crateWall, 0.29],
  fins: [finWall, 0.36],
  brace: [braceWall, 0.33],
  blank: [blankWall, 0.01],
  terrace: [terraceWall, 0.04],
  capsule: [capsuleWall, 0],
  bands: [bandWall, 0.3],
};

export function shaft(w: MeshWriter, f: Front): void {
  const [draw, face] = WALLS[f.d.scheme];
  if (f.core) stairCore(w, f);
  else {
    draw(w, f);
    if (f.t.zone === 'shaft') lintels(w, f);
    if (f.d.scheme !== 'terrace') addition(w, f, face);
  }
}

/** What a passer-by would note down about this storey: zone, rhythm, what fills the openings, what was added. */
export function signature(f: Front): string {
  const { t, d, s, c, core } = f;
  if (core) return `core ${t.zone} ${c.level % 2}`;
  const n = modules(0, f.p.w, 1.5 * d.bay);
  return [d.scheme, t.zone, s.rhythm, s.at === 0 ? 'foot' : s.at === s.of - 1 ? 'head' : '', c.level % 2, fills(f, n).join('.'), additionAt(c, t, d)].join(' ');
}
