import type { StyleInfo, Swatch } from '../../model';

/**
 * District thumbnails, 64 × 52, standing on y = 52. Painted with the swatch variables
 * --w wall, --t trim, --n neon, --m second neon, so they preview the chosen colour.
 */
const W = 'fill="var(--w)"';
const T = 'fill="var(--t)"';
const N = 'fill="var(--n)"';
const M = 'fill="var(--m)"';
const LIT = 'fill="#ffd9a0"';
const DARK = 'fill="#0b1020" opacity=".55"';
const SHADE = 'fill="#0b1020" opacity=".24"';
const LIGHT = 'fill="#fff" opacity=".14"';

const ART: Record<StyleInfo['key'], string> = {
  stacks: `
    <path ${T} d="M7 26h18v26H7Z"/><path ${W} d="M7 24.5h18v3H7Z"/>
    <path ${W} d="M20 10h24v42H20Z"/><path ${SHADE} d="M37 10h7v42h-7Z"/><path ${T} d="M18.5 8.5h27V11h-27Z"/>
    <path ${W} d="M41 30h17v22H41Z"/><path ${SHADE} d="M41 30h3v22h-3Z"/><path ${T} d="M40 28.5h19V31H40Z"/>
    <path ${T} d="M24 2.5h9V8.5h-9ZM25 8h1.5v1H25ZM30.5 8H32v1h-1.5Z"/><path ${LIGHT} d="M24 2.5h2.5V8.5H24Z"/>
    <path ${LIT} d="M23.5 14h5v5h-5ZM31 22.5h4v5h-4ZM23.5 31h5v5h-5ZM10.5 31h4v4.5h-4ZM46 35h4v4.5h-4Z"/>
    <path ${DARK} d="M31 14h4v5h-4ZM23.5 22.5h5v5h-5ZM31 31h4v5h-4ZM17 31h1.5v4.5H17ZM10.5 40h4v4.5h-4ZM52.5 35h3v4.5h-3Z"/>
    <path fill="none" stroke="var(--t)" stroke-width="1.3" d="M22 19.5v4h15v-4M22 28v4h15v-4M22 36.5v4h15v-4M26 20v3M30 20v3M34 20v3M26 28.5v3M30 28.5v3M34 28.5v3M26 37v3M30 37v3M34 37v3"/>
    <path fill="#0b1020" d="M44 13.5h7.5V28H44Z"/><path ${N} d="M45.3 14.8h5v3.2h-5ZM45.3 19.2h5v3.2h-5ZM45.3 23.6h5v3.2h-5Z"/>
    <path fill="#0b1020" d="M26 44h8v8h-8Z"/><path ${M} d="M24.5 42h11v2.5h-11Z"/><path ${LIT} d="M27.5 46h5v6h-5Z" opacity=".8"/>`,
  yokocho: `
    <path ${W} d="M16 23h33v29H16Z"/><path ${SHADE} d="M41 23h8v29h-8Z"/>
    <path fill="none" stroke="var(--t)" stroke-width="1.7" d="M17 24v28M25.5 24v11M40 24v11M48 24v28M16 35h33"/>
    <path ${LIT} d="M27.5 26h10.5v7H27.5Z"/><path fill="none" stroke="var(--t)" d="M31 26v7M34.5 26v7M27.5 29.5H38"/>
    <path ${T} d="M7 24.5C13 23 17.5 18 20.5 12h24C47.5 18 52 23 58 24.5c-1 1.5-2.5 2-4.5 2h-42c-2 0-3.5-.5-4.5-2Z"/>
    <path fill="none" stroke="#fff" stroke-opacity=".2" d="M24 13c-1 5-3 9-6.5 12M29 13c-.5 5-1.5 9-3 12M36 13c.5 5 1.5 9 3 12M41 13c1 5 3 9 6.5 12"/>
    <path ${T} d="M18.5 10h28v2.8h-28Z"/><path ${N} d="M18.5 9h3v2h-3ZM43.5 9h3v2h-3Z"/>
    <path ${T} d="M10 39.5c4-.5 6.5-2 8-4.5h29c1.5 2.5 4 4 8 4.5-.5 1.5-2 2-3.5 2h-38c-1.5 0-3-.5-3.5-2Z"/>
    <path fill="#0b1020" opacity=".7" d="M21 41.5h23V52H21Z"/><path ${LIT} opacity=".85" d="M23 45h19v7H23Z"/>
    <path ${N} d="M22 41.5h5v5.5h-5ZM27.7 41.5h5v5.5h-5ZM33.4 41.5h5v5.5h-5ZM39.1 41.5H43v5.5h-3.9Z"/>
    <path stroke="var(--t)" d="M12.5 41v2M52.5 41v2"/><ellipse ${M} cx="12.5" cy="46" rx="3" ry="3.7"/><ellipse ${M} cx="52.5" cy="46" rx="3" ry="3.7"/>
    <path fill="none" stroke="#0b1020" stroke-opacity=".3" stroke-width=".8" d="M9.6 45h5.8M9.6 47.2h5.8M49.6 45h5.8M49.6 47.2h5.8"/>`,
  spire: `
    <path ${W} d="M10 30l5-3.5h9V52H10Z"/><path ${T} d="M10 30l5-3.5h9v1.5h-8.5L11.3 31V52H10Z"/>
    <path ${W} d="M41 24h9l5 4v24H41Z"/><path ${T} d="M41 24h9l5 4v24h-1.3V28.7L49.5 25.3H41Z"/>
    <path ${W} d="M22 14.5 33 4l9 7v41H22Z"/><path ${LIGHT} d="M22 14.5 33 4v48H22Z"/>
    <path fill="none" stroke="var(--t)" stroke-width="1.1" d="M22 14.5 33 4l9 7v41M22 14.5V52M27.5 9.5V52M37.5 8V52"/>
    <path stroke="var(--n)" stroke-width="1.9" d="M33 4.5V52"/><path stroke="var(--n)" stroke-width="1.3" fill="none" d="M22.5 21.5H33l8.5-2M22.5 33.5H33l8.5-1M22.5 45H33h8.5"/>
    <path ${LIT} d="M24 24h2v3h-2ZM29 27.5h2V31h-2ZM24 36h2v3h-2ZM35 23h1.5v4H35ZM39 36h1.5v3.5H39ZM29 39h2v3.5h-2ZM13 35h2v3h-2ZM18.5 40h2v3h-2ZM44 31h2v3h-2ZM49 38h2v3h-2ZM44 43h2v3h-2Z"/>
    <path stroke="var(--n)" stroke-width="1.3" d="M10.7 31v21M54.3 29v23"/><path stroke="#c8ccd0" d="M33 4V0"/>`,
  foundry: `
    <path ${T} d="M42 6h6l1.5 46h-9Z"/><path ${LIGHT} d="M42 6h2l-.5 46h-3Z"/><path ${N} d="M41.7 9.5h6.6l.1 2.7h-6.8Z"/>
    <path fill="#0b1020" opacity=".3" d="M45 5c-2-3 1-3.5 0-5 4 1 5 3.5 2.5 5Z"/><path ${N} d="M43.5 5.5C42 3 44.5 2 44.5 0c3 1.5 4 3.5 2.3 5.5Z"/>
    <path ${T} d="M52 20h5l1 32h-7Z"/>
    <path ${W} d="M27 34l7-6v6l7-6v6l7-6v24H27Z"/><path ${SHADE} d="M27 34l7-6v6l7-6v6l7-6v3l-7 6v-3l-7 5v-3l-7 5Z"/>
    <path ${W} d="M6 25c0-5 21-5 21 0v27H6Z"/><path ${SHADE} d="M20 21.7c4 .5 7 1.5 7 3.3v27h-7Z"/><path ${LIGHT} d="M9 22.6c1-.4 2-.6 3.5-.8V52H9Z"/>
    <path fill="none" stroke="var(--t)" stroke-width="1.6" d="M6 30c4 2 17 2 21 0M6 41c4 2 17 2 21 0"/>
    <path fill="none" stroke="var(--t)" stroke-width="2.8" d="M16.5 21v-7h13v14"/><path fill="none" stroke="#fff" stroke-opacity=".18" d="M16 20v-7h13"/><circle ${M} cx="23" cy="14" r="2.2"/>
    <path ${LIT} d="M30.5 40.5h4v3.5h-4ZM36.5 40.5h4v3.5h-4ZM42.5 40.5h3v3.5h-3Z"/><path fill="#0b1020" opacity=".6" d="M33 46h9v6h-9Z"/><path ${N} d="M34.5 48.5h6V52h-6Z"/>`,
  canopy: `
    <path ${W} d="M8 38h48v14H8Z"/><path ${SHADE} d="M46 38h10v14H46Z"/>
    <path fill="var(--n)" opacity=".3" d="M14 38V27C14 14 22 6.5 31 6.5S48 14 48 27v11Z"/>
    <path fill="var(--m)" opacity=".55" d="M22 38c0-8 2.5-13 9-13s9 5 9 13Z"/>
    <path fill="#3f9a55" d="M31 38V22c-6-1-8-4-8-8 5 0 7.5 2.5 8 6 .5-4 3-7 8-7 0 5-3 8-7 8.5V38Z"/>
    <path fill="none" stroke="var(--t)" stroke-width="3" d="M14 38V27C14 14 22 6.5 31 6.5S48 14 48 27v11"/>
    <path fill="none" stroke="#f3ecdc" stroke-opacity=".75" stroke-width="1.2" d="M14 38V27C14 14 22 6.5 31 6.5S48 14 48 27v11M31 6.5V22M14.5 24h33M21 11.5c-2 7-2.5 17-2.5 26.5M41 11.5c2 7 2.5 17 2.5 26.5"/>
    <path ${T} d="M6 36.5h52V40H6Z"/><path fill="#4fae5f" d="M6 36.5c3-2.5 5-1 6.5-1.5S16 33 19 35s5 .5 7 1.5v2.5c-1 3-3 4-4 2s-2 5-4 5-1.5-4-3-4-1.5 7-4 7-1-6-2-7-3-.5-3-3Z"/>
    <path fill="#4fae5f" d="M58 36.5c-2-3-5-2.5-8-1s-4 0-6 1v2.5c1 3 3 3 4 1s2 6 3.5 6 1-4 2.5-4 1 4 2.5 4S58 41 58 39Z"/>
    <path ${LIT} d="M27 43h4.5v9H27ZM35 43.5h5V48h-5Z"/><path fill="var(--t)" d="M31.5 43H33v9h-1.5Z"/>
    <path ${M} d="M29 4h4v2.5h-4Z"/>`,
  vapor: `
    <path ${W} d="M12 22h24c10 0 17 6 17 14v16H12Z"/><path ${SHADE} d="M41 22.8C48.5 25 53 30 53 36v16H41Z"/>
    <path ${T} d="M10.5 20h26C47 20 54.5 26 54.5 34h-2.2C52.3 27.5 46 22.5 36.5 22.5h-26Z"/>
    <path ${T} d="M16 6h4.5v46H16ZM22 2h4.5v50H22ZM28 6h4.5v16H28Z"/><path ${SHADE} d="M19 6h1.5v46H19ZM25 2h1.5v50H25ZM31 6h1.5v16H31Z"/>
    <path fill="none" stroke="var(--n)" stroke-width="2" d="M12 27.5h24c7.5 0 13.5 3.5 15.5 9M53 42H26.5"/><path stroke="var(--m)" stroke-width="1.7" d="M24.2 4v44"/>
    <circle ${LIT} cx="32.5" cy="35" r="3"/><circle ${LIT} cx="41" cy="36" r="3"/><circle fill="none" stroke="var(--t)" stroke-width="1.1" cx="32.5" cy="35" r="3"/><circle fill="none" stroke="var(--t)" stroke-width="1.1" cx="41" cy="36" r="3"/>
    <path ${LIT} d="M30 45h17c2 0 3 1 3 3v4H30Z"/><path fill="var(--t)" d="M35.5 45h1.4v7h-1.4ZM42.5 45h1.4v7h-1.4Z"/>
    <path fill="none" stroke="#8a6248" stroke-width="1.9" stroke-linecap="round" d="M7 52c1.5-7 1.5-13 0-19"/>
    <path fill="none" stroke="#49b57a" stroke-width="2.2" stroke-linecap="round" d="M7 33c-1-3-3-4-6-3M7 33c0-4 2-6 5.5-6M7 33c-1.5-4-.5-6.5-1.5-8M7 33c3-1 5 0 6 3M7 33c-3 0-5 2-5 5"/>`,
};

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export const swatchVars = (s: Swatch): string => `--w:${hex(s.wall)};--t:${hex(s.trim)};--n:${hex(s.neon)};--m:${hex(s.neon2)}`;

export const districtMarkup = (key: StyleInfo['key']): string => `<svg class="district" viewBox="0 0 64 52" aria-hidden="true">${ART[key]}</svg>`;
