import { Mat, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { furnishRoof, type RoofRules, roofscape } from '../../plan';
import { type Building, centreFrame, edgeOut, type Form, formOf, FRAMES, houseRoof, type Laid, mixColor, parapet, pitchOf, roofSign, shade } from '../common';
import { type Block, blockOf } from './building';
import { seaward } from './signs';

/** What the edge of a roof is made of. */
const RIMS = ['coped', 'rail', 'breeze', 'screen', 'sheet', 'planted', 'eave'] as const;
const rimOf = (c: RoofCtx): (typeof RIMS)[number] => RIMS[c.building.family(RIMS.length)]!;
/** What stands on it. */
const ROOF: RoofRules = {
  main: ['annex', 'tower', 'garden', 'storeys', 'shed', 'stairs', 'mast', 'units'],
  rest: [['aerials', 3], ['tank', 2.4], ['washing', 2.4], ['garden', 1.8], ['stacks', 1.8], ['shelter', 1.6], ['shed', 1.4], ['extract', 1.2], ['units', 1.2]],
  share: [0.2, 0.8],
  glasshouses: true,
};

/** What stands on the lid of a storey set back. */
const LID: RoofRules = { main: ['tank', 'aerials', 'units', 'stacks', 'tower', 'mast', 'washing', 'extract'], rest: [['aerials', 3], ['tank', 2], ['stacks', 1.6], ['extract', 1.4], ['units', 1.2]], share: [0.1, 0.4] };

const FORMS: readonly Form[] = ['flat', 'ridge', 'flat', 'slope', 'steps', 'barrel', 'flat', 'teeth', 'steps', 'slope'];
/** From the storey on where nobody hauls tiles up. */
const TALL = 8;
const TALLS: readonly Form[] = ['flat', 'steps', 'flat', 'slope', 'steps', 'barrel', 'flat', 'steps', 'teeth'];
const roofOf = (b: Building, level: number): Form => formOf(b, level < TALL ? FORMS : TALLS);
/** Height of its slopes above the walls. */
export const stacksPitch = (b: Building, level: number): number => pitchOf(b, roofOf(b, level));
export const stacksFlat = (b: Building, level: number): boolean => roofOf(b, level) === 'flat';

const TIN: readonly (readonly [Laid['mat'], number | null])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, null], [Mat.boxProfile, null], [Mat.corrugated, 0x8d8a80], [Mat.galvanised, 0xa5a49a]];
function laidOn(f: Block, form: Form): Laid {
  const r = f.rnd(93);
  if (form === 'ridge' && r < 0.6) return { as: 'tile', mat: r < 0.35 ? Mat.clayTile : Mat.roofTile, color: r < 0.35 ? 0x94664e : 0x6f7478 };
  const [mat, color] = TIN[Math.floor(f.rnd(94) * TIN.length)]!;
  return { as: 'sheet', mat, color: color ?? mixColor(f.paint, 0x8d8a80, 0.3) };
}

/** Another street on top: stair heads, tin shacks, tanks, a wood of aerials, washing. */
export function stacksRoof(w: MeshWriter, c: RoofCtx): void {
  const f = blockOf(c);
  const form = c.reserved ? 'flat' : roofOf(c.building, c.level);
  const sloped = form !== 'flat' && form !== 'steps';
  if (!sloped) {
    w.surface(Mat.bitumen, 0x8d8a82, { wear: 0.85 }).slab(c.foot, c.y);
    rim(w, c, f);
  }
  const frame = FRAMES[Math.floor(f.rnd(91) * FRAMES.length)]!;
  const deck = houseRoof(w, c, form, { wall: f.wall, slab: f.slab, paint: f.paint, frame, laid: laidOn(f, form) });
  if (c.reserved || c.headroom < 5) return;
  const r = (k: number) => c.crnd(700 + k);
  // The tall ones sell their skyline, the first ones call the boats.
  if (c.headroom > 12) {
    const sea = seaward(c);
    const edge = sea?.onRoof ? sea.edge : !sloped && c.under >= 3 && r(70) < 0.35 ? [0, 1, 2, 3].map((k) => (k + Math.floor(r(71) * 4)) % 4).find((k) => c.edges[k] === 'open') : undefined;
    if (edge !== undefined) {
      w.push();
      roofSign(w, c, edge, c.y + (sloped ? 0.3 : 0), 1.3 + r(72) * 0.7, r(73), r(74) < 0.5 ? c.swatch.neon : c.swatch.neon2, !!sea?.onRoof);
      w.pop();
    }
  }
  if (!deck) return;
  const { hx, hz } = centreFrame(w, deck.foot, deck.y, Math.floor(r(0) * 4));
  const look = { wall: f.wall, slab: f.slab, paint: f.paint, frame, roof: c };
  if (form === 'steps') {
    if (hx > 0.9 && hz > 0.9 && c.headroom > 8) furnishRoof(w, roofscape(c, LID, hx, hz), look);
    return;
  }
  const [ax, az] = [hx - 0.35, hz - 0.35];
  if (ax < 1.2 || az < 1.2) return;
  w.groundDecal('patch', -ax + r(1) * ax, -az + r(2) * az, -ax + r(1) * ax + 1.5, -az + r(2) * az + 1.1, 0, { seed: r(3), tint: 0x6a6a68, opacity: 0.7 });
  const margin = rimOf(c) === 'planted' ? 0.6 : 0.2;
  furnishRoof(w, roofscape(c, ROOF, hx - margin, hz - margin), look);
}

/** The open edges of the roof, with whatever keeps people from falling off. */
function rim(w: MeshWriter, c: RoofCtx, f: Block): void {
  const kind = rimOf(c);
  const tone = shade(f.wall.color, -0.08);
  const u = f.rnd(90);
  const height = { coped: 0.68 + 0.4 * u, rail: 0.22, breeze: 0.34, screen: 1.45 + 0.5 * u, sheet: 0.3, planted: 0.62, eave: 0.24 }[kind];
  parapet(w, c, c.y, { height, thick: kind === 'eave' ? 0.12 : 0.16, mat: f.wall.mat, color: tone, cap: f.slab });
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    w.push();
    const l = edgeOut(w, c.foot, k, c.y);
    const r = (i: number) => c.frnd(k, 730 + i);
    // Rain off the coping has streaked what is below it.
    const at = r(0) * l * 0.5;
    if (kind !== 'eave') w.decal('leak', at, -0.9 - r(1), at + l * 0.45, height, 0, { seed: r(2) });
    const y = height + 0.1;
    if (kind === 'rail') {
      w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
      const n = Math.max(2, Math.round(l / 1.5));
      for (let i = 0; i <= n; i++) w.tube([[0.1 + ((l - 0.2) * i) / n, y, -0.08], [0.1 + ((l - 0.2) * i) / n, 1.12, -0.08]], 0.02, 4);
      for (const h of [0.72, 1.12]) w.tube([[0.1, h, -0.08], [l - 0.1, h, -0.08]], 0.018, 4);
    } else if (kind === 'breeze') {
      // Pierced blocks under a second coping.
      w.stream('detail').surface(Mat.concrete, mixColor(tone, 0xb0a998, 0.3), { wear: 0.8 });
      const n = Math.round(l / 0.4);
      for (let i = 0; i <= n; i++) w.box((l * i) / n - 0.045, y, -0.13, (l * i) / n + 0.045, 1.02, -0.03, 'tb');
      w.box(0, 0.68, -0.13, l, 0.75, -0.03, 'lr').box(-0.02, 1.02, -0.16, l + 0.02, 1.12, 0.02, '');
    } else if (kind === 'sheet') {
      // Uneven sheets wired to posts.
      const n = Math.max(2, Math.round(l / 0.85));
      for (let i = 0; i < n; i++) {
        const top = 1 + 0.55 * r(10 + i);
        if (r(20 + i) < 0.12) continue;
        const [p, q] = [(l * i) / n, (l * (i + 1)) / n + 0.04];
        const z = -0.05 - 0.02 * (i % 2);
        w.stream('core').surface(r(30 + i) < 0.5 ? Mat.rustCorrugated : Mat.galvanised, 0xa7a294, { wear: 0.8 }).rect(p, y - 0.05, q, top, z).quad([q, y - 0.05, z - 0.01], [p, y - 0.05, z - 0.01], [p, top, z - 0.01], [q, top, z - 0.01]);
        w.stream('detail').surface(Mat.rust, 0xffffff).box(p + 0.02, y, -0.12, p + 0.06, 1.3, -0.08, 'b');
      }
    } else if (kind === 'planted') {
      for (let i = 0, x = 0.7; x < l - 0.5; i++, x += 0.7 + 0.8 * r(40 + i)) {
        const v = r(50 + i);
        if (v < 0.45) w.prop('ivy_hanging', x, height + 0.12, 0.09, { seed: v, scale: 0.6 + r(60 + i) });
        w.prop(v < 0.3 ? 'fern' : v < 0.6 ? 'potted_plant_broad' : v < 0.8 ? 'potted_plant_tall' : 'grass_tall', x, 0, -0.55, { yaw: v * 20, seed: v });
      }
    } else if (kind === 'eave') {
      const reach = 0.55 + 0.3 * u;
      w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.9 });
      const [a, b] = [c.edges[(k + 1) % 4] === 'open' ? -0.3 : 0, c.edges[(k + 3) % 4] === 'open' ? l + 0.3 : l];
      w.box(a, -0.2, -0.1, b, -0.02 - 0.004 * k, reach, 'k');
    }
    w.pop();
  }
}
