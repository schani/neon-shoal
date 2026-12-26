import type { Commission, Draft } from './architecture';

/** Has whole towns drawn on another thread, which is there only as long as it has something to do, or soon will. */
export class Drafter {
  private static first: Drafter | undefined;
  /** The page's own; the earlier it is asked for, the sooner its thread can start. */
  static open(): Drafter {
    return (this.first ??= new Drafter());
  }

  /** What has been drawn, in this order. */
  parts: Draft[] = [];
  busy = false;
  /** There can be no such thread. */
  failed = false;
  private worker: Worker | null = null;

  private constructor() {
    this.start();
  }

  draw(town: Commission): void {
    this.busy = true;
    this.start().postMessage(town);
  }

  stop(): void {
    this.worker?.terminate();
    this.worker = null;
    this.busy = false;
    this.parts = [];
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = (this.worker = new Worker(new URL('./drafter.worker.ts', import.meta.url), { type: 'module' }));
    worker.onmessage = ({ data }: MessageEvent<Draft>) => this.parts.push(data);
    worker.onerror = () => (this.failed = true);
    return worker;
  }
}
