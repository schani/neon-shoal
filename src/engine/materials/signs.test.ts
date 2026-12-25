import { expect, it } from 'vitest';
import { ATLAS_SIZE, SIGN_ART, SIGN_RECTS, SIGN_SLOTS } from './signs';

it('every sign has its own place inside the atlas', () => {
  expect(SIGN_ART.length).toBeGreaterThanOrEqual(60);
  expect(Object.values(SIGN_SLOTS).flat()).toHaveLength(SIGN_ART.length);
  for (const r of SIGN_RECTS) {
    expect(r.x + r.w).toBeLessThanOrEqual(ATLAS_SIZE);
    expect(r.y + r.h).toBeLessThanOrEqual(ATLAS_SIZE);
  }
  for (const [i, a] of SIGN_RECTS.entries())
    for (const b of SIGN_RECTS.slice(i + 1)) expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false);
});
