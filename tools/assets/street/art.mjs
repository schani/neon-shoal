/**
 * Covers, sleeves and boxes. Pictures are read as pic:<name>.jpg from the folder given to print.mjs: stills of the game itself
 * (aerial, canopy, canyon, foundry, harbour, mask, spire, street, suit, vapor, workers, y1, y2), crops of Poly Haven panoramas
 * (beach, bund, clouds, forest, hall, lane, metro, shop, stars, sunset) and of photographs from Wikimedia Commons (sea.*); see public/assets/street/LICENSES.md.
 */
import { fontOf, random, SANS, SERIF } from './words.mjs';

const hex = (c) => parseInt(c.slice(1), 16);
const t = (s, x, y, size, color, style = '') => `<div class="t" style="${x < 0 ? `right:${-x}px` : `left:${x}px`};top:${y}px;font-size:${size}px;color:${color};font-family:${fontOf(s, SANS)};${style}">${s}</div>`;
const v = (s, x, y, size, color, style = '') => t(s, x, y, size, color, `writing-mode:vertical-rl;letter-spacing:.06em;${style}`);
const pic = (name, style = '') => `<div class="p" style="background-image:url(pic:${name}.jpg);${style}"></div>`;
const wash = (css, blend = 'normal') => `<div class="p" style="background:${css};mix-blend-mode:${blend}"></div>`;
const svg = (w, h, body) => `<svg viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;width:100%;height:100%">${body}</svg>`;
const B = 'font-weight:900;';
const M = `font-family:${SERIF};font-weight:800;`;
const f = (name) => `font-family:'${name}';`;
/** Handled for years: rubbed edges, a fold along the back, a corner turned. */
function used(k, w, h) {
  const r = random(k + 401);
  const spots = Array.from({ length: 5 }, () => `radial-gradient(ellipse ${r.between(6, 40)}px ${r.between(3, 12)}px at ${r.of([0, 100, r.between(0, 100)])}% ${r.of([0, 100])}%,rgba(238,230,212,.8),transparent)`).join(',');
  return `<div class="p" style="background:${spots},linear-gradient(90deg,rgba(20,14,8,.35),rgba(255,248,230,.22) 3%,rgba(20,14,8,.22) 6%,transparent 9%),rgba(${r.of(['150,120,70', '90,80,60'])},${r.between(0.05, 0.16).toFixed(2)})"></div>` + svg(w, h, `<path d="M${r.between(0.1, 0.9) * w} 0L${r.between(0.6, 1) * w} ${r.between(0.1, 0.5) * h}" stroke="#f4ead2" stroke-opacity=".28" stroke-width="1"/>`);
}
const wrap = (list, w, h, size, k0) => list.map(([color, body, own], k) => ({ size: own ?? size, color: hex(color), body: `<div class="p" style="background:${color}"></div>${body}${used(k + k0, w, h)}` }));

const POCKET = [0.106, 0.152];
const NOVEL = [0.13, 0.188];
const HARD = [0.155, 0.225];
export const covers = wrap([
  ['#1a2430', pic('stars') + wash('linear-gradient(#0b1420aa,#0000 60%)') + v('深海睡眠', -22, 22, 48, '#f0e8d4', M) + v('水島 玲', 24, 210, 17, '#f0e8d4', M) + t('汐文庫', 20, 312, 13, '#f0e8d4'), POCKET],
  ['#e8e0cc', svg(256, 341, '<circle cx="128" cy="205" r="76" fill="#b3261e"/><path d="M0 214h256v127H0z" fill="#e8e0cc"/><g stroke="#b3261e" stroke-width="3">' + [220, 230, 243, 259, 279].map((y, i) => `<path d="M${54 + i * 9} ${y}H${202 - i * 9}"/>`).join('') + '</g>') + v('夜の潮', -18, 18, 54, '#1b1816', M) + t('岡部 真', 18, 20, 16, '#1b1816', M) + t('港出版', 18, 312, 12, '#1b1816'), NOVEL],
  ['#20302c', pic('forest', 'filter:grayscale(1) contrast(1.3)') + wash('#1f5a48', 'multiply') + wash('#0f2a30', 'screen') + t('THE', 18, 28, 26, '#e6dcb8', f('Anton')) + t('LAMP', 18, 58, 76, '#e6dcb8', f('Anton')) + t('EATERS', 18, 138, 58, '#e6dcb8', f('Anton')) + t('T. VASS', 20, 308, 17, '#e6dcb8', f('Barlow Condensed') + 'font-weight:700;letter-spacing:.2em'), POCKET],
  ['#d8a020', svg(256, 341, Array.from({ length: 9 }, (_, i) => `<rect x="${28 + (i % 3) * 70}" y="${110 + Math.floor(i / 3) * 64}" width="60" height="54" fill="${i === 4 ? '#c03a20' : '#1c1a18'}"/>`).join('') + '<path d="M118 200v-22h20v22" fill="#d8a020"/>') + t('House of Valves', 26, 28, 30, '#1c1a18', f('Righteous')) + t('a novel by J. Halloran', 27, 66, 14, '#1c1a18', 'font-weight:500'), NOVEL],
  ['#24304a', pic('lane') + wash('linear-gradient(#0000 40%,#120c08ee)') + t('最後の渡し船', 16, 226, 36, '#fff4d8', M) + t('酒井 凛', 18, 272, 17, '#fff4d8', M) + t('第三十一回 港湾文学賞', 18, 306, 12, '#fff4d8') + `<div class="p" style="background:#b8321f;top:auto;height:0"></div>`, POCKET],
  ['#ece6d8', svg(256, 341, '<g fill="none" stroke="#1f4f7a" stroke-width="2.2">' + Array.from({ length: 16 }, (_, i) => `<path d="M0 ${120 + i * 13}q32 ${-14 + i} 64 0t64 0 64 0 64 0"/>`).join('') + '</g><path d="M90 150h76l-14 26H104z" fill="#c03a20"/><path d="M126 96v54h4V96z" fill="#1c1a18"/><path d="M130 98l40 46h-40z" fill="#ece6d8" stroke="#1c1a18"/>') + t('Night Ferry', 20, 24, 40, '#1f4f7a', f('Lobster')) + t('I. STRAND', 22, 72, 14, '#1c1a18', 'font-weight:700;letter-spacing:.2em'), NOVEL],
  ['#5a1c1a', wash('radial-gradient(circle at 50% 58%,#e0862e 0 24%,#8a2a1c 25% 40%,#5a1c1a 41%)') + svg(256, 341, '<path d="M0 341V250l40-30 20 14 34-60 26 40 30-70 34 80 30-24 42 50v91z" fill="#1c0f0e"/>') + t('硝子の街', 18, 26, 52, '#f2dcae', f('Dela Gothic One')) + t('真壁 透　長編推理', 20, 86, 14, '#f2dcae'), POCKET],
  ['#c9d2ce', pic('beach', 'filter:saturate(.5) brightness(1.15)') + v('비의 사전', -28, 34, 44, '#1b2a34', 'font-weight:800') + t('한서윤 소설', 22, 306, 16, '#f2ede0', 'font-weight:700'), NOVEL],
  ['#17181c', svg(256, 341, Array.from({ length: 168 }, (_, i) => { const [x, y] = [(i % 12) * 19 + 24, Math.floor(i / 12) * 14 + 96]; return `<circle cx="${x}" cy="${y}" r="${(1 + 6.2 * Math.exp(-((x - 128) ** 2 + (y - 190) ** 2) / 3400)).toFixed(1)}" fill="${i % 17 === 5 ? '#d8381c' : '#e6e0d0'}"/>`; }).join('')) + t('STATIC BLOOM', 22, 34, 40, '#e6e0d0', f('Barlow Condensed') + 'font-weight:700;letter-spacing:.06em') + t('A. COLE', 22, 304, 18, '#e6e0d0', f('Barlow Condensed') + 'letter-spacing:.2em'), HARD],
  ['#e4d9c2', svg(256, 341, '<g fill="#23382c"><path d="M128 300C40 250 60 140 128 90c68 50 88 160 0 210z"/><path d="M128 300V90M128 150l40 -20M128 190l52-26M128 230l54-28M128 150l-40-20M128 190l-52-26M128 230l-54-28" stroke="#e4d9c2" stroke-width="3"/></g>') + t('ROOFTOP', 24, 22, 36, '#23382c', f('Saira') + B) + t('BOTANY', 24, 56, 30, '#c05a28', f('Saira') + B) + t('屋上植物図鑑', 60, 312, 18, '#23382c', B), HARD],
  ['#f0e9d8', `<div class="p" style="inset:96px 0 60px"><div class="p" style="background-image:url(pic:workers.jpg);background-position:50% 20%"></div></div>` + t('修理の人', 16, 22, 54, '#b8321f', B) + t('月光荘シリーズ 4', 18, 78, 13, '#1c1a18', 'font-weight:700') + t('林 海生', 18, 294, 24, '#1c1a18', B), POCKET],
  ['#2a4a7a', svg(256, 341, '<g fill="#e8d25a"><circle cx="186" cy="80" r="34"/></g><g fill="#142440"><path d="M0 341V210h40v-60h34v90h26V120h44v90h30v-50h38v70h44v111z"/></g><g fill="#e8d25a">' + Array.from({ length: 34 }, (_, i) => `<rect x="${8 + ((i * 37) % 240)}" y="${220 + ((i * 53) % 112)}" width="5" height="8"/>`).join('') + '</g>') + t('ROOF', 16, 20, 62, '#f4efe0', f('Black Han Sans')) + t('ATLAS', 16, 78, 40, '#f4efe0', f('Black Han Sans')) + t('R. ILVES', 18, 308, 15, '#e8d25a', B), NOVEL],
], 256, 341, NOVEL, 0);

const A4 = [0.21, 0.285];
const issue = (n, price) => t(`No.${n}`, -10, 10, 13, '#fff', f('Barlow Condensed') + 'font-weight:700') + t(price, 10, 322, 11, '#fff', 'font-weight:700');
const code = '<div style="position:absolute;right:8px;bottom:8px;width:44px;height:26px;background:repeating-linear-gradient(90deg,#111 0 1.5px,#fff 1.5px 3px,#111 3px 4px,#fff 4px 6.5px);border:3px solid #fff"></div>';
export const magazines = wrap([
  ['#38454a', pic('suit', 'filter:saturate(.8) brightness(1.5)') + t('CITIZEN', 6, 6, 68, '#fff', f('Anton') + 'letter-spacing:-.01em') + t('顔のない男たち', 12, 246, 27, '#ffd83a', B) + t('Life on level nine', 12, 280, 17, '#fff', B) + issue(214, '980円') + code],
  ['#1a2236', pic('aerial', 'filter:brightness(1.2)') + t('HARBOUR', 9, 9, 45, '#ffe9b0', f('Limelight')) + t('夜の港 完全地図', 12, 262, 25, '#fff', B) + t('72 bars · 9 ferries · 1 moon', 12, 296, 13, '#fff', B) + issue(48, '1,200円') + code],
  ['#e8e4da', `<div class="p" style="top:74px;background-image:url(pic:shop.jpg)"></div>` + t('現代機械', 8, 8, 60, '#c0281c', B) + `<div style="position:absolute;left:0;top:250px;background:#ffd83a;width:180px;height:62px"></div>` + t('特集 自分で直す', 10, 258, 21, '#111', B) + t('モーター・配線・心', 10, 286, 17, '#111', B) + code],
  ['#c8c0b0', pic('mask', 'background-position:50% 12%;filter:contrast(.95) saturate(1.2)') + t('MONSOON', 8, 6, 44, '#d02a5a', f('Righteous')) + t('마스크의 계절', 12, 262, 30, '#fff', B + 'text-shadow:0 0 6px #0008') + t('가을 겨울 스타일', 12, 298, 15, '#fff', B) + issue(7, '9,800원') + code],
  ['#0f1420', pic('bund', 'background-position:60% 80%;filter:hue-rotate(20deg) saturate(1.3)') + t('月刊無線', 10, 10, 56, '#8dffe0', f('DotGothic16')) + t('短波で聴く世界の雨', 12, 78, 20, '#fff', B) + t('付録 回路基板', 12, 284, 22, '#ffe03a', B) + issue(530, '740円') + code],
  ['#d9d0b8', pic('street', 'filter:saturate(1.1) brightness(1.2)') + `<div style="position:absolute;left:0;top:0;width:256px;height:60px;background:#d8381c"></div>` + t('街の灯', 10, 6, 48, '#fff', f('Dela Gothic One')) + t('路地裏 食べ歩き', 10, 252, 26, '#fff', B + 'text-shadow:0 0 6px #000') + t('屋台 五十軒', 10, 286, 32, '#ffd83a', B + 'text-shadow:0 0 6px #000')],
  ['#e9e6de', `<div class="p" style="inset:0 0 120px;background-image:url(pic:clouds.jpg)"></div>` + t('ROOF', 10, 12, 80, '#fff', f('Black Han Sans')) + t('空に住む', 12, 236, 40, '#1f5f94', B) + t('twelve homes above level fourteen', 13, 286, 13, '#222', 'font-weight:500') + code],
  ['#241018', pic('vapor', 'filter:saturate(1.6) brightness(1.3)') + t('STATIC', 8, 6, 55, '#ff4fa0', f('Audiowide')) + v('夜光特集', -12, 78, 40, '#7df0ff', B) + t('KELP CHOIR · MONSOON DUB', 10, 304, 14, '#fff', B) + issue(31, '600円')],
  ['#f2ead2', svg(256, 341, '<g fill="none" stroke="#c0281c" stroke-width="2">' + Array.from({ length: 12 }, (_, i) => `<path d="M${20 + i * 19} 100v180M20 ${100 + i * 16}h210"/>`).join('') + '</g><path d="M40 250l40-60 34 30 50-90 46 60" fill="none" stroke="#1c1a18" stroke-width="7"/>') + t('潮流', 12, 12, 70, '#1c1a18', M) + t('週刊 株と海運', 130, 60, 17, '#c0281c', B) + t('鮪、また上がる', 14, 296, 26, '#1c1a18', B)],
  ['#26343a', pic('metro', 'filter:grayscale(.7) contrast(1.2)') + wash('#e8641c', 'multiply') + t('VOLT', 8, 4, 104, '#1a1210', f('Anton')) + t('THE LAST TRAIN ISSUE', 12, 300, 22, '#fff', f('Barlow Condensed') + 'font-weight:700')],
  ['#f4f0e4', `<div class="p" style="inset:60px 14px 90px;background-image:url(pic:hall.jpg)"></div>` + t('空き家', 14, 10, 42, '#1c1a18', M) + t('借りる、直す、住む。', 14, 264, 20, '#1c1a18', M) + t('秋号', -16, 20, 22, '#c0281c', M) + t('QUARTERLY OF EMPTY ROOMS', 14, 296, 11, '#1c1a18', 'letter-spacing:.12em')],
  ['#d8b43a', svg(256, 341, '<g transform="translate(128 196)"><circle r="82" fill="#1c1a18"/><circle r="70" fill="#d8381c"/><circle r="58" fill="#f4e6c0"/><path d="M-50-8q26-22 50 0t50 0M-50 10q26-22 50 0t50 0M-44 28q22-20 44 0t44 0" stroke="#d99a3a" stroke-width="8" fill="none"/><circle cx="18" cy="-20" r="16" fill="#fff"/><circle cx="18" cy="-20" r="7" fill="#e8861c"/></g>') + t('屋台', 10, 4, 84, '#1c1a18', f('Dela Gothic One')) + t('秋の麺 百杯', 12, 292, 34, '#b8281c', B)],
], 256, 341, A4, 40);

const LP = [0.315, 0.315];
const rays = (n, a, b) => `repeating-conic-gradient(from 4deg at 50% 60%,${a} 0 ${180 / n}deg,${b} ${180 / n}deg ${360 / n}deg)`;
export const sleeves = wrap([
  ['#d9ceb0', wash('radial-gradient(circle,#b8321f 0 34%,#d9ceb0 34.5%)') + t('LOW SIGNAL', 14, 14, 34, '#1c1a18', f('Anton')) + t('three nights of quiet noise', 14, 226, 13, '#1c1a18', B)],
  ['#1b2634', pic('harbour') + wash('#1a2c66', 'screen') + t('Halogen Sisters', 14, 188, 32, '#ffd9a0', f('Lobster')) + t('LIVE AT PIER 13', 16, 226, 13, '#fff', 'letter-spacing:.24em')],
  ['#e07a28', wash(rays(14, '#e07a28', '#c0431c')) + t('MONSOON', 18, 80, 46, '#f6e7c0', f('Righteous')) + t('DUB', 18, 122, 82, '#f6e7c0', f('Righteous'))],
  ['#c8c4b8', pic('stars', 'filter:grayscale(1) contrast(1.4)') + t('夜間飛行隊', 14, 14, 24, '#fff', B)],
  ['#101012', svg(256, 256, Array.from({ length: 15 }, (_, i) => `<circle cx="128" cy="128" r="${116 - i * 7.4}" fill="none" stroke="hsl(${180 + i * 9} 70% ${42 + i}%)" stroke-width="3"/>`).join('')) + t('SODIUM', 80, 118, 24, '#f4f0e4', f('Audiowide'))],
  ['#b8466a', pic('suit', 'filter:grayscale(1) contrast(1.7) brightness(3)') + wash('#e8507e', 'multiply') + wash('#2a1a5a', 'lighten') + t('Ivo Strand Trio', 12, 12, 30, '#ffe9b0', f('Lobster')) + t('BORROWED FACE', 12, 44, 14, '#ffe9b0', B)],
  ['#efe8d6', svg(256, 256, '<g fill="#1f4f7a"><path d="M0 170q32-30 64 0t64 0 64 0 64 0v86H0z"/></g><circle cx="190" cy="70" r="26" fill="#d8381c"/>') + v('潮騒', 26, 22, 56, '#1c1a18', M)],
  ['#23382c', pic('canopy', 'filter:sepia(.4) saturate(1.3)') + t('KELP CHOIR', 12, 208, 38, '#f4efe0', f('Barlow Condensed') + 'font-weight:700;letter-spacing:.06em')],
  ['#e8c22e', t('스무 개의', 16, 20, 44, '#1c1a18', f('Black Han Sans')) + t('우산', 16, 72, 104, '#b8281c', f('Black Han Sans')) + svg(256, 256, '<g fill="#1c1a18">' + Array.from({ length: 5 }, (_, i) => `<path d="M${20 + i * 46} 222a19 19 0 0 1 38 0z"/><rect x="${38 + i * 46}" y="222" width="2" height="18"/>`).join('') + '</g>')],
  ['#3a2a52', pic('vapor', 'filter:saturate(1.8) blur(3px)') + t('Madame', 20, 78, 46, '#ffe0f0', f('Pacifico')) + t('Static', 60, 128, 58, '#ffe0f0', f('Pacifico'))],
  ['#ddd8cc', svg(256, 256, '<g stroke="#1c1a18" stroke-width="9">' + Array.from({ length: 13 }, (_, i) => `<path d="M${14 + i * 19} ${200 - ((i * 47) % 130)}V${212}"/>`).join('') + '</g>') + t('蛍光管', 14, 16, 30, '#1c1a18', B) + t('nine pieces for humming tube', 14, 230, 13, '#1c1a18')],
  ['#7a1f1a', wash('linear-gradient(135deg,#7a1f1a 50%,#d9b050 50%)') + t('霧港', 16, 14, 76, '#f0d890', M) + t('樂隊', 112, 162, 64, '#5a1410', M)],
  ['#2a5a66', pic('sunset') + wash('linear-gradient(#0000,#0a3a4a88)') + t('Forty Minutes', 14, 16, 28, '#fff', f('Barlow Condensed') + 'font-weight:700') + t('to the Sea', 14, 46, 28, '#fff', f('Barlow Condensed') + 'font-weight:700')],
  ['#f0e8d8', svg(256, 256, '<rect x="30" y="50" width="90" height="156" fill="#1f5f94"/><rect x="92" y="30" width="60" height="130" fill="#d8381c" style="mix-blend-mode:multiply"/><rect x="130" y="90" width="96" height="120" fill="#e0b52a" style="mix-blend-mode:multiply"/>') + t('NINE STAIRS', 30, 222, 20, '#1c1a18', B)],
  ['#141414', pic('canyon', 'filter:grayscale(1) contrast(1.4) brightness(1.4)') + t('THE UNDERTOW', 10, 100, 37, '#e8301c', f('Anton'))],
  ['#4aa0a0', wash('repeating-linear-gradient(0deg,#4aa0a0 0 14px,#e8dcc0 14px 20px)') + wash('radial-gradient(circle at 50% 50%,#e8dcc0 0 40%,#0000 40.5%)') + t('電波少女', 56, 96, 36, '#b8321f', f('Dela Gothic One')) + t('ON AIR', 88, 140, 24, '#1c1a18', f('Righteous'))],
], 256, 256, LP, 80);

const pack = (kind, box, size, color, body) => ({ kind, box, size, color: hex(color), body: `<div class="p" style="background:${color}"></div>${body}<div class="p" style="background:linear-gradient(90deg,#0003,#0000 5% 95%,#0003),linear-gradient(#fff3,#0000 4% 95%,#0003)"></div>` });
const line = (n, x, y, w, color) => Array.from({ length: n }, (_, i) => `<div style="position:absolute;left:${x}px;top:${y + i * 6}px;width:${w * (0.7 + ((i * 37) % 30) / 100)}px;height:2px;background:${color};opacity:.6"></div>`).join('');
/** Places in pixels on the sheet, metres of the front. */
export const packs = [
  pack('carton', [0, 0, 300, 200], [0.3, 0.2], '#e4ded0', `<div style="position:absolute;left:0;bottom:0;width:300px;height:54px;background:#1f4f8a"></div>` + t('トースター', 16, 18, 40, '#1f4f8a', B) + t('TWO SLICES, ONE SOUL', 16, 158, 22, '#fff', f('Barlow Condensed') + 'font-weight:700') + svg(300, 200, '<rect x="180" y="66" width="96" height="64" rx="12" fill="#a8b0b4"/><rect x="194" y="58" width="68" height="12" fill="#6a4a2a"/><rect x="194" y="112" width="8" height="10" fill="#222"/>') + line(4, 18, 76, 110, '#1c1a18')),
  pack('carton', [300, 0, 260, 200], [0.26, 0.2], '#b8321f', t('電気', 12, 10, 54, '#ffe9b0', B) + t('ケトル', 12, 66, 54, '#ffe9b0', B) + t('1.2 L · 900 W', 14, 164, 20, '#fff', B) + svg(260, 200, '<path d="M176 160l8-86h48l8 86z" fill="#e8e2d0"/><path d="M240 92q26 0 20 48" stroke="#e8e2d0" stroke-width="8" fill="none"/><path d="M184 74q24-26 48 0z" fill="#1c1a18"/>')),
  pack('carton', [560, 0, 220, 200], [0.24, 0.22], '#2a2c30', t('KELL', 16, 14, 52, '#fff', f('Audiowide')) + t('radio receiver RX-9', 18, 74, 16, '#ff8a2a', B) + svg(220, 200, '<rect x="20" y="104" width="180" height="78" rx="6" fill="#8a8f92"/><circle cx="66" cy="143" r="28" fill="#2a2c30"/><rect x="112" y="118" width="74" height="18" fill="#ffd890"/><circle cx="126" cy="160" r="9" fill="#2a2c30"/><circle cx="162" cy="160" r="9" fill="#2a2c30"/>')),
  pack('carton', [780, 0, 244, 200], [0.32, 0.24], '#a88a5e', t('こわれもの', 18, 24, 34, '#b8281c', B + 'border:4px solid #b8281c;padding:6px') + t('THIS WAY UP', 18, 96, 28, '#2a2018', f('Barlow Condensed') + 'font-weight:700') + t('↑ ↑', 168, 130, 44, '#2a2018', B) + line(6, 20, 142, 130, '#2a2018')),
  pack('tea', [0, 200, 100, 170], [0.08, 0.135], '#1f5a40', t('煎茶', 14, 14, 36, '#f0e2b0', M) + `<div style="position:absolute;left:14px;top:64px;width:72px;height:72px;background:#f0e2b0;border-radius:50%"></div>` + v('深蒸し', 41, 70, 18, '#1f5a40', M) + t('100 g', 16, 146, 13, '#f0e2b0')),
  pack('tea', [100, 200, 100, 170], [0.08, 0.135], '#d8b04a', t('紅茶', 14, 14, 36, '#7a1f1a', M) + svg(100, 170, '<path d="M20 80h50v22q0 22-25 22t-25-22z" fill="#7a1f1a"/><path d="M70 86q18 0 12 18t-16 8" stroke="#7a1f1a" stroke-width="4" fill="none"/>') + t('HARBOUR BLEND', 11, 142, 11, '#7a1f1a', B)),
  pack('tea', [200, 200, 100, 170], [0.08, 0.135], '#efe8d6', t('보리차', 10, 14, 27, '#8a4a1c', B) + svg(100, 170, '<g stroke="#8a4a1c" stroke-width="3" fill="#d8a040"><path d="M50 140V60"/><ellipse cx="42" cy="70" rx="7" ry="12"/><ellipse cx="58" cy="80" rx="7" ry="12"/><ellipse cx="42" cy="92" rx="7" ry="12"/><ellipse cx="58" cy="102" rx="7" ry="12"/></g>')),
  pack('tea', [300, 200, 100, 170], [0.08, 0.135], '#7a1f1a', t('普洱', 14, 16, 36, '#f0d890', M) + t('陳年', 14, 58, 36, '#f0d890', M) + `<div style="position:absolute;left:12px;top:106px;width:76px;height:50px;border:2px solid #f0d890"></div>` + t('雲霧', 24, 118, 25, '#f0d890', M)),
  pack('spare', [400, 200, 90, 220], [0.045, 0.11], '#e87a1c', t('6V6', 12, 14, 34, '#1c1a18', f('Audiowide')) + t('真空管', 10, 60, 23, '#1c1a18', B) + svg(90, 220, '<path d="M28 190v-70q0-24 17-24t17 24v70z" fill="#f4ead0" stroke="#1c1a18" stroke-width="3"/><path d="M36 180v-40h18v40" fill="none" stroke="#1c1a18" stroke-width="3"/>')),
  pack('spare', [490, 200, 90, 220], [0.06, 0.12], '#f0ead8', t('電球', 12, 14, 32, '#1f4f8a', B) + svg(90, 220, '<circle cx="45" cy="112" r="28" fill="#ffd83a"/><rect x="34" y="138" width="22" height="20" fill="#8a8f92"/>') + t('40 W', 18, 180, 25, '#b8281c', B)),
  pack('spare', [580, 200, 90, 220], [0.07, 0.16], '#1c4a7a', t('SOLDER', 8, 14, 21, '#fff', B) + t('はんだ', 10, 42, 24, '#ffd83a', B) + svg(90, 220, '<rect x="14" y="86" width="62" height="100" fill="#c8ccd0"/>' + Array.from({ length: 9 }, (_, i) => `<path d="M14 ${94 + i * 11}h62" stroke="#7a8088" stroke-width="3"/>`).join(''))),
  pack('tape', [670, 200, 170, 110], [0.108, 0.07], '#e9e2cf', `<div style="position:absolute;left:0;top:34px;width:170px;height:22px;background:#d8381c"></div>` + t('KELP CHOIR', 10, 8, 20, '#1c1a18', f('Barlow Condensed') + 'font-weight:700') + t('demo, side A · C60', 10, 38, 13, '#fff', B) + line(4, 12, 70, 140, '#1c1a18')),
  pack('tape', [840, 200, 184, 110], [0.108, 0.07], '#2a2430', t('夜のラジオ', 10, 10, 27, '#ff8ab0', f('Yuji Boku')) + t('mixtape for rain', 12, 48, 17, '#e8dcf0', f('Pacifico')) + line(4, 12, 80, 150, '#e8dcf0')),
  pack('sundry', [670, 310, 170, 110], [0.12, 0.08], '#d8381c', t('9V', 12, 8, 62, '#fff', f('Anton')) + t('乾電池 四本入', 12, 80, 17, '#ffe9b0', B) + svg(170, 110, '<g fill="#1c1a18"><rect x="98" y="24" width="14" height="50"/><rect x="116" y="24" width="14" height="50"/><rect x="134" y="24" width="14" height="50"/></g>')),
  pack('sundry', [840, 310, 184, 110], [0.13, 0.08], '#8fb0a8', t('石鹸', 12, 12, 46, '#1f4a44', M) + t('海の泡', 114, 24, 19, '#1f4a44', M) + t('SAVON DE MARÉE', 14, 80, 14, '#1f4a44', B)),
  pack('gear', [0, 370, 200, 110], [0.24, 0.13], '#33404a', t('KEYS 61', 12, 12, 30, '#fff', f('Barlow Condensed') + 'font-weight:700') + svg(200, 110, Array.from({ length: 42 }, (_, i) => `<rect x="${12 + (i % 14) * 12.6}" y="${52 + Math.floor(i / 14) * 15}" width="10.6" height="12.5" rx="2" fill="${i % 9 === 4 ? '#e87a1c' : '#cfd4d0'}"/>`).join(''))),
  pack('gear', [200, 370, 200, 110], [0.22, 0.12], '#efe9da', t('GAME', 12, 10, 32, '#4a3f86', f('Righteous')) + t('CARTRIDGE 32-in-1', 12, 46, 14, '#1c1a18', B) + svg(200, 110, '<g><rect x="118" y="14" width="66" height="78" rx="5" fill="#4a3f86"/><rect x="126" y="22" width="50" height="40" fill="#ffd83a"/><path d="M134 54l10-16 9 10 8-16 10 22z" fill="#d8381c"/></g>') + line(3, 14, 72, 84, '#1c1a18')),
  // Telephones: waking up, cracked, unlocked, and one with keys.
  pack('phone', [640, 480, 96, 180], [0.074, 0.15], '#0c0d10', `<div class="p" style="inset:5px;border-radius:8px;background-image:linear-gradient(#0004,#0002),url(pic:bund.jpg)"></div>` + t('23:47', 20, 34, 23, '#fff', f('Barlow Condensed') + 'font-weight:500')),
  pack('phone', [736, 480, 96, 180], [0.074, 0.15], '#101114', `<div class="p" style="inset:5px;border-radius:8px;background:linear-gradient(140deg,#1c2026,#0a0b0d 60%)"></div>` + svg(96, 180, '<path d="M62 5L30 60l14 34-20 81M30 60L5 78" stroke="#8a9098" stroke-width=".8" fill="none"/>')),
  pack('phone', [832, 480, 96, 180], [0.074, 0.15], '#22242a', `<div class="p" style="inset:5px;border-radius:8px;background:#d8e4e0"></div>` + Array.from({ length: 12 }, (_, i) => `<div style="position:absolute;left:${15 + (i % 3) * 24}px;top:${40 + Math.floor(i / 3) * 26}px;width:18px;height:18px;border-radius:5px;background:hsl(${(i * 67) % 360} 55% 50%)"></div>`).join('')),
  pack('phone', [928, 480, 96, 180], [0.05, 0.12], '#c8c4b8', svg(96, 180, '<rect x="12" y="16" width="72" height="56" rx="4" fill="#5a6a4a"/><g fill="#4a4c50">' + Array.from({ length: 12 }, (_, i) => `<rect x="${14 + (i % 3) * 24}" y="${86 + Math.floor(i / 3) * 21}" width="19" height="14" rx="5"/>`).join('') + '</g>') + t('2 MISSED', 18, 34, 15, '#1c241a', f('DotGothic16'))),
];

/** Blocks of the quarter around the reader: corners of a bent grid, a canal through the middle. */
const map = () => {
  const r = random(77);
  const at = Array.from({ length: 8 }, (_, j) => Array.from({ length: 7 }, (_, i) => [i * 48 + 4 + r.between(-9, 9) + j * 3 - 12, j * 44 + 26 + r.between(-8, 8)]));
  const shrink = (q) => {
    const c = [0, 1].map((k) => q.reduce((sum, p) => sum + p[k], 0) / 4);
    return q.map((p) => p.map((x, k) => (c[k] + (x - c[k]) * 0.8).toFixed(1)).join(',')).join(' ');
  };
  let blocks = '';
  for (let j = 0; j < 7; j++) for (let i = 0; i < 6; i++) blocks += `<polygon points="${shrink([at[j][i], at[j][i + 1], at[j + 1][i + 1], at[j + 1][i]])}" fill="${i === 2 + (j > 3) ? '#2f7fae' : r.of(['#33424e', '#33424e', '#47586a', '#5c7a5a'])}" fill-opacity="${i === 2 + (j > 3) ? 0.7 : 0.82}"/>`;
  return svg(290, 360, `${blocks}<path d="M-5 206C70 190 90 236 150 214S250 150 300 168" fill="none" stroke="#d8561c" stroke-width="5"/><circle cx="186" cy="118" r="10" fill="#e02a1c"/><circle cx="186" cy="118" r="17" fill="none" stroke="#e02a1c" stroke-width="3"/>`) + `<div style="position:absolute;left:0;top:0;width:290px;height:22px;background:#e8eef2e6"></div>` + t('現在地 YOU ARE HERE', 24, 4, 14, '#c0201c', B) + t('海へ TO THE SEA →', -10, 336, 14, '#1c262e', B);
};
/** Lettering without a ground of its own, for lit signs. */
const ink = (box, size, body) => ({ kind: 'word', box, size, color: 0, body });
export const words = [
  ink([0, 490, 420, 150], [0.84, 0.3], t('TAXI', 14, 14, 122, '#141517', f('Saira') + 'font-weight:700;letter-spacing:.02em') + v('タクシー', -14, 12, 30, '#141517', B)),
  ink([0, 664, 512, 84], [0.92, 0.151], t('警備', 8, 10, 60, '#141517', B) + t('SECURITY', 146, 6, 70, '#141517', f('Barlow Condensed') + 'font-weight:700;letter-spacing:.05em')),
  ink([640, 664, 290, 360], [0.5, 0.62], map()),
  ink([0, 760, 300, 110], [0.42, 0.154], `<div style="position:absolute;left:6px;top:8px;width:92px;height:92px;border-radius:50%;border:7px solid #f0f4f6"></div>` + t('i', 42, 14, 82, '#f0f4f6', f('Saira') + 'font-weight:700') + t('案内', 118, 16, 80, '#f0f4f6', B)),
];

/** The catch as it lies in its boxes, and what comes off the grill. */
const heap = (name, box, style = '') => ({ kind: 'catch', box, size: [0.54, 0.36], color: hex('#c8d0d2'), body: pic(`sea.${name}`, style) });
const six = (i) => [(i % 2) * 512, Math.floor(i / 2) * 341, 512, 341];
export const dry = [heap('dried', [0, 768, 320, 213]), heap('langoustine', [320, 768, 320, 213], 'filter:saturate(.85)')];
export const wet = [['bream', 'filter:saturate(.5)'], ['squid'], ['sole'], ['prawns', 'filter:saturate(.9)'], ['mantis'], ['octopus', 'filter:saturate(.9)']].map(([name, style], i) => heap(name, six(i), style));
export const dishes = ['skewers', 'takoyaki', 'squid', 'chicken', 'brochettes', 'shells'].map((name, i) => ({ kind: 'dish', box: six(i), size: [0.48, 0.32], color: hex('#6a4428'), body: pic(`food.${name}`) }));

/** Cards on sticks and strings, by many hands. */
const PRICES = [['一冊', '100円'], ['3 for', '500'], ['均一', '300円'], ['세 개', '5,000원'], ['特價', '$20'], ['本日', '780円'], ['CASH', 'ONLY'], ['中古', '1,980円'], ['한 접시', '4,000원'], ['新鮮', '$38'], ['全品', '半額'], ['AS IS', '$5']];
export const prices = PRICES.map(([a, b], i) => {
  const [bg, ink] = [['#f2ead2', '#b8281c'], ['#ffd83a', '#1c1a18'], ['#f4f0e4', '#1c1a18'], ['#c9a878', '#2a1c10'], ['#e8542a', '#fff4dc'], ['#f4f0e4', '#1f4f8a']][i % 6];
  const hand = /[\uac00-\ud7a3]/.test(a) ? f('Do Hyeon') : f(i % 2 ? 'Yuji Boku' : 'M PLUS Rounded 1c') + B;
  return pack('price', [640 + (i % 4) * 96, 768 + Math.floor(i / 4) * 85, 96, 85], [0.11, 0.0975], bg, t(a, 8, 9, 26, ink, hand) + t(b, 8, 42, b.length > 5 ? 20 : b.length > 3 ? 26 : 31, ['#1c1a18', '#b8281c', '#b8281c', '#b8281c', '#fff4dc', '#b8281c'][i % 6], hand));
});
export const trays = [0, 1, 2, 3].map((i) => ({ kind: 'tray', box: [(i % 2) * 512, Math.floor(i / 2) * 384, 512, 384], size: [0.4, 0.3], color: hex('#2c2e30'), body: `<div class="p" style="background-image:url(pic:tray.${i}.png);filter:brightness(1.15)"></div>` }));
