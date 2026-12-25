import type { Stream } from '../geometry/meshWriter';
import { type Clusters, cluster, type Point } from './clusters';
import { ready, simplify, type Solid } from './simplify';

export interface LodRequest {
  id: number;
  /** Goes back with the answer, which is dropped when the unit changed meanwhile. */
  hash: number;
  centre: Point;
  solids: Partial<Record<Stream, Solid>>;
}

export interface LodAnswer {
  id: number;
  hash: number;
  /** Per stream and level of `ERRORS`; null where the level before will do. */
  levels: Partial<Record<Stream, (Clusters | null)[]>>;
}

self.onmessage = async ({ data: { id, hash, centre, solids } }: MessageEvent<LodRequest>) => {
  await ready;
  const levels: LodAnswer['levels'] = {};
  const buffers: ArrayBufferLike[] = [];
  for (const [stream, solid] of Object.entries(solids) as [Stream, Solid][])
    levels[stream] = simplify(solid).map((index) => {
      if (!index) return null;
      const c = cluster(solid.position, index, stream, centre, true);
      buffers.push(c.index.buffer, c.rows.buffer);
      return c;
    });
  self.postMessage({ id, hash, levels } satisfies LodAnswer, { transfer: buffers as ArrayBuffer[] });
};
