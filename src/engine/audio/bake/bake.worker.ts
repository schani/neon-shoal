import { RECIPES } from './recipes';

/** Renders its share of the sounds, handing each over as soon as it is done, then null. */
onmessage = ({ data }: MessageEvent<{ part: number; parts: number }>) => {
  const port = self as unknown as Worker;
  let i = 0;
  for (const [id, make] of RECIPES) {
    if (i++ % data.parts !== data.part) continue;
    const { rate, channels, loop } = make();
    port.postMessage({ id, rate, channels, loop }, channels.map((c) => c.buffer as ArrayBuffer));
  }
  port.postMessage(null);
  close();
};
