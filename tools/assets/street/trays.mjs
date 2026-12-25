#!/usr/bin/env node
/**
 * node trays.mjs <raw scans> <pictures>   Trays of small second-hand things seen from above, for print.mjs.
 * Downloads the CC0 models named below from Poly Haven, throws them into trays and writes <pictures>/tray.<n>.png.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright-core';

const [raw, pictures] = process.argv.slice(2, 4).map((p) => resolve(p));
const root = resolve(import.meta.dirname, '../../..');
/** What lies in each tray: model, how many, and the size of one, metres. */
const TRAYS = [
  { bed: '#2c3a34', things: [['circuit_board', 9, 0.13]] },
  { bed: '#5a2a22', things: [['adjustable_wrench', 3, 0.2], ['pliers', 3, 0.17], ['screwdriver', 6, 0.19], ['tongue_groove_pliers', 2, 0.2], ['measuring_tape_01', 2, 0.075], ['combination_wrench', 5, 0.15]] },
  { bed: '#23262c', things: [['portable_cassette_player', 3, 0.12], ['gamepad', 3, 0.14], ['retro_multimeter', 3, 0.15], ['alarm_clock_01', 2, 0.1], ['small_plastic_torch', 2, 0.13]] },
  { bed: '#3a2c4a', things: [['digital_wrist_watch', 6, 0.1], ['vintage_pocket_watch', 4, 0.07], ['vintage_lighter', 5, 0.06], ['round_spectacles', 3, 0.13], ['Camera_01', 2, 0.13], ['cigarette_case', 2, 0.1]] },
];
const [WIDE, LONG] = [0.4, 0.3];

const get = async (url) => {
  const r = await fetch(url, { headers: { 'user-agent': 'game-asset-fetch/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
};
const save = async (url, file) => {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.part`, await get(url));
  renameSync(`${file}.part`, file);
};
for (const [id] of TRAYS.flatMap((t) => t.things)) {
  const main = join(raw, id, `${id}.gltf`);
  if (existsSync(main)) continue;
  const { url, include } = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`)).gltf['1k'].gltf;
  for (const [name, file] of Object.entries(include)) {
    if (name.includes('..') || name.startsWith('/')) throw new Error(`bad path ${name}`);
    await save(file.url, join(raw, id, name));
  }
  await save(url, main);
  console.log(id);
}

const PAGE = `
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const [W, L] = [${WIDE}, ${LONG}];
const gl = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
gl.setSize(1024, 768); gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap; gl.toneMapping = T.NoToneMapping;
document.body.append(gl.domElement);
const env = new T.PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture;
const loader = new GLTFLoader();
window.draw = async ({ bed, things }, seed) => {
  let s = seed * 7919 + 3; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const scene = new T.Scene(); scene.environment = env; scene.environmentIntensity = 0.42;
  const floor = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshStandardMaterial({ color: bed, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  // The rim keeps light out of the corners.
  for (const [x, z, a, b] of [[-W / 2 - 0.01, 0, 0.02, L], [W / 2 + 0.01, 0, 0.02, L], [0, -L / 2 - 0.01, W, 0.02], [0, L / 2 + 0.01, W, 0.02]]) { const m = new T.Mesh(new T.BoxGeometry(a, 0.05, b)); m.position.set(x, 0.025, z); m.castShadow = true; scene.add(m); }
  const all = [];
  for (const [id, n, size] of things) {
    const { scene: model } = await loader.loadAsync('/raw/' + id + '/' + id + '.gltf');
    const box = new T.Box3().setFromObject(model); const d = box.getSize(new T.Vector3()); const c = box.getCenter(new T.Vector3());
    const k = size / Math.max(d.x, d.y, d.z);
    // The flattest side goes down.
    const lay = new T.Quaternion(); if (d.y > Math.min(d.x, d.z) * 1.15) lay.setFromAxisAngle(new T.Vector3(d.z <= d.x ? 1 : 0, 0, d.z <= d.x ? 0 : 1), Math.PI / 2 * (d.z <= d.x ? -1 : 1));
    for (let i = 0; i < n; i++) all.push({ model, k, c, lay, thick: Math.min(d.x, d.y, d.z) * k, size });
  }
  all.sort(() => rnd() - 0.5);
  const placed = [];
  for (const { model, k, c, lay, thick, size } of all) {
    // The freest of a few places.
    let best = null;
    for (let t = 0; t < 24; t++) { const p = [(rnd() - 0.5) * (W - size * 0.55), (rnd() - 0.5) * (L - size * 0.45)]; const free = Math.min(1, ...placed.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) - q[2] * 0.4)); if (!best || free > best[2]) best = [...p, free]; }
    const under = placed.filter((q) => Math.hypot(q[0] - best[0], q[1] - best[1]) < (q[2] + size) * 0.32).reduce((h, q) => Math.max(h, q[3]), 0);
    const g = new T.Group(); const inner = model.clone(); inner.position.copy(c).multiplyScalar(-1); const turn = new T.Group(); turn.add(inner); turn.quaternion.copy(lay); turn.scale.setScalar(k); g.add(turn);
    g.position.set(best[0], under + thick / 2, best[1]); g.rotation.set((rnd() - 0.5) * (under ? 0.25 : 0.04), rnd() * 6.283, (rnd() - 0.5) * (under ? 0.25 : 0.04));
    g.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    scene.add(g); placed.push([best[0], best[1], size, under + thick]);
  }
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.3; const l = new T.DirectionalLight(0xffffff, 0.3); l.position.set(Math.cos(a) * (i % 2 ? 0.5 : 1.1), 1, Math.sin(a) * (i % 2 ? 0.5 : 1.1)); l.castShadow = true; l.shadow.mapSize.set(1024, 1024); Object.assign(l.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 3 }); l.shadow.normalBias = 0.002; l.shadow.radius = 3; scene.add(l); }
  const cam = new T.OrthographicCamera(-W / 2, W / 2, L / 2, -L / 2, 0.01, 3); cam.position.set(0, 1.5, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  gl.render(scene, cam);
  return gl.domElement.toDataURL('image/png');
};
document.body.dataset.ready = 1;`;
const HTML = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><body><script type="module" src="/page.js"></script>`;
const TYPES = { '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') return res.setHeader('content-type', 'text/html').end(HTML);
  if (url === '/page.js') return res.setHeader('content-type', 'text/javascript').end(PAGE);
  const [, kind, ...rest] = normalize(url).split('/');
  const file = kind === 'three' ? join(root, 'node_modules/three', ...rest) : kind === 'raw' ? join(raw, ...rest) : '';
  if (!file || !existsSync(file)) return res.writeHead(404).end();
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream').end(readFileSync(file));
}).listen(0);
await new Promise((r) => server.once('listening', r));
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu', '--use-angle=metal'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
page.setDefaultTimeout(240_000);
page.on('pageerror', (e) => console.log(e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/`, { waitUntil: 'commit' });
await page.waitForFunction('document.body.dataset.ready', undefined, { polling: 200 });
for (const [i, tray] of TRAYS.entries()) {
  const png = await page.evaluate(([t, k]) => window.draw(t, k), [tray, i + 1]);
  writeFileSync(join(pictures, `tray.${i}.png`), Buffer.from(png.split(',')[1], 'base64'));
}
await browser.close();
server.close();
