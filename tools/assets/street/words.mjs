/** What is printed on books, sleeves and boxes. All names are invented. */
export const JP = ['夜の潮', '雨の文法', '硝子の街', '最後の渡し船', '鉄と塩', '深海睡眠', '機械の恋人', '路地裏の猫', '月光荘の客', '無線入門', '配線図集', '灯台守の娘', '蛍光都市', '夏の終電', '塩の記憶', '幽霊階段', '鯨の声', '水没地図', '煙の味', '影法師', '珈琲と螺子', '赤い傘', '海の底の時計', '屋上の庭', '電気羊歯', '十三番埠頭', '眠らない窓', '潮位表', '波止場の決闘', '銀の歯車', '長い停電', '真夜中の理髪店', '霧笛', '地下二階', '人魚の会計', '雨傘工場', '古い回路', '明日の新聞', '浮島手帖', '九龍の空'];
export const KR = ['밤의 항구', '비의 사전', '달빛 골목', '바다의 기계', '마지막 전철', '유리 도시', '소금 기억', '지붕 위의 봄', '등대', '안개 주의보'];
export const ZH = ['天台花園', '海霧', '鐵皮屋', '電波情書', '霧港', '機樓舊事', '雨夜當舖', '浮城月色', '第七碼頭', '涼茶舖'];
export const EN = ['THE TIDE ENGINE', 'Salt Memory', 'Night Ferry', 'A Field Guide to Rain', 'CONCRETE GARDENS', 'The Ninth Stair', 'Paper Harbour', 'SOFT MACHINES OF KELL', 'Electric Monsoon', 'BORROWED FACES', 'The Lamp Eaters', 'STATIC BLOOM', 'Rooftop Atlas', 'House of Valves', 'Eel Season', 'Wiring at Home', 'HARBOUR LAW', 'Noodle Theory', 'The Drowned Tram', 'SLEEP IN SHIFTS', 'Forty Umbrellas', 'Low Orbit Blues', 'KELP', 'The Quiet Pump'];
export const MANUALS = ['SERVICE MANUAL', '回路図集', 'PUMP & VALVE HANDBOOK', '電気工事 実務', 'TIDE TABLES', '修理の基本', 'CATALOGUE 44', '部品総覧', 'RADIO REPAIR', '船舶機関', 'WIRING REGULATIONS', '小型モーター'];
export const MONTHLY = ['潮流', 'CITIZEN', '月刊無線', 'HARBOUR', '街の灯', 'VOLT', '屋台', 'MONSOON', '現代機械', 'ROOF', '週刊波止場', 'STATIC'];
export const BANDS = ['Low Signal', 'THE UNDERTOW', '夜間飛行隊', 'Madame Static', '스무 개의 우산', 'KELP CHOIR', '霧港樂隊', 'Pier 13', 'SODIUM', '蛍光管', 'Halogen Sisters', 'MONSOON DUB', '電波少女', 'Ivo Strand Trio', 'NINE STAIRS', '潮騒'];
export const PEOPLE = ['岡部 真', '酒井 凛', '真壁 透', '水島 玲', '林 海生', '한서윤', '李 夢潮', 'I. STRAND', 'J. HALLORAN', 'A. COLE', 'T. VASS', 'M. OKABE', '篠田 ユキ', '윤 바다', '周 子安', 'R. ILVES'];
export const HOUSES = ['汐', '港', '灯', '波', '光', 'NS', 'T', '파', '塔', '雨'];

/** Repeatable randomness. */
export function random(seed) {
  let s = (seed * 2654435761 + 12345) >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, between: (a, b) => a + next() * (b - a), of: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}
export const latin = (s) => /^[\x20-\x7e’–—]+$/.test(s);
export const SERIF = "'Noto Serif JP'";
export const SANS = "'Noto Sans JP'";
export const KOREAN = "'Noto Sans KR'";
export const fontOf = (s, wish) => (/[\uac00-\ud7a3]/.test(s) ? KOREAN : wish);
