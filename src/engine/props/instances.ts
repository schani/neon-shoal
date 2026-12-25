import { DataUtils, Quaternion, StorageBufferAttribute, Vector3 } from 'three/webgpu';
import type { Sight } from '../textures/sight';
import type { PropName, PropRef } from './catalog';
import { MODEL_ID, NAMES } from './library';

/** uvec4s per instance: position + scale; rotation; model | mode << 10 | seed << 14 | wear << 22, tint, stretch + glow as halves, part. */
export const STRIDE = 3;
/** Model id of an unused slot. */
export const EMPTY = 1023;
const WORDS = STRIDE * 4;

interface Range {
  start: number;
  size: number;
  used: number;
}

/** Every placed prop, in one storage buffer. Each group owns a range with some slack, so an edit uploads that range alone. */
export class Instances {
  readonly attribute: StorageBufferAttribute;
  /** Slots in use are all below this. */
  high = 0;
  /** Placed instances by model. */
  readonly counts = new Uint32Array(NAMES.length);
  private readonly words: Uint32Array;
  private readonly floats: Float32Array;
  private readonly ranges = new Map<string, Range>();
  private readonly free: Range[] = [];

  constructor(readonly capacity: number) {
    this.words = new Uint32Array(capacity * WORDS);
    this.floats = new Float32Array(this.words.buffer);
    for (let i = 0; i < capacity; i++) this.words[i * WORDS + 8] = EMPTY;
    this.attribute = new StorageBufferAttribute(this.words, 4);
    this.attribute.name = 'Props';
  }

  /** Replace a group. Returns whether anything changed. */
  set(group: string, refs: readonly PropRef[]): boolean {
    let r = this.ranges.get(group);
    if (!r && !refs.length) return false;
    if (r && (r.size < refs.length || (refs.length < r.size / 4 && r.size > 64))) {
      this.release(group, r);
      r = undefined;
    }
    if (!refs.length) {
      if (r) this.release(group, r);
      return true;
    }
    if (!r) {
      r = this.claim(refs.length);
      if (!r) {
        console.warn(`props: no room for ${refs.length} in ${group}`);
        return true;
      }
      this.ranges.set(group, r);
    }
    this.recount(r, -1);
    const { words, floats } = this;
    refs.forEach((p, i) => {
      const o = (r.start + i) * WORDS;
      floats[o] = p.x;
      floats[o + 1] = p.y;
      floats[o + 2] = p.z;
      floats[o + 3] = p.scale;
      floats.set(p.q, o + 4);
      words[o + 8] = MODEL_ID[p.name] | (p.mode << 10) | (byte(p.seed) << 14) | (byte(p.wear) << 22);
      words[o + 9] = p.tint;
      words[o + 10] = DataUtils.toHalfFloat(p.stretch) | (DataUtils.toHalfFloat(p.glow) << 16);
      words[o + 11] = p.part;
    });
    for (let i = refs.length; i < r.used; i++) words[(r.start + i) * WORDS + 8] = EMPTY;
    this.upload(r.start, Math.max(refs.length, r.used));
    r.used = refs.length;
    this.recount(r, 1);
    return true;
  }

  /** Pixels that a metre of each model covers on the screen, in its largest copy. `reach`: how far each model goes from its origin. */
  measure(sight: Sight, reach: Float32Array, near: Float32Array): void {
    const { words, floats } = this;
    near.fill(0);
    for (let o = 0; o < this.high * WORDS; o += WORDS) {
      const model = words[o + 8]! & 1023;
      if (model === EMPTY) continue;
      const scale = floats[o + 3]!;
      near[model] = Math.max(near[model]!, sight.scale(floats[o]!, floats[o + 1]!, floats[o + 2]!, reach[model]! * scale) * scale);
    }
  }

  /** Everything placed. */
  each(fn: (model: PropName, at: Vector3, q: Quaternion, scale: number) => void): void {
    const { words, floats } = this;
    const at = new Vector3();
    const q = new Quaternion();
    for (let o = 0; o < this.high * WORDS; o += WORDS) {
      const model = words[o + 8]! & 1023;
      if (model !== EMPTY) fn(NAMES[model]!, at.fromArray(floats, o), q.fromArray(floats, o + 4), floats[o + 3]!);
    }
  }

  private recount(r: Range, sign: number): void {
    for (let i = r.start; i < r.start + r.used; i++) this.counts[this.words[i * WORDS + 8]! & 1023]! += sign;
  }

  private upload(start: number, count: number): void {
    this.attribute.addUpdateRange(start * WORDS, count * WORDS);
    this.attribute.needsUpdate = true;
  }

  private release(group: string, r: Range): void {
    this.recount(r, -1);
    for (let i = r.start; i < r.start + r.used; i++) this.words[i * WORDS + 8] = EMPTY;
    this.upload(r.start, r.used);
    this.ranges.delete(group);
    // Neighbouring gaps join.
    this.free.push(r);
    this.free.sort((a, b) => a.start - b.start);
    for (let i = this.free.length - 1; i > 0; i--) {
      const [a, b] = [this.free[i - 1]!, this.free[i]!];
      if (a.start + a.size !== b.start) continue;
      a.size += b.size;
      this.free.splice(i, 1);
    }
    const last = this.free.at(-1);
    if (last && last.start + last.size === this.high) {
      this.high = last.start;
      this.free.pop();
    }
  }

  private claim(count: number): Range | undefined {
    const size = Math.ceil((count * 1.2 + 8) / 16) * 16;
    const gap = this.free.find((f) => f.size >= size);
    if (gap) {
      const r = { start: gap.start, size, used: 0 };
      gap.start += size;
      gap.size -= size;
      if (!gap.size) this.free.splice(this.free.indexOf(gap), 1);
      return r;
    }
    if (this.high + size > this.capacity) return undefined;
    const r = { start: this.high, size, used: 0 };
    this.high += size;
    return r;
  }
}

const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
