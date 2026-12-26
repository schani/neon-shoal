import { PerspectiveCamera } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { PictureAnswer, PictureAsk } from '../src/engine/textures/decode.worker';
import { type Picture, PictureQueue } from '../src/engine/textures/pictureQueue';
import { Pantry } from '../src/engine/textures/pantry';
import { Sight } from '../src/engine/textures/sight';

const camera = new PerspectiveCamera(35, 16 / 9, 0.1, 2500);

describe('sight', () => {
  const sight = new Sight();
  sight.aim(camera, 1440);

  it('knows how many pixels a metre covers', () => {
    expect(sight.scale(0, 0, -11, 1)).toBeCloseTo(1440 / 2 / Math.tan((35 * Math.PI) / 360) / 10);
  });

  it('puts what is out of the picture behind what is in it', () => {
    expect(sight.scale(0, 0, 11, 1)).toBeLessThan(sight.scale(0, 0, -11, 1));
  });

  it('measures boxes to their closest point', () => {
    const box = (...corners: number[]) => sight.box(Float32Array.from(corners), 0);
    expect(box(-1, -1, -30, 1, 1, -10)).toBeCloseTo(sight.scale(0, 0, -11, 1));
    expect(box(-1, -1, 10, 1, 1, 30)).toBeCloseTo(sight.scale(0, 0, 11, 1));
  });
});

describe('picture queue', () => {
  const written: string[] = [];
  let queue: PictureQueue;
  const picture = (name: string, need: number): Picture => ({
    key: name,
    tiers: { small: `${name}.256`, full: `${name}.1024` },
    counted: true,
    need,
    held: 0,
    due: false,
    busy: false,
    waiters: [],
    planes: 1,
    width: () => 1024,
    write: (_image, _encoder, _turn, most) => {
      written.push(`${name}.${most}`);
      return Promise.resolve();
    },
    put: (data, across) => {
      written.push(`${name}.${across}: ${data.join()}`);
      return Promise.resolve();
    },
    place: () => undefined,
  });

  beforeAll(() => {
    vi.stubGlobal('location', { href: 'http://town/' });
    vi.stubGlobal(
      'Worker',
      class {
        onmessage: ((e: { data: PictureAnswer }) => void) | null = null;
        postMessage({ id, url }: PictureAsk): void {
          const image = { width: Number(url.split('.')[1]), height: 1, close: () => {} } as ImageBitmap;
          setTimeout(() => this.onmessage?.({ data: { id, image, whole: true } }));
        }
      },
    );
    vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next));
    const kept: Record<string, [across: number, data: number[]]> = { old: [512, [1, 2]], older: [256, [3]] };
    vi.spyOn(Pantry, 'open').mockReturnValue({
      known: true,
      ready: Promise.resolve(),
      open: true,
      across: (key: string) => kept[key]?.[0] ?? 0,
      bytes: (key: string) => kept[key]![1].length,
      take: (keys: string[]) => Promise.resolve(Uint8Array.from(keys.flatMap((k) => kept[k]![1]))),
      keep: () => {},
    } as unknown as Pantry);
    queue = PictureQueue.of({ features: new Set(['texture-compression-bc']), createSampler: () => ({}), queue: { onSubmittedWorkDone: () => Promise.resolve() } } as unknown as GPUDevice);
    return () => (vi.unstubAllGlobals(), vi.restoreAllMocks());
  });

  it('takes what an earlier visit has kept, and fetches what that lacks', async () => {
    const [old, older] = [picture('old', 700), picture('older', 700)];
    await Promise.all([old, older].map((p) => queue.add(p)));
    expect(written).toEqual(['old.512: 1,2', 'older.256: 3']);
    await queue.ready(1000);
    expect(written).toEqual(['old.512: 1,2', 'older.256: 3', 'older.1024']);
    for (const p of [old, older]) queue.drop(p);
  });

  it('brings each picture at the size it has on the screen', async () => {
    const [close, near, far, unseen] = [picture('close', 900), picture('near', 300), picture('far', 100), picture('unseen', 0)];
    await Promise.all([close, near, far, unseen].map((p) => queue.add(p)));
    await queue.ready(1000);
    expect(written).toContain('close.1024');
    expect(written).toContain('near.256');
    expect(written).toContain('far.256');

    // The first frames wait for no more. Then what is seen comes ahead of its time, the rest does not.
    expect(written).not.toContain('near.512');
    expect(written).not.toContain('far.1024');
    queue.hidden = false;
    queue.reveal();
    await queue.shown;
    queue.each(() => ([near.need, far.need] = [300, 100]));
    queue.look(camera, 1440, true);
    await vi.waitFor(() => expect(written).toContain('far.1024'));
    expect(written.indexOf('near.512')).toBeGreaterThan(written.indexOf('near.256'));
    expect(written).not.toContain('unseen.1024');

    // The camera moves.
    queue.each(() => (unseen.need = 600));
    queue.look(camera, 1440, true);
    expect(queue.loading).toBe(true);
    await vi.waitFor(() => expect(written).toContain('unseen.1024'));
    expect(queue.loading).toBe(false);
  });
});
