import { Mat, type MeshWriter } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { cable, downlight, HALOGEN } from '../common';

/** Timber pole with an enamel shade: the lane's own street light. */
export function poleLamp(w: MeshWriter, c: RoomCtx): void {
  const lean = (c.crnd(840) - 0.5) * 0.12;
  const h = 3.7;
  w.stream('core').surface(Mat.timber, 0x6f6152, { wear: 0.9 }).tube([[0, 0, 0], [lean * 0.5, h * 0.5, 0], [lean, h + 0.6, 0]], 0.085, 8);
  w.surface(Mat.concrete, 0x8a867c, { wear: 0.9 }).cylinder(0, 0, 0, 0.16, 0.19, 0.15, 8, 'top');
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  w.tube([[lean, h - 0.25, 0.05], [lean, h + 0.02, 0.3], [lean, h + 0.05, 0.72], [lean, h - 0.05, 0.82]], 0.016, 5);
  w.stream('core').surface(Mat.chippedPaint, 0x5f7468, { wear: 0.7 }).cylinder(lean, h - 0.2, 0.82, h - 0.08, 0.23, 0.06, 12, 'none');
  w.surface(Mat.chippedPaint, 0xc8c4b6, { wear: 0.5 });
  w.cylinder(lean, h - 0.205, 0.82, h - 0.2, 0.224, 0.224, 12, 'both');
  w.surface(Mat.neon, HALOGEN, { glow: 0.62 }).cylinder(lean, h - 0.27, 0.82, h - 0.16, 0.035, 0.045, 7, 'both');
  downlight(w, lean, h - 0.24, 0.82, HALOGEN, 130, 1.25, { shadow: 0.7 });
  w.anchor('lamp', lean, h - 0.24, 0.82, 1, HALOGEN);
  w.stream('detail').surface(Mat.rubber, 0x17181a);
  cable(w, [lean, h - 0.2, 0.06], [0.07, 1.6, 0.06], 0.03, 0.009, 4);
  w.prop('meter_electric', lean * 0.3, 1.5, 0.085, { wear: 0.8 });
}
