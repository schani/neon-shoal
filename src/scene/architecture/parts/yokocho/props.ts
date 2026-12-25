import { Mat, type MeshWriter } from '../../../../engine';
import { bulb, TUNGSTEN } from '../common';

/** Squat stone lantern with a glowing firebox. */
export function stoneLantern(w: MeshWriter): void {
  w.stream('core').surface(Mat.concrete, 0x8a857c, { wear: 0.8 });
  w.cylinder(0, 0, 0, 0.28, 0.42, 0.34, 6, 'top').cylinder(0, 0.28, 0, 1.15, 0.16, 0.14, 6, 'none').cylinder(0, 1.15, 0, 1.32, 0.2, 0.36, 6, 'top');
  w.surface(Mat.neon, 0xffa850, { glow: 0.42 }).cylinder(0, 1.32, 0, 1.72, 0.22, 0.22, 6, 'none');
  w.surface(Mat.concrete, 0x77736b, { wear: 0.8 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const [x, z] = [Math.cos(a) * 0.22, Math.sin(a) * 0.22];
    w.box(x - 0.05, 1.3, z - 0.05, x + 0.05, 1.74, z + 0.05, 'tb');
  }
  w.cylinder(0, 1.72, 0, 2.02, 0.52, 0.12, 6, 'both').cylinder(0, 2.02, 0, 2.24, 0.1, 0.03, 5, 'none');
  bulb(w, 0, 1.5, 0, TUNGSTEN, 130, { w: 0.4, shadow: 0.5 });
  w.anchor('lamp', 0, 1.5, 0, 1, 0xffa850);
}
