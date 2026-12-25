/** `most`: pixels of its width that are of use. */
export interface PictureAsk {
  id: number;
  url: string;
  most: number;
}
/** `whole`: it was not wider than that. */
export type PictureAnswer = { id: number; image: ImageBitmap; whole: boolean } | { id: number; error: string };

/** Fetches and decodes pictures, and makes them smaller, which takes long, where no frame waits for it. */
async function decode({ url, most }: PictureAsk): Promise<{ image: ImageBitmap; whole: boolean }> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const options: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const image = await createImageBitmap(await response.blob(), options).catch(() => {
    throw new Error(`${url}: not a picture`);
  });
  if (image.width <= most) return { image, whole: true };
  const fitted = await createImageBitmap(image, { ...options, resizeWidth: most, resizeHeight: Math.round((image.height * most) / image.width), resizeQuality: 'high' });
  image.close();
  return { image: fitted, whole: false };
}

const post = (answer: PictureAnswer, moved: Transferable[] = []): void => (postMessage as (m: unknown, t: Transferable[]) => void)(answer, moved);

onmessage = ({ data }: MessageEvent<PictureAsk>) => {
  decode(data).then(
    ({ image, whole }) => post({ id: data.id, image, whole }, [image]),
    (e: unknown) => post({ id: data.id, error: e instanceof Error ? e.message : String(e) }),
  );
};
