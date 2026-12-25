import type { FieldKind, FormationKind, StyleInfo } from '../../model';
import type { Tool, WeatherId } from '../../game';

/**
 * The Japanese half of every sign. styles/captions.woff2 holds only the glyphs used here; after an edit, rebuild it:
 * pyftsubset zen-kaku-gothic-new-japanese-500-normal.woff2 --text-file=captions.ts --flavor=woff2 (from @fontsource/zen-kaku-gothic-new)
 */
export const DISTRICT_JA: Record<StyleInfo['key'], string> = { stacks: '団地', yokocho: '横丁', spire: '尖塔', foundry: '工場', canopy: '温室', vapor: '常夏' };

export const TOOL_JA: Record<Tool, string> = { build: '建てる', erase: '消す', paint: '塗る' };

export const WEATHER_JA: Record<WeatherId, string> = { clear: '晴れ', mist: '霧雨', drizzle: '小雨', downpour: '大雨', smog: '霞', storm: '嵐' };

export const FIELD_JA: Record<FieldKind, string> = { glow: '灯り', hush: '静けさ', green: '緑', signal: '電波', view: '眺め' };

export const FORMATION_JA: Record<FormationKind, string> = {
  courtyard: '中庭',
  commons: '公園',
  lagoon: '入江',
  arch: '門',
  skybridge: '空橋',
  canyon: '谷間',
  crown: '冠',
  relay: '灯台',
  nightmarket: '夜市',
  terrace: '露天風呂',
  skyport: '空港',
  stair: '階段',
  pier: '桟橋',
  stilt: '高床',
  monolith: '巨塔',
  orbital: '鯨',
};

export const JA = {
  menu: '案内',
  guide: '図鑑',
  residents: '住民',
  cities: '町',
  settings: '設定',
  controls: '操作',
  undo: '戻す',
  redo: '進む',
  lens: '検査',
  weather: '天気',
  time: '時刻',
  photo: '写真',
  visit: '散歩',
  hide: '隠す',
  leave: '出口',
  wish: '入居希望',
  settled: '入居済',
  discovery: '発見',
  tier: '次の駅',
  notice: 'お知らせ',
  unknown: '未発見',
} as const;
