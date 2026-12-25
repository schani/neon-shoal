/** Rows of spines: every book its own title, now and then several volumes of one work. */
import { BANDS, EN, fontOf, HOUSES, JP, KR, latin, MANUALS, MONTHLY, PEOPLE, random, SANS, SERIF, ZH } from './words.mjs';

const CLOTH = ['#1d2f3f', '#4a1f1c', '#23382c', '#5c4a2c', '#2a2430', '#6b2a24', '#33404a', '#7a6a48', '#1b1b1d', '#40301f'];
const PAPER = ['#e6dfcd', '#d9d2bf', '#efe9da', '#cfd4d0', '#e2cfae', '#d5c3b4', '#e9e4d6', '#c9cfc0'];
const LOUD = ['#b8321f', '#d99a1e', '#1f5f94', '#2c7a58', '#b8446a', '#e0c22e', '#4a3f86', '#1c8a94', '#c85a1e', '#20201f'];
const PICTURES = ['bund', 'harbour', 'forest', 'sunset', 'stars', 'vapor', 'metro', 'lane', 'canyon', 'clouds', 'spire', 'foundry', 'aerial', 'beach'];
/** Millimetres thick. */
const THICK = { pocket: [8, 20], manga: [12, 17], novel: [13, 30], hard: [18, 42], magazine: [4, 9], record: [3, 5], manual: [7, 26] };

const v = (s, size, style) => `<div class="t v" style="left:50%;transform:translateX(-50%);font-size:${size.toFixed(1)}px;${style}">${s}</div>`;
const flat = (x, y, w, h, color, style = '') => `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background:${color};${style}"></div>`;
const hex = (c) => parseInt(c.slice(1), 16);
/** Longest title that still fits: CJK squares, narrower latin letters. */
const fit = (s, room, want, spacing = 0.04) => Math.min(want, room / ([...s].reduce((n, c) => n + (latin(c) ? 0.56 : 1), 0) * (1 + spacing)));

function design(kind, r) {
  if (kind === 'record') return { look: 'record', bg: r.of([...CLOTH, ...PAPER, ...LOUD]) };
  if (kind === 'magazine') return { look: 'magazine', bg: r.of([...PAPER, ...PAPER, ...LOUD]), title: r.of(MONTHLY) };
  if (kind === 'manual') return { look: 'manual', bg: r.of(['#8f9490', '#c9b98a', '#5a6a70', '#d8d2c2', '#2f4a64', '#b06a24', '#41563f']), title: r.of(MANUALS) };
  const title = r.chance(0.5) ? r.of(JP) : r.chance(0.55) ? r.of(EN) : r.of([...KR, ...ZH]);
  if (kind === 'hard') return { look: r.chance(0.55) ? 'cloth' : r.chance(0.5) ? 'picture' : 'band', bg: r.of(r.chance(0.7) ? CLOTH : LOUD), title };
  if (kind === 'manga') return { look: 'manga', bg: r.of(r.chance(0.65) ? LOUD : PAPER), title: r.of([...JP, ...KR]), run: 2 + Math.floor(r.next() * 6) };
  return { look: r.of(['paper', 'paper', 'paper', 'band', 'picture', 'cloth']), bg: r.of(PAPER), title };
}

const dark = (c) => [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][(i - 1) / 2], 0) < 120;

function spine(d, w, h, volume, r) {
  const ink = dark(d.bg) ? r.of(['#e9dfc6', '#d9b868', '#e8e4da']) : r.of(['#1c1a18', '#1c1a18', '#5a1a14', '#1a2c48']);
  const [who, house] = [d.who, d.house];
  const face = (wish) => `font-family:${fontOf(d.title ?? '', wish)};`;
  const mark = `<div style="position:absolute;left:50%;bottom:${h * 0.03}px;width:${w * 0.62}px;height:${w * 0.62}px;margin-left:${-w * 0.31}px;border-radius:${d.round}px;border:${Math.max(0.6, w * 0.04)}px solid ${ink};color:${ink};font:700 ${w * 0.38}px/1 ${SANS};display:flex;align-items:center;justify-content:center">${house}</div>`;
  const name = v(who, Math.min(w * 0.4, 11), `top:${h * 0.66}px;color:${ink};font-family:${fontOf(who, d.serif ? SERIF : SANS)};font-weight:500`);
  switch (d.look) {
    case 'record':
      return v(`${d.band}　${latin(d.band) ? 'NS-' : ''}${d.number}`, w * 0.86, `top:${h * 0.08}px;color:${ink};font-family:${fontOf(d.band, SANS)};font-weight:700;letter-spacing:.08em`);
    case 'magazine':
      return flat(0, 0, w, h * 0.16, d.accent) + v(d.title, Math.min(w * 0.8, fit(d.title, h * 0.4, 12)), `top:${h * 0.2}px;color:${ink};${face(SANS)}font-weight:900`) + v(`${d.year} No.${volume}`, w * 0.62, `top:${h * 0.7}px;color:${ink};font-weight:500`);
    case 'manual':
      return flat(0, h * 0.1, w, h * 0.42, d.accent) + v(d.title, fit(d.title, h * 0.36, w * 0.6), `top:${h * 0.13}px;color:${dark(d.accent) ? '#eee8da' : '#1c1a18'};${face("'Barlow Condensed','Noto Sans JP'")}font-weight:700`) + v(`${d.number}-${String.fromCharCode(64 + volume)}`, Math.min(w * 0.5, 13), `top:${h * 0.6}px;color:${ink};font-family:'Barlow Condensed';font-weight:700`) + mark;
    case 'cloth':
      return [0.05, 0.065, 0.93, 0.945].map((y) => flat(0, h * y, w, 1, ink)).join('') + (d.label ? flat(w * 0.08, h * 0.12, w * 0.84, h * 0.36, d.label) : '') + v(d.title, fit(d.title, h * 0.3, w * 0.5), `top:${h * 0.15}px;color:${d.label ? '#e8d9b0' : ink};${face(SERIF)}font-weight:700;letter-spacing:.04em`) + v(who, Math.min(w * 0.3, 10), `top:${h * 0.6}px;color:${ink};font-family:${fontOf(who, SERIF)};font-weight:600`) + v(house, Math.min(w * 0.4, 13), `bottom:${h * 0.09}px;color:${ink};font-family:${fontOf(house, SERIF)};font-weight:700`);
    case 'picture':
      return `<div class="p" style="background-image:linear-gradient(#0003,#0006),url(pic:${d.picture}.jpg);background-size:auto 130%;background-position:${d.slide}% 50%"></div>` + v(d.title, fit(d.title, h * 0.48, w * 0.64), `top:${h * 0.07}px;color:#f4eee0;${face(d.serif ? SERIF : SANS)}font-weight:900`) + v(who, Math.min(w * 0.36, 11), `top:${h * 0.64}px;color:#f4eee0;font-family:${fontOf(who, SANS)};font-weight:600`) + mark.replaceAll(ink, '#f4eee0');
    case 'band':
      return flat(0, 0, w, h * 0.22, d.accent) + flat(0, h * 0.8, w, h * 0.2, d.accent) + v(d.title, fit(d.title, h * 0.5, w * 0.58), `top:${h * 0.25}px;color:${ink};${face("'Anton','Noto Sans JP'")}font-weight:900`) + v(who, Math.min(w * 0.34, 10), `top:${h * 0.03}px;color:${dark(d.accent) ? '#efe9da' : '#1c1a18'};font-family:${fontOf(who, SANS)};font-weight:600`) + mark.replaceAll(ink, dark(d.accent) ? '#efe9da' : '#1c1a18');
    case 'manga':
      return flat(0, h * 0.74, w, h * 0.26, d.accent) + v(d.title, fit(d.title, h * 0.54, w * 0.74), `top:${h * 0.05}px;color:${ink};${face(d.serif ? "'Dela Gothic One'" : "'M PLUS Rounded 1c'")}font-weight:900`) + `<div style="position:absolute;left:50%;top:${h * 0.62}px;width:${w * 0.8}px;height:${w * 0.8}px;margin-left:${-w * 0.4}px;border-radius:50%;background:${dark(d.bg) ? '#f0ead8' : '#20201f'};color:${dark(d.bg) ? '#20201f' : '#f0ead8'};font:700 ${w * 0.56}px/1 'Barlow Condensed';display:flex;align-items:center;justify-content:center">${volume}</div>` + v(who, Math.min(w * 0.42, 10), `top:${h * 0.77}px;color:${dark(d.accent) ? '#efe9da' : '#1c1a18'};font-family:${fontOf(who, SANS)};font-weight:600`);
    default:
      return v(d.title, fit(d.title, h * 0.46, w * 0.6), `top:${h * 0.06}px;color:${ink};${face(d.serif ? SERIF : SANS)}font-weight:${d.serif ? 700 : 800};letter-spacing:.04em`) + flat(w * 0.14, h * 0.56, w * 0.72, h * 0.07, d.accent) + name + mark;
  }
}

/** What years on a stall do: rubbed ends, a cracked back, sun. */
function wear(kind, w, h, r) {
  const rub = (y, k) => `radial-gradient(ellipse ${w * r.between(0.3, 0.9)}px ${h * k}px at ${r.between(20, 80)}% ${y}, rgba(236,228,210,.75), transparent)`;
  const cracks = kind === 'record' || kind === 'magazine' || kind === 'hard' ? '' : Array.from({ length: Math.floor(r.next() * 4) }, () => flat(w * r.between(0.2, 0.8), 0, 0.7, h, `rgba(240,232,214,${r.between(0.15, 0.5).toFixed(2)})`)).join('');
  const round = kind === 'hard' ? 0.5 : kind === 'record' ? 0.6 : 0.34;
  return cracks + `<div style="position:absolute;inset:0;background:${rub('0%', r.between(0.004, 0.03))},${rub('100%', r.between(0.004, 0.03))},linear-gradient(90deg,rgba(10,8,6,${round + 0.2}),rgba(10,8,6,0) 22%,rgba(255,250,235,.1) 42%,rgba(10,8,6,0) 68%,rgba(10,8,6,${round + 0.25}))"></div>` + `<div style="position:absolute;inset:0;background:rgba(${r.of(['120,96,60', '214,200,170', '60,50,40'])},${r.between(0, 0.22).toFixed(2)})"></div>`;
}

/** One row `width` pixels long and `h` high, `across` pixels to the metre: the spines, the same books from above, where each ends and its colour. */
export function spineRow(kind, h, width, across, seed) {
  const r = random(seed * 97 + 13);
  const [lo, hi] = THICK[kind];
  const [ends, colors] = [[0], []];
  let [x, spines, tops, left, d, volume, thick] = [0, '', '', 0, null, 1, 0];
  while (x < width) {
    if (!left) {
      d = { who: r.of(PEOPLE), house: r.of(HOUSES), round: r.of([0, 2, 40]), serif: r.chance(0.5), accent: r.of(LOUD), label: r.chance(0.35) ? r.of(CLOTH) : '', picture: r.of(PICTURES), slide: r.between(10, 90), band: r.of(BANDS), number: 100 + Math.floor(r.next() * 880), year: 2040 + Math.floor(r.next() * 9), ...design(kind, r) };
      left = d.run ?? (kind === 'magazine' ? 2 + Math.floor(r.next() * 5) : r.chance(0.12) ? 3 : 1);
      volume = 1 + Math.floor(r.next() * 6);
      thick = r.between(lo, hi) ** 1;
    }
    let w = Math.max(4, Math.round(((d.look === 'manga' || kind === 'magazine' ? thick : r.between(lo, hi)) * across) / 1000));
    if (width - x - w < (lo * across) / 1000) w = width - x;
    const cell = `left:${x}px;top:0;width:${w}px;height:`;
    spines += `<div class="cell" style="${cell}${h}px;background:${d.bg}">${spine(d, w, h, volume, r)}${wear(kind, w, h, r)}</div>`;
    const lines = Array.from({ length: Math.max(1, Math.floor(w / 3)) }, () => `<div style="position:absolute;left:${r.between(1, w - 1).toFixed(1)}px;top:0;width:.7px;height:30px;background:rgba(70,50,25,${r.between(0.1, 0.45).toFixed(2)})"></div>`).join('');
    tops += `<div class="cell" style="${cell}30px;background:${kind === 'record' ? '#b9ae98' : r.of(['#d8caa6', '#cdbb92', '#e0d6bb', '#c7b387'])};border:solid ${d.bg};border-width:0 ${kind === 'hard' ? 2 : 1}px">${lines}</div>`;
    x += w;
    ends.push(x);
    colors.push(hex(d.bg));
    left--;
    volume++;
  }
  return { spines, tops, ends, colors };
}
