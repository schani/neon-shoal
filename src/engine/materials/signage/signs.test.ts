import { expect, it } from 'vitest';
import { packSigns, SIGN_SIZE } from './pack';
import { SIGN_LIGHT } from './signLight';
import { SIGNS } from './signList';
import { curtainOf, SIGN_LAYERS, SIGN_SLOTS, signOf, signSlot, STEPS } from './signs';

it('every sign has its own place and a measured light', () => {
  expect(Object.values(SIGN_SLOTS).flat()).toHaveLength(SIGNS.length);
  expect(Object.values(SIGN_SLOTS).flat().every((s) => Number.isFinite(s.nits))).toBe(true);
  expect(new Set(SIGNS.map((s) => s.id)).size).toBe(SIGNS.length);
  const rects = packSigns(SIGNS).map((r, i) => ({ ...r, ...SIGNS[i]! }));
  for (const [i, a] of rects.entries()) {
    expect(SIGN_LIGHT[a.id]).toBeDefined();
    expect(Math.max(a.x + a.w, a.y + a.h)).toBeLessThanOrEqual(SIGN_SIZE);
    for (const b of rects.slice(i + 1)) expect(a.layer === b.layer && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
  }
});

it('a wished colour narrows the choice', () => {
  const red = signSlot('tall', 0.1, { color: 0xff2010 });
  expect((red.color >> 16) & 255).toBeGreaterThan(red.color & 255);
});

it('no two numbers get the same sign', () => {
  const ids = Array.from({ length: 256 * STEPS }, (_, n) => signOf(n % 2 ? 'tall' : 'wide', n).id);
  expect(new Set(ids).size).toBe(ids.length);
});

it('the pieces of a set sign cover its face once, each with a letter of its page', () => {
  for (const shape of ['wide', 'tall', 'icon'] as const)
    for (let n = 512; n < 1400; n++) {
      const { letters, aspect } = signOf(shape, n);
      expect(aspect).toBeGreaterThan(0.08);
      let area = 0;
      for (const { at: [x0, y0, x1, y1], uv, seed } of letters!) {
        area += (x1 - x0) * (y1 - y0);
        expect(Math.min(x0, y0, 1.0001 - x1, 1.0001 - y1, x1 - x0, y1 - y0)).toBeGreaterThanOrEqual(-1e-9);
        expect(uv.every(Number.isFinite) && uv[0] >= SIGN_LAYERS * 2 && seed >= 0 && seed <= 1).toBe(true);
      }
      expect(area).toBeCloseTo(1, 4);
    }
});

it('a door curtain has something to show on every length, and a name', () => {
  for (let n = 0; n < 1400; n++)
    for (let count = 3; count < 9; count++) {
      const { uvs } = curtainOf(n, count);
      expect(uvs).toHaveLength(count);
      expect(new Set(uvs.map(String)).size).toBeGreaterThan(1);
      expect(uvs.flat().every(Number.isFinite)).toBe(true);
    }
});
