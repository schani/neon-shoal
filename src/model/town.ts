import { LEVELS } from './dims';
import type { Grid } from './grid';

export interface Edit {
  cell: number;
  level: number;
  from: number;
  to: number;
}

type TownListener = (edits: readonly Edit[]) => void;

/** The whole mutable state of a city: one byte per (cell, level), and who must not be driven out. */
export class Town {
  readonly rooms: Uint8Array;
  /** Counts the changes of `rooms`. */
  version = 0;
  /** Rooms somebody lives in, as cell * LEVELS + level: they stay fit to live in, whatever is built around them. To be set before the rooms change. */
  homes: ReadonlySet<number> = new Set();
  private count = 0;
  private readonly listeners = new Set<TownListener>();
  private readonly undoStack: Edit[][] = [];
  private readonly redoStack: Edit[][] = [];
  /** Steps that could be redone before the last one was made. */
  private forgone: Edit[][] = [];

  constructor(readonly grid: Grid) {
    this.rooms = new Uint8Array(grid.cellCount * LEVELS);
  }

  /** 0 when empty or out of range, so callers can pass neighbour id -1. */
  get(cell: number, level: number): number {
    return cell < 0 || level < 0 || level >= LEVELS ? 0 : this.rooms[cell * LEVELS + level]!;
  }

  has(cell: number, level: number): boolean {
    return this.get(cell, level) !== 0;
  }

  /** Highest occupied level, or -1. */
  top(cell: number): number {
    if (cell < 0) return -1;
    for (let l = LEVELS - 1; l >= 0; l--) if (this.rooms[cell * LEVELS + l]) return l;
    return -1;
  }

  /** Highest occupied level strictly below `level`, or -1. */
  below(cell: number, level: number): number {
    if (cell < 0) return -1;
    for (let l = level - 1; l >= 0; l--) if (this.rooms[cell * LEVELS + l]) return l;
    return -1;
  }

  neighbor(cell: number, edge: number): number {
    return this.grid.neighbors[cell * 4 + edge]!;
  }

  roomCount(): number {
    return this.count;
  }

  private put(i: number, to: number): void {
    this.count += (to ? 1 : 0) - (this.rooms[i] ? 1 : 0);
    this.rooms[i] = to;
  }

  /** Apply a batch as one undo step, or as part of the previous one when `join` is set. No-op edits are dropped. Returns the edits applied. */
  apply(changes: readonly { cell: number; level: number; to: number }[], join = false): readonly Edit[] {
    const edits: Edit[] = [];
    for (const { cell, level, to } of changes) {
      const from = this.get(cell, level);
      if (from === to || cell < 0 || level < 0 || level >= LEVELS) continue;
      this.put(cell * LEVELS + level, to);
      edits.push({ cell, level, from, to });
    }
    if (edits.length) {
      const last = this.undoStack.at(-1);
      if (join && last) last.push(...edits);
      else {
        this.undoStack.push([...edits]);
        this.forgone = this.redoStack.splice(0);
      }
      this.emit(edits);
    }
    return edits;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Rooms that the next `undo` changes. */
  get undoSize(): number {
    return this.undoStack.at(-1)?.length ?? 0;
  }
  get redoSize(): number {
    return this.redoStack.at(-1)?.length ?? 0;
  }

  undo(): readonly Edit[] {
    const edits = this.undoStack.pop();
    if (!edits) return [];
    this.redoStack.push(edits);
    return this.replay(backwards(edits));
  }

  /** Take back the step just made as if it had never been: what could be redone before it can be redone again. */
  withdraw(): void {
    const edits = this.undoStack.pop();
    if (!edits) return;
    this.redoStack.push(...this.forgone);
    this.replay(backwards(edits));
  }

  redo(): readonly Edit[] {
    const edits = this.redoStack.pop();
    if (!edits) return [];
    this.undoStack.push(edits);
    return this.replay(edits);
  }

  /** Swap in a whole city. Clears history. */
  load(rooms: Uint8Array): void {
    const edits: Edit[] = [];
    for (let i = 0; i < this.rooms.length; i++) {
      const to = rooms[i] ?? 0;
      const from = this.rooms[i]!;
      if (from !== to) edits.push({ cell: Math.floor(i / LEVELS), level: i % LEVELS, from, to });
      this.put(i, to);
    }
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.forgone = [];
    if (edits.length) this.emit(edits);
  }

  /** Become a copy of another town after one more edit, untold to anybody. */
  mirror(other: Town, { cell, level, to }: Pick<Edit, 'cell' | 'level' | 'to'>): void {
    this.rooms.set(other.rooms);
    this.count = other.count;
    this.put(cell * LEVELS + level, to);
    this.homes = other.homes;
    this.version++;
  }

  onChange(fn: TownListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private replay(edits: readonly Edit[]): readonly Edit[] {
    this.forgone = [];
    for (const e of edits) this.put(e.cell * LEVELS + e.level, e.to);
    this.emit(edits);
    return edits;
  }

  private emit(edits: readonly Edit[]): void {
    this.version++;
    for (const fn of this.listeners) fn(edits);
  }
}

const backwards = (edits: readonly Edit[]): Edit[] => edits.toReversed().map((e) => ({ ...e, from: e.to, to: e.from }));
