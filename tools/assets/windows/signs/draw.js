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
