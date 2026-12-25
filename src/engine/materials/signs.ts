/** Regions of the sign atlas, uv as [u0, v0, u1, v1] with v up. `aspect` = width / height. */
export interface SignSlot {
  uv: readonly [number, number, number, number];
  aspect: number;
}

/** wide: shopfront boards. tall: vertical blade signs. icon: square pictograms. label: small stencils and notices. */
export type SignShape = 'wide' | 'tall' | 'icon' | 'label';

export type IconName =
  | 'bowl' | 'tooth' | 'cat' | 'umbrella' | 'fish' | 'moon' | 'keys' | 'plant' | 'wrench' | 'glasses'
  | 'octopus' | 'cup' | 'scissors' | 'mushroom' | 'bath' | 'robot' | 'lantern' | 'bubbles' | 'arrow' | 'bolt';

/**
 * tube: bent glass on a dark board. box: dark lettering on a lit panel. block: pale lettering on a panel lit in the tint.
 * dots: LED matrix. stencil: paint; also reads well unlit.
 */
export type SignKind = 'tube' | 'box' | 'block' | 'dots' | 'stencil';

export type SignFont = 'round' | 'heavy' | 'dot' | 'brush' | 'chinese' | 'korean' | 'tilt' | 'disco' | 'script' | 'bungee' | 'stencil';

export interface SignArt {
  shape: SignShape;
  kind: SignKind;
  font: SignFont;
  text: string;
  icon?: IconName;
  /** Smaller second line. */
  sub?: string;
}

const art = (shape: SignShape, rows: readonly (readonly [SignKind, SignFont, string, IconName?, string?])[]): SignArt[] =>
  rows.map(([kind, font, text, icon, sub]) => ({ shape, kind, font, text, icon, sub }));

/** Everybody trading in Neon Shoal. */
export const SIGN_ART: readonly SignArt[] = [
  ...art('tall', [
    ['tube', 'round', 'らーめん', 'bowl'],
    ['box', 'heavy', '傘の病院', 'umbrella'],
    ['tube', 'round', '昼寝カプセル', 'moon'],
    ['tube', 'chinese', '大福面馆', 'bowl'],
    ['tube', 'korean', '우산수리', 'umbrella'],
    ['block', 'korean', '구름만두', 'cup'],
    ['block', 'heavy', '歯医者', 'tooth'],
    ['tube', 'round', '猫喫茶', 'cat'],
    ['box', 'chinese', '机器人诊所', 'robot'],
    ['tube', 'bungee', 'SYNTH', 'keys'],
    ['box', 'brush', 'ゆ', 'bath', '銭湯'],
    ['tube', 'heavy', '金魚', 'fish'],
    ['dots', 'dot', '電気修理', 'bolt'],
    ['tube', 'korean', '노래방', 'lantern'],
    ['block', 'chinese', '凉茶', 'cup'],
    ['tube', 'round', '夜更かし書店', 'moon'],
    ['tube', 'chinese', '云朵旅馆', 'moon'],
    ['box', 'heavy', 'たこ焼き', 'octopus'],
    ['tube', 'korean', '꽃집', 'plant'],
    ['block', 'bungee', 'HOTEL', 'arrow'],
    ['tube', 'round', '眼鏡', 'glasses'],
    ['box', 'chinese', '豆浆油条', 'cup'],
    ['tube', 'round', '観葉植物', 'plant'],
    ['tube', 'bungee', 'SOUP', 'bowl'],
  ]),
  ...art('wide', [
    ['tube', 'tilt', 'Noodle Theory', 'bowl'],
    ['tube', 'script', 'Sleepy Fish', 'fish'],
    ['tube', 'disco', 'DISCO LAUNDRY'],
    ['block', 'bungee', 'ROBOT DENTIST', 'tooth'],
    ['box', 'heavy', '雨宿り食堂', 'umbrella'],
    ['block', 'chinese', '老王什么都修', 'wrench'],
    ['tube', 'korean', '로봇 미용실', 'scissors'],
    ['tube', 'round', 'ねこのひるね', 'cat'],
    ['dots', 'dot', 'SLEEP PODS 24H', 'moon'],
    ['tube', 'script', 'Umbrella Rehab', 'umbrella'],
    ['block', 'bungee', 'SYNTH LESSONS', 'keys'],
    ['box', 'brush', 'たいやき', 'fish'],
    ['tube', 'tilt', 'Moss & Daughters', 'plant'],
    ['tube', 'chinese', '夜光豆腐', 'lantern'],
    ['box', 'korean', '달빛 국수', 'moon'],
    ['block', 'heavy', 'ロボット整骨院', 'robot'],
    ['tube', 'tilt', 'Lost Sock Bureau'],
    ['box', 'bungee', 'DUMPLING DEPT.', 'cup'],
    ['tube', 'round', '金魚クリニック', 'fish'],
    ['tube', 'disco', 'HOLO TAILOR'],
  ]),
  ...art('icon', (['bowl', 'tooth', 'cat', 'umbrella', 'fish', 'moon', 'keys', 'plant', 'wrench', 'glasses', 'octopus', 'cup', 'scissors', 'mushroom', 'bath', 'robot', 'lantern', 'bubbles', 'arrow', 'bolt'] as const).map(
    (icon, i) => [(['tube', 'tube', 'box', 'tube', 'block'] as const)[i % 5]!, 'round', '', icon] as const,
  )),
  ...art('label', [
    ['stencil', 'stencil', 'LEVEL 7', undefined, '七階'],
    ['stencil', 'stencil', 'MIND THE CAT', undefined, '猫に注意'],
    ['box', 'heavy', '出口', undefined, 'EXIT'],
    ['stencil', 'heavy', '高電圧', 'bolt', 'DO NOT LICK'],
    ['stencil', 'stencil', 'B2', 'arrow', 'LAUNDRY'],
    ['box', 'korean', '화장실', undefined, 'WC'],
    ['stencil', 'stencil', 'DRONES WAIT HERE'],
    ['dots', 'dot', 'OPEN', undefined, '営業中'],
    ['stencil', 'heavy', '遊泳禁止', 'fish', 'NO DIVING'],
    ['box', 'chinese', '电梯', 'arrow', 'LIFT'],
    ['stencil', 'stencil', 'NOODLE EXHAUST'],
    ['stencil', 'heavy', '静かに', 'moon', 'BABY ROBOTS SLEEPING'],
    ['dots', 'dot', 'BACK IN 5 MIN'],
    ['stencil', 'stencil', 'WATER', 'bubbles', '非常用水'],
    ['box', 'round', '傘 無料', 'umbrella', 'FREE UMBRELLAS'],
    ['stencil', 'stencil', 'PIER 13', undefined, 'MOSTLY SAFE'],
  ]),
];

export const ATLAS_SIZE = 4096;
/** Width and height in texels. */
const SIZES: Record<SignShape, readonly [number, number]> = { tall: [256, 1024], wide: [1024, 256], icon: [292, 292], label: [512, 256] };

export interface SignRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shelf packing, tallest first. Pure, so geometry can use slots before the atlas is drawn. */
export const SIGN_RECTS: readonly SignRect[] = (() => {
  const out: SignRect[] = [];
  const shelves: { x: number; y: number; h: number }[] = [];
  let top = 0;
  const order = SIGN_ART.map((a, i) => ({ i, size: SIZES[a.shape] })).sort((a, b) => b.size[1] - a.size[1]);
  for (const { i, size } of order) {
    const [w, h] = size;
    let s = shelves.find((s) => s.h >= h && s.x + w <= ATLAS_SIZE);
    if (!s) {
      s = { x: 0, y: top, h };
      top += h;
      shelves.push(s);
    }
    out[i] = { x: s.x, y: s.y, w, h };
    // Boards stack inside the space left beside the blades.
    if (h * 2 <= s.h) {
      shelves.push({ x: s.x, y: s.y + h, h: s.h - h });
      s.h = h;
    }
    s.x += w;
  }
  return out;
})();

const MARGIN = 3;
const slots = (shape: SignShape): SignSlot[] =>
  SIGN_ART.flatMap((a, i) => {
    if (a.shape !== shape) return [];
    const { x, y, w, h } = SIGN_RECTS[i]!;
    const u = (v: number) => v / ATLAS_SIZE;
    return [{ uv: [u(x + MARGIN), 1 - u(y + h - MARGIN), u(x + w - MARGIN), 1 - u(y + MARGIN)] as const, aspect: w / h }];
  });

export const SIGN_SLOTS: Record<SignShape, readonly SignSlot[]> = { wide: slots('wide'), tall: slots('tall'), icon: slots('icon'), label: slots('label') };

/** Deterministic slot for a 0..1 seed. */
export const signSlot = (shape: SignShape, seed: number): SignSlot => {
  const slots = SIGN_SLOTS[shape];
  return slots[Math.floor(seed * slots.length) % slots.length]!;
};
