import type { WebGPURenderer } from 'three/webgpu';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClosePictures } from '../src/engine/actors/people/close';
import type { Avatar } from '../src/engine/actors/people/assets';
import { download } from '../src/engine/download';
import { MODEL_ID, PropLibrary } from '../src/engine/props/library';
import { BlockEncoder } from '../src/engine/textures/blockEncoder';
import type { PictureAnswer, PictureAsk } from '../src/engine/textures/decode.worker';
import { PictureQueue } from '../src/engine/textures/pictureQueue';
import { setTextureDetail } from '../src/engine/textures/textureArray';

// Not a mock of the module: without isolation another file may have loaded it before.
vi.spyOn(BlockEncoder.prototype, 'write').mockResolvedValue();

const warned = vi.spyOn(console, 'warn');
beforeEach(() => void warned.mockReset());
afterAll(() => void vi.unstubAllGlobals());

describe('a download', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const bytes = (url: string) => download(url, (r) => r.arrayBuffer());

  it('survives a connection that drops for a moment', async () => {
    const answers = [() => Promise.reject(new TypeError('Failed to fetch')), async () => new Response(null, { status: 503 }), async () => new Response(new Uint8Array(3))];
    const fetch = vi.fn(() => answers.shift()!());
    vi.stubGlobal('fetch', fetch);
    const file = bytes('/a.bin');
    await vi.advanceTimersByTimeAsync(400);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await file).byteLength).toBe(3);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('gives up after a few tries, and at once when there is no such file', async () => {
    const fetch = vi.fn(async (url: string) => new Response(null, { status: url === '/none.bin' ? 404 : 500 }));
    vi.stubGlobal('fetch', fetch);
    await expect(bytes('/none.bin')).rejects.toThrow('/none.bin: 404');
    expect(fetch).toHaveBeenCalledTimes(1);
    const broken = expect(bytes('/a.bin')).rejects.toThrow('/a.bin: 500');
    await vi.advanceTimersByTimeAsync(60_000);
    await broken;
    expect(fetch).toHaveBeenCalledTimes(5);
  });
});

/** Files that cannot be had. */
let gone = (_: string): boolean => false;
const asked: string[] = [];
/** Every picture arrives, or fails to, 20 ms after it was asked for. */
class Pictures {
  onmessage: ((e: { data: PictureAnswer }) => void) | null = null;
  postMessage({ id, url, most }: PictureAsk): void {
    asked.push(url);
    setTimeout(() => this.onmessage?.({ data: gone(url) ? { id, error: url } : { id, image: { width: most, close: () => {} } as ImageBitmap, whole: true } }), 20);
  }
}
const flags = new Proxy({}, { get: () => 1 }) as never;
const device = {
  features: new Set(),
  createSampler: () => ({}),
  createTexture: ({ size: [width, , depthOrArrayLayers], format, mipLevelCount }: { size: number[]; format: string; mipLevelCount: number }) => ({ width, depthOrArrayLayers, format, mipLevelCount, destroy() {} }),
  createBuffer: () => ({}),
  createCommandEncoder: () => ({ copyTextureToTexture() {}, finish() {} }),
  queue: { submit() {}, writeBuffer() {}, onSubmittedWorkDone: async () => {} },
} as unknown as GPUDevice;
const renderer = { backend: { device, destroyTexture() {}, get: () => ({}) } } as unknown as WebGPURenderer;

describe('pictures of people near by', () => {
  beforeAll(() => {
    vi.stubGlobal('GPUTextureUsage', flags);
    vi.stubGlobal('location', { href: 'http://town/' });
    vi.stubGlobal('Worker', Pictures);
    vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next, 1));
  });
  beforeEach(() => {
    vi.useFakeTimers();
    PictureQueue.of(device).hidden = false;
    gone = () => false;
  });
  afterEach(() => void vi.useRealTimers());

  const cast = Array.from({ length: 12 }, (_, i) => ({ name: `a${i}`, cards: true })) as unknown as Avatar[];
  /** Frames in which these avatars stand `d` metres away. */
  const stand = async (close: ClosePictures, frames: number, who: readonly number[], d: number) => {
    for (let i = 0; i < frames; i++) {
      for (const a of who) close.see(a, d);
      close.update();
      await vi.advanceTimersByTimeAsync(16);
    }
  };

  it('are not asked for in every frame while they cannot be had', async () => {
    const close = new ClosePictures(renderer, cast);
    const shared = Promise.all(close.shared());
    await vi.advanceTimersByTimeAsync(2000);
    await shared;
    gone = () => true;
    asked.length = 0;
    await stand(close, 600, [3], 2);
    expect(asked).toHaveLength(6);
    gone = () => false;
    await stand(close, 300, [3], 2);
    expect(asked).toHaveLength(12);
    expect(close.places.array[3]).toMatchObject({ x: expect.any(Number) as number });
  });

  it('reach their full size when the quality goes up while somebody new walks by', async () => {
    setTextureDetail(device, 1);
    await vi.advanceTimersByTimeAsync(50);
    const close = new ClosePictures(renderer, cast);
    const shared = Promise.all(close.shared());
    await vi.advanceTimersByTimeAsync(2000);
    await shared;
    const across = () => [close.color, close.relief, close.heads].map((t) => (t.map.sourceTexture as unknown as GPUTexture).width);
    await stand(close, 300, [0, 1, 2, 3, 4, 5, 6, 7], 5);
    expect(across()).toEqual([512, 512, 1024]);
    setTextureDetail(device, 0);
    await stand(close, 1, [0, 1, 2, 3, 4, 5, 6, 7], 5);
    await stand(close, 300, [0, 1, 2, 3, 4, 5, 6, 8], 5);
    expect(across()).toEqual([1024, 1024, 2048]);
  });
});

describe('a prop model', () => {
  const id = MODEL_ID.vending_machine;
  let calls: string[] = [];
  let library: PropLibrary;
  /** First level that can be drawn; 4 is none. */
  const level = () => library.models.array[id * 20 + 7]!;

  beforeEach(async () => {
    calls = [];
    const { readFile } = await import('node:fs/promises');
    vi.stubGlobal('GPUBufferUsage', flags);
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      if (gone(url)) throw new TypeError('Failed to fetch');
      return new Response(await readFile(`public/${url.replace(/^\.?\//, '')}`));
    });
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    library = new PropLibrary(renderer);
  });
  afterEach(() => void vi.useRealTimers());

  /** Let files be read for real while the pauses are skipped. */
  const pass = async (until: () => boolean) => {
    for (let i = 0; i < 2000 && !until(); i++) {
      await vi.advanceTimersByTimeAsync(20);
      await new Promise(setImmediate);
    }
    expect(until()).toBe(true);
  };

  it('is drawn although its first request fails', async () => {
    gone = () => calls.length === 1;
    library.want(id);
    let settled = false;
    void library.settle().then(() => (settled = true));
    await pass(() => settled);
    expect(calls).toHaveLength(2);
    expect(level()).toBeLessThan(4);
  });

  it('holds nobody up when it cannot be had, and is asked for again when it is placed again', async () => {
    gone = () => true;
    library.want(id);
    let settled = false;
    void library.settle().then(() => (settled = true));
    await pass(() => settled);
    expect(level()).toBe(4);
    gone = () => false;
    library.want(id);
    await pass(() => level() < 4);
  });
});
