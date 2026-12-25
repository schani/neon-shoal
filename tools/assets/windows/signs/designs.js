/** One drawing per sign of signList.ts. `up` marks raised letters, `tube` bent glass, `dark` what lets no light through. */

const [RED, ORANGE, AMBER, PINK, BLUE, CYAN, GREEN, WHITE, VIOLET] = ['#ff3a1e', '#ff7a24', '#ffc04a', '#ff4a86', '#4a8cff', '#5ad8ff', '#4cff9a', '#ffe9cc', '#a878ff'];
const PAPER = '#f3efe2';

const ICON = {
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
const HOURS = { jp: ['11:30 – 15:00', '17:30 – 翌2:00', '水曜定休'], hk: ['營業時間', '11:00 – 03:00'] };

/** Tenant board: storeys with one bar each. */
const tenants = (k, rows, foot) => {
  const n = rows.length + 1;
  const h = 100 / n;
  return rows.map(([floor, name, sub, font, bg, fg], i) => {
    const y = i * h;
    return k.R(0, y, 100, h, bg) + k.R(0, y + h - 0.35, 100, 0.7, '#111', { cls: 'dark' }) + k.R(0, y, 19, h, 'rgba(0,0,0,.28)') + k.T(3.5, y + h * 0.36, 12, h * 0.28, floor, 'barlow', '#fff') +
      k.T(24, y + h * (sub ? 0.2 : 0.24), 71, h * (sub ? 0.42 : 0.52), name, font, fg, { stretch: 1.15 }) + (sub ? k.T(28, y + h * 0.74, 63, h * 0.13, sub, 'gothM', fg) : '');
  }).join('') + k.R(0, 100 - h, 100, h, '#20242a') + k.T(8, 100 - h * 0.8, 84, h * 0.32, foot[0], 'goth', '#f0ead8', { stretch: 1.1 }) + k.T(12, 100 - h * 0.34, 76, h * 0.15, foot[1], 'gothM', '#e8c25a');
};
/** Menu card with a photograph. */
const dish = (k, x, y, w, h, photo, name, sub, price, ink, o = {}) =>
  k.I(photo, x, y, w, h * 0.7, { r: 1.2, ...o }) + k.T(x, y + h * 0.735, w * 0.66, h * 0.11, name, 'goth', ink, { al: 'l' }) + k.T(x, y + h * 0.875, w * 0.66, h * 0.06, sub, 'gothL', ink, { al: 'l' }) + k.T(x + w * 0.68, y + h * 0.75, w * 0.32, h * 0.13, price, 'barlow', '#d81e1a', { al: 'r' });

export const DESIGNS = {
  // Boards.
  shiosai: (k) => k.R(0, 0, 100, 100, '#c1200f') + k.R(0, 0, 13, 100, PAPER) + k.T(3, 8, 7, 84, '麺処', 'min', '#a5140a', { v: 1, stretch: 1.3 }) + k.T(17, 9, 55, 82, 'しおさい', 'yuji', '#fbf6e8', { stretch: 1.1 }) + k.I('noodles', 76, 0, 24, 100) + k.R(76, 74, 24, 26, 'rgba(30,6,2,.82)') + k.P(77.5, 77, 21, 20, ['11:30–15:00 / 17:30–翌2:00', '水曜定休　TEL 5550-0147'], 'gothM', '#f4e6c8', { al: 'c' }),
  daifuk: (k) => k.R(0, 0, 100, 100, '#14181a') + k.R(1.2, 5, 97.6, 90, 'none', { stroke: '#0f5a3a', sw: 3 }) + k.neon(5, 14, 62, 60, '大福麵家', 'tcs', RED, { paint: '#5a1610', outline: 2.3, ls: 0.05 }) + k.neon(5, 82, 62, 9, '雲吞 · 牛腩 · 粥品 · 炒粉', 'light', GREEN) + k.D(71, 12, 62, ICON.bowl, { stroke: AMBER, sw: 3.4, cls: 'tube' }) + k.neon(86, 12, 10, 74, '通宵營業', 'light', CYAN, { v: 1 }) + k.neon(70, 78, 14, 13, 'DAI FUK', 'light', PINK),
  tanuki: (k) => k.R(0, 0, 100, 100, '#3a2314') + woodgrain(k) + k.R(2, 8, 11, 84, '#8c1812', { r: 3 }) + k.T(3.5, 14, 8, 72, '大衆酒場', 'min', '#f0dfba', { v: 1 }) + k.T(17, 8, 56, 84, 'たぬき亭', 'reggae', '#f2e3c0', { cls: 'up', stretch: 1.15 }) + k.P(77, 14, 20, 72, ['焼鳥・煮込み', '生ビール 390円', '日本酒 各種', '宴会二階座敷'], 'yusei', '#eec984') + k.R(75, 12, 0.35, 76, '#caa060'),
  aoba: (k) => k.R(0, 0, 100, 100, PAPER) + k.R(0, 84, 100, 16, '#0b7a4a') + k.R(4.6, 13, 5, 58, '#0b9a58') + k.R(2, 32, 10.2, 20, '#0b9a58') + k.T(15, 10, 18, 26, 'くすり', 'fat', '#d8231c', { al: 'l' }) + k.T(15, 40, 47, 36, 'あおば薬局', 'goth', '#0a5a38', { al: 'l', stretch: 1.1 }) + k.R(63, 11, 34, 28, '#d8231c', { r: 4 }) + k.T(65, 16, 30, 18, '処方せん受付', 'goth', '#fff') + k.P(64, 44, 32, 34, ['化粧品・日用品・健康食品', 'PHARMACY 9:00 – 23:00'], 'gothM', '#23483a', { al: 'c' }) + k.T(3, 87.5, 94, 9, '全国の医療機関の処方せんを受け付けます　　電話 5550-0189　　年中無休', 'gothM', '#e8fff0'),
  dalbit: (k) => k.R(0, 0, 100, 100, '#1d1a19') + k.R(0, 0, 100, 5, '#b8791c') + k.up(5, 18, 50, 62, '달빛숯불갈비', 'krb', '#ffb648', { stretch: 1.12 }) + k.up(59, 20, 18, 28, '삼겹살', 'krb', '#fff0d8') + k.up(59, 56, 18, 22, '냉면·된장', 'krb', '#ff5a34') + k.I('grill', 80, 5, 20, 95) + k.T(5, 87, 72, 7, '영업시간 17:00 – 03:00   단체석 완비   예약 5550-0126', 'krL', '#c9b89a', { al: 'l' }),
  sleepyfish: (k) => k.R(0, 0, 100, 100, '#101722') + k.neon(5, 12, 58, 62, 'Sleepy Fish', 'pacifico', PINK, { paint: '#2a1622' }) + k.D(67, 14, 66, ICON.fish, { stroke: CYAN, sw: 3.6, cls: 'tube' }) + k.neon(14, 83, 40, 9, 'COFFEE · RECORDS · COCKTAILS', 'light', AMBER) + k.D(85, 20, 52, ICON.moon, { stroke: AMBER, sw: 4, cls: 'tube' }),
  banplathu: (k) => k.R(0, 0, 100, 100, '#0f5a4a') + k.I('padthai', 0, 0, 27, 100) + k.R(27, 0, 0.6, 100, '#f0c040') + k.T(30, 9, 48, 40, 'บ้านปลาทู', 'kanit', '#ffd84a', { stretch: 1.1 }) + k.T(30, 58, 48, 15, 'ร้านอาหารไทย  THAI KITCHEN', 'kanitM', '#fff8e0') + k.T(30, 80, 48, 11, 'ผัดไทย · ต้มยำกุ้ง · ส้มตำ · ข้าวมันไก่', 'thai', '#c8f0d8') + k.R(80.5, 10, 17, 80, '#e8421c', { r: 5 }) + k.P(82, 16, 14, 68, ['เปิดทุกวัน', '10:00', '– 02:00', '辛さ選べます'], 'thai', '#fff4d0', { al: 'c' }),
  wongkee: (k) => k.R(0, 0, 100, 100, '#d9cfae') + k.R(1, 4, 98, 92, 'none', { stroke: '#7a1c14', sw: 1.6 }) + k.T(4, 12, 50, 56, '王記五金', 'tcs', '#9a1c12', { cls: 'up', stretch: 1.1 }) + k.T(4, 76, 50, 12, 'WONG KEE HARDWARE CO.', 'oswald', '#1e2c46', { stretch: 1.4 }) + k.P(58, 11, 26, 78, ['水喉電器  油漆', '門鎖鎖匙  即配', '電線燈泡  工具', '免費送貨  電話 5550-0163'], 'tc', '#1e2c46') + k.D(87, 22, 48, ICON.key, { stroke: '#9a1c12', sw: 8 }),
  kumo: (k) => k.R(0, 0, 100, 100, '#22262b') + k.R(0, 0, 100, 100, '#22262b') + k.up(5, 20, 12, 60, '雲', 'min', '#fff4dc') + k.up(20, 26, 34, 48, 'HOTEL KUMO', 'saira', '#fff4dc', { stretch: 1.1 }) + k.R(60, 12, 36, 76, '#f4eee0', { cls: 'up', r: 4 }) + k.R(60, 12, 11, 76, '#2a5ab0', { r: 4 }) + k.T(61, 22, 9, 22, '休憩', 'goth', '#fff') + k.T(61, 58, 9, 22, '宿泊', 'goth', '#fff') + k.T(73, 19, 21, 27, '3,500円', 'barlow', '#1c2c50') + k.T(73, 55, 21, 27, '7,800円', 'barlow', '#1c2c50') + k.R(60, 49.4, 36, 1, '#2a5ab0'),
  discolaundry: (k) => k.R(0, 0, 100, 100, '#171320') + k.neon(4, 14, 34, 40, 'DISCO', 'monoton', PINK) + k.neon(41, 17, 39, 34, 'LAUNDRY', 'tilt', CYAN) + k.neon(5, 68, 60, 16, 'WASH · DRY · DANCE ALL NIGHT', 'light', AMBER) + k.D(82, 12, 70, ICON.shirt, { stroke: AMBER, sw: 3.4, cls: 'tube' }),
  iso: (k) => k.R(0, 0, 100, 100, '#0e2238') + waves(k) + k.up(6, 12, 40, 76, '磯の屋', 'ship', '#fff2d2', { stretch: 1.05 }) + k.up(52, 16, 26, 24, '鮮魚・寿司', 'min', '#ff6a4a') + k.T(52, 52, 26, 14, '本日の入荷は店頭にて', 'gothM', '#bcd4e8') + k.T(52, 73, 26, 12, '電話 5550-0171', 'gothM', '#bcd4e8') + k.C(89, 50, 38, '#c8281c') + k.T(84.4, 28, 9.2, 44, '魚', 'yuji', '#fff'),
  moss: (k) => k.R(0, 0, 100, 100, '#16201a') + k.neon(17, 12, 66, 58, 'Moss & Daughters', 'pacifico', GREEN, { paint: '#1c3022' }) + k.D(3, 14, 68, ICON.leaf, { stroke: GREEN, sw: 3.2, cls: 'tube' }) + k.neon(25, 80, 50, 10, 'PLANTS · SEEDS · 観葉植物', 'light', WHITE) + k.D(85, 20, 54, ICON.mushroom, { stroke: ORANGE, sw: 4, cls: 'tube' }),
  kinoko: (k) => k.R(0, 0, 100, 100, '#efe3c4') + k.D(4, 16, 66, ICON.mushroom, { fill: '#c2401c', stroke: '#5a2410', sw: 4 }) + k.T(29, 12, 52, 54, 'きのこ堂', 'potta', '#4a2010', { stretch: 1.1 }) + k.T(29, 74, 52, 12, 'FUNGI & SPORES — 卸・小売', 'gothM', '#7a4a2a') + k.R(84, 0, 16, 100, '#5a2410') + k.T(87, 8, 10, 84, '炊込み御飯', 'min', '#f4e2bc', { v: 1 }),
  shoalmart: (k) => k.R(0, 0, 100, 100, '#f7f5ee') + k.R(0, 0, 100, 13, '#0c7a6a') + k.R(0, 13, 100, 8, '#f08a1c') + k.R(0, 87, 100, 13, '#0c7a6a') + k.T(16, 32, 50, 42, 'SHOAL MART', 'bakbak', '#0a5e52', { stretch: 1.1 }) + k.C(9, 54, 27, '#f08a1c') + k.D(6, 40, 24, ICON.drop, { fill: '#fff' }) + k.R(70, 30, 0.4, 48, '#0c7a6a') + k.T(73, 32, 23, 20, '24時間営業', 'goth', '#d8451c') + k.T(73, 60, 23, 14, '酒 · たばこ · ATM', 'gothM', '#1c4a42'),
  openled: (k) => k.R(0, 0, 100, 100, '#000') + k.T(3, 9, 46, 40, '営業中', 'dot', '#ff3a1c') + k.T(54, 11, 43, 34, 'OPEN', 'dot', '#3cff5a') + k.T(3, 57, 94, 32, '本日 生ビール半額', 'dot', '#ffb020'),

  minato: (k) => k.R(0, 0, 100, 100, '#f2f4f2') + k.R(0, 0, 21, 100, '#1a5aa8') + k.D(3.5, 14, 72, ICON.tooth, { fill: '#fff' }) + k.T(25, 12, 48, 44, 'みなと歯科', 'goth', '#14406e', { stretch: 1.1 }) + k.T(25, 68, 48, 16, 'MINATO DENTAL CLINIC', 'saira', '#1a5aa8') + k.R(77, 12, 20, 76, '#e8501e', { r: 6 }) + k.T(79, 20, 16, 38, '2F', 'barlow', '#fff') + k.T(79, 66, 16, 14, '夜9時まで', 'goth', '#fff'),
  phonefix: (k) => k.R(0, 0, 100, 100, '#ffd21a') + k.R(0, 0, 19, 100, '#123a8a') + k.D(5, 14, 72, ICON.phone, { stroke: '#fff', sw: 6 }) + k.T(22, 9, 52, 46, '手機維修', 'tc', '#123a8a', { stretch: 1.15 }) + k.T(22, 68, 52, 20, '換屏 · 換電池 · 高價回收', 'tc', '#c81c1c') + k.P(77, 12, 21, 76, ['PHONE', 'REPAIR', '即日取機', '5550-0119'], 'tc', '#123a8a', { al: 'c' }),
  gureum: (k) => k.R(0, 0, 100, 100, '#191424') + k.neon(4, 12, 58, 58, '구름노래방', 'dohyeon', VIOLET, { outline: 2.6, paint: '#2a1c44' }) + k.neon(4, 80, 58, 12, '1시간 12,000  최신곡 매일', 'light', AMBER) + k.D(67, 12, 74, ICON.note, { stroke: PINK, sw: 5, cls: 'tube' }) + k.neon(86, 14, 11, 72, '3층', 'dohyeon', CYAN, { v: 1 }),
  podsled: (k) => k.R(0, 0, 100, 100, '#000') + k.T(2, 8, 96, 42, 'SLEEP PODS 24H', 'dot', '#58c8ff', { stretch: 1.1 }) + k.T(2, 56, 96, 36, '空室あり ¥1,900', 'dot', '#ffb020', { stretch: 1.1 }),
  harbourtailor: (k) => k.R(0, 0, 100, 100, '#0e2a22') + k.R(1, 4, 98, 92, 'none', { stroke: '#b8924a', sw: 1.4 }) + k.T(6, 14, 66, 44, 'Harbour Tailor', 'lobster', '#e2c078') + k.T(6, 72, 66, 13, 'SUITS MADE IN TWO DAYS · 裁縫改衣', 'oswald', '#d8b870') + k.D(78, 14, 72, ICON.shirt, { stroke: '#e2c078', sw: 4 }),
  konan: (k) => k.R(0, 0, 100, 100, '#eef4ee') + k.R(0, 0, 100, 9, '#1c8a4c') + k.R(0, 91, 100, 9, '#1c8a4c') + k.R(5, 24, 5, 52, '#d8231c') + k.R(1, 40, 13, 20, '#d8231c') + k.T(17, 18, 56, 44, '港南醫務所', 'tcs', '#14603a', { stretch: 1.1 }) + k.T(17, 69, 56, 14, 'KONAN MEDICAL CENTRE', 'saira', '#14603a') + k.P(76, 18, 22, 64, ['普通科 骨科', '兒科 疫苗', '三字樓 3/F →'], 'tc', '#1c3c2c'),
  megane: (k) => k.R(0, 0, 100, 100, '#dcd8cc') + k.up(5, 16, 54, 68, 'メガネの虹', 'fat', '#e8f4ff', { stretch: 1.1 }) + k.up(64, 24, 31, 28, 'OPTICAL', 'saira', '#ffe8c0') + k.T(64, 64, 31, 14, '一式 5,900円から', 'goth', '#3a3a38'),
  coinlaundry: (k) => k.R(0, 0, 100, 100, '#e6f2f8') + k.R(0, 0, 100, 100, 'none') + k.C(9.5, 50, 38, '#2a86c8') + k.C(9.5, 50, 27, '#e6f2f8') + k.C(9.5, 56, 20, '#7ac0e8') + k.T(21, 14, 58, 42, 'コインランドリー', 'fat', '#14508a') + k.T(21, 70, 58, 14, '洗濯・乾燥・大型毛布もOK', 'gothM', '#2a6a9a') + k.R(82, 10, 16, 80, '#f0b81c', { r: 6 }) + k.T(84, 18, 12, 32, '24', 'archivo', '#14508a') + k.T(84, 60, 12, 18, '時間', 'goth', '#14508a'),
  kasa: (k) => k.R(0, 0, 100, 100, '#f2ead6') + k.D(3, 12, 76, ICON.umbrella, { stroke: '#1c2c5a', sw: 6 }) + k.T(26, 12, 44, 60, '傘の病院', 'kaisei', '#1c2c5a', { stretch: 1.1 }) + k.T(26, 80, 44, 10, 'UMBRELLA REPAIR SINCE 2049', 'barlow', '#8a2a1c') + k.R(74, 0, 26, 100, '#1c2c5a') + k.P(76, 14, 22, 72, ['骨折・破れ 即日', '傘 無料貸出', '電話 5550-0104'], 'gothM', '#f2ead6', { al: 'c' }),
  robot: (k) => k.R(0, 0, 100, 100, '#f4f4ee') + k.R(0, 72, 100, 28, '#2a9a5a') + k.T(4, 12, 66, 48, 'ロボット整骨院', 'goth', '#17663a', { stretch: 1.08 }) + k.T(4, 79, 66, 13, '関節・サーボ・はりきゅう　各種保険取扱', 'gothM', '#f0fff0', { al: 'l' }) + k.D(75, 8, 58, ICON.gear, { stroke: '#e8701c', sw: 9 }) + k.T(88, 18, 10, 30, '3F', 'archivo', '#17663a'),
  yakko: (k) => k.R(0, 0, 100, 100, '#15110f') + k.neon(5, 12, 60, 74, '焼肉やっこ', 'fat', RED, { outline: 2.8, paint: '#401009' }) + k.neon(70, 14, 25, 30, '炭火', 'light', AMBER) + k.neon(70, 60, 25, 24, 'ホルモン', 'light', AMBER),
  nuad: (k) => k.R(0, 0, 100, 100, '#5a1c50') + k.R(0, 0, 100, 100, 'none', { stroke: '#e8b84a', sw: 5 }) + k.T(5, 14, 44, 40, 'นวดแผนไทย', 'kanit', '#ffd878') + k.T(5, 68, 44, 18, 'THAI MASSAGE', 'kanitM', '#ffe8f4') + k.T(53, 14, 24, 40, '足つぼ', 'goth', '#fff') + k.T(53, 68, 24, 18, '脚底按摩', 'tc', '#ffe8f4') + k.R(80, 14, 16, 72, '#e8b84a', { r: 5 }) + k.P(81, 20, 14, 60, ['60分', '2,980円'], 'goth', '#4a1440', { al: 'c' }),
  arcade: (k) => k.R(0, 0, 100, 100, '#14161c') + [['ゲ', '#ff4a4a'], ['ー', '#ffc030'], ['ム', '#5ae070'], ['セ', '#48b0ff'], ['ン', '#c070ff'], ['タ', '#ff6ab0'], ['ー', '#ffc030']].map(([c, f], i) => k.up(4 + i * 10.2, 20, 9.2, 60, c, 'dela', f)).join('') + k.up(78, 22, 18, 24, 'GAME', 'russo', '#fff') + k.up(78, 56, 18, 20, 'B1F', 'russo', '#ffc030'),
  fern: (k) => k.R(0, 0, 100, 100, '#e4dcc0') + k.T(20, 14, 60, 46, 'FERN & FROND', 'lime', '#1c4a2c') + k.T(20, 72, 60, 13, 'NURSERY · 苗木 · 화분 · POTTING', 'gothM', '#4a6a3a') + k.D(3, 12, 76, ICON.leaf, { stroke: '#1c6a34', sw: 6 }) + k.D(79, 12, 76, ICON.leaf, { stroke: '#1c6a34', sw: 6 }),
  synth: (k) => k.R(0, 0, 100, 100, '#141020') + k.neon(4, 14, 56, 46, 'SYNTH', 'monoton', VIOLET) + k.neon(62, 18, 34, 34, 'lessons', 'pacifico', AMBER) + keys(k, 5, 68, 90, 20),
  bakery: (k) => k.R(0, 0, 100, 100, '#4a2c1a') + k.up(6, 18, 52, 60, 'ぱんの耳', 'mochi', '#ffe4b0', { stretch: 1.05 }) + k.up(63, 24, 32, 24, 'BAKERY', 'right', '#ffb860') + k.T(63, 60, 32, 14, '焼きたて 7:00', 'gothM', '#e8cfa8'),
  parking: (k) => k.R(0, 0, 100, 100, '#0a1c50') + k.T(3, 10, 20, 80, 'P', 'archivo', '#fff') + k.R(28, 8, 70, 84, '#000') + k.T(31, 14, 28, 70, '空車', 'dot', '#3cff5a') + k.T(64, 14, 31, 70, '017', 'dot', '#ffb020'),
  tyre: (k) => k.R(0, 0, 100, 100, '#c8a81c') + k.R(0, 0, 24, 100, '#1a1a1a') + k.C(12, 50, 40, 'none', { stroke: '#c8c4b8', sw: 13 }) + k.C(12, 50, 12, '#c8c4b8') + k.T(28, 12, 44, 48, '輪胎電池', 'tc', '#1a1a1a', { stretch: 1.1 }) + k.T(28, 72, 44, 15, 'TYRES · BATTERIES · 24H', 'oswald', '#8a1a10') + k.T(76, 28, 21, 44, '5550-0158', 'anton', '#1a1a1a'),

  // Blades.
  ramen: (k) => k.R(0, 0, 100, 100, '#c81e10') + k.R(0, 0, 100, 100, 'none', { stroke: '#f6e8c8', sw: 4 }) + k.T(12, 3, 76, 66, 'らーめん', 'yuji', '#fff6e0', { v: 1 }) + k.D(22, 71, 56, ICON.bowl, { stroke: '#ffd24a', sw: 6 }) + k.R(0, 87.5, 100, 12.5, '#1c1410') + k.P(8, 88.5, 84, 10, ['深夜二時まで', '並 780円  大 880円'], 'goth', '#ffd24a', { al: 'c' }),
  karaoke: (k) => [['カ', '#e8283c'], ['ラ', '#f08a1c'], ['オ', '#1c9a5a'], ['ケ', '#1c6ac8']].map(([c, f], i) => k.R(0, i * 19, 100, 19, f) + k.T(12, i * 19 + 1.6, 76, 15.8, c, 'dela', '#fff')).join('') + k.R(0, 76, 100, 24, '#fff4d0') + k.T(8, 77.5, 84, 5.5, '30分 (平日昼)', 'goth', '#3a1c5a') + k.T(8, 84, 84, 8, '290円', 'archivo', '#e8283c', { stretch: 1.2 }) + k.T(8, 94, 84, 3.8, '朝5時まで　4F→', 'goth', '#3a1c5a'),
  tenants: (k) => tenants(k, [
    ['8F', '恋歌', 'スナック', 'min', '#5a1450', '#ffd8f0'], ['7F', 'Bar Lune', 'since 2061', 'lobster', '#101c3c', '#e8d49a'], ['6F', '麻雀 東風', '学生半額', 'goth', '#0f5a34', '#fff2c0'],
    ['5F', 'ラウンジ 蝶', 'LOUNGE CHO', 'kaisei', '#f0e6d8', '#6a1c3c'], ['4F', '占いの館', '手相・タロット', 'zen', '#3c1a6a', '#ffe08a'], ['3F', 'KTV 金声', 'カラオケ', 'dela', '#d8281c', '#fff0c0'], ['2F', '串カツ なみ', '二度づけ禁止', 'reggae', '#f2b81c', '#3a1408'],
  ], ['第三黒潮ビル', '空室あり 5550-0190']),
  tenants2: (k) => tenants(k, [
    ['5/F', '金龍桌球', 'BILLIARDS', 'tcs', '#0f4a2c', '#ffe08a'], ['4/F', '光明牙科', 'DENTAL', 'tc', '#f0f4f0', '#1a5aa8'], ['3/F', '美儀髮型', 'HAIR SALON', 'kai', '#e8487a', '#fff'],
    ['2/F', '翠園茶餐廳', '常餐 · 奶茶', 'tcs', '#f4ecd0', '#a81c14'], ['1/F', 'NEON GYM', '24H', 'anton', '#14161a', '#c8ff3a'], ['G/F', '華記押', '', 'tcs', '#a81c14', '#ffe08a'],
  ], ['海旺大廈', '招租 5550-0133']),
  tenants3: (k) => tenants(k, [
    ['4층', '별빛치과', '', 'kr', '#eef6fa', '#1a6ab0'], ['3층', '당구장', 'BILLIARDS', 'krb', '#0f5a3a', '#fff'], ['2층', '피아노학원', '', 'kr', '#fff0c8', '#5a2a14'], ['1층', '김밥천지', '24시간', 'krb', '#f08a1c', '#fff8e0'], ['B1', 'PC방', '', 'krb', '#1a1c3c', '#5ae0ff'],
  ], ['은하빌딩', '임대문의 5550-0112']),
  wonton: (k) => k.R(0, 0, 100, 100, '#12100f') + k.R(5, 1.4, 90, 97.2, 'none', { stroke: GREEN, sw: 2.2, cls: 'tube', r: 16 }) + k.neon(16, 5, 68, 58, '雲吞麵', 'tcs', RED, { v: 1, outline: 2.2, paint: '#5a120a', ls: 0.05 }) + k.D(22, 66, 56, ICON.bowl, { stroke: AMBER, sw: 3.6, cls: 'tube' }) + k.neon(16, 82, 68, 4.6, '宵夜 · 粥品', 'light', WHITE) + k.neon(16, 89, 68, 5, 'NOODLES', 'light', CYAN),
  hoisin: (k) => k.R(0, 0, 100, 100, '#0e141c') + k.D(12, 3, 76, ICON.crab, { stroke: RED, sw: 3.4, cls: 'tube' }) + k.neon(18, 24, 64, 58, '海鮮酒家', 'tcs', AMBER, { v: 1, outline: 2.8, paint: '#4a2a08' }) + k.neon(14, 85, 72, 4.2, 'SEAFOOD', 'light', CYAN) + k.neon(14, 92, 72, 4, '酒席 二樓', 'light', PINK),
  hotel: (k) => k.R(0, 0, 100, 100, '#1a1d22') + k.up(22, 4, 56, 68, 'HOTEL', 'archivo', '#ff4636', { v: 1, ls: 0.02 }) + k.R(10, 76, 80, 20, '#f4eee0', { cls: 'up', r: 6 }) + k.T(16, 78, 68, 5, '空室', 'goth', '#1a7a3c') + k.T(16, 85, 68, 4, '宿泊 6,900~', 'goth', '#22262e') + k.T(16, 90.5, 68, 4, '休憩 2,900~', 'goth', '#22262e'),
  capsule: (k) => k.R(0, 0, 100, 100, '#f0eee6') + k.R(0, 0, 100, 13, '#123a78') + k.T(10, 2, 80, 9, 'SLEEP', 'saira', '#fff') + k.T(18, 15, 64, 60, 'カプセルホテル', 'goth', '#123a78', { v: 1 }) + k.R(0, 78, 100, 22, '#e8b81c') + k.T(8, 79.5, 84, 5, '男女別フロア', 'goth', '#1c2030') + k.T(8, 86, 84, 7, '2,900円', 'archivo', '#c81c1c') + k.T(8, 95, 84, 3, 'サウナ・朝食付', 'goth', '#1c2030'),
  unagi: (k) => k.R(0, 0, 100, 100, '#c89a5c') + woodgrain(k, true) + k.T(12, 5, 76, 66, 'うなぎ', 'yuji', '#1a0e08', { v: 1, cls: 'up' }) + k.C(50, 81, 30, '#a81c12') + k.T(30, 76.5, 40, 9, '蒲焼', 'yuji', '#f8e4c0') + k.T(14, 92, 72, 5, '創業百年 川瀬', 'min', '#3a2010'),
  noraebang: (k) => k.R(0, 0, 100, 100, '#16121e') + k.neon(17, 5, 66, 50, '노래방', 'dohyeon', PINK, { v: 1, outline: 3.2, paint: '#3a1024' }) + k.D(24, 58, 52, ICON.note, { stroke: CYAN, sw: 4.4, cls: 'tube' }) + k.neon(14, 75, 72, 6, '24시', 'dohyeon', AMBER) + k.neon(14, 85, 72, 5, '지하 1층', 'light', GREEN) + k.R(6, 1.6, 88, 96.8, 'none', { stroke: VIOLET, sw: 2, cls: 'tube', r: 10 }),
  coffee: (k) => k.R(0, 0, 100, 100, '#4a2412') + k.R(5, 1.4, 90, 97.2, 'none', { stroke: '#e8c88a', sw: 1.4 }) + k.D(20, 5, 60, ICON.cup, { stroke: '#f4dca8', sw: 5 }) + k.T(20, 24, 60, 46, '純喫茶', 'min', '#f8e8c4', { v: 1 }) + k.T(12, 73, 76, 8, 'Lune', 'lobster', '#f0a040') + k.P(12, 84, 76, 12, ['自家焙煎珈琲', 'モーニング 450円', '地下一階'], 'gothM', '#f4dca8', { al: 'c' }),
  tang: (k) => k.R(0, 0, 100, 100, '#101a16') + k.R(8, 2, 84, 60, '#0f4a34', { r: 40 }) + k.neon(14, 5, 72, 54, '涼茶', 'tcs', GREEN, { v: 1, outline: 3.4, paint: '#1c6a4a' }) + k.neon(14, 66, 72, 10, '廿四味', 'light', AMBER) + k.neon(14, 80, 72, 7, '龜苓膏', 'light', RED) + k.neon(14, 91, 72, 5, 'HERBAL TEA', 'light', WHITE),
  dental: (k) => k.R(0, 0, 100, 100, '#f4f6f4') + k.R(0, 0, 100, 20, '#1a6ab8') + k.D(22, 3.2, 56, ICON.tooth, { fill: '#fff' }) + k.T(16, 23, 68, 46, '歯科', 'goth', '#124a84', { v: 1, stretch: 1.1 }) + k.R(0, 73, 100, 27, '#e8f0f8') + k.T(12, 75, 76, 11, '3F', 'archivo', '#e8501e') + k.P(8, 88, 84, 10, ['土日診療', '予約 0141'], 'goth', '#124a84', { al: 'c' }),
  yu: (k) => k.R(0, 0, 100, 100, '#1c3a7a') + k.T(8, 14, 84, 30, 'ゆ', 'yuji', '#f6f0dc') + k.D(24, 2, 52, ICON.bath, { stroke: '#f6f0dc', sw: 7 }) + k.T(24, 48, 52, 30, '黒潮湯', 'min', '#f6f0dc', { v: 1 }) + k.R(0, 81, 100, 19, '#f6f0dc') + k.P(8, 83, 84, 15, ['男湯　女湯', '大人 480円'], 'goth', '#1c3a7a', { al: 'c' }),
  mahjong: (k) => k.R(0, 0, 100, 100, '#0f6a3c') + k.R(10, 3, 80, 24, '#f4f0e0', { r: 10 }) + k.T(26, 6, 48, 18, '中', 'min', '#c81c14') + k.T(16, 30, 68, 44, '麻雀', 'goth', '#fff6d0', { v: 1, stretch: 1.1 }) + k.P(8, 79, 84, 17, ['貸卓 東風', '新規歓迎', '5F'], 'goth', '#ffe07a', { al: 'c' }),
  usan: (k) => k.R(0, 0, 100, 100, '#ffd428') + k.D(14, 3, 72, ICON.umbrella, { stroke: '#1c2c6a', sw: 7 }) + k.T(18, 24, 64, 58, '우산수리', 'krb', '#1c2c6a', { v: 1 }) + k.R(0, 86, 100, 14, '#d8281c') + k.T(10, 88.5, 80, 9, '2층', 'krb', '#fff'),
  books: (k) => k.R(0, 0, 100, 100, '#f0e8d0') + k.R(0, 0, 100, 24, '#8a1c14') + k.T(16, 3, 68, 18, '本', 'min', '#f8ecd0') + k.T(18, 28, 64, 48, '夜更し書房', 'min', '#2a1c14', { v: 1 }) + k.R(8, 80, 84, 17, '#2a4a7a', { r: 5 }) + k.P(12, 81.5, 76, 14, ['古本買取', '~ 深夜1時'], 'goth', '#fff', { al: 'c' }),
  sake: (k) => k.R(0, 0, 100, 100, '#14100e') + k.neon(12, 5, 76, 26, '酒', 'ship', RED, { outline: 5, paint: '#4a100a' }) + k.neon(26, 36, 48, 42, '立呑み', 'light', AMBER, { v: 1 }) + k.D(28, 82, 44, ICON.cup, { stroke: CYAN, sw: 6, cls: 'tube' }),
  greens: (k) => k.R(0, 0, 100, 100, '#eef2dc') + k.D(12, 3, 76, ICON.leaf, { fill: '#2a8a3c', stroke: '#14602a', sw: 4 }) + k.T(18, 25, 64, 58, '観葉植物', 'fat', '#14602a', { v: 1 }) + k.R(0, 87, 100, 13, '#14602a') + k.T(8, 89.5, 84, 8, '花と土 みどり', 'goth', '#eef2dc'),
  take: (k) => k.R(0, 0, 100, 100, '#15120e') + k.D(10, 3, 80, ICON.mushroom, { stroke: ORANGE, sw: 5, cls: 'tube' }) + k.neon(24, 28, 52, 48, 'きのこ鍋', 'light', WHITE, { v: 1 }) + k.neon(12, 82, 76, 12, '茸', 'ship', RED, { outline: 5, paint: '#40140a' }),
  kusuri: (k) => k.R(0, 0, 100, 100, '#000') + k.R(36, 3, 28, 24, '#18ff5a') + k.R(12, 9.4, 76, 11.4, '#18ff5a') + k.T(10, 31, 80, 58, '薬局', 'dot', '#18ff5a', { v: 1 }) + k.T(8, 90, 84, 7, '24H', 'dot', '#ff3a1c'),
  fortune: (k) => k.R(0, 0, 100, 100, '#150f20') + k.D(10, 3, 80, ICON.eye, { stroke: CYAN, sw: 4.6, cls: 'tube' }) + k.neon(20, 26, 60, 44, '占い', 'zen', VIOLET, { v: 1, outline: 4.4, paint: '#2c1650' }) + k.D(22, 74, 56, ICON.moon, { stroke: AMBER, sw: 5, cls: 'tube' }) + k.neon(10, 91, 80, 5, 'TAROT', 'light', PINK),
  sauna: (k) => k.R(0, 0, 100, 100, '#e0d6c0') + k.up(18, 4, 64, 54, 'サウナ', 'dela', '#ff5a2a', { v: 1 }) + k.D(22, 60, 56, ICON.bath, { stroke: '#b83a1a', sw: 8 }) + k.T(10, 78, 80, 8, '深夜営業', 'goth', '#4a2a1a') + k.T(10, 89, 80, 7, '1,200円', 'goth', '#b83a1a'),
  curry: (k) => k.R(0, 0, 100, 100, '#f0a81c') + k.R(0, 0, 100, 100, 'none', { stroke: '#7a1c0c', sw: 7 }) + k.T(16, 5, 68, 60, 'カレー', 'reggae', '#7a1c0c', { v: 1 }) + k.C(50, 78, 34, '#7a1c0c') + k.T(28, 72, 44, 12, '辛', 'yuji', '#ffd24a') + k.T(10, 91, 80, 5.5, 'スパイス 灯', 'goth', '#7a1c0c'),
  records: (k) => k.R(0, 0, 100, 100, '#e8dcc0') + k.C(50, 15, 42, '#141414') + k.C(50, 15, 15, '#d8481c') + k.C(50, 15, 2.5, '#e8dcc0') + [36, 30, 24].map((r) => k.C(50, 15, r, 'none', { stroke: '#2e2e2e', sw: 0.8 })).join('') + k.T(20, 30, 60, 50, '中古レコード', 'rock', '#1c1c1c', { v: 1 }) + k.T(8, 84, 84, 6, 'VINYL', 'anton', '#d8481c', { stretch: 1.4 }) + k.T(8, 92, 84, 5, '買います', 'goth', '#1c1c1c'),
  sim: (k) => k.R(0, 0, 100, 100, '#1488d8') + k.R(18, 4, 64, 22, '#ffd84a', { r: 12 }) + k.T(26, 9, 48, 12, 'SIM', 'archivo', '#0c3c6a') + k.P(8, 29, 84, 42, ['eSIM', 'DATA', '電話卡', '充值', '換錢'], 'tc', '#fff', { al: 'c' }) + k.R(0, 74, 100, 26, '#fff') + k.P(8, 76, 84, 21, ['30日', '无限流量', '$ 88'], 'tc', '#0c3c6a', { al: 'c' }),
  cat: (k) => k.R(0, 0, 100, 100, '#141420') + k.D(10, 4, 80, ICON.cat, { stroke: AMBER, sw: 4.6, cls: 'tube' }) + k.neon(22, 28, 56, 50, '猫喫茶', 'light', PINK, { v: 1 }) + k.neon(10, 83, 80, 8, 'CAT', 'light', CYAN) + k.neon(10, 92.5, 80, 5, '2F', 'light', CYAN),
  chiropractor: (k) => k.R(0, 0, 100, 100, '#f2f0e6') + k.R(0, 0, 100, 6, '#d8481c') + k.R(0, 94, 100, 6, '#d8481c') + k.T(17, 9, 66, 58, '跌打骨傷', 'tcs', '#a81c14', { v: 1 }) + k.P(8, 70, 84, 22, ['鐵打 針灸', '推拿', '梁師傅', '一樓'], 'tc', '#1c1c1c', { al: 'c' }),
  miyong: (k) => k.R(0, 0, 100, 100, '#f2e6ea') + k.up(18, 5, 64, 58, '미용실', 'krb', '#ff6a9a', { v: 1 }) + k.T(10, 67, 80, 8, 'HAIR', 'saira', '#6a2a44') + k.P(8, 79, 84, 17, ['커트 15,000', '펌 · 염색'], 'kr', '#6a2a44', { al: 'c' }),
  cocktails: (k) => k.R(0, 0, 100, 100, '#101420') + k.D(8, 3, 84, ICON.glass, { stroke: CYAN, sw: 4.6, cls: 'tube' }) + k.neon(28, 28, 44, 66, 'COCKTAILS', 'light', PINK, { v: 1 }),
  nursery: (k) => k.R(0, 0, 100, 100, '#1c4a2c') + k.D(12, 3, 76, ICON.leaf, { stroke: '#e8dcb0', sw: 5 }) + k.T(20, 26, 60, 46, '苗木園', 'ship', '#f0e4bc', { v: 1 }) + k.P(8, 76, 84, 20, ['土 · 鉢 · 種', 'NURSERY', '屋上 →'], 'gothM', '#e8dcb0', { al: 'c' }),

  // Squares.
  'i-sake': (k) => k.R(0, 0, 100, 100, '#c81e14') + k.C(50, 50, 42, '#f8eed8') + k.T(22, 20, 56, 60, '酒', 'yuji', '#1a0e0a'),
  'i-bowl': (k) => k.R(0, 0, 100, 100, '#15110f') + k.D(16, 14, 68, ICON.bowl, { stroke: AMBER, sw: 4, cls: 'tube' }) + k.C(50, 50, 45, 'none', { stroke: RED, sw: 2.6, cls: 'tube' }),
  'i-cross': (k) => k.R(0, 0, 100, 100, '#e4e6e0') + k.D(12, 12, 76, 'M34 0H66V34H100V66H66V100H34V66H0V34H34Z', { fill: '#3cff8a', cls: 'up' }),
  'i-park': (k) => k.R(0, 0, 100, 100, '#1450b4') + k.T(26, 10, 48, 58, 'P', 'archivo', '#fff') + k.T(12, 76, 76, 14, '60分 300円', 'goth', '#ffe04a'),
  'i-glass': (k) => k.R(0, 0, 100, 100, '#11131c') + k.D(16, 14, 70, ICON.glass, { stroke: PINK, sw: 4, cls: 'tube' }) + k.C(38, 34, 5, 'none', { stroke: GREEN, sw: 2.6, cls: 'tube' }),
  'i-yu': (k) => k.R(0, 0, 100, 100, '#f2ead4') + k.C(50, 50, 44, '#1c3a7a') + k.T(20, 20, 60, 60, 'ゆ', 'yuji', '#f6f0dc'),
  'i-fish': (k) => k.R(0, 0, 100, 100, '#0f1620') + k.D(10, 6, 80, ICON.fish, { stroke: CYAN, sw: 4, cls: 'tube' }) + k.neon(20, 76, 60, 14, '活魚', 'light', RED),
  'i-cha': (k) => k.R(0, 0, 100, 100, '#1c6a3c') + k.C(50, 50, 43, 'none', { stroke: '#f0ecd0', sw: 3 }) + k.T(22, 20, 56, 60, '茶', 'min', '#f6f0d4'),
  'i-arrow': (k) => k.R(0, 0, 100, 100, '#141210') + k.D(12, 12, 76, ICON.arrow, { stroke: RED, sw: 4, cls: 'tube' }) + k.D(24, 26, 48, ICON.arrow, { stroke: AMBER, sw: 6, cls: 'tube' }),
  'i-leaf': (k) => k.R(0, 0, 100, 100, '#101812') + k.D(14, 12, 72, ICON.leaf, { stroke: GREEN, sw: 4, cls: 'tube' }),
  'i-mushroom': (k) => k.R(0, 0, 100, 100, '#16110d') + k.D(14, 12, 74, ICON.mushroom, { stroke: ORANGE, sw: 4.4, cls: 'tube' }),
  'i-key': (k) => k.R(0, 0, 100, 100, '#e8c21c') + k.D(12, 4, 76, ICON.key, { stroke: '#1a1a1a', sw: 11 }) + k.T(10, 72, 80, 18, '合鍵 即日', 'goth', '#a81c14'),
  'i-moon': (k) => k.R(0, 0, 100, 100, '#0f1220') + k.D(12, 12, 76, ICON.moon, { stroke: AMBER, sw: 4.2, cls: 'tube' }),
  'i-kushi': (k) => k.R(0, 0, 100, 100, '#1a120e') + k.T(22, 8, 56, 66, '串', 'ship', '#ff9a3a') + k.T(14, 80, 72, 11, '一本 120円', 'goth', '#f4dcae'),
  'i-atm': (k) => k.R(0, 0, 100, 100, '#0c8a5a') + k.T(10, 18, 80, 38, 'ATM', 'archivo', '#fff') + k.T(12, 68, 76, 14, '両替 · 換錢', 'tc', '#ffe04a'),
  'i-eye': (k) => k.R(0, 0, 100, 100, '#10141a') + k.D(8, 0, 84, ICON.eye, { stroke: CYAN, sw: 3.8, cls: 'tube' }) + k.neon(20, 76, 60, 14, '眼科', 'light', WHITE),

  // Notices.
  'l-exit': (k) => k.R(0, 0, 100, 100, '#0c8a4a') + k.D(6, 14, 72, ICON.man, { fill: '#fff' }) + k.T(42, 16, 52, 40, '非常口', 'goth', '#fff') + k.T(42, 66, 52, 18, 'EXIT', 'barlow', '#fff'),
  'l-voltage': (k) => k.R(0, 0, 100, 100, '#e8c01c') + k.D(6, 14, 72, ICON.bolt, { fill: '#1a1a1a' }) + k.T(42, 14, 52, 42, '高電圧', 'goth', '#1a1a1a') + k.T(42, 66, 52, 18, 'さわるな 危険', 'goth', '#a81c14'),
  'l-seven': (k) => k.R(0, 0, 100, 100, '#2a3a4a') + k.T(6, 12, 34, 76, '7', 'bebas', '#e8e4d8') + k.T(44, 18, 50, 28, 'LEVEL', 'bebas', '#e8e4d8') + k.T(44, 58, 50, 24, '七階', 'goth', '#e8b84a'),
  'l-wc': (k) => k.R(0, 0, 100, 100, '#f0f2ee') + k.D(6, 14, 72, ICON.man, { fill: '#1450a0' }) + k.D(28, 14, 72, ICON.woman, { fill: '#c82a4a' }) + k.T(62, 18, 32, 34, 'WC', 'barlow', '#20242a') + k.T(62, 62, 32, 18, '洗手間 →', 'tc', '#20242a'),
  'l-noparking': (k) => k.R(0, 0, 100, 100, '#eceade') + k.C(21, 50, 34, 'none', { stroke: '#c81c1c', sw: 10 }) + k.T(13, 28, 16, 44, 'P', 'archivo', '#1c1c1c') + k.R(19.4, 18, 3.2, 64, '#c81c1c', { rot: -45 }) + k.T(44, 14, 50, 32, '駐車禁止', 'goth', '#c81c1c') + k.T(44, 58, 50, 24, 'NO PARKING', 'barlow', '#1c1c1c'),
  'l-cctv': (k) => k.R(0, 0, 100, 100, '#1c1c1e') + k.R(0, 0, 100, 34, '#e8c01c') + k.T(5, 7, 90, 20, '防犯カメラ作動中', 'goth', '#1c1c1e') + k.T(5, 46, 90, 22, 'CCTV IN OPERATION', 'barlow', '#f0eee4') + k.T(5, 78, 90, 13, '감시카메라 작동중', 'kr', '#f0eee4'),
  'l-staff': (k) => k.R(0, 0, 100, 100, '#e8e6da') + k.R(0, 0, 100, 100, 'none', { stroke: '#1c3a7a', sw: 6 }) + k.T(8, 18, 84, 30, '관계자 외 출입금지', 'kr', '#c81c1c') + k.T(8, 60, 84, 20, 'STAFF ONLY · 閒人免進', 'tc', '#1c3a7a'),
  'l-drones': (k) => k.R(0, 0, 100, 100, '#e8701c') + k.T(6, 14, 88, 34, 'DRONES WAIT HERE', 'bebas', '#14161a') + k.T(6, 60, 88, 24, 'ドローン待機所', 'goth', '#14161a'),
  'l-open': (k) => k.R(0, 0, 100, 100, '#000') + k.T(4, 10, 92, 40, '営業中', 'dot', '#ff3a1c') + k.T(4, 56, 92, 36, 'OPEN', 'dot', '#3cff5a'),
  'l-tolet': (k) => k.R(0, 0, 100, 100, '#f0ece0') + k.R(0, 0, 38, 100, '#c81c1c') + k.T(5, 14, 28, 72, '招租', 'tc', '#fff', { v: 1 }) + k.T(43, 12, 52, 28, 'TO LET', 'archivo', '#c81c1c') + k.P(43, 48, 52, 42, ['1,200 sq ft 有電梯', '陳小姐 5550-0136'], 'tc', '#1c1c1c'),
  'l-lift': (k) => k.R(0, 0, 100, 100, '#1c2a4a') + k.D(6, 14, 72, 'M10 30L30 6L50 30ZM50 70L70 94L90 70Z', { fill: '#fff' }) + k.T(46, 14, 48, 40, '電梯', 'tc', '#fff') + k.T(46, 66, 48, 18, 'LIFT 1 – 9', 'barlow', '#f0c040'),
  'l-pier': (k) => k.R(0, 0, 100, 100, '#1c3c4c') + k.T(6, 14, 56, 40, 'PIER 13', 'bebas', '#ece8d8') + k.T(6, 66, 56, 18, '第十三埠頭', 'goth', '#ece8d8') + k.D(68, 24, 52, ICON.arrow, { fill: '#e8b84a' }),
  'l-fire': (k) => k.R(0, 0, 100, 100, '#c01c14') + k.T(7, 14, 86, 44, '火気厳禁', 'goth', '#f8f0e4') + k.T(7, 70, 86, 16, 'NO NAKED FLAMES', 'barlow', '#f8f0e4'),
  'l-address': (k) => k.R(0, 0, 100, 100, '#1a5a8a') + k.R(0, 0, 100, 100, 'none', { stroke: '#f0f0e8', sw: 5 }) + k.T(8, 14, 84, 34, '港南三丁目', 'goth', '#f0f0e8') + k.T(8, 58, 84, 28, '14 – 2', 'barlow', '#f0f0e8'),
  'l-water': (k) => k.R(0, 0, 100, 100, '#2a6ab0') + k.D(8, 18, 64, ICON.drop, { fill: '#f0f4f4' }) + k.T(44, 14, 50, 32, '非常用水', 'goth', '#f0f4f4') + k.T(44, 60, 50, 22, 'WATER 물', 'kr', '#f0f4f4'),
  'l-thai': (k) => k.R(0, 0, 100, 100, '#f0ece0') + k.T(7, 14, 86, 40, 'ห้ามจอดขวางทาง', 'kanit', '#c81c1c') + k.T(7, 66, 86, 18, 'KEEP CLEAR · 請勿阻塞', 'tc', '#1c1c1c'),

  // Menus and bills.
  'p-ramen': (k) => k.R(0, 0, 100, 100, '#f8f2e0') + k.R(0, 0, 100, 15, '#b81c10') + k.T(5, 3, 62, 9, 'しおさい お品書き', 'min', '#fff4dc', { al: 'l' }) + k.T(72, 4, 23, 7, 'MENU', 'oswald', '#ffd24a') + dish(k, 4, 18, 92, 38, 'noodles', '潮ラーメン 全部のせ', '鶏清湯・手もみ麺・味玉・叉焼', '1,180円', '#241410', { fy: 0.6 }) + dish(k, 4, 58, 44, 27, 'gyoza', '焼き餃子', '六個', '480円', '#241410') + dish(k, 52, 58, 44, 27, 'pho', '牛すじ麺', '香草つき', '980円', '#241410') + k.R(0, 88, 100, 12, '#241410') + k.P(5, 89.5, 90, 9, ['替玉 150円　味玉 120円　半チャーハン 350円', '大盛無料（二十二時まで）'], 'gothM', '#f8e8c8', { al: 'c' }),
  'p-sushi': (k) => k.R(0, 0, 100, 100, '#101418') + k.I('nigiri', 0, 0, 100, 50) + k.R(0, 50, 100, 0.6, '#c89a4a') + k.T(6, 53, 40, 11, '磯の屋', 'ship', '#f4e8cc', { al: 'l' }) + k.T(56, 55, 38, 7, '特上にぎり', 'min', '#e85a3a', { al: 'r' }) + k.I('sushiset', 6, 67, 40, 26, { r: 1 }) + k.P(51, 67, 43, 26, ['特上　2,980円', '上　　1,980円', 'ちらし 1,480円', '巻物盛合せ 1,280円'], 'min', '#f4e8cc') + k.T(6, 95, 88, 2.6, 'TAKE OUT できます　5550-0171', 'gothM', '#c89a4a'),
  'p-whisky': (k) => k.I('whisky', 0, 0, 100, 100, { zoom: 1.15, fy: 0.7 }) + k.F(0, 0, 100, 34, 'rgba(8,5,3,.95)', 'rgba(8,5,3,0)') + k.T(10, 7, 80, 12, 'Kuroshio', 'lobster', '#f0c878') + k.T(10, 22, 80, 4, 'SINGLE GRAIN WHISKY · 12 YEARS', 'oswald', '#f0dcb4') + k.T(10, 88, 80, 6, '海の底で、十二年。', 'min', '#f8ecd4'),
  'p-padthai': (k) => k.R(0, 0, 100, 100, '#f4c81c') + k.I('padthai', 5, 4, 90, 44, { r: 2 }) + k.T(6, 51, 88, 13, 'ผัดไทยกุ้งสด', 'kanit', '#a81c14') + k.T(6, 67, 88, 5, 'PAD THAI WITH PRAWNS', 'kanitM', '#1c4a34') + k.I('rolls', 5, 75, 42, 20, { r: 2 }) + k.R(52, 75, 43, 20, '#a81c14', { r: 3 }) + k.T(56, 78, 35, 11, '฿ 80', 'kanit', '#ffe04a') + k.T(56, 90.5, 35, 3, 'เปิดถึงตีสอง', 'thai', '#fff'),
  'p-cocktails': (k) => k.I('margaritas', 0, 0, 100, 72, { at: 'xMidYMax' }) + k.R(0, 70, 100, 30, '#14101c') + k.T(6, 73, 88, 10, 'HAPPY HOUR', 'monoton', '#ff5a9a') + k.P(6, 85, 88, 12, ['5 – 8 PM  ALL COCKTAILS 600', '地下一階  Bar Lune'], 'gothM', '#f0e4f4', { al: 'c' }),
  'p-coffee': (k) => k.I('latte', 0, 0, 100, 78) + k.R(0, 76, 100, 24, '#f2e8d4') + k.T(6, 79, 88, 9, '深夜の珈琲', 'kaisei', '#3a1c0e') + k.T(6, 91, 88, 4.6, 'カフェラテ 420円　ドリップ 350円', 'gothM', '#7a4a2a'),
  'p-textile': (k) => k.I('sari', 0, 0, 100, 100) + k.R(18, 30, 64, 40, '#f4ecdc') + k.T(24, 35, 52, 14, '反物', 'ship', '#7a1430') + k.T(24, 53, 52, 5, 'Silk & Cotton House', 'lobster', '#7a1430') + k.T(24, 61, 52, 3.4, '布 · 紗 · 옷감', 'krL', '#4a2030'),
  'p-pricelist': (k) => k.R(0, 0, 100, 100, '#eef2f4') + k.R(0, 0, 100, 16, '#1c4a8a') + k.T(6, 4, 88, 8, '料金表 PRICE LIST', 'goth', '#fff') + ['カット|3,200', 'カット＋カラー|7,800', 'パーマ|8,400', 'シャンプー|900', '顔そり|1,500', '子供カット|1,800', 'ヘッドスパ|2,600'].map((r, i) => { const [a, b] = r.split('|'); const y = 20 + i * 10.4; return k.T(6, y, 56, 5, a, 'gothM', '#1c2c44', { al: 'l' }) + k.T(66, y, 28, 5, `${b}円`, 'barlow', '#c8281c', { al: 'r' }) + k.R(6, y + 7.4, 88, 0.25, '#9ab0c4'); }).join('') + k.T(6, 94, 88, 3, '価格は税込です　予約不要', 'gothL', '#4a5a6a'),

  // Cloth.
  'f-ramen': (k) => k.R(0, 0, 100, 100, '#c81c10') + k.T(10, 6, 80, 74, 'ラーメン', 'dela', '#fff', { v: 1 }) + k.R(0, 86, 100, 14, '#fff') + k.T(10, 89, 80, 8, '営業中', 'goth', '#c81c10'),
  'f-beer': (k) => k.R(0, 0, 100, 100, '#f0b41c') + k.R(0, 0, 100, 16, '#fff') + k.T(12, 21, 76, 58, '生ビール', 'dela', '#14306a', { v: 1 }) + k.T(10, 85, 80, 9, '390円', 'archivo', '#c81c10'),
  'f-hiyashi': (k) => k.R(0, 0, 100, 100, '#e8f4fa') + k.T(20, 5, 60, 62, '冷やし中華', 'rock', '#1c5a9a', { v: 1 }) + k.T(10, 74, 80, 9, 'はじめ', 'yuji', '#c82a1c') + k.T(10, 85, 80, 9, 'ました', 'yuji', '#c82a1c'),
  'f-takoyaki': (k) => k.R(0, 0, 100, 100, '#d8401c') + k.R(0, 0, 100, 100, 'none', { stroke: '#ffd84a', sw: 8 }) + k.T(15, 6, 70, 74, 'たこ焼き', 'potta', '#fff4c0', { v: 1 }) + k.T(12, 86, 76, 8, '八個 500円', 'goth', '#ffd84a'),
  'f-cleaning': (k) => k.R(0, 0, 100, 100, '#1c8ac8') + k.T(20, 4, 60, 76, 'クリーニング', 'fat', '#fff', { v: 1 }) + k.R(0, 85, 100, 15, '#fff') + k.T(8, 88, 84, 9, 'シャツ 110円', 'goth', '#1c5a9a'),
  'f-vacancy': (k) => k.R(0, 0, 100, 100, '#2a9a5a') + k.T(16, 5, 68, 66, '入居者募集', 'goth', '#fff', { v: 1 }) + k.R(0, 77, 100, 23, '#fff040') + k.P(8, 80, 84, 17, ['敷金ゼロ', '5550-0177'], 'goth', '#1c4a2c', { al: 'c' }),
  'f-ice': (k) => k.R(0, 0, 100, 100, '#f4f8fa') + waves(k, '#5aa0d8') + k.T(12, 14, 76, 40, '氷', 'yuji', '#d8281c') + k.T(26, 62, 48, 32, 'かき氷', 'rock', '#1c5a9a', { v: 1 }),
  'f-sale': (k) => k.R(0, 0, 100, 100, '#f8d81c') + k.T(12, 5, 76, 62, '閉店市', 'dela', '#c81c10', { v: 1 }) + k.R(0, 72, 100, 28, '#c81c10') + k.T(8, 76, 84, 9, '全品', 'goth', '#fff') + k.T(8, 87, 84, 9, '半額', 'dela', '#f8d81c'),

  // Lanterns: the front and the back.
  'c-sake': (k) => twice(k, '#d8281a', (x) => k.T(x + 6, 18, 38, 64, '酒', 'yuji', '#120806')),
  'c-ramen': (k) => twice(k, '#d8281a', (x) => k.T(x + 10, 10, 30, 80, 'らーめん', 'yuji', '#fff4e0', { v: 1 })),
  'c-white': (k) => twice(k, '#f4ead0', () => ''),
  'c-red': (k) => twice(k, '#e03a1c', () => ''),
  'c-kushi': (k) => twice(k, '#f4ead0', (x) => k.T(x + 8, 16, 34, 68, '串焼', 'reggae', '#a81c12', { v: 1 })),
  'c-festival': (k) => twice(k, '#f4ead0', (x) => k.R(x, 12, 50, 8, '#c8281c') + k.R(x, 80, 50, 8, '#c8281c') + k.T(x + 8, 26, 34, 48, '祭', 'yuji', '#1a1a1a')),

  'n-sakaba': (k) => k.R(0, 0, 100, 100, '#1a2c56') + k.T(8, 18, 84, 62, '大衆酒場', 'yuji', '#efe6cc', { ls: 0.35 }),
  'n-soba': (k) => k.R(0, 0, 100, 100, '#6a1a18') + k.T(16, 16, 68, 66, '生そば', 'yuji', '#efe6cc', { ls: 0.5 }),
  'n-sushi': (k) => k.R(0, 0, 100, 100, '#e6dcc2') + k.T(20, 14, 60, 70, '寿し', 'yuji', '#1a1a1c', { ls: 0.9 }) + k.R(0, 90, 100, 5, '#a82018'),
  'n-ramen': (k) => k.R(0, 0, 100, 100, '#b4261a') + k.T(8, 18, 84, 60, 'ラーメン', 'dela', '#f4ead0', { ls: 0.3 }),
};

function twice(k, paper, face) {
  return k.R(0, 0, 100, 100, paper) + face(0) + face(50) + k.R(0, 0, 100, 5, '#0c0a09', { cls: 'dark' }) + k.R(0, 95, 100, 5, '#0c0a09', { cls: 'dark' });
}
function woodgrain(k, upright = false) {
  let s = '';
  for (let i = 0; i < 46; i++) {
    const a = (i * 61.8) % 100;
    const op = 0.08 + ((i * 37) % 10) / 60;
    s += upright ? k.R(a, 0, 0.5 + (i % 4) * 0.5, 100, '#2a1408', { op }) : k.R(0, a, 100, 0.5 + (i % 4) * 0.6, '#0e0604', { op });
  }
  return s;
}
function waves(k, color = '#1c4a78') {
  let s = '';
  const r = 9;
  for (let j = 0; j < 14; j++) for (let i = -1; i < 60; i++) {
    const x = (i * r * 2 + (j % 2) * r) * Math.min(k.W, k.H) / k.W;
    if (x > 110) break;
    for (const q of [1, 0.66, 0.33]) s += k.C(x, 100 - (j * r * 0.55 - 4) * Math.min(k.W, k.H) / k.H, r * q, '#0e2238', { stroke: color, sw: 0.7, op: k.H > k.W ? 0.35 : 0.8, extra: k.H > k.W ? 'fill-opacity="0"' : '' });
  }
  return `<g>${s}</g>`;
}
function keys(k, x, y, w, h) {
  let s = k.R(x, y, w, h, 'none', { stroke: CYAN, sw: 2.4, cls: 'tube' });
  for (let i = 1; i < 14; i++) s += k.R(x + (w * i) / 14, y + (i % 7 === 3 || i % 7 === 0 ? 0 : h * 0.55), 0.01, i % 7 === 3 || i % 7 === 0 ? h : h * 0.45, 'none', { stroke: CYAN, sw: 1.8, cls: 'tube' });
  return s;
}
