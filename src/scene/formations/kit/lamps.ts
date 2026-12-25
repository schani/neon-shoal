import { Mat } from '../../../engine';
import { TUNGSTEN } from '../../architecture/parts/common/lamps';
import type { Stage } from '../stage';
import { lathe, mix3, type V3 } from './shapes';

/** Bare bulbs on a cable hanging from a to b, in the writer's frame. Every third one stands for its neighbours in the light list. */
export function bulbString(s: Stage, a: V3, b: V3, sag: number, { gap = 0.9, color = TUNGSTEN, candela = 26 } = {}): void {
  const { w } = s;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const on = (t: number): V3 => {
    const p = mix3(a, b, t);
    return [p[0], p[1] - sag * 4 * t * (1 - t), p[2]];
  };
  w.stream('detail').surface(Mat.rubber, 0x1b1b1a).cable(a, b, sag, 0.009, 3);
  const n = Math.max(2, Math.round(length / gap));
  for (let i = 0; i < n; i++) {
    const [x, y, z] = on((i + 0.5) / n);
    w.surface(Mat.rubber, 0x222120).cylinder(x, y - 0.07, z, y, 0.019, 0.016, 6, 'none');
    w.surface(Mat.neon, color, { glow: 0.72 });
    lathe(w, x, y - 0.165, z, [[0.004, 0], [0.026, 0.012], [0.034, 0.04], [0.026, 0.07], [0.014, 0.095]], 7);
    if (i % 3 === 1) w.light('point', x, y - 0.13, z, { color, power: candela * Math.min(3, n / Math.ceil(n / 3)), w: 0.08 });
  }
}

/** Garden lantern of four stacked stones with a candle-warm fire box, 1.35 m tall. */
export function stoneLantern(s: Stage, x: number, y: number, z: number, scale = 1, turn = 0): void {
  const { w } = s;
  w.push().translate(x, y, z).rotate('y', turn);
  const k = scale;
  const stone = (seg: number, profile: readonly (readonly [number, number])[], spin = 0) => lathe(w, 0, 0, 0, profile.map(([r, h]) => [r * k, h * k] as const), seg, spin);
  w.stream('core').surface(Mat.mossConcrete, 0x8b8b80, { wear: 0.9 });
  stone(6, [[0.27, 0], [0.27, 0.09], [0.24, 0.13], [0.15, 0.16]]);
  stone(10, [[0.105, 0.16], [0.1, 0.4], [0.115, 0.43], [0.1, 0.46], [0.1, 0.66]]);
  stone(6, [[0.1, 0.66], [0.23, 0.74], [0.24, 0.81], [0.2, 0.82]]);
  // Fire box: four posts round the flame.
  for (let i = 0; i < 4; i++) {
    w.push().rotate('y', (i * Math.PI) / 2);
    w.box(0.085 * k, 0.81 * k, 0.085 * k, 0.15 * k, 1.03 * k, 0.15 * k, 'tb');
    w.box(-0.15 * k, 0.98 * k, 0.1 * k, 0.15 * k, 1.04 * k, 0.15 * k, 'tb');
    w.pop();
  }
  stone(6, [[0.16, 1.02], [0.33, 1.04], [0.34, 1.08], [0.24, 1.16], [0.12, 1.22], [0.06, 1.24]]);
  stone(8, [[0.05, 1.24], [0.075, 1.28], [0.06, 1.33], [0.012, 1.38]]);
  w.stream('detail').surface(Mat.fabric, 0xf2d6a4, { glow: 0.2 });
  w.box(-0.1 * k, 0.82 * k, -0.1 * k, 0.1 * k, 1.0 * k, 0.1 * k, 'tb');
  w.light('point', 0, 0.92 * k, 0, { color: 0xffa24e, power: 34, w: 0.16, mode: 2 });
  w.pop();
}

/** Hooded lamp on a bent pipe, `high` above its foot and leaning over the water in front of it (+z). */
export function bankLamp(s: Stage, high = 1.3, reach = 0.7, candela = 300): void {
  const { w } = s;
  w.stream('detail').surface(Mat.rust, 0x8d857a, { wear: 0.8 }).tube([[0, -0.12, 0], [0, high * 0.8, 0], [0, high - 0.03, 0.1], [0, high, 0.24], [0, high - 0.02, reach - 0.1], [0, high - 0.12, reach]], 0.017, 7);
  w.surface(Mat.darkMetal, 0x6a776c, { wear: 0.8 });
  const y = high - 0.24;
  lathe(w, 0, y, reach, [[0.15, 0], [0.153, 0.012], [0.055, 0.1], [0.032, 0.14], [0.02, 0.15]], 14);
  w.surface(Mat.metal, 0xc9c2b0, { glow: 0.12 });
  lathe(w, 0, y, reach, [[0.05, 0.095], [0.146, 0.004]], 14);
  w.surface(Mat.neon, TUNGSTEN, { glow: 0.6 });
  lathe(w, 0, y, reach, [[0.004, 0.012], [0.026, 0.024], [0.032, 0.048], [0.02, 0.08]], 8);
  w.light('spot', 0, y - 0.02, reach, { color: TUNGSTEN, power: candela, dir: [0, -1, 0.7], angle: 1.25, core: 0.5, w: 0.12, range: 7, shadow: 1 });
}

/** Freestanding paper wall in a timber frame, x0..x1, lit from behind and brightest at its foot. Front is +z. */
export function paperWall(s: Stage, x0: number, x1: number, high: number, z = 0): void {
  const { w } = s;
  const low = 0.24;
  const cell = 0.42;
  const cols = Math.max(2, Math.round((x1 - x0) / cell));
  const rows = Math.max(2, Math.round((high - low) / (cell * 0.72)));
  w.stream('core');
  const paper = (y: number): void => {
    const t = (y - low) / (high - low);
    w.surface(Mat.fabric, 0xf0dcb8, { glow: 0.21 - 0.12 * t ** 0.7 });
  };
  for (const side of [1, -1]) {
    const first = w.count;
    for (let j = 0; j <= 4; j++) {
      const y = low + ((high - low) * j) / 4;
      paper(y);
      for (const x of [x0, x1]) w.vertex(x, y, z + side * 0.004, 0, 0, side, x, y);
    }
    for (let j = 0; j < 4; j++) {
      const a = first + j * 2;
      if (side > 0) {
        w.tri(a, a + 1, a + 3);
        w.tri(a, a + 3, a + 2);
      } else {
        w.tri(a, a + 3, a + 1);
        w.tri(a, a + 2, a + 3);
      }
    }
  }
  w.stream('detail').surface(Mat.wood, 0x3d2f24, { wear: 0.6 });
  const [t, d] = [0.011, 0.016];
  for (let i = 1; i < cols; i++) {
    const x = x0 + ((x1 - x0) * i) / cols;
    w.box(x - t, low, z - d, x + t, high, z + d, 'tb');
  }
  for (let j = 1; j < rows; j++) {
    const y = low + ((high - low) * j) / rows;
    w.box(x0, y - t, z - d, x1, y + t, z + d, 'lr');
  }
  w.stream('core');
  for (const x of [x0, (x0 + x1) / 2, x1]) w.box(x - 0.045, 0, z - 0.05, x + 0.045, high + 0.06, z + 0.05, 'b');
  w.box(x0 - 0.12, high, z - 0.055, x1 + 0.12, high + 0.09, z + 0.055, '');
  w.box(x0, low - 0.09, z - 0.045, x1, low, z + 0.045, 'lr');
  // Tiled coping keeps the rain off the paper.
  w.surface(Mat.roofTile, 0x4c4f50, { wear: 0.7 });
  w.quad([x0 - 0.2, high + 0.09, z + 0.26], [x1 + 0.2, high + 0.09, z + 0.26], [x1 + 0.2, high + 0.24, z], [x0 - 0.2, high + 0.24, z]);
  w.quad([x1 + 0.2, high + 0.09, z - 0.26], [x0 - 0.2, high + 0.09, z - 0.26], [x0 - 0.2, high + 0.24, z], [x1 + 0.2, high + 0.24, z]);
  w.surface(Mat.wood, 0x33271e, { wear: 0.6 }).box(x0 - 0.2, high + 0.055, z - 0.26, x1 + 0.2, high + 0.09, z + 0.26, 't');
  for (const side of [1, -1]) w.light('rect', (x0 + x1) / 2, (low + high) / 2 - 0.15, z + side * 0.06, { color: 0xffc98a, power: 120, dir: [0, 0, side], w: x1 - x0, h: high - low, shadow: 0.6 });
}
