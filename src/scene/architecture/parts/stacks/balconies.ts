import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { bars, block, type Hole, pane, shade, sheet, tray, tuft } from '../common';
import { CLOTHES } from './look';

/** Caged balcony around a tall window: solid front, bars, whatever the tenant keeps out there. */
export function cagedBalcony(w: MeshWriter, c: WallCtx, h: Hole, color: number, salt: number): void {
  const reach = 0.95;
  const x0 = h.x0 - 0.28;
  const x1 = h.x1 + 0.28;
  w.stream('core').surface(Mat.concrete, c.swatch.trim);
  tray(w, x0, x1, 0.06, reach, 0.62, c.rnd(salt) < 0.5 ? Mat.corrugated : Mat.panel, color);
  const caged = c.rnd(salt + 1) < 0.68;
  const top = 2.45;
  if (caged) {
    w.stream('detail').surface(Mat.metal, 0x8b9092, { wear: 0.8 });
    const z = reach - 0.04;
    bars(w, x0 + 0.05, x1 - 0.05, 0.66, top, z, 0.3, 0.05);
    w.box(x0, 1.5, z - 0.03, x1, 1.56, z + 0.03, 'lrb').box(x0, top, 0, x1, top + 0.07, reach);
    for (const x of [x0 + 0.03, x1 - 0.03]) {
      w.push().translate(x, 0, 0).rotate('y', -Math.PI / 2);
      bars(w, 0.28, reach - 0.3, 0.66, top, 0, 0.3, 0.05);
      w.pop();
    }
  }
  const r = c.rnd(salt + 2);
  if (r < 0.5) {
    w.stream('detail').surface(Mat.metal, 0x9aa0a2).box(x0, 2.29, reach * 0.6 - 0.02, x1, 2.33, reach * 0.6 + 0.02, 'lr');
    if (!caged) for (const x of [x0 + 0.03, x1 - 0.03]) w.box(x - 0.02, 0.62, reach * 0.6 - 0.02, x + 0.02, 2.33, reach * 0.6 + 0.02, 'tb');
    let x = x0 + 0.2;
    for (let i = 0; x < x1 - 0.4; i++) {
      w.surface(Mat.fabric, CLOTHES[Math.floor(c.rnd(salt + 10 + i) * CLOTHES.length)]!);
      const width = 0.3 + c.rnd(salt + 20 + i) * 0.25;
      sheet(w, x, 1.35 + c.rnd(salt + 30 + i) * 0.35, x + width, 2.3, reach * 0.6, 0.04);
      x += width + 0.1;
    }
  } else if (r < 0.78) {
    for (let x = x0 + 0.3; x < x1 - 0.15; x += 0.5) tuft(w, x, 0.62, reach - 0.16, 0.55 + c.rnd(salt + 40) * 0.3, 0x5f8f4a, (x + r) % 1, 2);
  } else {
    w.stream('detail').surface(Mat.plastic, 0x6a7f8e);
    block(w, x0 + 0.15, 0.06, 0.2, x0 + 0.7, 1.05, 0.7, 0.04);
  }
}

/** Enclosed bay hung on the facade, glazed all round. */
export function glazedBay(w: MeshWriter, c: WallCtx, h: Hole, color: number, seed: number): void {
  const reach = 0.78;
  const { x0, x1 } = h;
  const sill = 1.05;
  const top = 2.45;
  w.stream('core').surface(Mat.panel, color, { wear: 0.7 });
  block(w, x0, 0.25, 0, x1, sill, reach, 0.04);
  w.quad([x0, 0.25, 0], [x1, 0.25, 0], [x1, 0.25, reach], [x0, 0.25, reach]);
  pane(w, { x0: x0 + 0.05, x1: x1 - 0.05, y0: sill, y1: top }, reach - 0.06, seed, 0.9, shade(color, -0.25));
  const side = Math.min(1, seed + 0.004);
  w.surface(Mat.window, shade(color, -0.25), { seed: side });
  w.quad([x0 + 0.03, sill, 0], [x0 + 0.03, sill, reach - 0.06], [x0 + 0.03, top, reach - 0.06], [x0 + 0.03, top, 0], [0, 0, 1, 1]);
  w.quad([x1 - 0.03, sill, reach - 0.06], [x1 - 0.03, sill, 0], [x1 - 0.03, top, 0], [x1 - 0.03, top, reach - 0.06], [0, 0, 1, 1]);
  w.surface(Mat.metal, shade(color, -0.25));
  const n = Math.max(2, Math.round((x1 - x0) / 0.6));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.035, sill, reach - 0.08, x + 0.035, top, reach - 0.02, 'ktb');
  }
  w.surface(Mat.corrugated, shade(c.swatch.trim, 0.15), { wear: 0.8 });
  w.quad([x0 - 0.1, top, reach + 0.12], [x1 + 0.1, top, reach + 0.12], [x1 + 0.1, top + 0.35, 0], [x0 - 0.1, top + 0.35, 0]);
  w.quad([x0 - 0.1, top - 0.01, 0], [x1 + 0.1, top - 0.01, 0], [x1 + 0.1, top - 0.01, reach + 0.12], [x0 - 0.1, top - 0.01, reach + 0.12]);
  w.quad([x0 - 0.1, top, 0], [x0 - 0.1, top, reach + 0.12], [x0 - 0.1, top, reach + 0.12], [x0 - 0.1, top + 0.35, 0]);
  w.quad([x1 + 0.1, top, reach + 0.12], [x1 + 0.1, top, 0], [x1 + 0.1, top + 0.35, 0], [x1 + 0.1, top, reach + 0.12]);
}

/** Zigzag of grated landings and flights running up the whole facade. */
export function fireEscape(w: MeshWriter, c: WallCtx, x0: number, x1: number): void {
  const reach = 1.0;
  w.stream('detail').surface(Mat.rust, 0x7a4a36, { wear: 0.8 });
  w.box(x0, -0.04, 0, x1, 0.04, reach);
  for (const x of [x0 + 0.05, x1 - 0.05]) w.box(x - 0.03, 0.04, reach - 0.06, x + 0.03, 1, reach, 'tbk');
  w.box(x0, 0.95, reach - 0.06, x1, 1.01, reach, 'klr').box(x0, 0.5, reach - 0.05, x1, 0.55, reach - 0.01, 'klrb');
  if (c.above === 0) return;
  const flip = c.level % 2 === 0;
  const a = flip ? x0 + 0.35 : x1 - 0.35;
  const b = flip ? x1 - 0.45 : x0 + 0.45;
  for (const z of [0.32, 0.86]) w.tube([[a, 0.04, z], [b, c.h, z]], 0.05, 4);
  const steps = 8;
  for (let i = 1; i < steps; i++) {
    const x = a + ((b - a) * i) / steps;
    const y = (c.h * i) / steps;
    w.quad([x - 0.13, y, 0.86], [x + 0.13, y, 0.86], [x + 0.13, y, 0.32], [x - 0.13, y, 0.32]);
    w.quad([x - 0.13, y, 0.32], [x + 0.13, y, 0.32], [x + 0.13, y, 0.86], [x - 0.13, y, 0.86]);
  }
}
