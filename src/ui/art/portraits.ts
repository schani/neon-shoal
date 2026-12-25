/** Small printed faces, 48 × 48. The same id always gives the same face. */
const SKIN = ['#f3c9a5', '#e5ac83', '#c98a5f', '#a2673f', '#74452b', '#f0d3bb', '#8a5637'];
const HAIR = ['#1f1a24', '#33232a', '#5b3626', '#8c4a2c', '#c9b8a4', '#6d7683', '#26313f'];
const DYED = ['#e8604c', '#3fbfae', '#e77fae', '#7c86ea', '#dfae3a', '#86c25a'];
const INK = '#1a1720';

type Pick = <T>(list: readonly T[]) => T;

function picker(id: string): Pick {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (list) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    h ^= h >>> 16;
    return list[(h >>> 0) % list.length]!;
  };
}

const p = (d: string, fill: string, more = ''): string => `<path d="${d}" fill="${fill}" ${more}/>`;
const l = (d: string, stroke: string, w: number): string => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Hair behind the head, then in front of it. */
const HAIRDOS: readonly ((c: string, d: string) => readonly [string, string])[] = [
  (c, d) => [`<circle cx="24" cy="7.5" r="5.5" fill="${c}"/>`, p('M12.5 22C12 13 17 9.5 24 9.5S36 13 35.5 22C33 18 30 16 24 16s-9 2-11.5 6Z', c) + l('M20.5 11.2h7', d, 1.8)],
  (c) => [p('M10.5 21C10 12 16 8 24 8s14 4 13.5 13v13H31V20H17v14h-6.5Z', c), p('M12.8 23C12.5 13.5 18 10 24 10s11.5 3.5 11.2 13c-3-1-4.5-3.5-5-6-3 3-11 4-17.4 6Z', c)],
  (c) => ['', p('M13 20c-.5-8 5-11 11-11s11.5 3 11 11l-1.8-4.5H15Z', c) + p('M17 10c2-4 12-4.5 15-1l-1 4H17Z', c)],
  (c, d) => ['', p('M20.5 14 19 5.5c2-2.5 8-2.5 10 0L27.5 14Z', c) + l('M21.5 5.5 22 12M26.5 5.5 26 12', d, 1.6)],
  (c) => [p('M10 24c-1-3 0-5 1-6-1-4 2-7 5-7.5C17 7 21 6 24 7c3-1.5 7-.5 8.5 3 3.5 1 5 4 4 7.5 2 2 2 5 .5 7Z', c), p('M13 21c0-3 1-4 3-4.5 0-2 2-3.5 4-3 1.5-1.5 5-1.5 6.5 0 2.5-.5 4 1 4.5 3 2.5.5 4 2 4 4.5C36 13 31 9.5 24 9.5S12 13 13 21Z', c)],
  () => ['', ''],
  (c) => [p('M9.5 24a4 4 0 0 1 2-7 4 4 0 0 1 3 6.5ZM38.5 24a4 4 0 0 0-2-7 4 4 0 0 0-3 6.5Z', c), p('M12.5 21C12 13 17 9.5 24 9.5S36 13 35.5 21C32 19.5 26 17 24 11c-2 6-8 8.5-11.5 10Z', c)],
  (c, d) => [p('M11 20C10.5 12 16 8.5 24 8.5S37.5 12 37 20l2.5 20H32V20H16l-2 11h-4Z', c), p('M12.5 22C12 13 17 10 24 10s12 3 11.5 12c-2-5-5-7-8-7.5-4 2.5-11 2-15 7.5Z', c) + l('M34.5 22c1 6 1 10 2 15', d, 2.4)],
  (c) => ['', p('M12.7 21C12 13 17 9 24 9s12 3.5 11.3 12L34 17.5c-6 .5-14 0-20 0Z', c, 'opacity=".55"')],
  (c) => [p('M34 12c5 0 7 4 6 9s1 8-2 11c-3-1-3-6-3-9Z', c), p('M12.5 21C12 12.5 17 9.5 24 9.5S36 12.5 35.5 21c-4-1.5-9-3-11-6.5-3 4-8 5-12 6.5Z', c)],
];

const EYES: readonly (() => string)[] = [
  () => `<circle cx="19" cy="24.5" r="1.7" fill="${INK}"/><circle cx="29" cy="24.5" r="1.7" fill="${INK}"/>`,
  () => l('M17 24.5q2 1.8 4 0M27 24.5q2 1.8 4 0', INK, 1.7),
  () => `<ellipse cx="19" cy="24.5" rx="1.5" ry="2.2" fill="${INK}"/><ellipse cx="29" cy="24.5" rx="1.5" ry="2.2" fill="${INK}"/>${l('M16.5 20.5l4 .6M31.5 20.5l-4 .6', INK, 1.3)}`,
  () => l('M17 25q2-2.2 4 0M27 25q2-2.2 4 0', INK, 1.7),
];

const EYEWEAR: readonly ((tint: string) => string)[] = [
  () => '',
  () => '',
  () => '',
  (t) => p('M12.5 20.5h23l-1 7.5H27l-2-2.5h-2L21 28h-7.5Z', t) + p('M14 22h9l-1.5 1.6h-7.2Z', '#fff', 'opacity=".5"'),
  () => `<g fill="#fff" fill-opacity=".25" stroke="${INK}" stroke-width="1.5"><circle cx="19" cy="24.5" r="4.3"/><circle cx="29" cy="24.5" r="4.3"/></g>${l('M23.3 24.5h1.4', INK, 1.5)}`,
  () => p('M14 21.5h8.5v4.5q-4 3-8 0ZM25.5 21.5H34l-.5 4.5q-4 3-8 0Z', INK) + l('M22.5 22.5h3', INK, 1.6),
];

const MOUTHS: readonly (() => string)[] = [
  () => l('M21.5 30.5q2.5 2 5 0', INK, 1.5),
  () => l('M22 31h4', INK, 1.5),
  () => p('M20.5 29.8h7q-.5 4-3.5 4t-3.5-4Z', '#7c2a30'),
  () => l('M21.5 31.3q3 .5 5-1.3', INK, 1.5),
];

const EXTRAS: readonly ((hair: string, tint: string) => string)[] = [
  () => '',
  () => '',
  (h) => p('M13.2 25c1 1.5 3 3 5.3 2.8 2-1.3 9-1.3 11 0 2.3.2 4.3-1.3 5.3-2.8 0 8-4 14-10.8 14S13.2 33 13.2 25Z', h) + l('M21.5 31.3q2.5 1.5 5 0', '#f0d8c0', 1.6),
  (h) => p('M18 30c1.5-2.5 4.5-2.5 6-1.3 1.5-1.2 4.5-1.2 6 1.3-2 .6-4 .8-6 0-2 .8-4 .6-6 0Z', h),
  (_, t) => l('M11.5 24C11 12 16 7 24 7s13 5 12.5 17', '#2b303c', 2.6) + `<rect x="8.5" y="20" width="5.5" height="9" rx="2.5" fill="${t}"/><rect x="34" y="20" width="5.5" height="9" rx="2.5" fill="${t}"/>`,
  (_, t) => p('M13 27.5c7 2 15 2 22 0-.3 6-4.5 10-11 10s-10.7-4-11-10Z', '#e9e2d4') + l('M16.5 32h15', t, 1.8),
  (_, t) => p('M11.5 18.5C11.5 11 17 7.5 24 7.5S36.5 11 36.5 18.5Z', t) + p('M11.5 17.5h25c4 .3 6 1.5 6.5 3.5h-31.5Z', INK, 'opacity=".85"'),
  () => `<circle cx="16.5" cy="29" r="2" fill="#e8604c" opacity=".45"/><circle cx="31.5" cy="29" r="2" fill="#e8604c" opacity=".45"/>`,
];

const CLOTHES: readonly ((tint: string) => string)[] = [
  (t) => p('M5 48c0-7 6-11 13-11.5q6 4 12 0C37 37 43 41 43 48Z', t) + l('M18 37.5q6 5 12 0', '#fff', 1.4),
  (t) => p('M5 48c0-7 6-11 13-11.5L24 44l6-7.5C37 37 43 41 43 48Z', '#2a2f3d') + l('M18 37l6 7 6-7', t, 2.2),
  (t) => p('M4 48c0-8 5-11 11-12 2 5 16 5 18 0 6 1 11 4 11 12Z', t) + p('M14 35.5q10 8 20 0l1.5 4q-11.5 8-23 0Z', INK, 'opacity=".28"'),
  (t) => p('M5 48c0-7 6-11 13-11.5q6 4 12 0C37 37 43 41 43 48Z', '#ddd3bf') + p('M15.5 37l3-.5V48h-3ZM29.5 36.5l3 .5V48h-3Z', t),
];

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export function portraitMarkup(id: string, color: number): string {
  const pick = picker(id);
  const tint = hex(color);
  const skin = pick(SKIN);
  const dyed = pick(DYED);
  const hair = pick([true, true, false]) ? pick(HAIR) : dyed;
  const [behind, front] = pick(HAIRDOS)(hair, hair === dyed ? '#f3ecdc' : dyed);
  const eyewear = pick(EYEWEAR)(tint);
  const hidesEyes = eyewear.includes('M12.5') || eyewear.includes('M14 21');
  return `<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="${tint}"/><rect width="48" height="48" fill="#12182a" opacity=".5"/>${behind}${pick(CLOTHES)(tint)}${p('M20 31h8v7q-4 3.5-8 0Z', skin)}${p('M20 33.5h8v2q-4 3-8 1Z', INK, 'opacity=".2"')}<circle cx="12.8" cy="25" r="2.3" fill="${skin}"/><circle cx="35.2" cy="25" r="2.3" fill="${skin}"/>${p('M13 21c0-7 4.5-11 11-11s11 4 11 11v3.5C35 32 30 36 24 36s-11-4-11-11.5Z', skin)}${hidesEyes ? '' : pick(EYES)()}${l('M24 25.5v2.3h-1.2', INK, 1.1)}${pick(MOUTHS)()}${front}${eyewear}${pick(EXTRAS)(hair, tint)}</svg>`;
}
