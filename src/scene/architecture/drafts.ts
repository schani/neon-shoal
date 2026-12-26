import type { Drawing } from '../../engine';
import type { Town } from '../../model';
import { Architecture, type Commission, type Draft } from './architecture';

/** Draws a town for another thread, handing over what there is every so many milliseconds. `buffer` holds all numbers of a part. */
export function* drafts(town: Town, commission: Commission, every: number): Generator<{ part: Draft; buffer: ArrayBuffer }> {
  const drawn = new Map<number, Drawing['chunks']>();
  const none = (): void => {};
  const engine = { geometry: { set: (id: number, chunks: Drawing['chunks'] | null) => !!chunks && !!drawn.set(id, chunks) }, props: { set: none, expect: none }, lights: { set: none }, invalidateShadows: none };
  const architecture = new Architecture(engine, town);
  town.load(commission.rooms);
  architecture.begin(commission);
  while (architecture.behind) {
    architecture.flush(every);
    const part = architecture.draft(drawn);
    drawn.clear();
    yield { part, buffer: pack(part) };
  }
}

/** Thousands of small buffers take long to hand over. */
function pack({ rooms }: Draft): ArrayBuffer {
  const chunks = rooms.flatMap(([, , c]) => Object.values(c));
  const lists = chunks.flatMap((c) => Object.entries(c).filter((e): e is [string, Float32Array] => ArrayBuffer.isView(e[1])).map(([name, v]) => ({ c, name, v })));
  const all = new ArrayBuffer(lists.reduce((sum, { v }) => sum + v.byteLength, 0));
  let at = 0;
  for (const { c, name, v } of lists) {
    const to = new (v.constructor as Float32ArrayConstructor)(all, at, v.length);
    to.set(v);
    Object.assign(c, { [name]: to });
    at += v.byteLength;
  }
  return all;
}
