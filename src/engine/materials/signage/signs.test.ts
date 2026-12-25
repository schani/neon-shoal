import { expect, it } from 'vitest';
import { packSigns, SIGN_SIZE } from './pack';
import { SIGN_LIGHT } from './signLight';
import { SIGNS } from './signList';
import { SIGN_SLOTS, signSlot } from './signs';

it('every sign has its own place and a measured light', () => {
  expect(Object.values(SIGN_SLOTS).flat()).toHaveLength(SIGNS.length);
  for (const s of Object.values(SIGN_SLOTS).flat()) expect(s.nits, s.id).toBeGreaterThanOrEqual(0);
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
