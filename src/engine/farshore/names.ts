import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, type Texture } from 'three/webgpu';

/** What the signs across the bay say. */
export const NAMES = ['UNION HEAVY WORKS', '大同', 'BOREAL', 'VEGA', '東海倉庫', 'TITAN', '天星小輪', 'PACIFIC'] as const;
const WIDE = 512;
const HIGH = 64;

/** Width of a sign for its height. */
export const lengthOf = (name: number): number => [...NAMES[name]!].reduce((sum, c) => sum + (c > '\u2000' ? 1 : c === ' ' ? 0.35 : 0.68), 0.5);

/** All names under each other, each stretched over the whole width; panels of the right length undo that. */
export function namesTexture(): Texture {
  const canvas = new OffscreenCanvas(WIDE, HIGH * NAMES.length);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.font = `800 ${HIGH * 0.8}px "Helvetica Neue", Arial, "Hiragino Sans", "Noto Sans CJK JP", sans-serif`;
  NAMES.forEach((name, i) => {
    const pad = (WIDE * 0.2) / lengthOf(i);
    g.setTransform((WIDE - pad * 2) / g.measureText(name).width, 0, 0, 1, pad, HIGH * (i + 0.54));
    g.fillText(name, 0, 0);
  });
  const t = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  t.name = 'far shore signs';
  t.flipY = false;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  return t;
}
