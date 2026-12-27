import { DECK_Y, edgeNormal, type Town } from '../../model';
import type { Doing } from './acting';
import type { Helm, Leg } from './boats';
import { laid, type SeaChart } from './fairway';
import type { Passage } from './ferry';
import { rehearse } from './helmsman';
import { type Point, wrap } from './motion';
import { circle, type Pose, type Ship } from './ship';

/** What the harbour moves for us. */
interface Hull {
  ship: Ship;
  legs: Leg[];
  gone: boolean;
}

/** Metres from the middle to either end and to the side of the ferry, and between it and a quay. */
const HALF = 12.9;
const BEAM = 4.3;
const FENDER = 0.35;
/** The foredeck: its height, and how far ahead of the middle they step over the side. */
const DECK = 1.68;
const GATE = 10.4;
/** Those who wait there: to port, ahead of the middle, turned to port, and what with. */
const STANDS: readonly (readonly [number, number, number, Doing])[] = [
  [0.1, 11.9, 0.1, 'idle'], [-1.15, 11.3, -0.3, 'phone'], [1.2, 11.2, 0.5, 'idle'], [2.1, 10.4, 0.9, 'idle'], [0.35, 10.7, 0.2, 'smoke'],
  [-2.1, 10.3, -0.7, 'idle'], [-0.75, 10.1, -0.1, 'idle'], [1.25, 9.9, 0.6, 'phone'], [2.75, 9.4, 1.2, 'idle'], [-2.7, 9.3, -1, 'idle'],
];
/** For a resident who comes along, before the saloon, and how many seconds they stand there at least. */
const SPARE = [0.1, 9.2, 0.1] as const;
const PAUSE = 1;
/** Metres from the first platform to the foredeck while everybody waits. */
const OFFING = 13;
/** Metres a second at most sideways on the way in, metres off the quay when she leaves, seconds between two who go ashore, and between two looks at the chart. */
const EASY = 0.6;
const CLEAR = 4;
const FILE = 0.75;
const LOOK = 0.4;
/** With more rooms than this the place has ferries of its own. */
const GROWN = 110;
/** Metres it goes before it is out of sight. */
const AWAY = 130;
/** Berths it thinks through at most. */
const TRIES = 12;

/** A boat full of settlers. It waits off an empty sea, puts in at the first quay, and leaves once a town stands or somebody builds where it lies. */
export class Packet {
  private readonly aboard: Passage[] = [];
  private stage: 'waits' | 'comes' | 'lies' | 'leaves' = 'waits';
  private berth: (Pose & { cell: number; gate: Point; quay: Point }) | null = null;
  private since = 0;
  private look = 0;

  /** `mark`: where the first platform is asked for, seen from `yaw`. */
  constructor(
    readonly hull: Hull,
    private readonly sea: SeaChart,
    private readonly mark: number,
    { x, z }: { x: number; z: number },
    yaw: number,
  ) {
    const heading = yaw + Math.PI / 2 - 0.22;
    const [far, along] = [OFFING, GATE + 0.6];
    const at = { x: x - Math.sin(yaw) * far - Math.sin(heading) * along, z: z - Math.cos(yaw) * far - Math.cos(heading) * along, yaw: heading };
    hull.ship.place(at);
    hull.legs = [{ do: 'lie', at, seconds: Infinity }];
    for (const stand of STANDS) {
      const passage = this.board(...stand);
      passage.seat.passage = passage;
    }
  }

  /** One resident at a time, for as long as she stays. */
  join(): Passage | null {
    if (this.stage === 'leaves' || this.aboard.some(({ seat }) => !seat.passage)) return null;
    this.since = -PAUSE;
    return this.board(...SPARE, 'idle');
  }

  private board(across: number, ahead: number, turn: number, doing: Doing): Passage {
    const passage: Passage = { seat: { x: 0, y: -9, z: 0, yaw: 0, seat: 0, doing }, ashore: null, stand: [across, ahead, turn] };
    this.aboard.push(passage);
    return passage;
  }

  /** Seats of the strangers among them. */
  get seats(): Helm[] {
    return this.aboard.flatMap(({ seat }) => (seat.passage ? [seat] : []));
  }

  /** Somebody else has the harbour now. */
  dismiss(): void {
    for (const p of this.aboard) p.lost = true;
    this.aboard.length = 0;
  }

  /** Middle and both ends of the hull, now and where it is bound for. */
  get hulls(): Point[] {
    return [this.hull.ship, ...(this.berth ? [this.berth] : [])].flatMap(({ x, z, yaw }) => [-0.7, 0, 0.7].map((t) => ({ x: x + Math.sin(yaw) * HALF * t, y: 0, z: z + Math.cos(yaw) * HALF * t })));
  }

  /** Whether a point is in its way. */
  near(x: number, z: number, metres: number): boolean {
    return this.stage !== 'leaves' && this.hulls.some((p) => Math.hypot(p.x - x, p.z - z) < BEAM + metres);
  }

  update(dt: number, town: Town, eye: { x: number; z: number }): void {
    this.look -= dt;
    if (this.look <= 0 && this.stage !== 'leaves') {
      this.look = LOOK;
      this.watch(town, eye);
    }
    const { hull, stage } = this;
    if (stage === 'comes' && hull.legs[0]?.do === 'lie') Object.assign(this, { stage: 'lies', since: 0 });
    if (stage === 'leaves') hull.gone ||= hull.legs.length < 2 && (!hull.legs.length || hull.ship.run > this.end);
    if (this.stage === 'lies') this.land(dt);
  }

  /** What the log will say when she is out of sight. */
  private end = 0;

  /** Keep to the berth while it is one, find another, or go. */
  private watch(town: Town, eye: { x: number; z: number }): void {
    const { hull, berth, aboard } = this;
    const bound = berth ?? hull.ship;
    const free = clear(town, bound) && (!berth || !aboard.length || town.top(berth.cell) === 0);
    if (free && (berth || !town.roomCount())) {
      if (town.roomCount() > GROWN && !aboard.length) this.leave(town);
      return;
    }
    const next = aboard.length ? this.find(town, eye) : null;
    if (next) {
      this.berth = next;
      hull.legs = [{ do: 'settle', at: next, ease: EASY }, { do: 'lie', at: next, seconds: Infinity }];
      this.stage = 'comes';
    } else if (!free) this.leave(town);
  }

  /** Alongside an open quay, on the far side of the town, with the foredeck at the middle of it. */
  private find(town: Town, eye: { x: number; z: number }): Packet['berth'] {
    const { grid } = town;
    const { ship } = this.hull;
    const found: { berth: NonNullable<Packet['berth']>; score: number }[] = [];
    for (let cell = 0; cell < grid.cellCount; cell++) {
      if (town.top(cell) !== 0) continue;
      for (let k = 0; k < 4; k++) {
        const beyond = grid.neighbors[cell * 4 + k]!;
        if (beyond < 0 || town.top(beyond) >= 0) continue;
        const n = edgeNormal(grid, cell, k);
        const [a, b] = [grid.quads[cell * 4 + k]! * 2, grid.quads[cell * 4 + ((k + 1) & 3)]! * 2];
        const [x, z] = [(grid.verts[a]! + grid.verts[b]!) / 2, (grid.verts[a + 1]! + grid.verts[b + 1]!) / 2];
        const behind = (n.x * (x - eye.x) + n.z * (z - eye.z)) / (Math.hypot(x - eye.x, z - eye.z) || 1);
        for (const side of [1, -1]) {
          const yaw = Math.atan2(n.z * side, -n.x * side);
          const off = BEAM + FENDER;
          const berth = { x: x + n.x * off - Math.sin(yaw) * GATE, z: z + n.z * off - Math.cos(yaw) * GATE, yaw };
          const score = behind * 1.5 - Math.abs(wrap(yaw - ship.yaw)) - (cell === this.mark ? 1 : 0) - Math.hypot(berth.x - ship.x, berth.z - ship.z) * 0.03;
          if (clear(town, berth)) found.push({ score, berth: { ...berth, cell, gate: { x: x + n.x * 1.6, y: DECK, z: z + n.z * 1.6 }, quay: { x: x - n.x * 0.9, y: DECK_Y, z: z - n.z * 0.9 } } });
        }
      }
    }
    found.sort((a, b) => b.score - a.score);
    // Whoever has to get out of the way cannot be particular.
    if (!clear(town, ship)) return found[0]?.berth ?? null;
    return found.slice(0, TRIES).find(({ berth }) => rehearse(ship, berth, EASY, (at) => clear(town, at)))?.berth ?? null;
  }

  /** Off the quay, and out to sea. */
  private leave(town: Town): void {
    const { hull, berth, sea } = this;
    const { ship } = hull;
    const { x, z, yaw } = ship;
    const [n, m] = berth ? [Math.cos(yaw), -Math.sin(yaw)] : [0, 0];
    const side = berth && (berth.gate.x - x) * n + (berth.gate.z - z) * m > 0 ? -CLEAR : CLEAR;
    const off = { x: x + n * side, z: z + m * side, yaw };
    const needs = { room: BEAM + 4, berth: BEAM + 1, radius: circle(ship.how) * 1.2 };
    sea.update([]);
    let track = null;
    for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.8, -1.8]) {
      const to = { x: off.x + Math.sin(yaw + turn) * AWAY * 1.2, z: off.z + Math.cos(yaw + turn) * AWAY * 1.2, yaw: 0 };
      if (sea.room(to.x, to.z) > needs.room) track = laid(sea.way([{ ...off, fixed: true }, to], needs, false));
      if (track) break;
    }
    // Hemmed in ahead, she backs out: she has a rudder at either end.
    const back = { x: off.x - Math.sin(yaw) * AWAY, z: off.z - Math.cos(yaw) * AWAY, yaw };
    hull.legs = clear(town, off) ? [{ do: 'settle', at: off, ease: EASY }, track ? { do: 'sail', track } : { do: 'settle', at: back, ease: 0.9 }] : [];
    this.end = ship.run + AWAY;
    this.dismiss();
    this.stage = 'leaves';
  }

  /** One after the other over the side: the resident, then the nearest. */
  private land(dt: number): void {
    this.since += dt;
    if (!this.aboard.length || this.since < FILE) return;
    this.since = 0;
    const { gate, quay } = this.berth!;
    const far = ({ seat }: Passage) => (seat.passage ? Math.hypot(seat.x - gate.x, seat.z - gate.z) : 0);
    const next = this.aboard.reduce((a, b) => (far(b) < far(a) ? b : a));
    this.aboard.splice(this.aboard.indexOf(next), 1);
    next.ashore = [gate, quay];
  }

  /** Where everybody stands now that the hull has moved; `on` puts a point of the ship into the world. */
  carry(on: (across: number, up: number, ahead: number) => Point, yaw: number): void {
    for (const { seat, stand } of this.aboard) Object.assign(seat, on(stand![0], DECK, stand![1]), { yaw: yaw + stand![2] });
  }
}

/** Nothing is built where the hull would lie. */
function clear(town: Town, { x, z, yaw }: Pose): boolean {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  for (let ahead = -HALF; ahead <= HALF; ahead += HALF / 5)
    for (const across of [-BEAM, 0, BEAM]) {
      const w = Math.abs(ahead) > HALF * 0.85 ? 0.4 : 1;
      if (town.top(town.grid.cellAt(x + s * ahead + c * across * w, z + c * ahead - s * across * w)) >= 0) return false;
    }
  return true;
}
