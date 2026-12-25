import type { WebGPURenderer } from 'three/webgpu';
import { uniformArray } from 'three/tsl';
import type { N } from '../../nodes';
import { TextureArray } from '../../textures/textureArray';
import { type Avatar, picture } from './assets';

/** Avatars whose largest pictures are kept. */
const HELD = 8;
/** Metres within which the usual pictures look soft. */
const REACH = 3.5;
/** After everything the game loads at the start. */
const PRIORITY = 1e6;

/** The largest pictures, 5 MB per avatar on the GPU, for whoever stands close. */
export class ClosePictures {
  /** Body and head of each avatar held, one after the other. */
  readonly color: TextureArray;
  /** Per avatar: its place in `color`, or -1. */
  readonly places: N;
  private readonly place: number[];
  private readonly nearest: number[];
  private readonly held: number[] = new Array<number>(HELD).fill(-1);
  private readonly used: number[] = new Array<number>(HELD).fill(0);
  private frame = 0;
  private busy = false;

  constructor(renderer: WebGPURenderer, private readonly avatars: readonly Avatar[]) {
    this.color = new TextureArray(renderer, { label: 'people close by', kind: 'color', size: 2048, layers: HELD * 2, bare: true });
    this.place = avatars.map(() => -1);
    this.nearest = avatars.map(() => Infinity);
    this.places = uniformArray(this.place, 'float');
  }

  /** Somebody with this body is `d` metres away. */
  see(avatar: number, d: number): void {
    if (d < this.nearest[avatar]!) this.nearest[avatar] = d;
  }

  /** Once per frame: fetches what is missing, one avatar at a time, in place of whoever has been away longest. */
  update(): void {
    const { nearest, place, held, used } = this;
    this.frame++;
    let next = -1;
    nearest.forEach((d, a) => {
      if (d > REACH) return;
      const at = held.indexOf(a);
      if (at >= 0) used[at] = this.frame;
      else if (next < 0 || d < nearest[next]!) next = a;
    });
    nearest.fill(Infinity);
    if (next < 0 || this.busy) return;
    const at = used.indexOf(Math.min(...used));
    if (used[at] === this.frame) return;
    if (held[at]! >= 0) place[held[at]!] = -1;
    held[at] = next;
    used[at] = this.frame;
    this.busy = true;
    const { name } = this.avatars[next]!;
    Promise.all(['body', 'head'].map((part, i) => this.color.load(at * 2 + i, picture(`${name}.${part}`).large, PRIORITY)))
      .then(() => (place[next] = at), (e: unknown) => console.warn(e))
      .finally(() => (this.busy = false));
  }
}
