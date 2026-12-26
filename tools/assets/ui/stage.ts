import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Light } from '../../../src/engine';
import { CAST } from '../../../src/game/residents';
import { plain } from '../../../src/scene/life/manners';
import { HUE_COUNT, LEVELS, packRoom, STYLES, type StyleId } from '../../../src/model';

/** Sets for stills.mjs; runs in the page of tools/shot.mjs. */
const { town, grid, scene, engine, game } = (window as any).__ns;

type Still = [name: string, webp: string];
type Crop = readonly [x: number, y: number, w: number, h: number];

const frames = async (n: number, each = () => {}): Promise<void> => {
  while (n-- > 0) {
    each();
    await new Promise(requestAnimationFrame);
  }
};

function build(rooms: (cell: number, x: number, z: number) => readonly number[]): void {
  const edits: { cell: number; level: number; to: number }[] = [];
  for (let c = 0; c < grid.cellCount; c++) {
    const to = rooms(c, grid.centers[c * 2], grid.centers[c * 2 + 1]);
    for (let level = 0; level < LEVELS; level++) if (town.get(c, level) !== (to[level] ?? 0)) edits.push({ cell: c, level, to: to[level] ?? 0 });
  }
  town.apply(edits);
}

/** Cut out of a frame, printed a little lighter than the street is. */
async function print(frame: Blob, [x, y, w, h]: Crop, width: number): Promise<string> {
  const canvas = new OffscreenCanvas(width, Math.round((width * h) / w));
  const ctx = canvas.getContext('2d')!;
  ctx.filter = 'brightness(1.3) contrast(1.06) saturate(1.1)';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(await createImageBitmap(frame), x, y, w, h, 0, 0, canvas.width, canvas.height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp', quality: 0.84 })).arrayBuffer());
  return btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
}

/** Side of the still a face is cut from, of the cut, and the row its eyes are in. */
const STILL = 480;
const FACE = 300;
const EYES = 254;

/** The cut that puts a head in the middle, its eyes on the upper third: whatever differs from the same view without anybody. */
async function around(frame: Blob, empty: Blob): Promise<Crop> {
  const [a, b] = await Promise.all([frame, empty].map(async (blob) => {
    const ctx = new OffscreenCanvas(STILL, STILL).getContext('2d')!;
    ctx.drawImage(await createImageBitmap(blob), 0, 0, STILL, STILL);
    return ctx.getImageData(0, 0, STILL, STILL).data;
  })) as [Uint8ClampedArray, Uint8ClampedArray];
  const there = (x: number, y: number) => [0, 1, 2].reduce((d, k) => d + Math.abs(a[(y * STILL + x) * 4 + k]! - b[(y * STILL + x) * 4 + k]!), 0) > 60;
  let top = EYES;
  let [sum, n] = [0, 0];
  for (let y = EYES + 40; y >= 0; y--) {
    let row = 0;
    for (let x = 0; x < STILL; x++) if (there(x, y)) [row, sum, n] = [row + 1, sum + x, n + 1];
    if (row > 20) top = y;
  }
  return [sum / n - FACE / 2, Math.min(EYES - FACE * 0.37, top - 6), FACE, FACE];
}

/** Shop fronts around a small yard, seen from the water. */
export async function districts(): Promise<Still[]> {
  const out: Still[] = [];
  for (const { id, key } of STYLES) {
    build((c, x, z) => {
      const r = Math.hypot(x, z);
      if (r > 13) return [];
      const floors = x * 0.64 + z * 0.76 > 5 ? 0 : r < 5 ? 4 : 1 + ((c * 7) % 3);
      return Array.from({ length: floors + 1 }, () => packRoom(id as StyleId, c % Math.min(3, HUE_COUNT)));
    });
    scene.orbit.target.set(0, 5.5, 0);
    Object.assign(scene.orbit, { yaw: 0.7, pitch: 0.14, distance: 38, drift: 0 });
    scene.orbit.snap();
    await frames(150);
    // Grow-lamps are a floor up.
    out.push([key, await print(await scene.capture(960, 800), [310, key === 'canopy' ? 130 : 330, 336, 280], 168)]);
  }
  return out;
}

/** Everybody who may ask for a home, alone on a quay at dusk between a warm lamp and a cold one. */
export async function faces(): Promise<Still[]> {
  const out: Still[] = [];
  const { people } = scene.life;
  build((c, x, z) => (c === grid.cellAt(0, 0) || Math.hypot(x, z) < 6 ? [1] : []));
  game.setWeather('clear');
  await frames(200);
  const lamp = (x: number, z: number, r: number, g: number, b: number): Light => ({ kind: 'point', x, y: 0, z, dir: [0, -1, 0], along: [1, 0, 0], r, g, b, range: 12, angle: 1, w: 0.4, h: 0.4, mode: 0, shadow: 0, part: 0 });
  const lamps = [lamp(0.8, 1.5, 48, 36, 24), lamp(-0.9, -1.2, 7, 12, 16)];
  game.begin();
  game.photoMode();
  game.setPhoto({ lens: 85, aperture: 4, focus: 1.85, exposure: -0.9 });
  // New wishes would send the sitter away.
  game.placeActors = () => {};
  for (const { id, name, color, body } of CAST) {
    people.setActors([{ id, name, cell: grid.cellAt(0, 0), level: 1, color, body, happy: true }]);
    const who = people.people.find((p: any) => p.actor?.id === id);
    const { puppet } = who.body;
    Object.assign(who.look, { rain: [], wears: [] });
    who.worn = null;
    who.body.choose = () => plain;
    // The first frame of a clip looks ahead.
    const pose = () => {
      puppet.a.frame = puppet.b.frame = puppet.stoop = 0;
      Object.assign(who, { x: 0, y: 1.6, z: 0, tx: 0, tz: 0, yaw: 0.35, face: 0.35, doing: 'idle', settled: true, timer: 1e9, ride: null, helm: null, way: [], presence: 1, speed: 0, open: 0, lookYaw: 0, lookPitch: 0 });
    };
    const eyes = 1.6 + who.look.size * people.crowd.avatars[who.look.avatar].height * 0.9;
    for (const l of lamps) {
      l.y = eyes + 0.35;
      engine.lights.floating.add(l);
    }
    scene.free.start({ position: new Vector3(0, eyes + 0.02, 1.9), rotation: new Quaternion().setFromEuler(new Euler(-0.03, 0, 0)), fov: scene.free.fov, near: 0.1, focus: 1.85, blur: 0 });
    // The finest model and pictures of a head arrive once somebody looks closely.
    await frames(110, pose);
    if (!people.people.includes(who) || Math.hypot(who.x, who.z) > 0.2) throw new Error(`${id} has left: ${[who.x, who.z, who.doing, who.presence]}`);
    const frame = await scene.capture(STILL, STILL, 17);
    await frames(4, () => Object.assign(who, { presence: 0 }));
    out.push([id, await print(frame, await around(frame, await scene.capture(STILL, STILL, 17)), 144)]);
  }
  for (const l of lamps) engine.lights.floating.delete(l);
  return out;
}
