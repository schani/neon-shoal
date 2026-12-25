import { BEDS } from './beds';
import type { Clip } from './dsp';
import { FOLEY } from './foley';
import { impulse, ROOMS } from './rooms';
import { DRUMS, TONES } from './tones';

/** Every sound by id, most urgent first. Tones are `name@midi`, impulse responses `room:name`. */
export const RECIPES: ReadonlyMap<string, () => Clip> = new Map<string, () => Clip>([
  ...tone('ep'),
  ...Object.entries(ROOMS).map(([id, r], i) => [`room:${id}`, () => impulse(r, i + 1)] as const),
  ...tone('koto'),
  ...tone('glass'),
  ...tone('mallet'),
  ...tone('pipe'),
  ...tone('pluck'),
  ...Object.entries(FOLEY),
  ...tone('cold'),
  ...tone('bell'),
  ...Object.entries(BEDS),
  ...tone('choir'),
  ...tone('warm'),
  ...tone('sub'),
  ...tone('bass'),
  ...Object.entries(DRUMS),
]);

function tone(id: keyof typeof TONES): [string, () => Clip][] {
  const t = TONES[id];
  return t.roots.map((m) => [`${id}@${m}`, () => t.make(m)]);
}
