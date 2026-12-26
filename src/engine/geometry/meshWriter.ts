import { BufferAttribute, BufferGeometry, Matrix4, Quaternion } from 'three/webgpu';
import type { Wall } from '../../model';
import type { Print } from '../materials/prints';
import { type Light, type LightKind, usefulRange } from '../lights/light';
import type { PropName, PropRef } from '../props/catalog';
import { kit, type RunKit } from '../props/runs';

/**
 * Surface ids understood by the city material: scanned materials at true scale unless noted. UVs are in metres, u along the
 * wall (or the grain, or the ribs' normal), v up. Flat faces are re-anchored to the world, so only their direction matters.
 * The tint is paint or pigment: it fades, chips and stains; white shows the scan as photographed.
 */
export const Mat = {
  /** Plain cast concrete, weathered. */
  concrete: 0,
  /** Large precast panels with joints. */
  panel: 1,
  /** Small square ceramic tiles, 5 cm. */
  tile: 2,
  /** Rough render. */
  stucco: 3,
  /** Painted sheet steel, clean to lightly chipped. */
  metal: 4,
  /** Painted corrugated iron; ribs run along v. */
  corrugated: 5,
  /** Bare rusted steel plate. */
  rust: 6,
  /** Dark bare or blackened steel. */
  darkMetal: 7,
  /** Horizontal boards along u; narrow faces become solid timber by themselves. */
  wood: 8,
  /** Grey Japanese roof tiles, courses along u. */
  roofTile: 9,
  asphalt: 10,
  /** Concrete pavers. */
  paving: 11,
  /** Bar grating. Opaque. */
  grate: 12,
  plastic: 13,
  /** Woven cloth: awnings, noren, laundry. */
  fabric: 14,
  soil: 15,
  /** Dark coated curtain wall with mullions, uv in metres with floors every 3.4; now and then a lit office floor behind. */
  glass: 16,
  /**
   * Home or workshop behind glass, frame included. uv 0..1 across the opening; its size comes from the world. The seed picks the room,
   * its lamps and curtains; higher seeds are lit for more of the night, and any glow keeps the light on. The tint paints the frame.
   */
  window: 17,
  /** Drawn or set sign, see `signFace`; painted at glow 0. Seed of a drawn one: above 0.86 it blinks. */
  sign: 18,
  /** Bare neon tube or LED strip in the tint colour; in the stream `holo`, the shine around one. */
  neon: 19,
  /** Animated LED advert. uv 0..1; seed from screenSeed(). */
  screen: 20,
  /** Leaves and grass; use the 'foliage' stream. uv 0..1 on a leaf card, v = 0 at the stem; seed from leafSeed(). */
  leaf: 21,
  /** Diagonal hazard paint on steel. */
  hazard: 22,
  /** Rough rock. */
  rock: 23,
  /** Tree trunks and limbs; v runs along them. */
  bark: 24,
  /** One solid piece of weathered timber, grain along u. */
  timber: 25,
  /** Concrete cast against boards or panels, with tie holes. */
  castConcrete: 26,
  /** Concrete streaked black by decades of rain. */
  stainedConcrete: 27,
  /** Concrete with moss and algae. */
  mossConcrete: 28,
  /** Smooth painted plaster, faded and patchy. */
  plaster: 29,
  /** Paint and plaster peeling off the wall in sheets. */
  peelingPlaster: 30,
  brick: 31,
  /** Brick under old paint. */
  paintedBrick: 32,
  /** Mosaic tile, 2 cm. */
  mosaic: 33,
  /** Glazed oblong tile: kitchens, stations, bath houses. */
  whiteTile: 34,
  /** Old square wall tile with black joints. */
  grimyTile: 35,
  /** Corrugated iron eaten by rust; ribs run along v. */
  rustCorrugated: 36,
  /** Trapezoidal cladding sheet; ribs run along v. */
  boxProfile: 37,
  /** Side of a shipping container; ribs run along v. */
  container: 38,
  /** Roller shutter; slats run along u. */
  shutter: 39,
  /** Heavily chipped paint over rusting steel. */
  chippedPaint: 40,
  /** Galvanised steel: ducts, AC housings, brackets. */
  galvanised: 41,
  /** Steel tread plate. */
  diamondPlate: 42,
  /** Dark weathered boards, upright: they run along v. */
  planks: 43,
  /** Boards under flaking paint, upright. */
  paintedWood: 44,
  /** Charred Japanese cladding: lapped boards along u, held down by battens. */
  timberWall: 45,
  plywood: 46,
  /** Clay roof tiles, courses along u. */
  clayTile: 47,
  /** Bitumen or gravel flat roof. */
  bitumen: 48,
  crackedAsphalt: 49,
  /** Large natural stone slabs. */
  stonePaving: 50,
  /** Small stone setts. */
  cobble: 51,
  terrazzo: 52,
  /** Polished dark granite. */
  polishedStone: 53,
  marble: 54,
  moss: 55,
  /** Tarpaulin or canvas sheet. */
  tarp: 56,
  leather: 57,
  rubber: 58,
  gravel: 59,
  /** Brushed stainless steel: fins, counters, lift doors. */
  steel: 60,
  /** Chromium plate. */
  chrome: 61,
  /** Cast concrete floor, trowelled and worn. */
  concreteFloor: 62,
  /** Stained suspended ceiling panels, 60 cm. */
  ceiling: 63,
  /** Bricks of glazed tile, 4 × 13 cm, and mosaic of 4.5 cm: the tint is the glaze. */
  glazedTile: 64,
  glazedMosaic: 65,
  /** Plate glass before a deep, bright shop with goods and people. Used like `window`; start it 0–0.6 m above the floor. */
  shopWindow: 80,
  /** Etched or film-covered glass. Used like `window`. */
  glassFrosted: 81,
  /** Glass blocks, uv in metres, lit from behind in a mix of the tint and the room's own lamp. */
  glassBlock: 82,
  /** Dirty greenhouse glazing with wet plants behind, uv in metres; the tint is the colour of the lamps. */
  glasshouse: 83,
  /** Glass under coloured film, a bar or a karaoke box behind it. Used like `window`; the tint is the film and the light through it. */
  glassDyed: 84,
  /** Drawing in bent glass seen against its wall; see `bentGlass()`. Stream `holo`. */
  neonArt: 85,
} as const;
export type MatId = (typeof Mat)[keyof typeof Mat];

/** core: walls, roofs, signs. detail: clutter, dropped from reflections and at distance. foliage: two-sided cut-outs. decal: written by `decal()`. holo: glass, neon and shine, laid over the rest. */
export const STREAMS = ['core', 'detail', 'foliage', 'decal', 'holo'] as const;
export type Stream = (typeof STREAMS)[number];
/** Streams that cast shadows. */
export const castsShadow = (s: Stream): boolean => s !== 'holo' && s !== 'decal';

/**
 * Marks laid over a surface. Sizes are typical; anything goes. Runs start at the top edge and fade towards the bottom.
 * Tint colours the paint, paper or ink where there is any; leave it out for the natural colour.
 */
export const DECALS = [
  /** Dark water streaks below a ledge, sill or vent. 0.3–2 m wide, 1–4 m tall. */
  'leak',
  /** Rust run below a fixing. 0.1–0.6 m wide, 0.5–3 m tall. */
  'rust',
  /** Hairline cracks, 1–3 m. */
  'crack',
  /** Filled patch: mortar on walls, fresh bitumen on roads. */
  'patch',
  /** Oil and fuel on the ground, 0.3–2 m. */
  'oil',
  /** Pair of tyre marks along y. 1.6 m wide, 2–6 m long. */
  'tyre',
  /** Pasted poster, creased. 0.6 × 0.85 m. */
  'poster',
  /** Layers of torn flyers and paste. 0.4–1.5 m. */
  'flyers',
  /** Cluster of small stickers. 0.3–0.6 m. */
  'stickers',
  /** Spray-can tag, 0.5–2 m wide. */
  'tag',
  /** Worn painted stripe filling the rectangle: lane line, kerb edge. */
  'line',
  /** Zebra bars, each 0.45 m wide, along y. */
  'crossing',
  /** Straight-ahead arrow pointing at +y. 0.9 × 3 m. */
  'arrow',
  /** 止まれ, read from −y. 1.6 × 3 m. */
  'stop',
  /** Soot and grease around a drain or vent. */
  'grime',
  /** Hand marks and scuffs at 0.8–1.4 m beside a door. */
  'hands',
  /** Moss creeping out of joints. */
  'moss',
  /** Water standing where the ground sags, 0.5–4 m; dries with the weather. */
  'puddle',
  /** Printed goods: use `print()`. */
  'print',
] as const;
export type DecalKind = (typeof DECALS)[number];

export interface DecalOptions {
  tint?: number;
  /** 0..1, picks the variant. */
  seed?: number;
  opacity?: number;
}

export interface SurfaceOptions {
  /** 0..1, squared and scaled ×32 by the material. */
  glow?: number;
  /** 0..1 variation: window occupants, sign flicker, advert choice. */
  seed?: number;
  /** 0 factory-new → 1 ruined. */
  wear?: number;
}

type V3 = readonly [number, number, number];
type Row3 = [number, number, number, number, number, number, number, number, number, number, number, number];
/** Height of a decal above its surface, metres; the material adds depth bias for the distance. */
const DECAL_LIFT = 0.004;
/** The same for goods a few centimetres wide. */
const PRINT_LIFT = 0.0012;
/** Square metres that nobody sees. */
const SLIVER = 1e-9;
const basis = new Matrix4();
const turn = new Quaternion();
/** Narrow wooden faces are single timbers, not boarding. */
const isTimber = (w: number, h: number): boolean => Math.min(w, h) < 0.36 || (Math.min(w, h) < 0.8 && Math.max(w, h) > 4 * Math.min(w, h));

/** Growable vertex streams, split by attribute so that merging is a plain memory copy. */
class Buf {
  position = new Float32Array(3072);
  uv = new Float32Array(2048);
  normal = new Uint32Array(1024);
  tint = new Uint32Array(1024);
  data = new Uint32Array(1024);
  part = new Uint32Array(1024);
  index = new Uint32Array(3072);
  count = 0;
  indices = 0;

  growVertices(): void {
    this.position = grown(this.position);
    this.uv = grown(this.uv);
    this.normal = grown(this.normal);
    this.tint = grown(this.tint);
    this.data = grown(this.data);
    this.part = grown(this.part);
  }

  tri(a: number, b: number, c: number): void {
    if (this.indices + 3 > this.index.length) this.index = grown(this.index);
    this.index[this.indices++] = a;
    this.index[this.indices++] = b;
    this.index[this.indices++] = c;
  }
}

function grown<T extends Float32Array | Uint32Array>(a: T): T {
  const next = new (a.constructor as new (n: number) => T)(a.length * 2);
  next.set(a);
  return next;
}

/** Finished vertex data of one room, cheap to concatenate into chunks. */
export interface MeshChunk {
  vertices: number;
  position: Float32Array;
  uv: Float32Array;
  /** i8×4 normalised, packed. */
  normal: Uint32Array;
  /** u8×4 normalised, packed. */
  tint: Uint32Array;
  /** u8×4 normalised, packed. */
  data: Uint32Array;
  /** Part id (cell * LEVELS + level) per vertex, for pop-in animation. */
  part: Uint32Array;
  index: Uint32Array;
}

/** Named point recorded beside the mesh: `dx, dz` is the frame's outward direction. */
export interface Anchor {
  kind: AnchorKind;
  part: number;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  size: number;
  color: number;
}
/**
 * steam … sparks feed the weather particles; door … drop tell life where to go. People sit on a `seat`, stand and look at a
 * `counter` from its front, serve at a `stall`, wait in a `queue`, `lean` on something, take `shelter`, stand in a ring of `smokers`, look on
 * at a `game`, wait at a `stop` for the bus or the ferry and set goods down at a `drop`, all of them facing outwards.
 * terrace: room to stand on a roof or a balcony, `size` metres from the edge it faces. rail: the same with something to lean on right before it.
 * window: one that somebody can lean out of, its sill `size` above their feet.
 * hall: room to stand behind a glass front, turned from the street by `size` radians.
 * back: a wall flat enough to lean on, seen from the street.
 * berth: room for a boat along the quay, rocks: none. landing: top of steps to the water. A `block` is in everybody's way, `size` metres around;
 * its outward direction leads past it. A `solid` is a part, `size` metres around, of whatever else stands on a street.
 */
export type AnchorKind =
  | 'steam' | 'mist' | 'smoke' | 'flame' | 'sparks'
  | 'door' | 'lamp' | 'perch' | 'seat' | 'counter' | 'stall' | 'queue' | 'lean' | 'shelter' | 'smokers' | 'game' | 'stop' | 'drop'
  | 'berth' | 'rocks' | 'landing' | 'block' | 'solid' | 'guard' | 'terrace' | 'rail' | 'window' | 'hall' | 'back';

export interface Emitter {
  x: number;
  y: number;
  z: number;
  /** Linear RGB × power. */
  r: number;
  g: number;
  b: number;
  /** 0 always on; 1 follows night; 2 flickers. */
  mode: number;
  /** Stands for a `Light`, which lights surfaces up to this many metres directly: only what lies beyond, and its bounce, count. */
  reach?: number;
  /** Shines down only. */
  hooded?: boolean;
}

interface PropOptions {
  /** Turn about the frame's vertical, radians. */
  yaw?: number;
  scale?: number;
  tint?: number;
  seed?: number;
  wear?: number;
  /** Lit bulbs, tubes and panels: 1 is a normal lamp. Add a light() for what it throws on its surroundings. */
  glow?: number;
  mode?: 0 | 1 | 2;
}
type RunOptions = Omit<PropOptions, 'yaw' | 'scale' | 'glow' | 'mode'>;

export interface LightOptions {
  color: number;
  /** Candela (point, spot) or nits (rect, tube). */
  power: number;
  /** Local axis a spot points along or a rect faces. Default: out of the wall for rects, down otherwise. */
  dir?: V3;
  /** Local axis of a rect's width or a tube's length. Default: local x. */
  along?: V3;
  /** Default: as far as it is of use. */
  range?: number;
  angle?: number;
  /** Spot profile: 0 street lantern → 1 reflector bulb. */
  core?: number;
  w?: number;
  h?: number;
  mode?: Light['mode'];
  shadow?: number;
}

/** Everything drawn since the last `finish()`. */
export interface Drawing {
  chunks: Partial<Record<Stream, MeshChunk>>;
  emitters: Emitter[];
  anchors: Anchor[];
  props: PropRef[];
  lights: Light[];
}

const srgb = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** Linear RGB triple from a hex colour. */
export const linear = (hex: number): [number, number, number] => [srgb(((hex >> 16) & 255) / 255), srgb(((hex >> 8) & 255) / 255), srgb((hex & 255) / 255)];

/**
 * Immediate-mode geometry builder. Set a frame (local x right, y up, z out of the wall), a surface,
 * then draw. All coordinates below are local to the frame.
 */
export class MeshWriter {
  private bufs: Record<Stream, Buf> = { core: new Buf(), detail: new Buf(), foliage: new Buf(), decal: new Buf(), holo: new Buf() };
  private buf = this.bufs.core;
  private readonly o = [0, 0, 0];
  private readonly ax = [1, 0, 0];
  private readonly ay = [0, 1, 0];
  private readonly az = [0, 0, 1];
  private readonly stack: number[][] = [];
  private tint = 0x00ffffff;
  private data = 0xff000000;
  /** Part id stamped on every vertex. */
  part = 0;
  /** Number of the next sign, see `signOf`, and what the signs of the room so far say. */
  readonly signs = { next: 0, names: new Set<string>() };
  readonly emitters: Emitter[] = [];
  readonly anchors: Anchor[] = [];
  readonly props: PropRef[] = [];
  readonly lights: Light[] = [];

  stream(s: Stream): this {
    this.buf = this.bufs[s];
    return this;
  }

  surface(mat: MatId, color: number, opt: SurfaceOptions = {}): this {
    this.tint = ((color >> 16) & 255) | (color & 0xff00) | ((color & 255) << 16) | (byte(opt.glow ?? 0) << 24);
    this.data = mat | (byte(opt.seed ?? 0) << 8) | (byte(opt.wear ?? 0.4) << 16) | (255 << 24);
    return this;
  }

  /**
   * Drawing `art` in bent glass, on a quad `STAND` before the wall with uv 0..1 across the drawing's square. `more`: 0 sound, 1–4 the group that is
   * dead, 5–8 that stutters, 9 no longer moves; for bands how many `BAND_STEPS` they are long, uv from their middle; for rods and rings their size.
   */
  bentGlass(art: number, more: number, color: number, glow: number, seed: number): this {
    this.stream('holo').surface(Mat.neonArt, color, { glow, seed });
    this.data = (this.data & 0xffff) | (art << 16) | (more << 24);
    return this;
  }

  /** Frame with vertical y: origin plus the horizontal direction of local x. Local z = x × y. */
  frame(ox: number, oy: number, oz: number, rx = 1, rz = 0): this {
    this.o[0] = ox;
    this.o[1] = oy;
    this.o[2] = oz;
    this.setAxes(rx, 0, rz, 0, 1, 0, -rz, 0, rx);
    return this;
  }

  private setAxes(xx: number, xy: number, xz: number, yx: number, yy: number, yz: number, zx: number, zy: number, zz: number): void {
    const { ax, ay, az } = this;
    ax[0] = xx;
    ax[1] = xy;
    ax[2] = xz;
    ay[0] = yx;
    ay[1] = yy;
    ay[2] = yz;
    az[0] = zx;
    az[1] = zy;
    az[2] = zz;
  }

  wallFrame(w: Wall): this {
    return this.frame(w.lx, w.y0, w.lz, w.rx, w.rz);
  }

  push(): this {
    this.stack.push([...this.o, ...this.ax, ...this.ay, ...this.az]);
    return this;
  }

  pop(): this {
    const s = this.stack.pop()!;
    for (let i = 0; i < 3; i++) {
      this.o[i] = s[i]!;
      this.ax[i] = s[3 + i]!;
      this.ay[i] = s[6 + i]!;
      this.az[i] = s[9 + i]!;
    }
    return this;
  }

  translate(x: number, y: number, z: number): this {
    const p = this.point(x, y, z);
    this.o[0] = p[0];
    this.o[1] = p[1];
    this.o[2] = p[2];
    return this;
  }

  /** Rotate the frame about its local axis. */
  rotate(axis: 'x' | 'y' | 'z', angle: number): this {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const [u, v] = axis === 'x' ? [this.ay, this.az] : axis === 'y' ? [this.az, this.ax] : [this.ax, this.ay];
    for (let i = 0; i < 3; i++) {
      const a = u[i]!;
      const b = v[i]!;
      u[i] = a * c + b * s;
      v[i] = b * c - a * s;
    }
    return this;
  }

  /** Local → world. */
  point(x: number, y: number, z: number): [number, number, number] {
    const { o, ax, ay, az } = this;
    return [
      o[0]! + ax[0]! * x + ay[0]! * y + az[0]! * z,
      o[1]! + ax[1]! * x + ay[1]! * y + az[1]! * z,
      o[2]! + ax[2]! * x + ay[2]! * y + az[2]! * z,
    ];
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const b = this.buf;
    const i = b.count;
    if (i >= b.normal.length) b.growVertices();
    const { o, ax, ay, az } = this;
    const p = i * 3;
    b.position[p] = o[0]! + ax[0]! * x + ay[0]! * y + az[0]! * z;
    b.position[p + 1] = o[1]! + ax[1]! * x + ay[1]! * y + az[1]! * z;
    b.position[p + 2] = o[2]! + ax[2]! * x + ay[2]! * y + az[2]! * z;
    const k = 127 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    const wx = Math.round((ax[0]! * nx + ay[0]! * ny + az[0]! * nz) * k);
    const wy = Math.round((ax[1]! * nx + ay[1]! * ny + az[1]! * nz) * k);
    const wz = Math.round((ax[2]! * nx + ay[2]! * ny + az[2]! * nz) * k);
    b.normal[i] = (wx & 255) | ((wy & 255) << 8) | ((wz & 255) << 16);
    b.uv[i * 2] = u;
    b.uv[i * 2 + 1] = v;
    b.tint[i] = this.tint;
    b.data[i] = this.data;
    b.part[i] = this.part;
    return b.count++;
  }

  tri(a: number, b: number, c: number): void {
    this.buf.tri(a, b, c);
  }

  /** The same unless it has no area or turns its back to the normal at `a`: for strips that pinch and fold. */
  facing(a: number, b: number, c: number): void {
    const { position: p, normal } = this.buf;
    const [i, j, k] = [a * 3, b * 3, c * 3];
    const [ux, uy, uz] = [p[j]! - p[i]!, p[j + 1]! - p[i + 1]!, p[j + 2]! - p[i + 2]!];
    const [vx, vy, vz] = [p[k]! - p[i]!, p[k + 1]! - p[i + 1]!, p[k + 2]! - p[i + 2]!];
    const n = normal[a]!;
    const along = (uy * vz - uz * vy) * ((n << 24) >> 24) + (uz * vx - ux * vz) * ((n << 16) >> 24) + (ux * vy - uy * vx) * ((n << 8) >> 24);
    if (along > SLIVER * 127) this.buf.tri(a, b, c);
  }

  /** Counter-clockwise quad seen from its front. Default uv in metres from the first corner. */
  quad(a: V3, b: V3, c: V3, d: V3, uv?: readonly [number, number, number, number]): this {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]] as const;
    let nx = e1[1] * e2[2] - e1[2] * e2[1];
    let ny = e1[2] * e2[0] - e1[0] * e2[2];
    let nz = e1[0] * e2[1] - e1[1] * e2[0];
    let l = Math.hypot(nx, ny, nz);
    if (l < SLIVER) {
      // Two corners in one place leave a triangle, whose plane shows at the corner across.
      [nx, ny, nz] = cross([d[0] - c[0], d[1] - c[1], d[2] - c[2]], [b[0] - c[0], b[1] - c[1], b[2] - c[2]]);
      l = Math.hypot(nx, ny, nz);
      if (l < SLIVER) return this;
    }
    nx /= l;
    ny /= l;
    nz /= l;
    const [u0, v0, u1, v1] = uv ?? [0, 0, Math.hypot(...e1), Math.hypot(...e2)];
    if ((this.data & 255) === Mat.wood && isTimber(Math.abs(u1 - u0), Math.abs(v1 - v0))) return this.timber([a, b, c, d], [nx, ny, nz], [u0, v0, u1, v1]);
    const i = this.vertex(...a, nx, ny, nz, u0, v0);
    this.vertex(...b, nx, ny, nz, u1, v0);
    this.vertex(...c, nx, ny, nz, u1, v1);
    this.vertex(...d, nx, ny, nz, u0, v1);
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
    return this;
  }

  /** Posts, beams and slats are one piece of wood each, grain along the length. */
  private timber(corners: readonly V3[], n: V3, [u0, v0, u1, v1]: readonly [number, number, number, number]): this {
    const upright = Math.abs(v1 - v0) > Math.abs(u1 - u0);
    const half = Math.min(Math.abs(u1 - u0), Math.abs(v1 - v0)) / 2;
    const [from, to] = upright ? [v0, v1] : [u0, u1];
    const i = this.buf.count;
    const { data } = this;
    this.data = (data & ~255) | Mat.timber;
    corners.forEach((p, k) => {
      const right = k === 1 || k === 2;
      const top = k > 1;
      this.vertex(...p, ...n, (upright ? top : right) ? to : from, (upright ? right : top) ? half : -half);
    });
    this.data = data;
    this.tri(i, i + 1, i + 2);
    this.tri(i, i + 2, i + 3);
    return this;
  }

  /** Rectangle in the wall plane at depth z, facing out. */
  rect(x0: number, y0: number, x1: number, y1: number, z = 0, uv: readonly [number, number, number, number] = [x0, y0, x1, y1]): this {
    return this.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uv);
  }

  /** Mark the wall plane at depth z, over whatever is drawn there. The current stream and surface stay as they are. */
  decal(kind: DecalKind, x0: number, y0: number, x1: number, y1: number, z = 0, options?: DecalOptions): this {
    const f = z + DECAL_LIFT;
    return this.marked(kind, options, () => this.quad([x0, y0, f], [x1, y0, f], [x1, y1, f], [x0, y1, f], [0, 0, 1, 1]));
  }

  /** Printed matter of PRINTS on the wall plane at depth z, over the thing it is printed on. Tint fades it. */
  print({ sheet, uv: [u0, v0, u1, v1] }: Pick<Print, 'sheet' | 'uv'>, x0: number, y0: number, x1: number, y1: number, z = 0, tint = 0xffffff): this {
    return this.marked('print', { tint, seed: sheet / 255 }, () => this.rect(x0, y0, x1, y1, z + PRINT_LIFT, [u0!, v0!, u1!, v1!]));
  }

  /** Mark the ground at height y. The picture stands upright seen from +z. */
  groundDecal(kind: DecalKind, x0: number, z0: number, x1: number, z1: number, y = 0, options?: DecalOptions): this {
    const f = y + DECAL_LIFT;
    return this.marked(kind, options, () => this.quad([x0, f, z1], [x1, f, z1], [x1, f, z0], [x0, f, z0], [0, 0, 1, 1]));
  }

  /** Whatever `draw` adds is a mark: on curved or uneven ground, lay it a few millimetres above, with uv 0..1 across the mark. */
  marked(kind: DecalKind, { tint = 0xffffff, seed = 0.5, opacity = 1 }: DecalOptions = {}, draw: () => void): this {
    const { buf, tint: color, data } = this;
    this.stream('decal').surface(DECALS.indexOf(kind) as MatId, tint, { seed, glow: opacity });
    draw();
    this.buf = buf;
    this.tint = color;
    this.data = data;
    return this;
  }

  /** Axis-aligned box between two local corners. `skip` omits faces: any of 'l r b t k f' (left, right, bottom, top, back, front). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'k'): this {
    if (!skip.includes('f')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, x1, y1]);
    if (!skip.includes('k')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, x1, y1]);
    if (!skip.includes('l')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [z0, y0, z1, y1]);
    if (!skip.includes('r')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [z0, y0, z1, y1]);
    if (!skip.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [x0, z0, x1, z1]);
    if (!skip.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, z0, x1, z1]);
    return this;
  }

  /** Box whose edges read as rounded over `b` metres: bevel strips shaded from one face's normal to the next, and worn first. */
  bevelBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b = 0.04): this {
    const h = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] as const;
    b = Math.min(b, h[0] * 0.9, h[1] * 0.9, h[2] * 0.9);
    this.push().translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    /** Corner u, v of the flat part of face s on axis ax. */
    const at = (ax: number, s: number, u: number, v: number): V3 => {
      const p: [number, number, number] = [0, 0, 0];
      p[ax] = s * h[ax]!;
      p[(ax + 1) % 3] = u * (h[(ax + 1) % 3]! - b);
      p[(ax + 2) % 3] = v * (h[(ax + 2) % 3]! - b);
      return p;
    };
    const soft = (ax: number, s: number, u: number, v: number): number => {
      const n: [number, number, number] = [0, 0, 0];
      n[ax] = s;
      const p = at(ax, s, u, v);
      return this.vertex(...p, ...n, p[(ax + 1) % 3]!, p[(ax + 2) % 3]!);
    };
    const { data } = this;
    for (let ax = 0; ax < 3; ax++) for (const s of [1, -1]) this.quad(at(ax, s, -s, -1), at(ax, s, s, -1), at(ax, s, s, 1), at(ax, s, -s, 1));
    this.data = (data & ~0xff0000) | (Math.min(255, ((data >>> 16) & 255) + 100) << 16);
    for (let ax = 0; ax < 3; ax++)
      for (const s of [1, -1])
        for (const t of [1, -1]) {
          // Between face s of this axis and face t of the next.
          const i = soft(ax, s, t, -1);
          soft(ax, s, t, 1);
          soft((ax + 1) % 3, t, 1, s);
          soft((ax + 1) % 3, t, -1, s);
          if (s * t > 0) this.tri(i, i + 3, i + 2), this.tri(i, i + 2, i + 1);
          else this.tri(i, i + 1, i + 2), this.tri(i, i + 2, i + 3);
        }
    for (const sx of [1, -1])
      for (const sy of [1, -1])
        for (const sz of [1, -1]) {
          const i = soft(0, sx, sy, sz);
          soft(1, sy, sz, sx);
          soft(2, sz, sx, sy);
          if (sx * sy * sz > 0) this.tri(i, i + 1, i + 2);
          else this.tri(i, i + 2, i + 1);
        }
    this.data = data;
    return this.pop();
  }

  /** Turn a profile of [radius, height] points, bottom to top, about the local vertical through x, z. Bends under 40° are shaded round. */
  lathe(x: number, z: number, profile: readonly (readonly [number, number])[], seg = 16): this {
    const rows = shaded(profile);
    const widest = Math.max(...profile.map(([r]) => r)) * Math.PI * 2;
    return this.sheet(rows, seg, ({ p, n }, t, run) => {
      const [c, s] = [Math.cos(t * Math.PI * 2), Math.sin(t * Math.PI * 2)];
      return this.vertex(x + c * p[0], p[1], z + s * p[0], c * n[0], n[1], s * n[0], t * widest, run);
    });
  }

  private sheet(rows: readonly ProfilePoint[][], seg: number, put: (q: ProfilePoint, t: number, run: number) => void): this {
    let run = 0;
    for (const [a, b] of rows as [ProfilePoint, ProfilePoint][]) {
      const base = this.buf.count;
      const next = run + Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]);
      for (let i = 0; i <= seg; i++) {
        put(a, i / seg, run);
        put(b, i / seg, next);
      }
      for (let k = base; k < base + seg * 2; k += 2) {
        this.tri(k, k + 1, k + 3);
        this.tri(k, k + 3, k + 2);
      }
      run = next;
    }
    return this;
  }

  /** Vertical (local y) cylinder or cone, smooth-shaded. */
  cylinder(x: number, y0: number, z: number, y1: number, r0: number, r1 = r0, seg = 10, caps: 'none' | 'top' | 'both' = 'top'): this {
    const base = this.buf.count;
    const slope = (r0 - r1) / Math.max(1e-4, y1 - y0);
    const nl = Math.hypot(1, slope);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
      this.vertex(x + c * r0, y0, z + s * r0, c / nl, slope / nl, s / nl, u, y0);
      this.vertex(x + c * r1, y1, z + s * r1, c / nl, slope / nl, s / nl, u, y1);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      this.tri(k, k + 1, k + 3);
      this.tri(k, k + 3, k + 2);
    }
    if (caps !== 'none' && r1 > 1e-3) this.disc(x, y1, z, r1, 1, seg);
    if (caps === 'both' && r0 > 1e-3) this.disc(x, y0, z, r0, -1, seg);
    return this;
  }

  private disc(x: number, y: number, z: number, r: number, up: 1 | -1, seg: number): void {
    const c = this.vertex(x, y, z, 0, up, 0, 0, 0);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      this.vertex(x + Math.cos(a) * r, y, z + Math.sin(a) * r, 0, up, 0, Math.cos(a) * r, Math.sin(a) * r);
    }
    for (let i = 0; i < seg; i++) {
      if (up > 0) this.tri(c, c + 2 + i, c + 1 + i);
      else this.tri(c, c + 1 + i, c + 2 + i);
    }
  }

  /** Round tube along a local-space polyline: pipes, cables, neon tubing, railings. */
  tube(path: readonly V3[], r: number, seg = 6): this {
    return this.sweep(path, () => r, seg, (_, angle) => angle * r);
  }

  /** Air that shines around a tube of neon, `r` wide; for the surface `neon` in the stream `holo`. */
  halo(path: readonly V3[], r: number): this {
    const beyond = (a: V3, b: V3, k: number): V3 => {
      const l = (k * r) / (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) || 1);
      return [a[0] + (a[0] - b[0]) * l, a[1] + (a[1] - b[1]) * l, a[2] + (a[2] - b[2]) * l];
    };
    const [a, b, y, z] = [path[0]!, path[1]!, path[path.length - 2]!, path[path.length - 1]!];
    const all = [beyond(a, b, 1), beyond(a, b, 0.6), ...path, beyond(z, y, 0.6), beyond(z, y, 1)];
    // Round at its ends, where it also fades: u is its strength.
    const cap = (i: number, end: number, next: number): number => [end, next][Math.min(i, all.length - 1 - i)] ?? 1;
    return this.sweep(all, (i) => r * cap(i, 0.05, 0.8), 5, (i) => cap(i, 0, 0.35));
  }

  /** Rings of radius r(i) around the points of a path, joined; v runs along it in metres. */
  private sweep(path: readonly V3[], r: (i: number) => number, seg: number, u: (i: number, angle: number) => number): this {
    const n = path.length;
    if (n < 2) return this;
    const base = this.buf.count;
    let px = 0;
    let py = 0;
    let pz = 0;
    let along = 0;
    for (let i = 0; i < n; i++) {
      const p = path[i]!;
      const a = path[Math.max(0, i - 1)]!;
      const b = path[Math.min(n - 1, i + 1)]!;
      let tx = b[0] - a[0];
      let ty = b[1] - a[1];
      let tz = b[2] - a[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      if (i === 0) {
        if (Math.abs(ty) < 0.9) [px, py, pz] = [0, 1, 0];
        else [px, py, pz] = [1, 0, 0];
      } else along += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const d = px * tx + py * ty + pz * tz;
      px -= d * tx;
      py -= d * ty;
      pz -= d * tz;
      const pl = Math.hypot(px, py, pz) || 1;
      px /= pl;
      py /= pl;
      pz /= pl;
      const qx = ty * pz - tz * py;
      const qy = tz * px - tx * pz;
      const qz = tx * py - ty * px;
      for (let k = 0; k <= seg; k++) {
        const ang = (k / seg) * Math.PI * 2;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const nx = px * c + qx * s;
        const ny = py * c + qy * s;
        const nz = pz * c + qz * s;
        this.vertex(p[0] + nx * r(i), p[1] + ny * r(i), p[2] + nz * r(i), nx, ny, nz, u(i, ang), along);
      }
    }
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < seg; k++) {
        const a = base + i * (seg + 1) + k;
        const b = a + seg + 1;
        this.tri(a, a + 1, b + 1);
        this.tri(a, b + 1, b);
      }
    return this;
  }

  /** Flat horizontal polygon given in WORLD xz, facing up (or down). Fan-triangulated, so convex only. */
  slab(poly: ArrayLike<number>, y: number, up = true): this {
    this.push();
    this.frame(0, 0, 0);
    const n = poly.length / 2;
    const base = this.buf.count;
    for (let i = 0; i < n; i++) this.vertex(poly[i * 2]!, y, poly[i * 2 + 1]!, 0, up ? 1 : -1, 0, poly[i * 2]!, poly[i * 2 + 1]!);
    for (let i = 1; i < n - 1; i++) {
      if (up) this.tri(base, base + i + 1, base + i);
      else this.tri(base, base + i, base + i + 1);
    }
    return this.pop();
  }

  /** Place a scanned model; its origin and front follow the catalogue. */
  prop(name: PropName, x: number, y: number, z: number, { yaw = 0, scale = 1, tint = 0xffffff, seed = 0, wear = 0.4, glow = 0, mode = 1 }: PropOptions = {}): this {
    const p = this.point(x, y, z);
    this.props.push({ name, x: p[0], y: p[1], z: p[2], q: this.quaternion(yaw), scale, stretch: 1, tint, seed, wear, glow, mode, part: this.part });
    return this;
  }

  /** Lay a pipe, duct or conduit along a local path, with elbows at its corners. Right angles only. */
  run(name: RunKit, path: readonly V3[], { tint = 0xffffff, seed = 0, wear = 0.4 }: RunOptions = {}): this {
    const { straight, length, elbow, reach } = kit(name);
    const place = (piece: PropName, at: V3, y: V3, x: V3, stretch: number) => {
      this.push().translate(...at);
      const [wx, wy] = [this.axis(x), this.axis(y)];
      this.setAxes(...wx, ...wy, wx[1] * wy[2] - wx[2] * wy[1], wx[2] * wy[0] - wx[0] * wy[2], wx[0] * wy[1] - wx[1] * wy[0]);
      this.props.push({ name: piece, x: this.o[0]!, y: this.o[1]!, z: this.o[2]!, q: this.quaternion(0), scale: 1, stretch, tint, seed, wear, glow: 0, mode: 0, part: this.part });
      this.pop();
    };
    const dirs = path.slice(1).map((b, i) => unit(b, path[i]!));
    dirs.forEach((d, i) => {
      const [a, b] = [path[i]!, path[i + 1]!];
      const next = i + 1 < dirs.length ? dirs[i + 1]! : null;
      const from = i > 0 ? reach[1] : 0;
      const span = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) - from - (next ? reach[0] : 0);
      // Keep the face that is z in the kit towards the frame's +z, i.e. away from the wall.
      const side: V3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : cross(d, [0, 0, 1]);
      const n = Math.max(1, Math.round(span / length));
      if (span > 0.02) for (let k = 0; k < n; k++) place(straight, along(a, d, from + (span * k) / n), d, side, span / (n * length));
      if (next) place(elbow, along(b, d, -reach[0]), d, next, 1);
    });
    return this;
  }

  /** Cable hanging between two local points: `sag` metres below the chord at its middle. */
  cable(from: V3, to: V3, sag: number, radius = 0.012, seg = 5): this {
    const chord = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const n = Math.max(4, Math.min(24, Math.ceil(chord / 0.5 + sag * 4)));
    // The droop is a catenary normalised to depth 1; slack cables hang deeper towards the middle.
    const k = Math.max(0.3, (4 * sag) / Math.max(chord, 0.01));
    const deep = Math.cosh(k) - 1;
    const path = Array.from({ length: n + 1 }, (_, i): V3 => {
      const t = i / n;
      const droop = sag * (1 - (Math.cosh(k * (2 * t - 1)) - 1) / deep);
      return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - droop, from[2] + (to[2] - from[2]) * t];
    });
    return this.tube(path, radius, seg);
  }

  /** Record a lamp that lights surfaces directly. Draw its fixture and any glowing face separately. */
  light(kind: LightKind, x: number, y: number, z: number, opt: LightOptions): this {
    const p = this.point(x, y, z);
    const [r, g, b] = linear(opt.color);
    const area = kind === 'rect' || kind === 'tube';
    const { power, angle = 0.9, w = area ? 1 : 0.15, h = kind === 'tube' ? 0.03 : 1, mode = 1, shadow = kind === 'spot' ? 0.5 : 0 } = opt;
    // A wall too narrow for its sign or window.
    if (area && !(w > 0 && h > 0)) return this;
    const range = opt.range ?? usefulRange({ kind, r: r * power, g: g * power, b: b * power, w, h });
    const dir = this.axis(opt.dir ?? (kind === 'rect' ? [0, 0, 1] : [0, -1, 0]));
    const along = this.axis(opt.along ?? [1, 0, 0]);
    this.lights.push({ kind, x: p[0], y: p[1], z: p[2], dir, along, r: r * power, g: g * power, b: b * power, range, angle, core: opt.core, w, h, mode, shadow, part: this.part });
    return this;
  }

  /** Local direction → world, normalised. */
  private axis([x, y, z]: V3): V3 {
    const { ax, ay, az } = this;
    const v = [0, 1, 2].map((i) => ax[i]! * x + ay[i]! * y + az[i]! * z) as [number, number, number];
    const l = Math.hypot(...v) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
  }

  /** Rotation of the frame, after a turn about its own vertical. */
  private quaternion(yaw: number): [number, number, number, number] {
    const { ax, ay, az } = this;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    basis.set(
      ...([0, 1, 2].flatMap((i) => [ax[i]! * c - az[i]! * s, ay[i]!, ax[i]! * s + az[i]! * c, 0]) as Row3),
      0, 0, 0, 1,
    );
    const q = turn.setFromRotationMatrix(basis);
    return [q.x, q.y, q.z, q.w];
  }

  /** Record a light for global illumination. Local position; colour is sRGB hex; power ≈ 1 for a lit window, 4 for a sign, 8 for a lamp. */
  emit(x: number, y: number, z: number, color: number, power: number): this {
    const p = this.point(x, y, z);
    const [r, g, b] = linear(color);
    this.emitters.push({ x: p[0], y: p[1], z: p[2], r: r * power, g: g * power, b: b * power, mode: 1 });
    return this;
  }

  /** Record a point of interest at a local position; its outward direction is local z. */
  anchor(kind: AnchorKind, x: number, y: number, z: number, size = 1, color = 0xffffff): this {
    const p = this.point(x, y, z);
    this.anchors.push({ kind, part: this.part, x: p[0], y: p[1], z: p[2], dx: this.az[0]!, dz: this.az[2]!, size, color });
    return this;
  }

  /** Vertices written so far to the current stream. */
  get count(): number {
    return this.buf.count;
  }

  /** Extract and reset. Streams with no triangles are omitted. */
  finish(): Drawing {
    const chunks: Partial<Record<Stream, MeshChunk>> = {};
    for (const s of STREAMS) {
      const b = this.bufs[s];
      const n = b.count;
      if (b.indices)
        chunks[s] = {
          vertices: n,
          position: b.position.slice(0, n * 3),
          uv: b.uv.slice(0, n * 2),
          normal: b.normal.slice(0, n),
          tint: b.tint.slice(0, n),
          data: b.data.slice(0, n),
          part: b.part.slice(0, n),
          index: b.index.slice(0, b.indices),
        };
      b.count = 0;
      b.indices = 0;
    }
    this.stream('core');
    return { chunks, emitters: this.emitters.splice(0), anchors: this.anchors.splice(0), props: this.props.splice(0), lights: this.lights.splice(0) };
  }
}

const unit = (b: V3, a: V3): V3 => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const l = Math.hypot(...d) || 1;
  return [d[0] / l, d[1] / l, d[2] / l];
};
interface ProfilePoint {
  p: readonly [number, number];
  /** Outwards, i.e. to the right of the way up. */
  n: readonly [number, number];
}
/** Segments of a profile with normals averaged by length where it bends gently. */
function shaded(profile: readonly (readonly [number, number])[]): ProfilePoint[][] {
  const edges = profile.slice(1).map((b, i) => [b[1] - profile[i]![1], profile[i]![0] - b[0]] as const);
  const blend = (i: number, j: number): readonly [number, number] => {
    const [a, b] = [edges[i]!, edges[j] ?? edges[i]!];
    const soft = a[0] * b[0] + a[1] * b[1] > 0.766 * Math.hypot(...a) * Math.hypot(...b);
    const [x, y] = soft ? [a[0] + b[0], a[1] + b[1]] : a;
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  return edges.map((_, i) => [{ p: profile[i]!, n: blend(i, i - 1) }, { p: profile[i + 1]!, n: blend(i, i + 1) }]);
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (p: V3, d: V3, t: number): V3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));

/** One geometry of its own out of several chunks, for what does not belong to the city. */
export function mergeChunks(chunks: readonly MeshChunk[]): BufferGeometry {
  const total = chunks.reduce((n, c) => n + c.vertices, 0);
  const g = new BufferGeometry();
  const add = (name: 'position' | 'uv' | 'normal' | 'tint' | 'data' | 'part', array: Float32Array | Uint32Array, view: Float32Array | Uint32Array | Int8Array | Uint8Array, items: number, normalized = false) => {
    chunks.reduce((v, c) => (array.set(c[name] as never, (array.length / total) * v), v + c.vertices), 0);
    g.setAttribute(name, new BufferAttribute(view, items, normalized));
  };
  const [position, uv, part] = [new Float32Array(total * 3), new Float32Array(total * 2), new Uint32Array(total)];
  add('position', position, position, 3);
  add('uv', uv, uv, 2);
  add('part', part, part, 1);
  for (const name of ['normal', 'tint', 'data'] as const) {
    const words = new Uint32Array(total);
    add(name, words, name === 'normal' ? new Int8Array(words.buffer) : new Uint8Array(words.buffer), 4, true);
  }
  const index = new Uint32Array(chunks.reduce((n, c) => n + c.index.length, 0));
  let at = 0;
  let v = 0;
  for (const c of chunks) {
    for (const i of c.index) index[at++] = i + v;
    v += c.vertices;
  }
  g.setIndex(new BufferAttribute(index, 1));
  return g;
}
