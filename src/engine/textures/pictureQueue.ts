import type { ExternalTexture, PerspectiveCamera, WebGPURenderer } from 'three/webgpu';
import { swap } from '../materials/bake';
import { BlockEncoder, canCompress, chainBytes, type Place, type Turn } from './blockEncoder';
import type { PictureAnswer, PictureAsk } from './decode.worker';
import { Pantry } from './pantry';
import { Sight } from './sight';
import type { TextureArray } from './textureArray';

export interface Tiers {
  small?: string;
  /** Pixels that a channel of the small one is wide, if not 256. */
  across?: number;
  full: string;
  /** Where these pictures differ from the array's. */
  planes?: number;
  /** Pixels that something else shows of it until it is there. */
  meanwhile?: number;
}

/** One layer of an array on its way to its full size. */
export interface Picture {
  /** Tells it from all others, and from itself compressed in another way. */
  readonly key: string;
  readonly tiers: Tiers;
  /** `need` follows what the screen shows. */
  readonly counted: boolean;
  /** Pixels its width covers on the screen; undefined while nobody has looked. */
  need?: number;
  /** Pixels of its width that the array holds. */
  held: number;
  /** Wanted at once, seen or not. */
  due: boolean;
  /** On its way. */
  busy: boolean;
  waiters: { done(): void; fail(e: unknown): void }[];
  /** Most pixels of its width that the array can hold. */
  width(): number;
  /** Channels side by side. */
  planes: number;
  /** `most`: pixels of its width to bother with for now. */
  write(image: ImageBitmap, encoder: BlockEncoder, turn: Turn, most: number): Promise<void>;
  /** Fill its layer with what the pantry kept, `across` pixels wide. */
  put(data: Uint8Array<ArrayBuffer>, across: number, encoder: BlockEncoder): Promise<void>;
  /** Where it is now, unless another picture has its layer. */
  place(): Place | undefined;
}

/** Milliseconds between two looks at what the screen shows. */
const LOOK = 150;
/** GPU milliseconds that a frame may take in all. */
const SWIFT = 15;
/** Those it may spend here: behind the loading screen, at least, at most while something on the screen is blurred, and otherwise. */
const HIDDEN = 40;
const LEAST = 0.4;
const HURRY = 5;
const CALM = 1;
/** Where frames take longer than `LATE`, this share of them goes to what is blurred. */
const SLOW = 0.15;
const LATE = 18;
/** Milliseconds until the chip is through with a batch, above which it is behind and gets hardly any more. */
const BEHIND = 30;
/** Batches the chip may have on its hands. */
const BATCHES = 3;
/** GPU milliseconds per pixel written on an M2 Max; a slower chip is found out behind the loading screen, by batches this large. */
const PACE = 1.4e-6;
const TELLING = 4e6;
/** Pictures downloaded and decoded ahead: small ones behind the loading screen, and others in either case. */
const MANY = 64;
const AHEAD = Math.min(12, Math.max(4, navigator.hardwareConcurrency));
const FEW = 3;
const DECODERS = Math.min(4, Math.max(1, navigator.hardwareConcurrency >> 1));
/** Usual width of small tiers. */
const SMALL = 256;
/** How often to wait 100 ms for word of what earlier visits have put away. A thread that is busy for long may miss it only once. */
const PATIENCE = 15;
/** Milliseconds after the first frames until what they took is put away for the next visit; most pixels of a picture's width that are, and bytes in one go. */
const QUIET = 3000;
const KEPT = 1024;
const CRATE = 8e6;
/** Urgency of a picture that is not there at all. */
const MISSING = 1e6;
/** How many times too coarse something may be in the first frames, which wait for no more. */
export const PASSABLE = 1.5;

/** Pixels of the screen per pixel there is. Above 1 a picture is blurred; at 0 nobody sees it. */
function urgency({ need, held, due }: Pick<Picture, 'need' | 'held' | 'due'>): number {
  if (!held) return need === 0 && !due ? 0.5 : MISSING + (need ?? 0);
  return need === undefined ? 0.5 : need / held;
}

/** The file that will do for now, `fair` times too coarse at most. */
const first = ({ tiers: { small, across = SMALL, full }, held, need = 0 }: Picture, fair: number): string => (small && !held && need <= across * fair ? small : full);

/** Brings the pictures of all arrays in, most blurred first. One per device. */
export class PictureQueue {
  private static readonly all = new WeakMap<GPUDevice, PictureQueue>();
  static of(device: GPUDevice): PictureQueue {
    let q = this.all.get(device);
    if (!q) this.all.set(device, (q = new PictureQueue(device)));
    return q;
  }

  readonly arrays = new Set<TextureArray>();
  /** Finest levels left out of every array. */
  skip = 0;
  /** Nobody is watching: frames may take long. */
  hidden = true;
  /** Resolves when the first frames are out: what they do not show is fetched after that. */
  readonly shown: Promise<void>;
  /** They are not out yet. */
  opening = true;
  /** They are. */
  reveal!: () => void;
  /** GPU milliseconds that frames take of late. */
  frames = 0;
  private readonly sight = new Sight();
  private readonly users: ((sight: Sight) => void)[] = [];
  private readonly encoder: BlockEncoder;
  /** Everything short of its full size. */
  private readonly pictures = new Set<Picture>();
  private readonly decoded: { p: Picture; image: ImageBitmap; last: boolean }[] = [];
  private turn: Promise<void> = Promise.resolve();
  private active = 0;
  private uploading = false;
  private looked = -Infinity;
  /** GPU milliseconds that may still be spent in this frame, and what has been written since the last. */
  private credit = 0;
  private pixels = 0;
  private readonly batches: Promise<void>[] = [];
  private pace = 0;
  /** Milliseconds that the last batch took, whatever came before it included. */
  private lag = 0;
  private readonly decoder = new Decoder();
  /** What earlier visits have put away. */
  private readonly pantry: Pantry | null;
  private waited = false;
  private readonly served: Picture[] = [];
  /** What the first frames took and the pantry has not. */
  private readonly fresh: Picture[] = [];

  private constructor(private readonly device: GPUDevice) {
    this.encoder = new BlockEncoder(device);
    this.shown = new Promise((done) => (this.reveal = done));
    void this.shown.then(() => (this.opening = false));
    this.pantry = canCompress(device) ? Pantry.open() : null;
    void this.pantry?.ready.then(() => {
      for (const p of this.pictures) this.order(p);
    });
    const patience = async (): Promise<void> => {
      for (let i = 0; i < PATIENCE; i++) await new Promise((next) => setTimeout(next, 100));
    };
    void Promise.race([this.pantry?.ready, patience()]).then(() => {
      this.waited = true;
      this.pump();
    });
    void this.stock();
  }

  /** `see` tells arrays how large their pictures are (`TextureArray.see`). */
  each(see: (sight: Sight) => void): void {
    this.users.push(see);
  }

  /** Once per frame, `height` pixels tall. `jump`: the view has nothing to do with the last. */
  look(camera: PerspectiveCamera, height: number, jump = false): void {
    const now = performance.now();
    if (!jump && now - this.looked < LOOK) return;
    this.looked = now;
    this.sight.aim(camera, height);
    for (const p of this.pictures) if (p.counted) p.need = 0;
    for (const see of this.users) see(this.sight);
    this.pump();
  }

  /** Resolves when the picture is in its array, at any size. */
  add(p: Picture, due = false): Promise<void> {
    p.held = p.tiers.meanwhile ?? 0;
    p.due = due;
    this.pictures.add(p);
    return new Promise((done, fail) => {
      p.waiters.push({ done, fail });
      this.order(p);
      this.pump();
    });
  }

  /** Have the pantry bring a picture, if it has it. */
  private order(p: Picture): void {
    const across = this.pantry?.across(p.key) ?? 0;
    if (!across || p.busy || p.held || (p.due && (p.need ?? 0) > across * this.fair)) return;
    p.busy = true;
    if (this.served.push(p) === 1) queueMicrotask(() => void this.serve());
  }

  private async serve(): Promise<void> {
    const pantry = this.pantry!;
    const crates = [[]] as Picture[][];
    let bytes = 0;
    for (const p of this.served.splice(0)) {
      if (bytes > CRATE) {
        crates.push([]);
        bytes = 0;
      }
      bytes += pantry.bytes(p.key);
      crates.at(-1)!.push(p);
    }
    await Promise.all(
      crates.map(async (some) => {
        const data = await pantry.take(some.map((p) => p.key));
        await this.inTurn(async () => {
          let at = 0;
          for (const p of some) {
            const [across, end] = [pantry.across(p.key), at + pantry.bytes(p.key)];
            if (data && this.pictures.has(p)) {
              await p.put(data.subarray(at, end), across, this.encoder);
              p.held = Math.min(across, p.width());
              this.settle(p, (w) => w.done(), p.held >= p.width());
            } else p.busy = false;
            at = end;
          }
        });
      }),
    );
    if (!this.active) this.encoder.release();
    this.pump();
  }

  /** Put what the first frames took away for the next visit. */
  private async stock(): Promise<void> {
    await this.shown;
    const { pantry, fresh } = this;
    if (!pantry?.open) return;
    do await new Promise((next) => setTimeout(next, QUIET));
    while (this.loading);
    const seen = new Set<string>();
    while (fresh.length) {
      const jars: { key: string; across: number; bytes: number }[] = [];
      // In turn, so that no array is replaced meanwhile.
      const data = await this.inTurn(async () => {
        const places: (Place & { across: number })[] = [];
        for (let bytes = 0, p = fresh.pop(); p; p = bytes < CRATE ? fresh.pop() : undefined) {
          const place = p.place();
          const across = Math.min(p.held, p.width(), KEPT);
          if (!place || seen.has(p.key) || across <= pantry.across(p.key)) continue;
          seen.add(p.key);
          places.push({ ...place, across });
          jars.push({ key: p.key, across, bytes: chainBytes(place.kind, across) });
          bytes += jars.at(-1)!.bytes;
        }
        return places.length ? this.encoder.collect(places) : null;
      }).catch((e: unknown) => console.warn(e));
      if (data) pantry.keep(jars, data);
      await nextFrame();
    }
  }

  /** Another picture takes its layer, so nobody need wait for this one. */
  drop(p: Picture): void {
    this.settle(p, (w) => w.done(), true);
  }

  /** Something on the screen is missing or blurred. */
  get loading(): boolean {
    return this.worst() > 1;
  }

  /** How blurred something may be without anybody waiting for it. */
  private get fair(): number {
    return this.opening ? PASSABLE : 1;
  }

  /** Resolves when everything on the screen is sharp, or nearly so in the first frames; after `most` milliseconds, when it is there. */
  async ready(most: number): Promise<void> {
    const end = performance.now() + most;
    while (this.worst() > (performance.now() < end ? this.fair : MISSING - 1)) await nextFrame();
  }

  /** Whatever writes to or replaces textures does so one after the other. */
  inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.turn.then(work);
    this.turn = done.then(
      () => {},
      () => {},
    );
    return done;
  }

  /** Compress a picture made on the GPU. The original is gone afterwards. */
  async pack(renderer: WebGPURenderer, map: ExternalTexture, kind: 'mask' | 'normal' | 'gray'): Promise<void> {
    const from = map.sourceTexture as unknown as GPUTexture;
    const to = await this.inTurn(() => this.encoder.pack(from, kind));
    if (to !== from) swap(renderer, map, to);
  }

  private worst(): number {
    let most = 0;
    for (const p of this.pictures) most = Math.max(most, urgency(p));
    return most;
  }

  private next(): Picture | undefined {
    let best: Picture | undefined;
    let most = 0;
    for (const p of this.pictures) {
      const u = p.busy ? 0 : urgency(p);
      if (u > most && !(this.opening && p.held && u <= PASSABLE)) [best, most] = [p, u];
    }
    const ahead = most <= 1 ? (this.opening ? AHEAD : FEW) : this.hidden && best && first(best, this.fair) !== best.tiers.full ? MANY : AHEAD;
    return this.active + this.decoded.length < ahead ? best : undefined;
  }

  private pump(): void {
    if (!this.waited) return;
    for (let p = this.next(); p; p = this.next()) {
      p.busy = true;
      this.active++;
      const { full } = p.tiers;
      const url = first(p, this.fair);
      void this.decoder
        .ask(url, p.width() * p.planes)
        .then(
          ({ image, whole }) => this.decoded.push({ p, image, last: url === full && whole }),
          (e: unknown) => this.fail(p, e),
        )
        .then(() => {
          this.active--;
          void this.upload();
          this.pump();
        });
    }
  }

  private async upload(): Promise<void> {
    if (this.uploading) return;
    this.uploading = true;
    for (let d = this.decoded.shift(); d; d = this.decoded.shift()) {
      const { p, image, last } = d;
      this.pump();
      const wide = image.width / p.planes;
      let most = wide;
      // While anything is blurred, what the screen shows of it will do.
      if (p.need && this.loading) while (most / 2 >= Math.max(SMALL, p.need)) most /= 2;
      // Its layer may have been given to another picture meanwhile.
      await this.inTurn(async () => (this.pictures.has(p) ? p.write(image, this.encoder, this.spend, most) : undefined)).then(
        () => {
          p.held = most;
          if (this.opening) this.fresh.push(p);
          this.settle(p, (w) => w.done(), most === wide && (last || p.held >= p.width()));
        },
        (e: unknown) => this.fail(p, e),
      );
      image.close();
    }
    this.uploading = false;
    if (!this.active) this.encoder.release();
    this.pump();
  }

  private readonly spend: Turn = (pixels) => {
    // Behind the loading screen all chips do the same work, which shows how fast they are.
    this.credit -= pixels * ((!this.hidden && this.pace) || PACE);
    this.pixels += pixels;
    return this.credit > 0 ? null : this.refill();
  };

  private async refill(): Promise<void> {
    while (this.credit <= 0) {
      // Whoever asked submits first.
      await null;
      const { hidden, pixels, batches } = this;
      const start = performance.now();
      const done = this.device.queue.onSubmittedWorkDone().then(() => {
        this.lag = performance.now() - start;
        const pace = this.lag / pixels;
        if (hidden && pixels > TELLING) this.pace = Math.min(this.pace || Infinity, Math.max(PACE, pace));
      });
      this.pixels = 0;
      await Promise.all([nextFrame(), batches.length < BATCHES ? null : batches.shift()]);
      batches.push(done);
      this.credit = Math.min(0, this.credit) + this.share();
    }
  }

  /** GPU milliseconds for one frame. More than it leaves unused would pile up, frame by frame. */
  private share(): number {
    if (this.hidden) return HIDDEN;
    const { frames, loading } = this;
    if (loading && frames > LATE) return SLOW * frames;
    return this.lag > BEHIND ? LEAST : Math.max(LEAST, Math.min(loading ? HURRY : CALM, SWIFT - frames));
  }

  private fail(p: Picture, e: unknown): void {
    if (!p.waiters.length) console.warn(e);
    this.settle(p, (w) => w.fail(e), true);
  }

  private settle(p: Picture, tell: (w: Picture['waiters'][number]) => void, finished: boolean): void {
    p.busy = p.due = false;
    if (finished) this.pictures.delete(p);
    p.waiters.splice(0).forEach(tell);
  }
}

/** Fetches and decodes on other threads. */
class Decoder {
  private workers: Worker[] = [];
  private count = 0;
  private readonly asked = new Map<number, (a: PictureAnswer) => void>();

  /** `most`: pixels of its width that are of use. `whole`: the file has no more. */
  ask(url: string, most: number): Promise<{ image: ImageBitmap; whole: boolean }> {
    if (!this.workers.length) this.workers = Array.from({ length: DECODERS }, () => this.start());
    const id = this.count++;
    this.workers[id % DECODERS]!.postMessage({ id, url: new URL(url, location.href).href, most } satisfies PictureAsk);
    return new Promise((done, fail) => this.asked.set(id, (a) => ('error' in a ? fail(new Error(a.error)) : done(a))));
  }

  private start(): Worker {
    const w = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<PictureAnswer>) => {
      this.asked.get(data.id)?.(data);
      this.asked.delete(data.id);
    };
    return w;
  }
}

/** The next frame, or soon when the page is hidden. */
export const nextFrame = (): Promise<void> =>
  new Promise((next) => {
    const t = setTimeout(next, 100);
    requestAnimationFrame(() => {
      clearTimeout(t);
      next();
    });
  });
