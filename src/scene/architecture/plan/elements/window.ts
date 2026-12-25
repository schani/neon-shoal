import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { mixColor } from '../../parts/common/colors';
import { eyebrow, glazing, sill } from '../../parts/common/openings';
import type { WallCtx } from '../../context';
import type { Opening, Rect } from '../rules';

export interface Skin {
  mat: MatId;
  color: number;
  wear: number;
}
export const FRAMES = [0x7d827f, 0x4a3d31, 0x3f5a4c, 0x99948a, 0x5b6468, 0x2d2f30, 0x6f665a] as const;

export interface WindowLook {
  /** Paint on the frame as the building came. */
  frame: number;
  /** Width of the frame, metres. */
  bar?: number;
  /** Panes across and down; the glass has bars of its own where these are left out. */
  cols?: number;
  rows?: number;
  /** Projecting sill and slab over the head, in this colour. */
  sill?: number;
  hood?: number;
  hoodReach?: number;
  mat?: MatId;
  /** Metres from the front of the wall to the glass, if not the whole reveal. */
  deep?: number;
  /** Bigger panes for French windows and doors. */
  panel?: Skin;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
/** Raised a little, so that more than half of the homes are dark. */
const waking = (r: number): number => r * r * 0.25 + r * 0.75;

/** What the lamp behind an opening does. */
export const litness = (o: Opening): number => (o.tenant.kind === 'gone' ? 0.02 + 0.1 * o.r(30) : waking(Math.max(0, Math.min(1, o.tenant.lit * 0.75 + o.r(30) * 0.25))));

/** Frame as this tenant has it: a third of them were replaced, in whatever was sold that year. */
export const frameOf = (o: Opening, usual: number): number => {
  const own = o.tenant.r(20) < 0.36 ? pick(FRAMES, o.tenant.taste) : usual;
  return mixColor(own, o.r(31) < 0.5 ? 0x2c2a26 : 0xb0aa9a, 0.18 * o.r(32));
};

/** Glass, frame, sill and head of an opening. */
export function window(w: MeshWriter, c: WallCtx, o: Opening, look: WindowLook): void {
  const back = o.z - (look.deep ?? o.reveal) + 0.03;
  const frame = frameOf(o, look.frame);
  const seed = litness(o);
  const wear = 0.35 + 0.6 * o.tenant.neglect;
  const mat = look.mat ?? (o.use === 'bath' || o.r(33) < 0.05 ? Mat.glassFrosted : Mat.window);
  let hole: Rect = o;
  if (look.panel) {
    // Solid lower panel, a little different each time.
    const y = Math.min(o.y0 + 0.35 + 0.5 * o.r(34), o.y1 - 0.8);
    if (y > o.y0 + 0.1) {
      w.stream('core').surface(look.panel.mat, look.panel.color, { wear }).rect(o.x0, o.y0, o.x1, y, back + 0.01);
      hole = { x0: o.x0, x1: o.x1, y0: y, y1: o.y1 };
    }
  }
  glazing(w, hole, back, { frame, seed, wear, mat });
  if (seed > 0.8 && c.level < 8) w.emit((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, o.z + 0.5, 0xffb070, 0.8);
  if (c.level < 7) bars(w, hole, back, frame, look, o);
  if (look.sill !== undefined && !o.on.d && o.y0 > 0.3) sill(w, o, o.z, look.sill, o.r(35));
  if (look.hood !== undefined && !o.on.u) eyebrow(w, o.x0 - 0.12 - 0.1 * o.r(36), o.x1 + 0.12 + 0.1 * o.r(37), o.y1 + 0.1, look.hoodReach ?? 0.28, look.hood, o.z);
}

/** The frame itself, standing in front of the glass. */
function bars(w: MeshWriter, h: Rect, z: number, color: number, look: WindowLook, o: Opening): void {
  const b = look.bar ?? 0.045;
  const f = z + 0.035;
  w.stream('detail').surface(Mat.metal, color, { wear: 0.4 + 0.5 * o.tenant.neglect });
  if (!o.on.l) w.box(h.x0, h.y0, z, h.x0 + b, h.y1, f, 'kltb');
  if (!o.on.r) w.box(h.x1 - b, h.y0, z, h.x1, h.y1, f, 'krtb');
  w.box(h.x0, h.y0, z, h.x1, h.y0 + b, f, 'klrb').box(h.x0, h.y1 - b, z, h.x1, h.y1, f, 'klrt');
  for (let i = 1; i < (look.cols ?? 1); i++) {
    const x = h.x0 + ((h.x1 - h.x0) * i) / look.cols!;
    w.box(x - b / 2, h.y0 + b, z, x + b / 2, h.y1 - b, f, 'ktb');
  }
  for (let i = 1; i < (look.rows ?? 1); i++) {
    const y = h.y0 + ((h.y1 - h.y0) * i) / look.rows!;
    w.box(h.x0 + b, y - b / 2, z, h.x1 - b, y + b / 2, f, 'klr');
  }
}

/** Opening closed for good or for now: brick, board, sheet or render, never quite flush. */
export function closed(w: MeshWriter, o: Opening, skin: Skin, deep = 0.02 + 0.07 * o.r(38)): void {
  w.stream('core').surface(skin.mat, skin.color, { wear: Math.min(1, skin.wear + 0.2 * o.r(39)) }).rect(o.x0, o.y0, o.x1, o.y1, o.z - deep);
}
