import type { GameApi, GameView } from '../../game';

interface Watcher {
  pick: (v: GameView) => unknown;
  run: (value: never, before: never) => void;
  last: unknown;
}

/** Runs a callback only when the part of the view it picked has changed, at most once per frame. */
export class Store {
  private readonly watchers = new Set<Watcher>();
  private queued = false;

  constructor(private readonly game: GameApi) {
    game.subscribe(() => {
      if (this.queued) return;
      this.queued = true;
      requestAnimationFrame(() => this.flush());
    });
  }

  get view(): GameView {
    return this.game.view;
  }

  /** Calls `run` now and after every change of the picked value, until the returned function is called. */
  watch<T>(pick: (v: GameView) => T, run: (value: T, before: T | undefined) => void): () => void {
    const last = pick(this.view);
    const w: Watcher = { pick, run: run as Watcher['run'], last };
    this.watchers.add(w);
    run(last, undefined);
    return () => this.watchers.delete(w);
  }

  private flush(): void {
    this.queued = false;
    const v = this.view;
    for (const w of [...this.watchers]) {
      const next = w.pick(v);
      if (Object.is(next, w.last)) continue;
      const before = w.last;
      w.last = next;
      w.run(next as never, before as never);
    }
  }
}
