import type { Engine } from '../engine';
import { DECK_Y, FLOOR_H, type Town } from '../model';

const SIZE = 512;
const HALF = 144;
const TEXEL = (HALF * 2) / SIZE;
/** Roof heights are stored in tenths of a floor: level tops land on whole steps and all 26 levels fit a byte. */
const STEP = FLOOR_H / 10;
const SHIFT = 5;

/** Top-down pictures of the town for the sea and the rain: where land is, and how high the highest surface stands. */
export class Shoreline {
  private readonly texels: (readonly { at: number; cover: number }[] | null)[];
  private readonly land = new Uint16Array(SIZE * SIZE);
  private readonly mask = new Uint8Array(SIZE * SIZE);
  private readonly roofs = new Uint8Array(SIZE * SIZE);
  private readonly tops: Int8Array;
  private readonly solid: Uint8Array;

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
  ) {
    this.texels = Array.from({ length: town.grid.cellCount }, () => null);
    this.tops = new Int8Array(town.grid.cellCount).fill(-1);
    this.solid = new Uint8Array(town.grid.cellCount);
  }

  /** Redraw the given cells and hand the pictures to the engine. */
  update(cells: Iterable<number>): void {
    let shore = false;
    let roofs = false;
    for (const c of cells) {
      const top = this.town.top(c);
      const sign = Number(this.town.has(c, 0)) - this.solid[c]!;
      if (!sign && top === this.tops[c]) continue;
      const list = (this.texels[c] ??= this.rasterize(c));
      for (const { at, cover } of list) {
        if (sign) {
          this.land[at] = this.land[at]! + sign * cover;
          this.mask[at] = Math.min(255, this.land[at]!);
        }
        if (cover > 127) this.roofs[at] = top < 0 ? 0 : SHIFT + top * 10;
      }
      this.tops[c] = top;
      this.solid[c] = this.solid[c]! + sign;
      shore ||= sign !== 0;
      roofs = true;
    }
    if (shore) this.engine.water.setShore(this.mask, SIZE);
    if (roofs) this.engine.weather.setRoofs(this.roofs, SIZE, STEP, DECK_Y - SHIFT * STEP);
  }

  /** Texels a cell touches, with anti-aliased coverage 0..255. */
  private rasterize(cell: number): { at: number; cover: number }[] {
    const { quads, verts } = this.town.grid;
    const x = [0, 1, 2, 3].map((k) => (verts[quads[cell * 4 + k]! * 2]! + HALF) / TEXEL - 0.5);
    const z = [0, 1, 2, 3].map((k) => (verts[quads[cell * 4 + k]! * 2 + 1]! + HALF) / TEXEL - 0.5);
    const out: { at: number; cover: number }[] = [];
    const lo = (v: number[]) => Math.max(0, Math.floor(Math.min(...v)));
    const hi = (v: number[]) => Math.min(SIZE - 1, Math.ceil(Math.max(...v)));
    for (let j = lo(z); j <= hi(z); j++)
      for (let i = lo(x); i <= hi(x); i++) {
        let inside = 1;
        for (let k = 0; k < 4; k++) {
          const n = (k + 1) % 4;
          const dx = x[n]! - x[k]!;
          const dz = z[n]! - z[k]!;
          const dist = (dx * (j - z[k]!) - dz * (i - x[k]!)) / Math.hypot(dx, dz);
          inside = Math.min(inside, 0.5 + dist);
        }
        if (inside > 0) out.push({ at: j * SIZE + i, cover: Math.round(inside * 255) });
      }
    return out;
  }
}
