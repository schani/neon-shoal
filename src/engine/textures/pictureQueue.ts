import type { PerspectiveCamera } from 'three/webgpu';
import { BlockEncoder } from './blockEncoder';
import { Sight } from './sight';
import type { TextureArray } from './textureArray';

export interface Tiers {
  small?: string;
  /** Pixels that a channel of the small one is wide, if not 256. */
  across?: number;
  full: string;
  /** Where these pictures differ from the array's. */
  planes?: number;
}

/** One layer of an array on its way to its full size. */
export interface Picture {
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
  /** Returns the pixels written. */
  write(image: ImageBitmap, encoder: BlockEncoder): Promise<number>;
}

/** Milliseconds between two looks at what the screen shows. */
const LOOK = 150;
/** Milliseconds of work per millisecond: behind the loading screen, while something on the screen is blurred, and otherwise. */
const HIDDEN = 2;
const HURRY = 0.45;
const CALM = 0.15;
/** The same for this many milliseconds after the view has jumped. */
const RUSH = 1;
const CUT = 1000;
/** Milliseconds between two batches that count. */
const LONGEST = 100;
/** Pictures downloaded and decoded ahead, in either case. */
const AHEAD = Math.min(12, Math.max(4, navigator.hardwareConcurrency));
const FEW = 3;
/** Usual width of small tiers. */
const SMALL = 256;
/** Urgency of a picture that is not there at all. */
const MISSING = 1e6;

/** Pixels of the screen per pixel there is. Above 1 a picture is blurred; at 0 nobody sees it. */
export function urgency({ need, held, due }: Pick<Picture, 'need' | 'held' | 'due'>): number {
  if (!held) return need === 0 && !due ? 0.5 : MISSING + (need ?? 0);
  return need === undefined ? 0.5 : need / held;
}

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
  private jumped = -Infinity;
  /** Milliseconds of work that may be done, and since when they are counted. */
  private credit = 0;
  private paid = 0;
  /** GPU milliseconds per pixel written, as fast as it has been seen to go. */
  private pace = 3e-6;

  private constructor(private readonly device: GPUDevice) {
    this.encoder = new BlockEncoder(device);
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
    if (jump) this.jumped = now;
    this.sight.aim(camera, height);
    for (const p of this.pictures) if (p.counted) p.need = 0;
    for (const see of this.users) see(this.sight);
    this.pump();
  }

  /** Resolves when the picture is in its array, at any size. */
  add(p: Picture, due = false): Promise<void> {
    p.held = 0;
    p.due = due;
    this.pictures.add(p);
    return new Promise((done, fail) => {
      p.waiters.push({ done, fail });
      this.pump();
    });
  }

  drop(p: Picture): void {
    this.pictures.delete(p);
  }

  /** Something on the screen is missing or blurred. */
  get loading(): boolean {
    return this.worst() > 1;
  }

  /** Resolves when everything on the screen is sharp; after `most` milliseconds, when it is there. */
  async ready(most: number): Promise<void> {
    const end = performance.now() + most;
    while (this.worst() > (performance.now() < end ? 1 : MISSING - 1)) await nextFrame();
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
      // The loading screen does not wait for what is sharp enough.
      if (u > most && !(this.hidden && p.held && u <= 1)) [best, most] = [p, u];
    }
    return this.active + this.decoded.length < (most > 1 ? AHEAD : FEW) ? best : undefined;
  }

  private pump(): void {
    for (let p = this.next(); p; p = this.next()) {
      p.busy = true;
      this.active++;
      const { small, across = SMALL, full } = p.tiers;
      const url = small && !p.held && (p.need ?? 0) <= across ? small : full;
      void decode(url, () => p.width() * p.planes)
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
    let before: Promise<void> = Promise.resolve();
    while (this.decoded.length) {
      const start = performance.now();
      const share = this.hidden ? HIDDEN : !this.loading ? CALM : start - this.jumped < CUT ? RUSH : HURRY;
      this.credit = Math.min(0, this.credit) + share * Math.min(LONGEST, start - this.paid);
      this.paid = start;
      let pixels = 0;
      while (this.decoded.length && this.credit > 0) {
        const { p, image, last } = this.decoded.shift()!;
        const t = performance.now();
        // Its layer may have been given to another picture meanwhile.
        const write = async () => (this.pictures.has(p) ? p.write(image, this.encoder) : 0);
        await this.inTurn(write).then(
          (n) => {
            pixels += n;
            this.credit -= performance.now() - t + n * this.pace;
            p.held = image.width / p.planes;
            this.settle(p, (w) => w.done(), last || p.held >= p.width());
          },
          (e: unknown) => this.fail(p, e),
        );
        image.close();
      }
      this.pump();
      // The GPU is given the next batch when it has done the one before this.
      const done = this.device.queue.onSubmittedWorkDone().then(() => {
        if (pixels) this.pace = Math.min(this.pace, (performance.now() - start) / pixels);
      });
      await Promise.all([nextFrame(), before]);
      before = done;
    }
    this.uploading = false;
    if (!this.active) this.encoder.release();
    this.pump();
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

/** `whole`: it was not wider than `width`. */
async function decode(url: string, width: () => number): Promise<{ image: ImageBitmap; whole: boolean }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const options: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const image = await createImageBitmap(await response.blob(), options).catch(() => {
    throw new Error(`${url}: not a picture`);
  });
  const most = width();
  if (image.width <= most) return { image, whole: true };
  const fitted = await createImageBitmap(image, { ...options, resizeWidth: most, resizeHeight: Math.round((image.height * most) / image.width), resizeQuality: 'high' });
  image.close();
  return { image: fitted, whole: false };
}

/** The next frame, or soon when the page is hidden. */
const nextFrame = (): Promise<void> =>
  new Promise((next) => {
    const t = setTimeout(next, 100);
    requestAnimationFrame(() => {
      clearTimeout(t);
      next();
    });
  });
