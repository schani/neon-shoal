/**
 * wide: shopfront boards. tall: vertical blades. icon: square. label: notices and plates. poster: menus and bills in a case.
 * flag: cloth banners. lantern: paper skin, u once round. noren: door curtains.
 */
export const SIGN_SHAPES = ['wide', 'tall', 'icon', 'label', 'poster', 'flag', 'lantern', 'noren'] as const;
export type SignShape = (typeof SIGN_SHAPES)[number];

/**
 * lightbox: printed acrylic over fluorescent tubes. channel: raised lit letters on a board. neon: bent glass on a board.
 * painted: enamel on sheet metal or wood. banner: vinyl or cloth. matrix: LED modules. paper: lit from inside, on ribs.
 */
export type SignKind = 'lightbox' | 'channel' | 'neon' | 'painted' | 'banner' | 'matrix' | 'paper';

/** What a sign suits: plants, mushrooms, fifties lettering, food, drink, health, lodging, play, repair, notices, way-finding. */
export type SignTag = 'plant' | 'mushroom' | 'deco' | 'food' | 'drink' | 'health' | 'stay' | 'play' | 'shop' | 'repair' | 'notice' | 'way';

export interface SignSpec {
  /** Name of its drawing in tools/assets/windows/signs/. */
  id: string;
  shape: SignShape;
  kind: SignKind;
  /** Texels. */
  w: number;
  h: number;
  tags: readonly SignTag[];
}

type Row = readonly [id: string, kind: SignKind, tags: string, size?: readonly [number, number]];
const set = (shape: SignShape, size: readonly [number, number], rows: readonly Row[]): SignSpec[] =>
  rows.map(([id, kind, tags, [w, h] = size]) => ({ id, shape, kind, w, h, tags: tags.split(' ') as SignTag[] }));

/** Everybody trading in Neon Shoal. */
export const SIGNS: readonly SignSpec[] = [
  ...set('wide', [2048, 512], [
    ['shiosai', 'lightbox', 'food'],
    ['daifuk', 'neon', 'food'],
    ['tanuki', 'painted', 'food drink'],
    ['aoba', 'lightbox', 'health'],
    ['dalbit', 'channel', 'food'],
    ['sleepyfish', 'neon', 'deco drink'],
    ['banplathu', 'lightbox', 'food'],
    ['wongkee', 'painted', 'repair shop'],
    ['kumo', 'channel', 'stay'],
    ['discolaundry', 'neon', 'deco shop'],
    ['iso', 'channel', 'food'],
    ['moss', 'neon', 'plant deco shop'],
    ['kinoko', 'lightbox', 'mushroom food', [1536, 512]],
    ['shoalmart', 'lightbox', 'shop'],
    ['openled', 'matrix', 'food', [1536, 512]],
  ]),
  ...set('wide', [1024, 256], [
    ['minato', 'lightbox', 'health'],
    ['phonefix', 'lightbox', 'repair'],
    ['gureum', 'neon', 'play'],
    ['podsled', 'matrix', 'stay'],
    ['harbourtailor', 'painted', 'shop deco'],
    ['konan', 'lightbox', 'health'],
    ['megane', 'channel', 'shop'],
    ['coinlaundry', 'lightbox', 'shop'],
    ['kasa', 'lightbox', 'repair shop'],
    ['robot', 'lightbox', 'health repair'],
    ['yakko', 'neon', 'food'],
    ['nuad', 'lightbox', 'health'],
    ['arcade', 'channel', 'play'],
    ['fern', 'painted', 'plant shop'],
    ['synth', 'neon', 'deco play'],
    ['bakery', 'channel', 'food'],
    ['parking', 'matrix', 'way'],
    ['tyre', 'painted', 'repair'],
  ]),
  ...set('tall', [512, 2048], [
    ['ramen', 'lightbox', 'food'],
    ['karaoke', 'lightbox', 'play'],
    ['tenants', 'lightbox', 'drink play'],
    ['wonton', 'neon', 'food'],
    ['hoisin', 'neon', 'food'],
    ['hotel', 'channel', 'stay'],
    ['tenants2', 'lightbox', 'drink food'],
    ['capsule', 'lightbox', 'stay'],
    ['unagi', 'painted', 'food'],
    ['noraebang', 'neon', 'play'],
    ['coffee', 'lightbox', 'drink deco'],
    ['tang', 'neon', 'health'],
  ]),
  ...set('tall', [256, 1024], [
    ['dental', 'lightbox', 'health'],
    ['yu', 'lightbox', 'health stay'],
    ['mahjong', 'lightbox', 'play'],
    ['usan', 'lightbox', 'repair'],
    ['books', 'lightbox', 'shop'],
    ['sake', 'neon', 'drink'],
    ['greens', 'lightbox', 'plant shop'],
    ['take', 'neon', 'mushroom food'],
    ['kusuri', 'matrix', 'health'],
    ['fortune', 'neon', 'play'],
    ['sauna', 'channel', 'stay health'],
    ['curry', 'lightbox', 'food'],
    ['records', 'painted', 'shop deco'],
    ['sim', 'lightbox', 'shop'],
    ['cat', 'neon', 'drink play'],
    ['chiropractor', 'lightbox', 'health'],
    ['miyong', 'channel', 'shop'],
    ['cocktails', 'neon', 'drink deco'],
    ['nursery', 'painted', 'plant'],
    ['tenants3', 'lightbox', 'food drink'],
  ]),
  ...set('icon', [512, 512], [
    ['i-sake', 'lightbox', 'drink'],
    ['i-bowl', 'neon', 'food'],
    ['i-cross', 'channel', 'health'],
    ['i-park', 'lightbox', 'way'],
    ['i-glass', 'neon', 'drink deco'],
    ['i-yu', 'lightbox', 'stay'],
    ['i-fish', 'neon', 'food'],
    ['i-cha', 'lightbox', 'drink'],
    ['i-arrow', 'neon', 'way'],
    ['i-leaf', 'neon', 'plant deco'],
    ['i-mushroom', 'neon', 'mushroom'],
    ['i-key', 'painted', 'repair'],
    ['i-moon', 'neon', 'stay deco'],
    ['i-kushi', 'lightbox', 'food'],
    ['i-atm', 'lightbox', 'way shop'],
    ['i-eye', 'neon', 'health shop'],
  ]),
  ...set('label', [512, 256], [
    ['l-exit', 'lightbox', 'way notice'],
    ['l-voltage', 'painted', 'notice'],
    ['l-seven', 'painted', 'way'],
    ['l-wc', 'lightbox', 'way'],
    ['l-noparking', 'painted', 'notice'],
    ['l-cctv', 'painted', 'notice'],
    ['l-staff', 'painted', 'notice'],
    ['l-drones', 'painted', 'notice'],
    ['l-open', 'matrix', 'shop'],
    ['l-tolet', 'banner', 'notice'],
    ['l-lift', 'lightbox', 'way'],
    ['l-pier', 'painted', 'way'],
    ['l-fire', 'painted', 'notice'],
    ['l-address', 'painted', 'way'],
    ['l-water', 'painted', 'notice'],
    ['l-thai', 'painted', 'notice'],
  ]),
  ...set('poster', [768, 1024], [
    ['p-ramen', 'lightbox', 'food'],
    ['p-sushi', 'lightbox', 'food'],
    ['p-whisky', 'lightbox', 'drink'],
    ['p-padthai', 'lightbox', 'food'],
    ['p-cocktails', 'lightbox', 'drink'],
    ['p-coffee', 'lightbox', 'drink'],
    ['p-textile', 'lightbox', 'shop'],
    ['p-pricelist', 'lightbox', 'shop'],
  ]),
  ...set('flag', [256, 1024], [
    ['f-ramen', 'banner', 'food'],
    ['f-beer', 'banner', 'drink'],
    ['f-hiyashi', 'banner', 'food'],
    ['f-takoyaki', 'banner', 'food'],
    ['f-cleaning', 'banner', 'shop'],
    ['f-vacancy', 'banner', 'stay'],
    ['f-ice', 'banner', 'food'],
    ['f-sale', 'banner', 'shop'],
  ]),
  ...set('lantern', [512, 512], [
    ['c-sake', 'paper', 'drink food'],
    ['c-ramen', 'paper', 'food'],
    ['c-white', 'paper', 'stay'],
    ['c-red', 'paper', 'food'],
    ['c-kushi', 'paper', 'food'],
    ['c-festival', 'paper', 'play'],
  ]),
  ...set('noren', [1024, 256], [
    ['n-sakaba', 'banner', 'drink'],
    ['n-soba', 'banner', 'food'],
    ['n-sushi', 'banner', 'food'],
    ['n-ramen', 'banner', 'food'],
  ]),
];
