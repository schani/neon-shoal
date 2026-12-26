import { Vector2, type WebGPURenderer } from 'three/webgpu';
import { uniformArray } from 'three/tsl';
import type { N } from '../../nodes';
import { TextureArray } from '../../textures/textureArray';
import { type Avatar, picture } from './assets';
import { SHARED } from './material';

/** Avatars drawn finer than the rest, and those whose heads are finer still. */
const NEAR = 8;
const HEADS = 4;
/** Milliseconds before pictures that did not come are asked for again. */
const REST = 10_000;
/** Layers of the near arrays per avatar: body and head, and in colour the hair that is cut out. */
const COLORS = 3;
const RELIEFS = 2;
/** Where pictures shared by everybody begin among the near reliefs. */
export const SHARED_AT = NEAR * RELIEFS;

/** Keeps what the avatars nearest to the camera need, `held` at a time. */
class Nearest {
  private readonly nearest: number[];
  private readonly held: number[];
  /** Frame each was last wanted in; infinite while it loads. */
  private readonly used: number[];
  /** When each avatar may be asked for again. */
  private readonly rest: number[];
  private frame = 0;
  private loading = 0;

  /** `load` fills a place; `move` tells where an avatar is found, or -1. */
  constructor(
    avatars: number,
    held: number,
    /** Metres within which the coarser pictures look soft. */
    private readonly reach: number,
    private readonly load: (avatar: number, at: number) => Promise<void>[],
    private readonly move: (avatar: number, at: number) => void,
  ) {
    this.nearest = new Array<number>(avatars).fill(Infinity);
    this.held = new Array<number>(held).fill(-1);
    this.used = new Array<number>(held).fill(0);
    this.rest = new Array<number>(avatars).fill(0);
  }

  see(avatar: number, d: number): void {
    if (d < this.nearest[avatar]!) this.nearest[avatar] = d;
  }

  /** Once per frame: fetches what is missing, two avatars at a time, in place of whoever has been away longest. */
  update(): void {
    const { nearest, held, used, rest } = this;
    const now = performance.now();
    this.frame++;
    let next = -1;
    nearest.forEach((d, a) => {
      if (d > this.reach) return;
      const at = held.indexOf(a);
      if (at >= 0) used[at] = Math.max(used[at]!, this.frame);
      else if (rest[a]! <= now && (next < 0 || d < nearest[next]!)) next = a;
    });
    nearest.fill(Infinity);
    if (next < 0 || this.loading > 1) return;
    const at = used.indexOf(Math.min(...used));
    if (used[at]! >= this.frame) return;
    if (held[at]! >= 0) this.move(held[at]!, -1);
    held[at] = next;
    used[at] = Infinity;
    this.loading++;
    Promise.all(this.load(next, at))
      .then(
        () => this.move(next, at),
        (e: unknown) => {
          console.warn(e);
          held[at] = -1;
          rest[next] = performance.now() + REST;
        },
      )
      .finally(() => {
        used[at] = this.frame;
        this.loading--;
      });
  }
}

/** Finer pictures for whoever stands near; everybody else makes do with 512 pixels of colour and 256 of relief and hair. */
export class ClosePictures {
  readonly color: TextureArray;
  readonly relief: TextureArray;
  readonly heads: TextureArray;
  /** Per avatar: its place among the near ones and among the heads, or -1. */
  readonly places: N;
  private readonly sets: readonly Nearest[];

  constructor(renderer: WebGPURenderer, avatars: readonly Avatar[]) {
    this.color = new TextureArray(renderer, { label: 'people near by', kind: 'color', size: 1024, layers: NEAR * COLORS, bare: true });
    this.relief = new TextureArray(renderer, { label: 'people relief near by', kind: 'mask', size: 1024, layers: SHARED_AT + SHARED.length, planes: 3 });
    this.heads = new TextureArray(renderer, { label: 'people heads', kind: 'color', size: 2048, layers: HEADS, bare: true });
    const places = avatars.map(() => new Vector2(-1, -1));
    this.places = uniformArray(places);
    const load = (into: TextureArray, layer: number, url: string) => into.load(layer, url);
    this.sets = [
      new Nearest(
        avatars.length,
        NEAR,
        14,
        (a, at) => {
          const { name, cards } = avatars[a]!;
          return [
            ...['body', 'head'].flatMap((part, i) => [load(this.color, at * COLORS + i, picture(`cast/${name}.${part}`).full), load(this.relief, at * RELIEFS + i, picture(`cast/${name}.${part}.n`).full)]),
            ...(cards ? [load(this.color, at * COLORS + 2, picture(`cast/${name}.extra`).full)] : []),
          ];
        },
        (a, at) => (places[a]!.x = at),
      ),
      new Nearest(avatars.length, HEADS, 3.5, (a, at) => [load(this.heads, at, picture(`cast/${avatars[a]!.name}.head`).large)], (a, at) => (places[a]!.y = at)),
    ];
  }

  /** What everybody shares is always there. */
  shared(): Promise<void>[] {
    return SHARED.map((name, i) => this.relief.load(SHARED_AT + i, picture(`${name}.n`)));
  }

  /** Somebody with this body is `d` metres away. */
  see(avatar: number, d: number): void {
    for (const s of this.sets) s.see(avatar, d);
  }

  update(): void {
    for (const s of this.sets) s.update();
  }
}
