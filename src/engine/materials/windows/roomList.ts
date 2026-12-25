/** Rooms seen through windows, one layer each of the room array. Built by tools/assets/windows/rooms.mjs from Poly Haven's indoor panoramas. */
export interface RoomSource {
  /** Poly Haven asset. */
  id: string;
  /** Where in the panorama the back wall is centred, 0..1. */
  back: number;
  /** Width, height, depth in metres. */
  size: readonly [number, number, number];
  use: 'home' | 'work' | 'shop';
  gain?: number;
  /** Brightest value kept, for rooms whose brightest things are daylit windows. */
  cap?: number;
}

const list = (use: RoomSource['use'], rows: readonly (readonly [string, number, readonly [number, number, number], Partial<RoomSource>?])[]): RoomSource[] =>
  rows.map(([id, back, size, more]) => ({ id, back, size, use, ...more }));

export const ROOMS: readonly RoomSource[] = [
  ...list('home', [
    ['cabin', 0.33, [3.4, 2.5, 4.2]],
    ['anniversary_lounge', 0.93, [4.6, 2.7, 4.4], { cap: 1.2 }],
    ['creepy_bathroom', 0.36, [3.2, 2.7, 3.0]],
    ['childrens_hospital', 0.68, [4.2, 2.8, 4.4]],
    ['hotel_room', 0.3, [4.0, 2.6, 3.8], { cap: 1.5 }],
    ['en_suite', 0.42, [2.6, 2.5, 2.4]],
    ['fireplace', 0.86, [4.2, 2.7, 4.2], { cap: 1.5 }],
    ['lythwood_room', 0.06, [4.8, 2.8, 4.6]],
    ['small_empty_room_3', 0.22, [4.0, 2.7, 3.8]],
    ['blinds', 0.8, [3.6, 2.6, 3.6], { cap: 1.2 }],
    ['brown_photostudio_02', 0.05, [5.0, 2.9, 4.8]],
    ['storeroom', 0.52, [3.8, 2.7, 3.8]],
  ]),
  ...list('work', [
    ['storeroom', 0.02, [3.8, 2.7, 3.4]],
    ['debris_basement_corridor', 0.36, [4.2, 2.7, 4.6]],
    ['carpentry_shop_02', 0.02, [4.6, 2.8, 4.2]],
    ['carpentry_shop_02', 0.62, [4.6, 2.8, 4.6]],
    ['small_workshop', 0.55, [5.0, 2.8, 4.8]],
    ['workshop', 0.42, [5.2, 2.9, 4.6]],
    ['gear_store', 0.72, [4.0, 2.7, 3.8]],
    ['garage', 0.88, [5.0, 2.8, 4.6]],
    ['hospital_room_2', 0.3, [4.4, 2.8, 4.0]],
    ['surgery', 0.3, [4.6, 2.8, 4.6]],
    ['newman_locker_room', 0.22, [5.0, 2.8, 4.6]],
    ['vintage_measuring_lab', 0.02, [5.4, 3.0, 5.0], { cap: 2.5 }],
    ['cinema_lobby', 0.3, [7.5, 3.4, 7.0]],
  ]),
  ...list('shop', [
    ['comfy_cafe', 0.35, [7.0, 3.2, 6.0]],
    ['cowboy_town_saloon', 0.92, [7.0, 3.2, 6.0]],
    ['decor_shop', 0.8, [6.5, 3.2, 5.5]],
    ['phone_shop', 0.12, [6.5, 3.2, 5.5]],
    ['phone_shop', 0.85, [6.5, 3.2, 5.0]],
    ['warm_bar', 0.72, [7.0, 3.2, 6.0]],
    ['warm_restaurant_night', 0.42, [7.0, 3.2, 6.5]],
    ['witsand_woolshop', 0.85, [6.5, 3.2, 5.5], { cap: 1.5 }],
    ['museum_of_ethnography', 0.35, [6.5, 3.2, 6.0]],
    ['colorful_studio', 0.98, [6.5, 3.2, 5.5]],
    ['newman_lobby', 0.25, [6.5, 3.2, 5.0]],
    ['billiard_hall', 0.08, [7.0, 3.2, 6.0]],
    ['neon_photostudio', 0.44, [5.0, 2.9, 5.0]],
    ['gym_01', 0.5, [7.5, 3.4, 7.0]],
    ['royal_esplanade', 0.65, [7.5, 3.4, 7.0]],
  ]),
];

/** The back wall's share of the picture's width and height. */
export const ROOM_BACK = 0.55;
/** Pictures hold t = x / (1 + ROOM_CURVE x). */
export const ROOM_CURVE = 0.985;
