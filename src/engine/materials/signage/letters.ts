import type { SignTag } from './signList';

/** Typefaces the signs are set in, a page of the letter textures each; faces are named in tools/assets/windows/signs/draw.js. */
export const PAGES = ['goth', 'ship', 'dela', 'yuji', 'tcs', 'tc', 'krb', 'anton', 'right', 'fat', 'icons', 'print'] as const;
export type Page = (typeof PAGES)[number];
export const LETTER_LAYERS = PAGES.length / 4;

interface Trades {
  page: Page;
  /** Who runs the place. */
  names: string;
  /** What they do there, by what it suits. */
  trades: Partial<Record<SignTag, string>>;
}

/** Everybody else trading in Neon Shoal: every name with every trade, all of them invented. A page holds 64 letters. */
export const HOUSES: readonly Trades[] = [
  {
    page: 'goth',
    names: '山田 中村 木村 大山 高木 石川 川口 田中 松本 小林 大木 中山 小川 松田 石田 高山 山口 本田 丸三 丸大 三光 北光 大光 北川 高川 川田 中川 大石 北山 小山',
    trades: { drink: '酒店 茶舗', food: '食堂 鮮魚 青果 米店 寿司 製麺', health: '薬局 歯科 医院 理容', stay: '旅館', shop: '書店 商店 写真館 時計店 洋品店 文具 家具', repair: '電機 金物', notice: '不動産 質店 印刷' },
  },
  {
    page: 'ship',
    names: '松乃家 竹乃家 梅乃家 鶴乃家 菊水 藤月 波月 花月 雪月 千波 千鶴 松風 竹風 梅花 亀楽 福亀 福寿 菊千代 藤波 花水木 桜井 桜花 松月 竹千代 浜千鳥 雪乃家 竹藤 桜屋 松屋 梅屋 菊屋 千歳 福松 花菱 三日月 潮風 汐音',
    trades: { stay: '旅館 湯宿 別館', food: '蕎麦 割烹 料亭 天婦羅 鰻', shop: '呉服 仏具 人形 骨董', drink: '茶屋' },
  },
  {
    page: 'dela',
    names: 'ルナ オリオン ミラノ ロマン アロマ サクラ ハワイ モナコ マリン スター パール エデン カモメ リオ サファリ コメット トリトン ナポリ レモン マロン パナマ ミモザ シーサイド オアシス マドンナ ニューヨーク アトム ラムネ リボン ポエム カトレア ムーン',
    trades: { play: 'クラブ カラオケ ゲーム', drink: 'スナック バー', stay: 'ホテル サウナ', food: 'ラーメン カレー', shop: 'カメラ レコード', repair: 'モータース' },
  },
  {
    page: 'yuji',
    names: '大将 源さん 花丸 海賊 鬼平 一休 天狗 龍馬 風月 赤鬼 海猫 大漁 源氏 三平 赤丸 虎丸 金時 黒猫 福助 舟唄 浜辺 大黒 月夜 三郎 花火 鯨',
    trades: { drink: '酒場 居酒屋 立呑', food: '焼鳥 炉端 串焼 鍋 鮨 おでん 牛丼', mushroom: '茸鍋' },
  },
  {
    page: 'tcs',
    names: '金龍 永興 利昌 大同 福榮 祥發 華記 新記 成記 泰記 合記 龍鳳 寶榮 裕華 德興 永安 大華 新華 金鳳 福記 泰安 永發 同德 合興 利華 永利 大昌 福興 祥記 金記 龍華 新昌',
    trades: { food: '酒家 冰室 燒臘 海鮮 粥麵 茶餐廳', shop: '洋服 鐘錶 珠寶 海味', health: '藥房 跌打 參茸', play: '麻雀', notice: '大押', stay: '旅館', repair: '五金' },
  },
  {
    page: 'tc',
    names: '東方 南洋 中環 九龍 星光 太平 港灣 天天 萬國 北角 明珠 百樂 海天 星星 東海 南北 長城 天星 東星 南海 大都 海星 中南 金星 銀海 北海',
    trades: { play: '夜總會 影視', health: '桑拿 牙科 診所 髮型', shop: '電訊 眼鏡 地產 百貨', drink: '酒吧', repair: '車行 冷氣', stay: '賓館', plant: '花店' },
  },
  {
    page: 'krb',
    names: '서울 부산 한강 미래 대성 은하 행운 달빛 청춘 바다 동해 남산 한양 우정 서해 청호 대우 은빛 한성 동양 남해',
    trades: { play: '노래방 당구장', health: '약국 치과 미용실', food: '식당 분식 국밥', drink: '호프', stay: '모텔 사우나', shop: '안경 슈퍼 세탁', notice: '전당포' },
  },
  {
    page: 'anton',
    names: 'ORION LUNA KOWLOON HARBOUR PACIFIC EDEN ATLAS NOVA SHOAL LUCKY GOLDEN PEARL TIDE DELTA RIO SATURN BAYSIDE NIGHTJAR UNION TITAN VEGA ZENITH OSAKA MERIDIAN BOREAL CASCADE EASTGATE FULTON GRANITE HARRIER INDIGO JUNO KESTREL LANTERN MARLIN NORTHSIDE OCTANE PORTSIDE QUARTZ REGENT SEAWALL TOPAZ ULTRA WHARF',
    trades: { drink: 'BAR CAFE', stay: 'HOTEL HOSTEL SAUNA', health: 'CLINIC PHARMACY DENTAL OPTICS', food: 'DINER NOODLES GRILL', play: 'ARCADE GYM', shop: 'BOOKS TATTOO', repair: 'TOOLS RADIO LAUNDRY', notice: 'PAWN', plant: 'SEEDS' },
  },
  {
    page: 'right',
    names: 'VELVET MIRAGE FLAMINGO COPA JADE TROPIC SILVER COMET CORAL ROXY PALACE EMERALD LAGOON MONSOON ECHO PARADISO AMBER BAHAMA CIRO DORADO ELECTRA FANDANGO GALAXY HALCYON IRIS KOKOMO LOTUS MARBLE NOCTURNE OPAL',
    trades: { drink: 'LOUNGE BAR COCKTAILS', play: 'CLUB BILLIARDS CINEMA BOWLING', shop: 'RECORDS FLORIST', stay: 'MOTEL', food: 'GRILL', deco: 'BALLROOM', mushroom: 'FUNGI', plant: 'GARDENS' },
  },
  {
    page: 'fat',
    names: '青い鳥 夜光 銀河 流星 白夜 海月 月光 星屑 金魚 夢路 朝日 紅葉 青空 銀杏 満月 夜霧 赤い靴 白鳥 夕凪 花影 虹 星月夜',
    trades: { drink: '喫茶 酒房 珈琲', play: '劇場 映画 雀荘 遊技場', stay: '温泉', food: '洋食 餃子', plant: '花園', mushroom: 'きのこ' },
  },
];

/** Drawings by tag, in the order of the tools' ICON. */
export const EMBLEMS: Partial<Record<SignTag, string>> = {
  food: 'bowl fish crab', drink: 'glass cup drop', health: 'tooth eye drop', stay: 'moon bath key', play: 'note cat eye', shop: 'shirt umbrella phone', repair: 'gear bolt key', notice: 'arrow key', plant: 'leaf', mushroom: 'mushroom', deco: 'glass moon note',
};
/** Marks that suit anybody. */
export const MARKS = ['arrow', 'ring', 'disc', 'star', 'diamond', 'wave', 'cross', 'sun'] as const;
export const ICONS: readonly string[] = [...new Set([...Object.values(EMBLEMS).join(' ').split(' '), ...MARKS])];

/** Small print, four times as wide as tall; the first letter tells whose: j(apanese), c(hinese), k(orean), e(verybody). */
export const PRINT = [
  'j 営業中', 'j 深夜営業', 'j 三階', 'j 地下一階', 'j 年中無休', 'j 創業昭和', 'j 駐車場有', 'j 電話予約', 'j 会員制', 'j 二階へどうぞ', 'j 宴会承ります', 'j 出前迅速', 'j 本店', 'j 南埠頭店', 'j この奥', 'j 早朝より',
  'c 二樓', 'c 通宵營業', 'c 歡迎光臨', 'c 老字號', 'c 三樓全層', 'c 內設雅座', 'c 分期付款', 'c 地庫', 'c 即日交貨', 'c 誠徵伙計', 'c 上海師傅', 'c 免費泊車',
  'k 2층', 'k 지하 1층', 'k 24시간', 'k 예약 환영', 'k 주차 가능', 'k 연중무휴', 'k 원조', 'k 3층 전체', 'k 배달', 'k 신장개업',
  'e 24 HOURS', 'e OPEN LATE', 'e SINCE 1987', 'e SINCE 2041', 'e 2F', 'e 3F', 'e B1', 'e ALL WELCOME', 'e NO CREDIT', 'e CASH ONLY', 'e PIER 13', 'e LEVEL 4',
  'e 5521-0937', 'e 7704-1180', 'e 3390-6612', 'e 2048-7735', 'e 9116-0402', 'e 6657-2291', 'e 4413-9508', 'e 8020-3376', 'e เปิด 24 ชม.', 'e ชั้น 2', 'e ยินดีต้อนรับ', 'e WALK UP', 'e VACANCY', 'e RING BELL',
] as const;

/** Letters of a page in the order they are printed: 8 × 8, small print 4 × 16. */
export const lettersOf = (page: Page): readonly string[] => {
  if (page === 'icons') return ICONS;
  if (page === 'print') return PRINT;
  const mine = HOUSES.filter((h) => h.page === page);
  return [...new Set(mine.flatMap((h) => [...h.names, ...Object.values(h.trades).join('')]).filter((c) => c !== ' '))].sort();
};
export const LETTER_SIZE = 1024;
/** Letters hold their distance to the outline: 0.5 on it, 0 and 1 this many texels outside and inside. */
export const LETTER_REACH = 24;
