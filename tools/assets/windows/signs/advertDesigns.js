/** Photographs graded for LED walls (s-…), the lettering laid over them (t-…) and lines of running text (r-…). */
const photo = (name, filter, o = {}) => (k) => k.I(name, 0, 0, 100, 100, { filter, ...o });
/** A dark head before coloured haze. */
const head = (name, a, b, c) => (k) => k.F(0, 0, 100, 100, a, b) + k.C(60, 46, 34, c, { op: 0.55, extra: 'style="filter:blur(90px)"' }) + k.I(name, 0, 0, 100, 100);

export const DESIGNS = {
  's-jelly': photo('jelly1', 'contrast(1.15) saturate(1.2)', { zoom: 1.25, fx: 0.85 }),
  's-jellypair': photo('jelly3', 'contrast(1.2) brightness(1.15)', { zoom: 1.7, fy: 0.5 }),
  's-jellyred': photo('jelly4', 'contrast(1.1)', { zoom: 1.2 }),
  's-koi': photo('koi', 'contrast(1.2) saturate(1.15) brightness(.85)', { zoom: 1.15 }),
  's-caustics': photo('caustics', 'contrast(1.35) brightness(.8) saturate(.9)', { zoom: 1.6 }),
  's-silk': photo('silk', 'contrast(1.35) brightness(.75) saturate(1.1)'),
  's-sari': photo('sari', 'contrast(1.25) brightness(.8)'),
  's-peony': photo('peonypink', 'contrast(1.25) brightness(.75) saturate(1.1)', { zoom: 1.35, fy: 0.45 }),
  's-peonywhite': photo('peonywhite', 'contrast(1.35) brightness(.72)', { zoom: 1.15 }),
  's-orchid': photo('orchid', 'contrast(1.3) brightness(.72)', { zoom: 1.2 }),
  's-noodles': photo('noodles', 'contrast(1.1) brightness(1.1) saturate(1.15)', { zoom: 1.1 }),
  's-udon': photo('udon', 'contrast(1.1) brightness(1.1)', { at: 'xMidYMid' }),
  's-sushi': photo('nigiri', 'contrast(1.15) saturate(1.15)', { zoom: 1.2, fy: 0.8 }),
  's-whisky': photo('whisky', 'contrast(1.1) saturate(1.2) brightness(1.15)'),
  's-pour': photo('pour', 'contrast(1.25) brightness(.7) saturate(1.2)'),
  's-margaritas': photo('margaritas', 'contrast(1.15) brightness(.9)'),
  's-gin': photo('gin', 'contrast(1.15) brightness(1.1)', { at: 'xMaxYMid' }),
  's-latte': photo('latte', 'contrast(1.15) brightness(.9)'),
  's-coffee': photo('coffee', 'contrast(1.1) brightness(.8)', { at: 'xMaxYMid' }),
  's-dumplings': photo('gyoza', 'contrast(1.15) brightness(.85) saturate(1.1)', { zoom: 1.1 }),
  's-grill': photo('grill', 'contrast(1.2) brightness(.85)'),
  's-profile': head('profile', '#2a0a2c', '#c8321e', '#ff8a4a'),
  's-gaze': head('gaze', '#050c1c', '#0c4a6a', '#3ab8e8'),
  's-smoke': head('smoke', '#160806', '#a8480c', '#ffb050'),

  't-jellyfish': (k) => k.T(8, 10, 84, 38, 'ABYSSAL', 'michroma', '#fff') + k.T(8, 60, 84, 14, '深海睡眠　八時間、海の底。', 'gothL', '#dff4ff'),
  't-koi': (k) => k.T(20, 4, 60, 56, '鯉ノ宮', 'ship', '#fff4e4') + k.T(14, 72, 72, 11, 'KOI-NO-MIYA WATER GARDEN · LEVEL 9', 'barlowM', '#ffd8b0'),
  't-water': (k) => k.T(33, 2, 34, 62, '水', 'yuji', '#fff') + k.T(12, 74, 76, 12, 'SUI — ONE LITRE, NO MEMORY', 'saira', '#dff0ff'),
  't-silk': (k) => k.T(10, 8, 80, 44, 'Yuha', 'lobster', '#fff0f4') + k.T(10, 66, 80, 13, '유하 · 여름 실크', 'krL', '#ffd8e4'),
  't-peony': (k) => k.T(6, 14, 88, 32, 'PEONIA', 'lime', '#fff') + k.T(16, 62, 68, 11, 'EAU DE PARFUM · 牡丹', 'gothL', '#ffe4ec'),
  't-orchid': (k) => k.T(34, 2, 32, 58, '蘭', 'min', '#fff') + k.T(12, 72, 76, 12, '夜の肌に。RAN COSMETICS', 'gothM', '#f0e0ff'),
  't-noodles': (k) => k.T(8, 6, 84, 50, 'しおさい', 'yuji', '#fff4dc') + k.R(18, 68, 64, 22, '#c8200f') + k.T(21, 72, 58, 14, '深夜二時まで 地下一階', 'goth', '#fff'),
  't-sushi': (k) => k.T(16, 4, 68, 54, '磯の屋', 'ship', '#fff') + k.T(12, 70, 76, 14, '特上にぎり 2,980円', 'goth', '#ffb090'),
  't-whisky': (k) => k.T(6, 6, 88, 48, 'Kuroshio', 'lobster', '#ffd894') + k.T(10, 66, 80, 12, '海の底で、十二年。', 'min', '#fff0d8'),
  't-cocktail': (k) => k.T(4, 10, 92, 36, 'BAR LUNE', 'monoton', '#ffd0e0') + k.T(10, 62, 80, 14, 'HAPPY HOUR 5 – 8', 'oswald', '#fff'),
  't-coffee': (k) => k.T(22, 2, 56, 56, '純喫茶', 'min', '#ffeccc') + k.T(16, 70, 68, 13, '朝まで、一杯 350円', 'gothM', '#ffe0b8'),
  't-profile': (k) => k.T(8, 14, 84, 30, 'STAY HUMAN', 'anton', '#fff', { ls: 0.06 }) + k.T(10, 62, 80, 13, '人間のままで。MIRAI CLINIC', 'gothM', '#ffe0d0'),
  't-gaze': (k) => k.T(8, 12, 84, 32, 'HALO', 'michroma', '#fff', { ls: 0.2 }) + k.T(10, 62, 80, 13, 'EYES FOR RENT · 義眼 月々 4,900円', 'gothM', '#d0f0ff'),
  't-smoke': (k) => k.T(8, 8, 84, 40, '남쪽 바다', 'kr', '#fff4e0') + k.T(10, 64, 80, 12, 'FERRY 7 · 매일 밤 11시 출항', 'krL', '#ffe0b0'),
  't-grill': (k) => k.T(6, 8, 88, 44, '달빛숯불', 'krb', '#fff') + k.T(12, 66, 76, 14, '새벽 3시까지 · 지하 2층', 'kr', '#ffd0a0'),
  't-ticker': (k) => k.T(8, 20, 84, 40, 'NEON SHOAL', 'saira', '#fff'),

  'r-0': line('傘 無料 PIER 13', '#ffb020'),
  'r-1': line('NEXT FERRY 23:40', '#3cff6a'),
  'r-2': line('빈방 1박 29,000', '#58c8ff'),
  'r-3': line('海鮮酒家 二樓', '#ff4a30'),
  'r-4': line('RAIN 94% 北の風', '#58c8ff'),
  'r-5': line('深夜食堂 地下一階', '#ff8a20'),
  'r-6': line('SLEEP PODS 3F', '#ffffff'),
  'r-7': line('LOST ORANGE CAT', '#ffb020'),
};
function line(text, color) {
  return (k) => k.T(2, 8, 92, 84, text, 'dot', color, { stretch: 1.3 });
}
