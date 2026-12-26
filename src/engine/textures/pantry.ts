import type { Jar, PantryAnswer, PantryAsk } from './pantry.worker';

/** Milliseconds that a visit may wait to hear what there is. */
const PATIENCE = 400;

/**
 * Keeps pictures as the graphics chip takes them, in a file of the browser's own, so that the next visit neither fetches nor decodes nor compresses
 * them. Whatever goes wrong with that, there is simply nothing kept.
 */
export class Pantry {
  private static one: Pantry | undefined;
  /** The page's own. */
  static open(): Pantry {
    return (this.one ??= new Pantry(import.meta.env.VITE_ASSETS as string | undefined));
  }

  /** Resolves when it is known what there is. */
  readonly ready: Promise<void>;
  /** It is. */
  known = false;
  private jars = new Map<string, Jar>();
  private readonly worker: Worker | undefined;
  private readonly asked = new Map<number, (data: Uint8Array<ArrayBuffer> | null) => void>();
  private count = 0;

  /** `version` changes with the pictures and the way they are compressed. Without one nothing is kept. */
  private constructor(version: string | undefined) {
    if (!version || !globalThis.navigator?.storage?.getDirectory) {
      this.known = true;
      this.ready = Promise.resolve();
      return;
    }
    const worker = (this.worker = new Worker(new URL('./pantry.worker.ts', import.meta.url), { type: 'module' }));
    this.ready = new Promise<void>((done) => {
      setTimeout(done, PATIENCE);
      worker.onerror = () => done();
      worker.onmessage = ({ data }: MessageEvent<PantryAnswer>) => {
        if ('jars' in data) {
          if (!this.known) this.jars = new Map(data.jars.map((j) => [j.key, j]));
          return done();
        }
        this.asked.get(data.id)?.(data.data);
        this.asked.delete(data.id);
      };
    }).then(() => void (this.known = true));
    this.ask({ open: version });
  }

  /** Pixels that a channel of the picture kept is wide; 0 if there is none. */
  across(key: string): number {
    return this.jars.get(key)?.across ?? 0;
  }

  bytes(key: string): number {
    return this.jars.get(key)?.bytes ?? 0;
  }

  /** What `keep` was given for these, one after the other; null if it cannot be read. */
  take(keys: readonly string[]): Promise<Uint8Array<ArrayBuffer> | null> {
    const id = this.count++;
    return new Promise((done) => {
      this.asked.set(id, done);
      this.ask({ id, read: keys.map((k) => this.jars.get(k)!) });
    });
  }

  /** Puts pictures away for the next visit, their data one after the other. */
  keep(jars: readonly Omit<Jar, 'at'>[], data: Uint8Array<ArrayBuffer>): void {
    this.ask({ keep: jars, data }, [data.buffer]);
  }

  get open(): boolean {
    return !!this.worker;
  }

  private ask(what: PantryAsk, moved: Transferable[] = []): void {
    this.worker?.postMessage(what, moved);
  }
}
