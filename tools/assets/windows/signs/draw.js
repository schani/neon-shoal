/** Drawing kit of the sign sheets. Runs in the page; boxes are in percent of the sign. */

export const FONTS = {
  goth: ['Noto Sans JP', 900], gothM: ['Noto Sans JP', 600], gothL: ['Noto Sans JP', 400], min: ['Noto Serif JP', 900],
  dela: ['Dela Gothic One', 400], reggae: ['Reggae One', 400], rock: ['RocknRoll One', 400], potta: ['Potta One', 400], yuji: ['Yuji Boku', 400], ship: ['Shippori Mincho', 800],
  zen: ['Zen Antique', 400], mochi: ['Mochiy Pop One', 400], dot: ['DotGothic16', 400], kaisei: ['Kaisei Decol', 700], hachi: ['Hachi Maru Pop', 400], yusei: ['Yusei Magic', 400],
  thin: ['M PLUS Rounded 1c', 100], light: ['M PLUS Rounded 1c', 300], round: ['M PLUS Rounded 1c', 500], fat: ['M PLUS Rounded 1c', 900],
  tc: ['Noto Sans TC', 800], tcL: ['Noto Sans TC', 500], tcs: ['Noto Serif TC', 900], kai: ['LXGW WenKai TC', 700], choc: ['Chocolate Classical Sans', 400],
  ma: ['Ma Shan Zheng', 400], zcool: ['ZCOOL QingKe HuangYou', 400], long: ['Long Cang', 400],
  kr: ['Noto Sans KR', 800], krL: ['Noto Sans KR', 500], krb: ['Black Han Sans', 400], dohyeon: ['Do Hyeon', 400],
  thai: ['Noto Sans Thai', 700], kanit: ['Kanit', 800], kanitM: ['Kanit', 500], sriracha: ['Sriracha', 400],
  bebas: ['Bebas Neue', 400], anton: ['Anton', 400], barlow: ['Barlow Condensed', 700], barlowM: ['Barlow Condensed', 500], archivo: ['Archivo Black', 400], right: ['Righteous', 400],
  lobster: ['Lobster', 400], monoton: ['Monoton', 400], pacifico: ['Pacifico', 400], tech: ['Share Tech Mono', 400], tilt: ['Tilt Neon', 400], saira: ['Saira', 700], russo: ['Russo One', 400],
  oswald: ['Oswald', 600], michroma: ['Michroma', 400], audio: ['Audiowide', 400], lime: ['Limelight', 400], bakbak: ['Bakbak One', 400],
};

/** Outlines in a 100 × 100 box, drawn as strokes or filled. */
export const ICON = {
  bowl: 'M8 48H92C90 74 74 88 62 90H38C26 88 10 74 8 48M30 40C24 32 36 26 30 16M50 40C44 32 56 26 50 16M70 40C64 32 76 26 70 16',
  fish: 'M8 52C24 26 54 24 72 48L92 32V72L72 56C54 80 24 78 8 52M26 46V50M40 38C46 46 46 58 40 66',
  glass: 'M14 14H86L50 56L14 14M50 56V88M30 88H70M30 32H70M62 30L82 2',
  arrow: 'M8 36H56V14L94 50L56 86V64H8Z',
  leaf: 'M50 94V40M50 94C20 88 8 60 14 34C38 38 50 54 50 78C50 54 62 38 86 34C92 60 80 88 50 94M50 40C38 28 40 12 50 4C60 12 62 28 50 40',
  mushroom: 'M8 50C8 24 28 8 50 8C72 8 92 24 92 50C74 58 26 58 8 50M38 56C40 70 36 82 32 92H68C64 82 60 70 62 56M30 30H34M52 22H56M70 36H74',
  moon: 'M64 8C36 12 18 34 22 60C26 84 50 98 76 90C52 82 42 64 44 44C46 28 54 16 64 8M78 24V40M70 32H86',
  cat: 'M20 40L18 10L38 24H62L82 10L80 40C90 62 74 90 50 90C26 90 10 62 20 40M34 50V56M66 50V56M46 66L50 70L54 66M24 66L4 62M24 72L6 78M76 66L96 62M76 72L94 78',
  eye: 'M4 50C22 22 78 22 96 50C78 78 22 78 4 50M50 34A16 16 0 1 0 50 66A16 16 0 1 0 50 34',
  key: 'M30 30A20 20 0 1 0 30 70A20 20 0 0 0 48 58H92V72M78 58V68',
  cup: 'M14 30H72V60C72 78 60 86 43 86C26 86 14 78 14 60V30M72 38H82C92 38 92 60 72 60M28 20C24 14 32 10 28 2M46 20C42 14 50 10 46 2',
  crab: 'M26 58C26 40 74 40 74 58C74 78 26 78 26 58M26 52L8 40L4 20L18 28M74 52L92 40L96 20L82 28M24 64L6 74M76 64L94 74M28 72L14 90M72 72L86 90M42 46V38M58 46V38',
  tooth: 'M24 14C36 8 42 18 50 18C58 18 64 8 76 14C90 24 82 44 78 56C74 70 74 92 66 92C58 92 60 68 50 68C40 68 42 92 34 92C26 92 26 70 22 56C18 44 10 24 24 14Z',
  drop: 'M50 6C66 30 80 46 80 64A30 30 0 0 1 20 64C20 46 34 30 50 6Z',
  bolt: 'M58 2L18 56H46L36 98L82 38H52Z',
  note: 'M34 78V18L82 8V66M34 78A14 11 0 1 1 6 78A14 11 0 1 1 34 78M82 66A14 11 0 1 1 54 66A14 11 0 1 1 82 66M34 34L82 24',
  gear: 'M50 28A22 22 0 1 0 50 72A22 22 0 1 0 50 28M50 28V10M50 90V72M28 50H10M90 50H72M34 34L21 21M79 79L66 66M66 34L79 21M21 79L34 66',
  shirt: 'M34 12L8 28L18 46L26 42V90H74V42L82 46L92 28L66 12C60 24 40 24 34 12Z',
  umbrella: 'M6 52C10 24 30 10 50 10C70 10 90 24 94 52C82 44 74 44 64 52C56 44 44 44 36 52C26 44 18 44 6 52M50 10V2M50 48V82C50 96 32 96 32 82',
  phone: 'M28 4H72V96H28ZM28 18H72M28 80H72M48 88H52',
  bath: 'M20 60C10 50 26 44 20 30M50 60C40 50 56 44 50 30M80 60C70 50 86 44 80 30M6 62C6 92 94 92 94 62',
  man: 'M50 4A9 9 0 1 1 49.9 4M36 26H64V58H58V96H51V62H49V96H42V58H36Z',
  woman: 'M50 4A9 9 0 1 1 49.9 4M40 26H60L74 66H60V96H52V66H48V96H40V66H26Z',
};

const probe = document.createElement('canvas').getContext('2d');
/** CSS family list; heavy display faces borrow what they lack from the heavy cut. */
const list = (font) => `'${FONTS[font][0]}', '${/light|thin|gothM|gothL|tcL|krL|barlowM|kanitM|tech|round/.test(font) ? 'Noto Sans JP' : 'Heavy'}', 'Noto Sans JP', 'Noto Sans KR', 'Noto Sans TC', 'Noto Sans Thai'`;
const css = (font) => `${FONTS[font][1]} 200px ${list(font)}`;
/** Ink box of one line at 200 px. */
function ink(text, font, spacing) {
  probe.font = css(font);
  probe.letterSpacing = `${spacing * 200}px`;
  const m = probe.measureText(text);
  return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight - spacing * 200, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
let ids = 0;

/** Kit bound to a sign of W × H texels. */
export function kit(W, H, photo) {
  const X = (v) => (v * W) / 100;
  const Y = (v) => (v * H) / 100;
  const S = (v) => (v * Math.min(W, H)) / 100;
  const attrs = ({ cls, stroke, sw = 0, rot, op, extra = '' }, cx, cy) =>
    `${cls ? ` class="${cls}"` : ''}${stroke ? ` stroke="${stroke}" stroke-width="${S(sw)}" stroke-linejoin="round" stroke-linecap="round"` : ''}${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ''}${op ? ` opacity="${op}"` : ''} ${extra}`;
  const k = {
    W, H,
    /** Text whose ink fills the box; `al` l|c|r, `stretch` up to this factor in the slack direction, `v` stacked. */
    T(x, y, w, h, text, font, fill = '#fff', o = {}) {
      const [bx, by, bw, bh] = [X(x), Y(y), X(w), Y(h)];
      const face = `font-family="${list(font)}" font-weight="${FONTS[font][1]}" fill="${fill}"`;
      const [cx, cy] = [bx + bw / 2, by + bh / 2];
      if (o.v) {
        const n = [...text].length;
        const gap = o.ls ?? 0;
        const size = Math.min(bw / 0.94, bh / (n * (1 + gap) - gap));
        const sy = Math.min(o.stretch ?? 1, bh / (size * (n * (1 + gap) - gap)));
        const len = size * (n * (1 + gap) - gap) * sy;
        const top = o.al === 'l' ? by : by + (bh - len) / 2;
        return `<g${attrs(o, cx, cy)}><g transform="translate(${cx} ${top}) scale(1 ${sy})"><text ${face} font-size="${size}" style="writing-mode:vertical-rl;text-orientation:upright;letter-spacing:${gap}em">${esc(text)}</text></g></g>`;
      }
      const m = ink(text, font, o.ls ?? 0);
      const [iw, ih] = [m.l + m.r, m.a + m.d];
      const s = Math.min(bw / iw, bh / ih);
      const sx = Math.min(o.stretch ?? 1, bw / (iw * s));
      const left = o.al === 'l' ? bx : o.al === 'r' ? bx + bw - iw * s * sx : cx - (iw * s * sx) / 2;
      const base = by + (bh - ih * s) / 2 + m.a * s;
      return `<g${attrs(o, cx, cy)}><g transform="translate(${left} ${base}) scale(${sx} 1) skewX(${o.skew ?? 0})"><text ${face} x="${m.l * s}" font-size="${200 * s}" style="letter-spacing:${o.ls ?? 0}em">${esc(text)}</text></g></g>`;
    },
    /** Small print: equal lines. */
    P(x, y, w, h, lines, font, fill, o = {}) {
      const step = h / lines.length;
      const fit = Math.min(...lines.map((t) => { const m = ink(t, font, o.ls ?? 0); return X(w) / (m.l + m.r); }), (Y(step) * (o.lead ?? 0.72)) / 200);
      const anchor = o.al === 'c' ? 'middle' : o.al === 'r' ? 'end' : 'start';
      const px = X(o.al === 'c' ? x + w / 2 : o.al === 'r' ? x + w : x);
      return `<g${attrs(o, X(x + w / 2), Y(y + h / 2))}>${lines.map((t, i) => `<text font-family="${list(font)}" font-weight="${FONTS[font][1]}" fill="${fill}" font-size="${fit * 200}" text-anchor="${anchor}" x="${px}" y="${Y(y + step * (i + 0.5)) + fit * 72}" style="letter-spacing:${o.ls ?? 0}em">${esc(t)}</text>`).join('')}</g>`;
    },
    R(x, y, w, h, fill, o = {}) {
      return `<rect x="${X(x)}" y="${Y(y)}" width="${X(w)}" height="${Y(h)}" rx="${S(o.r ?? 0)}" fill="${fill}"${attrs(o, X(x + w / 2), Y(y + h / 2))}/>`;
    },
    /** Circle; radius in percent of the shorter side. */
    C(x, y, r, fill, o = {}) {
      return `<circle cx="${X(x)}" cy="${Y(y)}" r="${S(r)}" fill="${fill}"${attrs(o, X(x), Y(y))}/>`;
    },
    /** Path in a 100 × 100 box placed at x, y with side s percent of the shorter side. */
    D(x, y, s, d, o = {}) {
      return `<g transform="translate(${X(x)} ${Y(y)}) scale(${S(s) / 100})"><path d="${d}" fill="${o.fill ?? 'none'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="${o.sw ?? 5}" stroke-linecap="round" stroke-linejoin="round"` : ''}${o.cls ? ` class="${o.cls}"` : ''}/></g>`;
    },
    /** Photograph cropped to the box; `at` is an SVG alignment such as xMidYMid. */
    I(name, x, y, w, h, o = {}) {
      const id = `c${ids++}`;
      const box = `x="${X(x)}" y="${Y(y)}" width="${X(w)}" height="${Y(h)}"`;
      const z = o.zoom ?? 1;
      const big = `x="${X(x) - (X(w) * (z - 1)) * (o.fx ?? 0.5)}" y="${Y(y) - (Y(h) * (z - 1)) * (o.fy ?? 0.5)}" width="${X(w) * z}" height="${Y(h) * z}"`;
      return `<clipPath id="${id}"><rect ${box} rx="${S(o.r ?? 0)}"/></clipPath><g clip-path="url(#${id})"><image href="${photo(name)}" ${big} preserveAspectRatio="${o.at ?? 'xMidYMid'} slice" style="filter:${o.filter ?? 'none'}"/></g>`;
    },
    /** Rectangle fading from one colour at the top to another at the bottom. */
    F(x, y, w, h, from, to) {
      const id = `g${ids++}`;
      return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>${k.R(x, y, w, h, `url(#${id})`)}`;
    },
  };
  /** Bent-glass lettering: the painted letter on the board, and the tube over it. */
  k.neon = (x, y, w, h, text, cut, color, o = {}) => {
    // Glass has one gauge: small letters need the heavier cut.
    const font = cut === 'light' && Math.min(Y(h) / (o.v ? [...text].length : 1), X(w)) < 130 ? 'round' : cut;
    return (o.paint ? k.T(x, y, w, h, text, font, o.paint, { ...o, cls: undefined }) : '') + k.T(x, y, w, h, text, font, o.outline ? 'none' : color, { ...o, cls: 'tube', stroke: o.outline ? color : undefined, sw: o.outline });
  };
  /** Raised letter with a lit face. */
  k.up = (x, y, w, h, text, font, color, o = {}) => k.T(x, y, w, h, text, font, color, { ...o, cls: `up ${o.cls ?? ''}` });
  return k;
}
