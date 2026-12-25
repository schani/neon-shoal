import { FONTS, ICON } from './draw.js';

const MARKS = {
  ring: ['M50 14A36 36 0 1 0 50 86A36 36 0 1 0 50 14Z', 12], disc: ['M50 12A38 38 0 1 0 50 88A38 38 0 1 0 50 12Z'],
  star: ['M50 6L63 37L97 40L71 62L79 95L50 77L21 95L29 62L3 40L37 37Z'], diamond: ['M50 6L92 50L50 94L8 50Z'],
  wave: ['M4 40C20 14 34 14 50 40C66 66 80 66 96 40M4 68C20 42 34 42 50 68C66 94 80 94 96 68', 11], cross: ['M36 8H64V36H92V64H64V92H36V64H8V36H36Z'],
  sun: ['M50 32A18 18 0 1 0 50 68A18 18 0 1 0 50 32ZM50 4V18M50 82V96M4 50H18M82 50H96M17 17L27 27M73 73L83 83M83 17L73 27M27 73L17 83', 9],
};
const SOLID = ['arrow', 'bolt', 'drop', 'cup', 'glass', 'phone'];
/** Whose small print: j, c, k, e of letters.ts. */
const PRINT = { j: 'goth', c: 'tc', k: 'kr', e: 'barlow' };

const icon = (k, name) => {
  const [d, sw] = MARKS[name] ?? [ICON[name], SOLID.includes(name) && name !== 'glass' && name !== 'cup' && name !== 'phone' ? undefined : 7];
  return k.D(4, 4, 92, d, sw ? { stroke: '#fff', sw } : { fill: '#fff' });
};
/** One letter on the em box of its face; Latin faces fill the box with their capitals. */
const letter = (k, page, c) => {
  const latin = /[A-Z]/.test(c);
  const [family, weight] = FONTS[page];
  const size = k.H * (latin ? { anton: 0.92, right: 0.86 }[page] : 0.9);
  return `<text font-family="'${family}'" font-weight="${weight}" font-size="${size}" fill="#fff" text-anchor="middle" x="${k.W / 2}" y="${k.H / 2 + size * (latin ? 0.36 : 0.38)}">${c}</text>`;
};

/** Everything of letters.ts in white, named page|letter. */
export const DESIGNS = new Proxy({}, {
  get: (_, id) => (k) => {
    const [page, text] = String(id).split('|');
    if (page === 'icons') return icon(k, text);
    if (page === 'print') return k.T(3, 12, 94, 76, text.slice(2), /[ก-๙]/.test(text) ? 'thai' : PRINT[text[0]], '#fff', { stretch: 1.15 });
    return letter(k, page, text);
  },
});
