/** node tools/assets/vehicles/draft.mjs <model> [out.jpg] [coarseness]: shape a model and look at it from all sides. */
import { Coat } from '../../../src/engine/vehicles/coats.ts';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { parallel, rest } from './pool.mjs';
import { render, save, sheet } from './preview.mjs';

const PLAIN = {
  paint: [0.2, 0.21, 0.2], paint2: [0.1, 0.1, 0.11], trim: [0.02, 0.02, 0.022], rubber: [0.015, 0.015, 0.015], iron: [0.07, 0.07, 0.075], steel: [0.4, 0.4, 0.4], chrome: [0.6, 0.6, 0.6], glass: [0.3, 0.34, 0.33], head: [0.9, 0.9, 0.85], tail: [0.5, 0.01, 0.01],
  amber: [0.8, 0.3, 0.03], glow: [0.3, 0.7, 1], sign: [1, 0.8, 0.4], cloth: [0.06, 0.055, 0.05], dash: [0.2, 0.7, 0.8], void: [0.004, 0.004, 0.004], wood: [0.12, 0.08, 0.05], canvas: [0.12, 0.12, 0.1], hull: [0.04, 0.07, 0.06], rust: [0.12, 0.05, 0.03],
  plate: [0.12, 0.12, 0.12], container: [0.16, 0.07, 0.05], decal: [0.7, 0.7, 0.65], skin: [0.3, 0.18, 0.12], beacon: [1, 0.1, 0.05], strobe: [0.1, 0.2, 1], cabin: [1, 0.85, 0.6], envelope: [0.08, 0.08, 0.085], rope: [0.2, 0.17, 0.12], spin: [0.02, 0.02, 0.02], cream: [0.5, 0.47, 0.38], screen: [0.4, 0.6, 0.9],
};
const list = Object.entries(Coat).map(([k]) => {
  const metal = { iron: 0.7, steel: 1, chrome: 1, rust: 0, plate: 1 }[k] ?? 0;
  const rough = { paint: 0.08, paint2: 0.1, glass: 0.02, chrome: 0.05, steel: 0.35, iron: 0.45, head: 0.05, tail: 0.05, amber: 0.05, trim: 0.4, hull: 0.35, cream: 0.3 }[k] ?? 0.8;
  const glow = { head: 1.2, tail: 0.6, amber: 0.4, glow: 1.5, sign: 1, dash: 0.8, beacon: 1, strobe: 1, cabin: 1.2, screen: 0.7 }[k] ?? 0;
  return { rgb: PLAIN[k], metal, rough, glow, clear: k === 'glass' };
});
const look = (m, wear) => {
  const l = list[m];
  if (!wear || (m > 1 && m !== Coat.hull)) return l;
  const tone = 0.85 + wear[3] * 0.3;
  return { ...l, rgb: l.rgb.map((v) => v * tone * (1 - wear[2] * 0.4) + wear[1] * 0.15) };
};
export const view = (mesh, camera, top, end) => render(mesh, look, camera, top, end);

async function main() {
  const [name, out = `/tmp/${name}.jpg`, quick = '2', only] = process.argv.slice(2);
  const file = { sedan: 'car', taxi: 'car', police: 'car', shuttle: 'bus', tram: 'bus', courier: 'drone', watcher: 'drone' }[name] ?? name;
  const t0 = performance.now();
  const craft = (await import(`./models/${file}.mjs`))[name](Number(quick));
  console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s, shaped`);
  const lods = await craft.build();
  console.log(name, `${((performance.now() - t0) / 1000).toFixed(1)} s, triangles`, lods.map((l) => l.index.length / 3).join(' '));
  const [w, h, l] = craft.size;
  const r = Math.hypot(w, h, l) * 0.5;
  const far = (r / Math.tan((14 * Math.PI) / 180)) * 0.78;
  const mid = [0, h * 0.42, 0];
  const from = (yaw, pitch, k = 1, target = mid) => ({ target, eye: [target[0] + Math.sin(yaw) * Math.cos(pitch) * far * k, target[1] + Math.sin(pitch) * far * k, target[2] + Math.cos(yaw) * Math.cos(pitch) * far * k], w: 960, h: 600 });
  const VIEWS = {
    front: from(0.62, 0.16), rear: from(2.55, 0.22), side: from(Math.PI / 2, 0.02), top: from(0.7, 0.95), below: from(0.8, -0.45), nose: from(0.35, 0.1, 0.42, [0, h * 0.42, l * 0.42]), stern: from(2.75, 0.12, 0.42, [0, h * 0.42, -l * 0.42]), face: from(0, 0.04),
  };
  const pick = only ? only.split(',') : Object.keys(VIEWS).slice(0, 6);
  const BANDS = 4;
  const jobs = pick.flatMap((k) => {
    const [v, level = 0] = k.split(':');
    return Array.from({ length: BANDS }, (_, i) => [lods[level], VIEWS[v], i * 150, (i + 1) * 150]);
  });
  const bands = await parallel(import.meta.url, 'view', jobs);
  const shots = pick.map((_, i) => sheet(bands.slice(i * BANDS, (i + 1) * BANDS), 1));
  save(sheet(shots, Math.min(2, shots.length)), out);
  console.log(out, `${((performance.now() - t0) / 1000).toFixed(1)} s`);
  rest();
}
if (process.argv[1] === fileURLToPath(import.meta.url) && isMainThread) await main();
