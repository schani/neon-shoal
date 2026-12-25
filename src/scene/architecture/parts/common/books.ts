import { Mat, type MeshWriter, PRINT_ACROSS, type PrintRow, PRINTS } from '../../../../engine';

export type Pick = (k: number) => number;
export type Printed = (typeof PRINTS.covers)[number];

const PAPER = 0xc8b892;
export const from = <T>(list: readonly T[], r: number): T => list[Math.floor((r - Math.floor(r)) * list.length)]!;
const flat = -Math.PI / 2;

/** Rows by the kind of book in them. */
const rowsOf = (...kinds: string[]): readonly PrintRow[] => PRINTS.rows.filter((r) => kinds.includes(r.kind));
export const PAPERBACKS = rowsOf('pocket', 'manga', 'novel');
export const LARGE = rowsOf('hard', 'manual', 'magazine');
const ALL = [...PAPERBACKS, ...PAPERBACKS, ...LARGE];
const RECORDS = rowsOf('record')[0]!;

/** Neighbours on a printed row. */
interface Run {
  row: PrintRow;
  first: number;
  end: number;
  wide: number;
}
/** As many neighbours as fit into `room` metres, one at least. */
function runOf(rows: readonly PrintRow[], r: number, room: number): Run {
  const row = from(rows, r * 13.7);
  const { ends, colors } = row;
  const first = Math.floor(((r * 91.3) % 1) * (colors.length - 1));
  const wide = (end: number) => (ends[end]! - ends[first]!) * PRINT_ACROSS;
  let end = first + 1;
  while (end < colors.length && wide(end + 1) <= room) end++;
  return { row, first, end, wide: wide(end) };
}

const frontOf = ({ kind }: PrintRow, r: number): Printed => from(kind === 'magazine' ? PRINTS.magazines : kind === 'record' ? PRINTS.sleeves : PRINTS.covers, r);

/** Books standing side by side from x = 0, their feet at y = 0 and their spines at z = 0. The last one shows its cover to the right. `skip`: sides of the paper nobody sees. */
function block(w: MeshWriter, { row, first, end, wide }: Run, high: number, cover?: Printed, skip = 'bklrf'): void {
  const { sheet, deep, colors, ends, v, top } = row;
  const [u0, u1] = [ends[first]!, ends[end]!];
  w.surface(Mat.plastic, colors[first]!, { wear: 0.2 }).box(0, 0, -deep, wide, high, 0, 'bkrt');
  w.surface(Mat.plastic, cover?.color ?? colors[end - 1]!, { wear: 0.2 }).box(0, 0, -deep, wide, high, 0, 'bklft');
  w.surface(Mat.fabric, PAPER, { wear: 0.3 }).box(0, 0, -deep, wide, high, 0, skip);
  w.print({ sheet, uv: [u0, v[0]!, u1, v[1]!] }, 0, 0, wide, high);
  w.push().translate(0, high, 0).rotate('x', flat).print({ sheet, uv: [u0, top[0]!, u1, top[1]!] }, 0, 0, wide, deep).pop();
  if (cover) w.push().translate(wide, 0, 0).rotate('y', Math.PI / 2).print(cover, 0, 0, deep, high).pop();
}

/** Books lying on each other up to about `high`, spines to the front, their middle at x. */
export function pile(w: MeshWriter, x: number, y: number, z: number, high: number, r: number, rows: readonly PrintRow[] = ALL): void {
  w.stream('detail');
  for (let [h, k] = [0, 0]; k < 4 && h < high - 0.012; k++) {
    const q = (r * (5.3 + k * 2.9) + k * 0.37) % 1;
    const run = runOf(rows, q, Math.min(high - h, 0.03 + q * 0.06));
    const long = run.row.high;
    w.push().translate(x + (q - 0.5) * 0.03, y + h, z - ((q * 7) % 1) * 0.02).rotate('y', (((q * 3.7) % 1) - 0.5) * 0.3).translate(long / 2, 0, 0).rotate('z', Math.PI / 2);
    block(w, run, long, frontOf(run.row, q * 5.1));
    w.pop();
    h += run.wide;
  }
}

/** A shelf or counter from x0 to x1 the way it ends up: rows, some leaning, a few piles and gaps. `room`: height above it. */
export function bookRow(w: MeshWriter, x0: number, x1: number, y: number, room: number, z: number, pick: Pick, rows: readonly PrintRow[] = ALL): void {
  const fits = rows.filter((r) => r.high < room - 0.012);
  let [x, held] = [x0, false];
  w.stream('detail');
  for (let k = 0; x < x1 - 0.03 && k < 40; k++) {
    const [a, b] = [pick(k * 2 + 200), pick(k * 2 + 201)];
    const left = x1 - x;
    if (held && a < 0.09) {
      x += 0.03 + b * 0.07;
      held = false;
      continue;
    }
    if (a > 0.87 && left > 0.27) {
      pile(w, x + 0.125, y, z - 0.01, Math.min(room - 0.03, 0.07 + b * 0.13), b, fits.filter((r) => r.high < 0.25));
      x += 0.26;
      held = false;
      continue;
    }
    const lean = held && a > 0.72 ? 0.14 + b * 0.2 : 0;
    const run = runOf(fits, b, Math.min(left, lean ? 0.045 : 0.05 + a * 0.15));
    const high = Math.min(room - 0.01, run.row.high * (0.95 + a * 0.08));
    const takes = Math.sin(lean) * high + Math.cos(lean) * run.wide + 0.002;
    if (takes > left) break;
    w.push().translate(x + Math.sin(lean) * high, y, z - 0.008 - b * 0.022).rotate('z', lean);
    block(w, run, high, frontOf(run.row, a * 7.7));
    w.pop();
    x += takes;
    held = !lean;
  }
}

/** One with its front to the street, leaning back by `tilt`; x is its middle, `thick` how many lie behind it. */
export function faceOut(w: MeshWriter, print: Printed, x: number, y: number, z: number, tilt = 0.2, thick = 0.008, scale = 1): void {
  const [wide, high] = [print.size[0]! * scale, print.size[1]! * scale];
  w.stream('detail').push().translate(x - wide / 2, y, z).rotate('x', -tilt);
  w.surface(Mat.plastic, print.color, { wear: 0.2 }).box(0, 0, -thick, wide, high, 0, 'bkt').surface(Mat.fabric, PAPER, { wear: 0.3 }).box(0, 0, -thick, wide, high, 0, 'bklrf');
  w.print(print, 0, 0, wide, high).pop();
}

/** Open box of four boards, its near left corner at x, z. */
export function openBox(w: MeshWriter, x: number, y: number, z: number, wide: number, deep: number, high: number, t = 0.01): void {
  w.box(x, y, z - t, x + wide, y + high, z, 'b').box(x, y, z - deep, x + wide, y + high, z - deep + t, 'b');
  w.box(x, y, z - deep + t, x + t, y + high, z - t, 'bkf').box(x + wide - t, y, z - deep + t, x + wide, y + high, z - t, 'bkf');
}

/** Paperbacks in a box, spines up, to be read by whoever bends over them. */
export function spineBox(w: MeshWriter, x: number, y: number, z: number, wide: number, pick: Pick, k0: number, wood = 0x9a8260): void {
  const rows = PAPERBACKS.filter((r) => r.high < 0.19);
  w.stream('detail').surface(Mat.plywood, wood, { wear: 0.8 });
  openBox(w, x, y, z, wide, 0.215, 0.1);
  for (let [q, k] = [x + 0.012, 0]; q < x + wide - 0.03 && k < 12; k++) {
    const r = pick(k0 + k);
    const run = runOf(rows, r, Math.min(x + wide - 0.012 - q, 0.05 + r * 0.12));
    if (q + run.wide > x + wide - 0.01) break;
    w.push().translate(q, y + run.row.deep + 0.006, z - 0.013 - r * 0.01).rotate('x', flat);
    block(w, run, run.row.high, undefined, 'klrf');
    w.pop();
    q += run.wide + 0.001;
  }
}

/** Crate of records to flick through. */
export function recordBox(w: MeshWriter, x: number, y: number, z: number, r: number, color: number): void {
  w.stream('detail').surface(Mat.plywood, color, { wear: 0.8 });
  openBox(w, x, y, z, 0.35, 0.37, 0.2, 0.012);
  const open = 2 + Math.floor(r * 3);
  for (let i = 0; i < 6; i++) {
    const q = (r * (3.1 + i * 1.7) + i * 0.29) % 1;
    const thick = 0.012 + q * 0.016;
    const front = i < open;
    const [base, tilt] = front ? [z - 0.02 - i * 0.026, -0.06 + i * 0.015] : [z - 0.09 - i * 0.042, 0.16 - i * 0.012];
    const print = from(PRINTS.sleeves, r * 7.3 + i * 0.29);
    w.push().translate(x + 0.0175 + (q - 0.5) * 0.006, y + 0.005 + (i === open ? 0.02 : 0), base).rotate('x', -tilt);
    w.surface(Mat.plastic, print.color, { wear: 0.2 }).box(0, 0, -thick, 0.315, 0.315, 0, 'bkt').surface(Mat.fabric, PAPER, { wear: 0.3 }).box(0, 0, -thick, 0.315, 0.315, 0, 'bklrf');
    w.print(print, 0, 0, 0.315, 0.315);
    const u = q * 0.9;
    w.push().translate(0, 0.315, 0).rotate('x', flat).rotate('z', Math.PI / 2).print({ sheet: RECORDS.sheet, uv: [u, RECORDS.top[0]!, u + thick / PRINT_ACROSS, RECORDS.top[1]!] }, 0, -0.315, thick, 0).pop();
    w.pop();
  }
}
