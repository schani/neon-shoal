import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { type BodyAsk, type BodyData, bodyData, getPacked } from './assets';

export type BodyAnswer = BodyData | { error: string };

const post = (answer: BodyAnswer, moved: Transferable[] = []): void => (postMessage as (m: unknown, t: Transferable[]) => void)(answer, moved);

/** Unpacks bodies, which takes a tenth of a second, where no frame waits for it. */
onmessage = ({ data: { url, file } }: MessageEvent<BodyAsk>) => {
  Promise.all([getPacked(url), MeshoptDecoder.ready])
    .then(([bundle]) => bodyData(file, bundle))
    .then(
      (d) => post(d, [...d.streams, d.index].map((a) => a.buffer)),
      (e: unknown) => post({ error: e instanceof Error ? e.message : String(e) }),
    );
};
