import { Matrix4 } from 'three/webgpu';

/** Vehicles without a picture, as many as there may be. */
export class Fleet {
  readonly slots: (object | null)[] = Array(72).fill(null);
  readonly shine = () => {};
  add(model: string, look: object = {}): object | null {
    const k = this.slots.indexOf(null);
    return k < 0 ? null : (this.slots[k] = { model, matrix: new Matrix4(), presence: 0, lamps: 1, brake: 0, signal: 0, thrust: 0, cabin: 0, spin: 0, gear: 0, alarm: 0, seed: 0.5, ...look });
  }
  remove(v: object): void {
    const k = this.slots.indexOf(v);
    if (k < 0) throw new Error('removed twice');
    this.slots[k] = null;
  }
  get used(): number {
    return this.slots.filter(Boolean).length;
  }
}
