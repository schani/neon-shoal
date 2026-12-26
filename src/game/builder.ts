import { CELL, type Hit, levelTop, LEVELS, placement, type Ray, touch, type Town, WORLD_RADIUS } from '../model';
import type { Tool } from './api';

export interface Target {
  cell: number;
  level: number;
  mode: 'add' | 'remove' | 'paint';
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/** none: nothing there. limit: the tower is as high as it goes. rim: the sea ends here. */
export type Refusal = 'none' | 'limit' | 'rim';

interface Stroke {
  tool: Tool;
  level: number;
  /** Height at which the pointer's ray is followed. */
  plane: number;
  /** Rooms may hang in the air: the stroke started on a wall. */
  hanging: boolean;
  last: { x: number; z: number };
  /** Something was applied, so the next edit joins the same undo step. */
  open: boolean;
  /** Platforms laid. */
  laid: number;
}

const REACH = 700;
/** Metres past the last cells where a click still means to build. */
const VERGE = 30;

/** Where the ray meets the sea, no further than just past the last cells. */
function offing({ ox, oy, oz, dx, dy, dz }: Ray): Point | null {
  const [x, z] = [ox - (dx * oy) / dy, oz - (dz * oy) / dy];
  return dy < 0 && Math.hypot(x, z) < WORLD_RADIUS + VERGE ? { x, y: 0, z } : null;
}

/** Turns pointer rays into edits. One stroke is one undo step. */
export class Builder {
  tool: Tool = 'build';
  room = 1;
  private stroke: Stroke | null = null;
  /** The room or the cell of sea that the last ray met. */
  hit: Hit | null = null;
  /** Where it met something that stands, or the sea. */
  touched: Point | null = null;

  /** Where the first house should go: in the middle of the first platform. */
  plot = -1;

  constructor(
    private readonly town: Town,
    /** Cells of the first platform, that of the first house in front. */
    private readonly stage: (cell: number) => readonly number[] = (cell) => [cell],
  ) {}

  get stroking(): boolean {
    return !!this.stroke;
  }

  /** Platforms that this stroke has laid. */
  get laid(): number {
    return this.stroke?.laid ?? 0;
  }

  /** What a primary click along this ray would do. */
  aim(ray: Ray, tool: Tool = this.tool): Target | Refusal {
    const hit = (this.hit = touch(this.town, ray));
    this.touched = hit ?? offing(ray);
    if (!hit) return this.touched ? 'rim' : 'none';
    if (tool !== 'build') {
      if (hit.level < 0) return 'none';
      return { cell: hit.cell, level: hit.level, mode: tool === 'erase' ? 'remove' : 'paint' };
    }
    const at = placement(this.town, hit);
    if (at) return { ...at, mode: 'add' };
    return hit.face === 'top' && hit.level === LEVELS - 1 ? 'limit' : typeof hit.face === 'number' ? 'rim' : 'none';
  }

  /** Acts at once and starts a stroke. Returns why not when nothing happened. */
  press(ray: Ray): Refusal | null {
    const at = this.aim(ray);
    const { hit } = this;
    if (typeof at === 'string' || !hit) return typeof at === 'string' ? at : 'none';
    const side = typeof hit.face === 'number' || hit.face === 'bottom';
    this.stroke = {
      tool: this.tool,
      level: at.level,
      plane: this.tool === 'build' && !side ? (at.level > 0 ? levelTop(at.level - 1) : 0) : hit.y,
      hanging: side,
      last: { x: hit.x, z: hit.z },
      open: false,
      laid: 0,
    };
    if (at.mode === 'add' && !this.town.roomCount()) {
      const cells = this.stage(at.cell);
      this.plot = cells[0]!;
      this.commit(cells.map((cell) => ({ ...at, cell })));
    } else this.commit([at]);
    return null;
  }

  /** Continue the stroke to where this ray points. */
  drag(ray: Ray): void {
    const s = this.stroke;
    if (!s) return;
    if (s.tool === 'paint') {
      const at = this.aim(ray, 'paint');
      if (typeof at !== 'string') this.commit([at]);
      return;
    }
    const t = (s.plane - ray.oy) / (ray.dy || 1e-9);
    if (t <= 0 || t > REACH) return;
    const x = ray.ox + ray.dx * t;
    const z = ray.oz + ray.dz * t;
    const steps = Math.min(64, Math.max(1, Math.ceil(Math.hypot(x - s.last.x, z - s.last.z) / (CELL / 3))));
    const todo = new Map<number, Target>();
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const cell = this.town.grid.cellAt(s.last.x + (x - s.last.x) * k, s.last.z + (z - s.last.z) * k);
      if (cell < 0 || todo.has(cell)) continue;
      const taken = this.town.has(cell, s.level);
      if (s.tool === 'erase') {
        if (taken) todo.set(cell, { cell, level: s.level, mode: 'remove' });
      } else if (!taken && (s.level === 0 || s.hanging || this.town.has(cell, s.level - 1))) todo.set(cell, { cell, level: s.level, mode: 'add' });
    }
    s.last = { x, z };
    this.commit([...todo.values()]);
  }

  /** Ends the stroke. Returns where, if it changed anything. */
  release(): Point | null {
    const s = this.stroke;
    this.stroke = null;
    return s?.open ? { ...s.last, y: s.plane } : null;
  }

  /** Take the stroke back, e.g. when a second finger turns it into a camera move. */
  cancel(): void {
    if (this.stroke?.open) this.town.withdraw();
    this.stroke = null;
  }

  /** Right click: take away the room that is hit. */
  remove(ray: Ray): boolean {
    const at = this.aim(ray, 'erase');
    return typeof at !== 'string' && this.town.apply([{ cell: at.cell, level: at.level, to: 0 }]).length > 0;
  }

  /** The room under the ray, for the eyedropper. */
  sample(ray: Ray): number {
    const at = this.aim(ray, 'paint');
    return typeof at === 'string' ? 0 : this.town.get(at.cell, at.level);
  }

  private commit(targets: readonly Target[]): void {
    const s = this.stroke!;
    for (const t of targets) if (t.mode === 'add' && !t.level) s.laid++;
    const edits = this.town.apply(
      targets.map((t) => ({ cell: t.cell, level: t.level, to: t.mode === 'remove' ? 0 : this.room })),
      s.open,
    );
    if (edits.length) s.open = true;
  }
}
