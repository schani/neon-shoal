import { nextFrame } from './pictureQueue';

/** A picture gets a place when it needs this share of what the coarse ones have. */
const SOON = 0.8;
/** Below this share it leaves its place to anybody. What is behind the camera counts for a fifth, so turning round changes nothing. */
const DONE = 0.15;
/** Otherwise whoever takes it must need so many times as much. */
const MORE = 2;
/** Milliseconds before a picture that did not come is asked for again. */
const REST = 10_000;

/** A few large layers for the pictures that are closest; all others make do with coarse ones, which are always there. */
export class Places {
  /** By place: whose picture is there or on its way, or -1. */
  private readonly held: number[];
  private readonly rest = new Map<number, number>();

  /** `coarse`: pixels that the others are wide. `load` fills a place, and `move` tells where a picture is found, or -1. */
  constructor(
    count: number,
    private readonly coarse: number,
    private readonly load: (picture: number, place: number) => Promise<unknown>,
    private readonly move: (picture: number, place: number) => void,
  ) {
    this.held = new Array<number>(count).fill(-1);
  }

  /** `need`: pixels that each picture is wide on the screen. Returns whose picture is in each place. */
  update(need: ArrayLike<number>): readonly number[] {
    const { held, coarse, rest } = this;
    const now = performance.now();
    const next = Array.from(need, (n, i) => (n > coarse * SOON && (rest.get(i) ?? 0) <= now ? i : -1))
      .filter((i) => i >= 0 && !held.includes(i))
      .sort((a, b) => need[b]! - need[a]!);
    const of = (at: number): number => (held[at]! < 0 ? 0 : need[held[at]!]!);
    for (const i of next) {
      const at = held.reduce((best, _, k) => (of(k) < of(best) ? k : best), 0);
      if (of(at) > coarse * DONE && of(at) * MORE > need[i]!) break;
      void this.give(at, i);
    }
    return held;
  }

  private async give(at: number, picture: number): Promise<void> {
    const { held } = this;
    const old = held[at]!;
    held[at] = picture;
    if (old >= 0) {
      this.move(old, -1);
      // The frame that is being drawn may still show the old one.
      await nextFrame();
      await nextFrame();
    }
    const mine = (): boolean => held[at] === picture;
    if (!mine()) return;
    await this.load(picture, at).then(
      () => mine() && this.move(picture, at),
      (e: unknown) => {
        console.warn(e);
        this.rest.set(picture, performance.now() + REST);
        if (mine()) held[at] = -1;
      },
    );
  }
}
