import { Mat, type MeshWriter, PRINTS } from '../../../../engine';
import { from, openBox, type Pick, type Printed } from './books';

const flat = -Math.PI / 2;
type Kind = readonly Printed[];
const packsOf = (...kinds: string[]): Kind => PRINTS.packs.filter((p) => kinds.includes(p.kind!));
export const [TEA, SPARES, CARTONS, SUNDRIES] = [packsOf('tea'), packsOf('spare', 'tape'), packsOf('carton', 'gear'), packsOf('tea', 'sundry', 'spare')];
const [DIALS, PHONES, TRAYS, CATCH, DISHES, PRICES] = ['dial', 'phone', 'tray', 'catch', 'dish', 'price'].map((kind) => packsOf(kind)) as [Kind, Kind, Kind, Kind, Kind, Kind];

/** Boxes in shop order on a shelf from x0 to x1, a few of each kind side by side and on top of each other. `room`: height above it. */
export function packedShelf(w: MeshWriter, x0: number, x1: number, y: number, room: number, z: number, deep: number, pick: Pick, packs: readonly Printed[]): void {
  const fits = packs.filter((p) => p.size[1]! < room - 0.01);
  w.stream('detail');
  for (let [x, k, last] = [x0, 0, -1]; k < 24; k++) {
    const [a, b] = [pick(k * 2 + 260), pick(k * 2 + 261)];
    let at = Math.floor(a * fits.length);
    if (at === last) at = (at + 1) % fits.length;
    last = at;
    const p = fits[at]!;
    const [wide, high] = p.size as [number, number];
    const most = Math.min(wide > 0.2 ? 1 : 1 + Math.floor(b * 4), Math.floor((x1 - x) / wide));
    if (most < 1) break;
    const levels = Math.max(1, Math.min(wide > 0.2 ? 2 : 1 + Math.floor((b * 17) % 3), Math.floor((room - 0.01) / high)));
    // The front column sells first.
    const full = most - (levels > 1 && most > 1 && (b * 31) % 1 < 0.6 ? 1 : 0);
    const back = z - Math.min(deep, wide * 0.8 + 0.03);
    for (const [i0, i1, up] of [[0, full, levels], [full, most, levels - 1]] as const) {
      if (i0 === i1) continue;
      const front = z - ((b * (5 + i0)) % 1) * 0.02;
      w.surface(Mat.plastic, p.color, { wear: 0.2 }).box(x + i0 * wide, y, back, x + i1 * wide - 0.001, y + high * up, front, 'kb');
      for (let i = i0; i < i1; i++) for (let j = 0; j < up; j++) w.print(p, x + i * wide + 0.0005, y + high * j + 0.0005, x + (i + 1) * wide - 0.0015, y + high * (j + 1) - 0.0005, front);
    }
    x += most * wide + ((a * 9) % 1 < 0.2 ? 0.064 : 0.004);
  }
}

/** Tin with a printed label round its front. */
export function tin(w: MeshWriter, print: Printed, x: number, y: number, z: number, r: number, high: number): void {
  w.stream('detail').surface(Mat.metal, print.color, { wear: 0.35 }).cylinder(x, y, z, y + high * 0.84, r, r, 12, 'none');
  w.surface(Mat.steel, 0xb8a878, { wear: 0.4 }).cylinder(x, y + high * 0.84, z, y + high, r * 1.03, r * 1.03, 12, 'top');
  const [u0, v0, u1, v1] = print.uv as [number, number, number, number];
  const at = (i: number) => [x + Math.cos(Math.PI - (i * Math.PI) / 6) * (r + 0.0012), z + Math.sin(Math.PI - (i * Math.PI) / 6) * (r + 0.0012), u0 + ((u1 - u0) * i) / 6] as const;
  w.marked('print', { seed: print.sheet / 255 }, () => {
    for (let i = 0; i < 6; i++) {
      const [a, b] = [at(i), at(i + 1)];
      w.quad([a[0], y + high * 0.05, a[1]], [b[0], y + high * 0.05, b[1]], [b[0], y + high * 0.8, b[1]], [a[0], y + high * 0.8, a[1]], [a[2], v0, b[2], v1]);
    }
  });
}

/** Radio or tape machine: x is its middle, z its front. */
export function radio(w: MeshWriter, x: number, y: number, z: number, r: number, yaw: number): void {
  const print = from(DIALS, r);
  const [wide, high] = print.size as [number, number];
  const deep = high * 0.5;
  w.stream('detail').push().translate(x, y, z).rotate('y', yaw);
  w.surface(Mat.plastic, print.color, { wear: 0.5 }).bevelBox(-wide / 2, 0.006, -deep, wide / 2, high, 0, 0.006);
  w.print(print, -wide / 2 + 0.005, 0.011, wide / 2 - 0.005, high - 0.005, 0.0005);
  const s = wide * 0.44;
  w.surface(Mat.plastic, 0x2a2c2e, { wear: 0.4 }).tube([[-s, high - 0.02, -deep / 2], [-s, high + 0.035, -deep / 2], [s, high + 0.035, -deep / 2], [s, high - 0.02, -deep / 2]], 0.007, 6);
  w.surface(Mat.chrome, 0xd0d4d8).tube([[s * 0.9, high, -deep * 0.8], [s * (r < 0.5 ? 1.5 : 0.4), high + 0.34, -deep * 0.85]], 0.0025, 4);
  w.pop();
}

/** Telephones in two rows on a cloth. */
export function phones(w: MeshWriter, x: number, y: number, z: number, pick: Pick, k0: number, cloth: number): void {
  w.stream('detail').surface(Mat.fabric, cloth, { wear: 0.4 }).box(x - 0.24, y, z - 0.42, x + 0.24, y + 0.004, z, 'bk');
  for (let i = 0; i < 9; i++) {
    const r = pick(k0 + i);
    if (r < 0.12) continue;
    const p = from(PHONES, r * 5.7);
    const [a, b] = [p.size[0]! / 2, p.size[1]! / 2];
    w.push().translate(x - 0.19 + (i % 5) * 0.095, y + 0.013, z - 0.11 - Math.floor(i / 5) * 0.19).rotate('y', (r - 0.5) * 0.3).rotate('x', flat);
    w.surface(Mat.plastic, p.color, { wear: 0.3 }).box(-a, -b, -0.009, a, b, 0, 'k').print(p, -a, -b, a, b).pop();
  }
}

/** Shallow tray of small finds, tipped a little towards the customer. */
export function tray(w: MeshWriter, x: number, y: number, z: number, r: number, color: number): void {
  const p = from(TRAYS, r);
  w.stream('detail').push().translate(x, y, z).rotate('x', 0.12).surface(Mat.plastic, color, { wear: 0.5 });
  openBox(w, -0.2, 0, 0, 0.4, 0.3, 0.055, 0.006);
  w.box(-0.195, 0, -0.295, 0.195, 0.028, -0.005, 'bklrf');
  w.push().translate(0, 0.028, -0.005).rotate('x', flat).print(p, -0.194, 0, 0.194, 0.29).pop();
  w.pop();
}

/** Card with a price on a wire, or leaning on the goods. */
export function price(w: MeshWriter, x: number, y: number, z: number, r: number, stick = 0): void {
  const p = from(PRICES, r);
  const [a, h] = [p.size[0]! / 2, p.size[1]!];
  w.stream('detail');
  if (stick) w.surface(Mat.steel, 0xa8acae).tube([[x, y, z - 0.004], [x, y + stick + 0.03, z - 0.004]], 0.002, 3);
  w.push().translate(x, y + stick, z).rotate('y', ((r * 7.7) % 1) * 0.3 - 0.15).rotate('x', -0.16);
  w.surface(Mat.fabric, p.color, { wear: 0.3 }).box(-a, 0, -0.002, a, h, 0, '').print(p, -a, 0, a, h).pop();
}

/** Photograph draped over a heap in a tray, its middle at x = 0 and its near edge at z = 0. `base`: height at the rim. */
function heap(w: MeshWriter, p: Printed, wide: number, deep: number, base: number, rise: number, r: number): void {
  const [u0, v0, u1, v1] = p.uv as [number, number, number, number];
  const [n, m] = [6, 4];
  const lift = (i: number, j: number) => base + rise * Math.sin((Math.PI * i) / n) ** 0.5 * Math.sin((Math.PI * (j + 0.3)) / (m + 0.6)) + rise * 0.35 * Math.sin(i * 2.4 + r * 40) * Math.cos(j * 2.1 + r * 17);
  const sheet = () => {
    const at = (i: number, j: number): number => {
      const [dx, dz] = [((lift(Math.max(0, i - 1), j) - lift(Math.min(n, i + 1), j)) * n * 0.5) / wide, ((lift(i, Math.max(0, j - 1)) - lift(i, Math.min(m, j + 1))) * m * 0.5) / deep];
      const l = Math.hypot(dx, 1, dz);
      return w.vertex((i / n - 0.5) * wide, lift(i, j), (-j / m) * deep, dx / l, 1 / l, -dz / l, u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * j) / m);
    };
    const id = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => at(i, j)));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < m; j++) {
        w.tri(id[i]![j]!, id[i + 1]![j]!, id[i + 1]![j + 1]!);
        w.tri(id[i]![j]!, id[i + 1]![j + 1]!, id[i]![j + 1]!);
      }
  };
  w.surface(Mat.plastic, p.color, { wear: 0.2 });
  sheet();
  w.push().translate(0, 0.0015, 0).marked('print', { seed: p.sheet / 255 }, sheet).pop();
}

/** Open box heaped with seafood, its middle at x and its near edge at z. */
export function catchBox(w: MeshWriter, x: number, y: number, z: number, wide: number, deep: number, r: number): void {
  w.stream('detail').push().translate(x, y, z).surface(Mat.plastic, 0xdfe5e6, { wear: 0.5 });
  openBox(w, -wide / 2, 0, 0, wide, deep, 0.09, 0.016);
  w.translate(0, 0, -0.015);
  heap(w, from(CATCH, r), wide - 0.03, deep - 0.03, 0.05, 0.045, r);
  w.pop();
}

/** Steel tray of cooked food, its middle at x and its near edge at z. */
export function dish(w: MeshWriter, x: number, y: number, z: number, wide: number, r: number): void {
  const deep = wide / 1.5;
  w.stream('detail').push().translate(x, y, z).surface(Mat.steel, 0xc8ccce, { wear: 0.5 });
  openBox(w, -wide / 2, 0, 0, wide, deep, 0.045, 0.004);
  w.translate(0, 0, -0.004);
  heap(w, from(DISHES, r), wide - 0.008, deep - 0.008, 0.026, 0.026, r);
  w.pop();
}
