import { afterEach, expect, it, vi } from 'vitest';
import { Engine } from '../src/engine/engine';

afterEach(() => void vi.unstubAllGlobals());

it('says so when the graphics chip can do no more than WebGPU promises', async () => {
  const limits = { maxSampledTexturesPerShaderStage: 16, maxColorAttachmentBytesPerSample: 32 };
  const start = () => Engine.create({} as HTMLCanvasElement, 1, () => {}, 'high');
  vi.stubGlobal('navigator', { gpu: { requestAdapter: () => Promise.resolve({ limits }) } });
  await expect(start()).rejects.toThrow('gpu-weak');
  vi.stubGlobal('navigator', { gpu: { requestAdapter: () => Promise.resolve(null) } });
  await expect(start()).rejects.toThrow('no-webgpu');
});
