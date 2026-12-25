import type { MeshChunk, Stream } from './meshWriter';

type Chunks = Partial<Record<Stream, MeshChunk>>;

/** Vertices that one chunk may have: the GPU keeps its indices in 16 bits. */
export const CHUNK_VERTICES = 65536;

/** Cut drawings that are too large for one unit of the city, in the order in which they were drawn. */
export function portions(chunks: Chunks): Chunks[] {
  const out: Chunks[] = [{}];
  for (const [stream, c] of Object.entries(chunks) as [Stream, MeshChunk][])
    (c.vertices > CHUNK_VERTICES ? cut(c) : [c]).forEach((part, i) => ((out[i] ??= {})[stream] = part));
  return out;
}

function cut({ index, position, uv, normal, tint, data, part }: MeshChunk): MeshChunk[] {
  const out: MeshChunk[] = [];
  let [from, low, high] = [0, Infinity, 0];
  const close = (to: number): void => {
    const end = high + 1;
    const rows = <T extends Float32Array | Uint32Array>(a: T, size = 1): T => a.slice(low * size, end * size) as T;
    out.push({ vertices: end - low, position: rows(position, 3), uv: rows(uv, 2), normal: rows(normal), tint: rows(tint), data: rows(data), part: rows(part), index: index.slice(from, to).map((v) => v - low) });
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = Math.min(index[i]!, index[i + 1]!, index[i + 2]!);
    const b = Math.max(index[i]!, index[i + 1]!, index[i + 2]!);
    if (Math.max(high, b) - Math.min(low, a) >= CHUNK_VERTICES) {
      close(i);
      [from, low, high] = [i, a, b];
    } else [low, high] = [Math.min(low, a), Math.max(high, b)];
  }
  close(index.length);
  return out;
}
