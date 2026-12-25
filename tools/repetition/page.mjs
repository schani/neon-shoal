/** Runs in the game's page: builds a line-up of one district, points the camera at one façade after another and straightens the pictures. */
import { DECK, EDGE, INSET, lineup } from './lineup.mjs';
import { judge, STOREY } from './measure.mjs';

/** Pixels per metre of a straightened façade. */
const SCALE = 20;
/** Flat daylight. */
export const HOUR = 12;
const WEATHER = 'clear';

/** The district on show: its fronts, those taken in one picture each, straightened pictures of them, and pictures for the sheet. */
let fronts = [];
let views = [];
let strips = [];
let photos = [];

const frames = async (n) => {
  for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
};

/** Nobody in the streets and nothing in the air. */
export async function still({ scene, engine, town }) {
  town.load(new Uint8Array(town.rooms.length));
  await frames(40);
  scene.life.rebuild = scene.life.update = () => {};
  engine.setQuality('performance');
  engine.pipeline.pin?.(1);
  // Clear air: haze flattens the higher floors.
  const { G } = await import(/* @vite-ignore */ `${location.origin}/src/engine/globals.ts`);
  Object.defineProperty(G.fogDensity, 'value', { get: () => 0, set() {} });
  // A plain lens, and stops enough to see into the shade.
  Object.assign(engine.pipeline.lens, { glare: 0, vignette: 0, grain: 0, aberration: 0 });
}

const lens = (scene, stops) => scene.setPhotoLens({ aperture: 0, focus: 0, exposure: stops, fov: 35, roll: 0, grade: 'neutral' });

export async function light({ game, engine, scene }, hour) {
  lens(scene, hour === HOUR ? 1.8 : 0.6);
  game.setHour(hour);
  game.setWeather(WEATHER);
  engine.env.hour = hour;
  engine.env.weather = WEATHER;
  engine.env.settle();
  await frames(12);
}

/** Build the line-up of a district. Returns how many pictures it takes, first the towers. */
export async function raise(ns, style) {
  const { rooms, facades } = lineup(ns.grid, style);
  [fronts, strips, photos] = [facades, [], []];
  views = [];
  fronts.forEach((f, i) => {
    const last = views.at(-1);
    if (last && fronts[last[0]].kind === f.kind && last.length < 3) last.push(i);
    else views.push([i]);
  });
  ns.town.load(rooms);
  await light(ns, HOUR);
  await frames(24);
  return { all: views.length, towers: views.filter(([i]) => fronts[i].kind === 'tower').length };
}

/** Look at a few fronts from across the harbour, `turn` radians from square. */
export async function face({ scene, game }, view, turn = 0) {
  if (game.view.mode === 'walk') game.build();
  const some = views[view].map((i) => fronts[i]);
  const all = some.flatMap((f) => f.walls.flatMap((v) => v.ends));
  const [x, z] = [0, 1].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
  const n = some.flatMap((f) => f.walls).map((v) => v.normal).reduce((a, b) => [a[0] + b[0], a[1] + b[1]]);
  const wide = Math.max(...all.map((p) => Math.hypot(p[0] - x, p[1] - z))) * 2 + 4;
  const tall = Math.max(...some.map((f) => f.to)) * STOREY + 7;
  const half = Math.tan((17 * Math.PI) / 180);
  Object.assign(scene.orbit, { yaw: Math.atan2(n[0], n[1]) + turn, pitch: turn ? 0.16 : 0.03, distance: Math.max(tall / 2 / half, (wide / 2 / half) * (innerHeight / innerWidth)) });
  scene.orbit.target.set(x, DECK + tall / 2 - 3, z);
  scene.orbit.snap();
  // Enough for the picture to settle.
  await frames(9);
}

const load = async (png) => createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());

/** Cut the fronts out of a screenshot and straighten them, wall by wall. */
export async function straighten({ engine }, view, png) {
  engine.camera.updateMatrixWorld();
  const image = await load(png);
  const g = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0);
  const src = g.getImageData(0, 0, image.width, image.height).data;
  for (const i of views[view]) strips[i] = cut(engine, fronts[i], src, image);
}

function cut(engine, f, src, image) {
  const [y0, y1] = [DECK + (f.from - 1) * STOREY, DECK + f.to * STOREY];
  const parts = f.walls.map(({ ends: [a, b], normal: n }) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { l, at: (u) => [a[0] + ((b[0] - a[0]) * u) / l - n[0] * INSET, a[1] + ((b[1] - a[1]) * u) / l - n[1] * INSET] };
  });
  const width = Math.floor((parts.reduce((s, p) => s + p.l, 0) - 2 * EDGE) * SCALE);
  const height = Math.floor((y1 - y0) * SCALE);
  const data = new Float32Array(width * height);
  const color = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width; i++) {
    let u = EDGE + (i + 0.5) / SCALE;
    let k = 0;
    while (k + 1 < parts.length && u > parts[k].l) u -= parts[k++].l;
    const [x, z] = parts[k].at(Math.min(u, parts[k].l));
    // A plumb line stays straight in the picture, but its metres shrink with height: project both ends in clip space.
    const V = engine.camera.position.constructor;
    const [p, q] = [y0, y1].map((y) => new V(x, y, z).applyMatrix4(engine.camera.matrixWorldInverse));
    for (let j = 0; j < height; j++) {
      const s = new V().lerpVectors(q, p, (j + 0.5) / height).applyMatrix4(engine.camera.projectionMatrix);
      const [sx, sy] = [(s.x * 0.5 + 0.5) * image.width - 0.5, (0.5 - s.y * 0.5) * image.height - 0.5];
      const [ix, iy] = [Math.floor(sx), Math.floor(sy)];
      if (ix < 0 || iy < 0 || ix + 1 >= image.width || iy + 1 >= image.height) continue;
      const [fx, fy] = [sx - ix, sy - iy];
      const o = (iy * image.width + ix) * 4;
      const t = (j * width + i) * 4;
      for (let c = 0; c < 3; c++) color[t + c] = (src[o + c] * (1 - fx) + src[o + 4 + c] * fx) * (1 - fy) + (src[o + image.width * 4 + c] * (1 - fx) + src[o + image.width * 4 + 4 + c] * fx) * fy;
      color[t + 3] = 255;
      data[j * width + i] = ((0.2126 * color[t] + 0.7152 * color[t + 1] + 0.0722 * color[t + 2]) / 255) ** 2.2;
    }
  }
  return { name: f.name, kind: f.kind, data, width, height, scale: SCALE, color };
}

/** Judge the district and draw its fronts with the finds framed. */
export async function report(name) {
  const rows = judge(strips);
  const pass = rows.every((r) => r.pass);
  return { rows, image: await sheet(rows, `${name}: ${pass ? 'pass' : 'fail'}`) };
}

/** All façades side by side, with the most alike pieces of each framed; the worst in red. */
async function sheet(results, title) {
  const k = 0.7;
  const gap = 18;
  const tall = Math.max(...strips.map((s) => s.height)) * k + 70;
  const per = Math.ceil(strips.length / 2);
  const rows = [strips.slice(0, per), strips.slice(per)];
  const wide = Math.max(...rows.map((r) => r.reduce((a, s) => a + s.width * k + gap, gap)));
  const canvas = new OffscreenCanvas(wide, tall * rows.length + 30);
  const g = canvas.getContext('2d');
  g.fillStyle = '#17191c';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.font = '13px sans-serif';
  g.fillStyle = '#fff';
  g.fillText(title, gap, 20);
  const at = [];
  for (const [r, row] of rows.entries()) {
    let x = gap;
    for (const s of row) {
      const c = new OffscreenCanvas(s.width, s.height);
      c.getContext('2d').putImageData(new ImageData(s.color, s.width, s.height), 0, 0);
      const y = 30 + tall * (r + 1) - s.height * k - 30;
      g.drawImage(c, x, y, s.width * k, s.height * k);
      at.push([x, y]);
      x += s.width * k + gap;
    }
  }
  const worst = results.reduce((a, b, i) => ((b.twin?.score ?? 0) > (results[a].twin?.score ?? 0) ? i : a), 0);
  results.forEach((q, i) => {
    const [x, y] = at[i];
    g.fillStyle = q.pass ? '#9fe0a0' : '#ff8d7a';
    g.fillText(`${q.name.replace(/^(.).* /, '$1')}  ${Math.max(q.storeys, q.bays).toFixed(2)}  ${Math.round(q.twins * 100)}%`, x, y + strips[i].height * k + 18);
    if (!q.twin) return;
    const frame = (n, [u, v, w, h]) => g.strokeRect(at[n][0] + u * SCALE * k, at[n][1] + v * SCALE * k, w * SCALE * k, h * SCALE * k);
    g.lineWidth = i === worst ? 5 : 2;
    g.strokeStyle = i === worst ? '#ff3020' : '#ffd040';
    frame(i, q.twin.a);
    frame(q.twin.other < 0 ? i : q.twin.other, q.twin.b);
  });
  return encode(canvas);
}

async function encode(canvas) {
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}

export async function keep(png, row) {
  photos.push({ image: await load(png), row });
}

/** What was kept, in rows. */
export async function contacts() {
  const rows = [...new Set(photos.map((p) => p.row))].map((row) => photos.filter((p) => p.row === row));
  const [w, h] = [800, Math.round((800 * photos[0].image.height) / photos[0].image.width)];
  const canvas = new OffscreenCanvas(Math.max(...rows.map((r) => r.length)) * (w + 6), rows.length * (h + 6));
  const g = canvas.getContext('2d');
  rows.forEach((row, j) => row.forEach(({ image }, i) => g.drawImage(image, i * (w + 6), j * (h + 6), w, h)));
  return encode(canvas);
}
