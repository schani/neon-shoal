import { download } from '../download';
import { type Parts, spread, unpack } from './assets';

export type ModelAnswer = Parts | { error: string };

const post = (answer: ModelAnswer, moved: Transferable[] = []): void => (postMessage as (m: unknown, t: Transferable[]) => void)(answer, moved);

/** Unpacks a model, which takes up to a tenth of a second, where no frame waits for it. */
onmessage = ({ data }: MessageEvent<string>) => {
  download(data, (r) => r.blob())
    .then(async (file) => spread(await unpack(file)))
    .then(
      (p) => post(p, p.levels.flatMap(({ place, look, index }) => [place, look, index].map((a) => a.buffer))),
      (e: unknown) => post({ error: e instanceof Error ? e.message : String(e) }),
    );
};
