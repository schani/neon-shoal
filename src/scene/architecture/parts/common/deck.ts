import { Mat, type MatId, type MeshWriter, signSlot } from '../../../../engine';
import { DECK_Y, hash } from '../../../../model';
import type { DeckCtx } from '../../context';
import { mixColor } from './colors';
import { barrel, bench, bollard, crateStack, lifebuoy, parasolTable, planter, streetLamp, tarpPile } from './street';
import { railing } from './facade';
import { centreFrame, edgeIn, insetBy, pushed } from './frames';

export interface DeckLook {
  /** Pavement along buildings and the sea. */
  ground: MatId;
  color: number;
  /** Carriageway in the middle, continuous across joined decks. */
  street: MatId;
  streetColor: number;
  kerb: number;
  /** Kerb light and lamp colour. */
  light: number;
  lamp: number;
  railing: number;
  leaf?: number;
  /** Replaces the street lamp. Drawn at the frame's origin with z towards the middle of the deck. */
  lampPost?: (w: MeshWriter, c: DeckCtx) => void;
}

const DEFAULTS: DeckLook = { ground: Mat.paving, color: 0x7a8084, street: Mat.asphalt, streetColor: 0x4a5056, kerb: 0x868c8e, light: 0x7fe8ff, lamp: 0xffc88a, railing: 0x4a5258 };

/**
 * Street platform: paving, kerbs with light strips on the sea side, drains along buildings, railings, lamps, manholes.
 * Keeps 1.6 m around the middle clear.
 */
export function standardDeck(w: MeshWriter, c: DeckCtx, custom: Partial<DeckLook> = {}): void {
  const look = { ...DEFAULTS, light: c.swatch.neon, ...custom };

  ground(w, c, look);
  const inner = pushed(c, -0.4);
  const h = 0.16;
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'open') {
      const j = (k + 1) % 4;
      const p = (a: Float32Array, i: number, y: number): [number, number, number] => [a[i * 2]!, y, a[i * 2 + 1]!];
      w.push().frame(0, 0, 0);
      w.stream('core').surface(Mat.concrete, look.kerb);
      w.quad(p(c.foot, j, DECK_Y + h), p(c.foot, k, DECK_Y + h), p(inner, k, DECK_Y + h), p(inner, j, DECK_Y + h));
      w.quad(p(c.foot, j, DECK_Y - 0.02), p(c.foot, k, DECK_Y - 0.02), p(c.foot, k, DECK_Y + h), p(c.foot, j, DECK_Y + h));
      w.quad(p(inner, k, DECK_Y), p(inner, j, DECK_Y), p(inner, j, DECK_Y + h), p(inner, k, DECK_Y + h));
      w.pop();
    }
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (c.edges[k] === 'open') seaEdge(w, c, k, l, look);
    else if (c.edges[k] === 'abuts' && c.frnd(k, 27) < 0.6) {
      w.stream('detail').surface(Mat.grate, 0x3a3f42).quad([0.4, 0.02, 1.32], [l - 0.4, 0.02, 1.32], [l - 0.4, 0.02, 1.12], [0.4, 0.02, 1.12]);
    }
  }
  if (c.reserved) return;

  if (lampCell(c)) {
    const k = [0, 1, 2, 3].map((i) => (i + Math.floor(c.crnd(41) * 4)) % 4).find((i) => c.edges[i] === 'open' || c.edges[i] === 'abuts') ?? 0;
    if (c.headroom > 5) {
      const dx = c.cx - c.foot[k * 2]!;
      const dz = c.cz - c.foot[k * 2 + 1]!;
      const l = Math.hypot(dx, dz) || 1;
      // Frame at the corner with z towards the middle.
      w.frame(c.foot[k * 2]! + (dx / l) * 0.75, DECK_Y, c.foot[k * 2 + 1]! + (dz / l) * 0.75, dz / l, -dx / l);
      if (look.lampPost) look.lampPost(w, c);
      else streetLamp(w, 0, 0, 0, 3.9, look.lamp);
    }
  }
  const marks = c.crnd(47);
  if (marks < 0.2) {
    centreFrame(w, c.foot, DECK_Y, marks < 0.1 ? 0 : 1);
    w.stream('detail');
    if (marks < 0.12) {
      // Zebra crossing.
      w.surface(Mat.concrete, 0xc9c6ba, { wear: 0.9 });
      for (let i = -2; i <= 2; i++) w.quad([i * 0.62 - 0.16, 0.022, 1.2], [i * 0.62 + 0.16, 0.022, 1.2], [i * 0.62 + 0.16, 0.022, -1.2], [i * 0.62 - 0.16, 0.022, -1.2]);
    } else {
      const slot = signSlot('label', c.crnd(48), { kinds: ['painted'] });
      const half = 0.55 * slot.aspect;
      w.surface(Mat.sign, 0xffffff).quad([-half, 0.022, 0.55], [half, 0.022, 0.55], [half, 0.022, -0.55], [-half, 0.022, -0.55], slot.uv);
    }
  } else if (marks < 0.5) {
    const x = c.cx + (c.crnd(44) - 0.5) * 2.4;
    const z = c.cz + (c.crnd(45) - 0.5) * 2.4;
    w.frame(x, DECK_Y, z);
    w.stream('detail').surface(Mat.metal, 0x5d6467, { wear: 0.35 }).cylinder(0, 0, 0, 0.025, 0.48, 0.44, 10, 'top');
    if (c.headroom > 20 && c.crnd(46) < 0.45) w.anchor('steam', 0, 0.05, 0, 0.6, 0xcfd8dd);
  }
}

/** Pavement strips along walls and water around a darker street. */
function ground(w: MeshWriter, c: DeckCtx, look: DeckLook): void {
  const inner = insetBy(c.foot, (k) => (c.edges[k] === 'joined' ? 0 : 1.1));
  w.stream('core').surface(look.street, look.streetColor).slab(inner, DECK_Y);
  w.surface(look.ground, look.color);
  w.push().frame(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'joined') continue;
    const j = (k + 1) % 4;
    const [a, b, d, e] = [c.foot[k * 2]!, c.foot[k * 2 + 1]!, c.foot[j * 2]!, c.foot[j * 2 + 1]!];
    const v = (x: number, z: number, u: number, t: number) => w.vertex(x, DECK_Y, z, 0, 1, 0, u, t);
    const l = Math.hypot(d - a, e - b);
    const i = v(a, b, 0, 0);
    v(d, e, l, 0);
    v(inner[j * 2]!, inner[j * 2 + 1]!, l, 1.1);
    v(inner[k * 2]!, inner[k * 2 + 1]!, 0, 1.1);
    w.tri(i, i + 2, i + 1);
    w.tri(i, i + 3, i + 2);
  }
  w.pop();
}

function seaEdge(w: MeshWriter, c: DeckCtx, k: number, l: number, look: DeckLook): void {
  w.stream('core').surface(Mat.neon, look.light, { glow: 0.32 });
  w.rect(0.5, 0.05, l - 0.5, 0.1, 0.41);
  w.emit(l / 2, 0.15, 0.7, look.light, 1);
  if (c.reserved) return;
  const r = c.frnd(k, 21);
  const x0 = 0.35;
  const x1 = l - 0.35;
  if (r < 0.55) {
    // A gap in the middle now and then, for ladders and boats.
    if (c.frnd(k, 22) < 0.3) {
      railing(w, x0, l / 2 - 0.7, 0.16, 0.2, look.railing);
      railing(w, l / 2 + 0.7, x1, 0.16, 0.2, look.railing);
    } else railing(w, x0, x1, 0.16, 0.2, look.railing);
  } else {
    const n = 2 + Math.floor(c.frnd(k, 23) * 2);
    for (let i = 0; i < n; i++) bollard(w, x0 + ((x1 - x0) * (i + 0.5)) / n, 0.16, 0.2, look.railing, i % 2 ? undefined : look.light);
  }
  const p = c.frnd(k, 24);
  const x = l * (0.32 + 0.36 * c.frnd(k, 25));
  const s = c.frnd(k, 26);
  if (p < 0.13) crateStack(w, x, 0, 0.42, (i) => c.frnd(k, 200 + i));
  else if (p < 0.25) bench(w, x, 0, 0.42);
  else if (p < 0.4) planter(w, x, 0, 0.42, 1.4, look.kerb, s, look.leaf);
  else if (p < 0.5 && c.headroom > 3) parasolTable(w, x, 0, 1.05, mixColor(s < 0.5 ? c.swatch.neon : c.swatch.neon2, 0x807468, 0.4), s);
  else if (p < 0.58) tarpPile(w, x, 0, 0.42, 1.5 + s * 0.5, [0x3f6c84, 0x7a7a5a, 0x9a5a3c][Math.floor(s * 3)]!);
  else if (p < 0.66) lifebuoy(w, x, 0, 0.62);
  else if (p < 0.74) for (let i = 0; i < 3; i++) barrel(w, x + (i - 1) * 0.68, 0, 0.42 + (i % 2) * 0.12, [0x9a4a32, 0x46606c, 0xb08a34][(i + Math.floor(s * 3)) % 3]!);
}

/** Sparse and evenly spread: a cell carries a lamp when its hash beats all four neighbours. */
function lampCell(c: DeckCtx): boolean {
  const mine = hash(c.cell, 0, 40);
  for (let k = 0; k < 4; k++) {
    const n = c.town.neighbor(c.cell, k);
    if (n >= 0 && hash(n, 0, 40) > mine) return false;
  }
  return true;
}
