import { describe, expect, it } from 'vitest';
import { COURSES, DT, Runner } from './courses';
import { info } from './posed';
import { Judge } from './strides';

const body = (sex: string): number => info.avatars.findIndex((a) => a.sex === sex);

/** Seen from close by, in every second frame. */
const judged = (sex: 'm' | 'f', course: string): Judge['report'] => {
  const r = new Runner(body(sex), sex === 'm' ? 'walkM2' : 'walkF');
  const judge = new Judge();
  let odd = false;
  r.each = () => {
    if ((odd = !odd)) judge.note(r.row, r.time, DT * 2, (x, z) => r.w.ground(0, x, z));
  };
  COURSES[course]!(r);
  return judge.report;
};

describe('people walk with their feet on the ground', () => {
  it.each([
    ['m', 'straight', 0.04],
    ['m', 'curves', 0.07],
    ['f', 'leaves', 0.07],
    ['m', 'turns', 0.05],
    ['f', 'aside', 0.03],
    ['m', 'kerb', 0.06],
    ['f', 'slow', 0.06],
  ] as const)('%s %s', (sex, course, slides) => {
    const { slide, planted, sunk95, floats95, knee99, jerk99 } = judged(sex, course);
    // Metres a second, of whichever sole touches the ground, those that come down and leave included.
    expect(slide).toBeLessThan(slides);
    expect(planted).toBeGreaterThan(0.5);
    expect(sunk95).toBeLessThan(0.003);
    expect(floats95).toBeLessThan(0.006);
    // A knee in a brisk walk bends by 400 degrees a second.
    expect(knee99).toBeLessThan(650);
    expect(jerk99).toBeLessThan(60);
  });
});
