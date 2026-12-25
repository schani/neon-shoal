/**
 * Packs one Rocketbox avatar (MIT) with one slow motion for the giant projection.
 *   node tools/assets/windows/figure.mjs <rocketbox folder with av/ and anim/>
 * figure.bin: header length (uint32), JSON header, then the arrays it lists, each on a 4-byte boundary. figure.webp: face and body
 * above, hair below, alpha cut out.
 */
import { createReadStream, existsSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { shrink, writeWebp } from './image.mjs';

const AVATAR = 'Female_Adult_14';
const CLIP = 'f_idle_look_around_01';
const FPS = 8;
const SIZE = 1024;

const rocketbox = resolve(process.argv[2]);
const root = resolve(import.meta.dirname, '../../..');
const out = join(root, 'public/assets/windows');
const HTML = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module" src="/page.js"></script>`;
const bases = { '/three/': join(root, 'node_modules/three'), '/rocketbox/': rocketbox };
const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') return res.setHeader('content-type', 'text/html').end(HTML);
  if (url === '/page.js') return res.setHeader('content-type', 'text/javascript').end(`(${page})();`);
  const base = Object.keys(bases).find((b) => url.startsWith(b));
  const file = base && resolve(bases[base], url.slice(base.length));
  if (!file?.startsWith(bases[base]) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('content-type', url.endsWith('.js') ? 'text/javascript' : url.endsWith('.png') ? 'image/png' : 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

/** Runs in the browser. */
async function page() {
  const THREE = await import('three');
  const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
  window.figure = async (name, clip, fps) => {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => (/\.(tga|png)$/i.test(u) ? 'data:,' : u));
    const m = await new FBXLoader(manager).loadAsync(`/rocketbox/av/${name}/${name}.fbx`);
    const { animations } = await new FBXLoader().loadAsync(`/rocketbox/anim/${clip}.max.fbx`);
    const mixer = new THREE.AnimationMixer(m);
    mixer.clipAction(animations[0]).play();
    const skins = [];
    m.traverse((o) => o.isSkinnedMesh && skins.push(o));
    const vertices = new Map();
    const v = { position: [], normal: [], uv: [], joints: [], weights: [] };
    const index = [];
    const bones = [];
    for (const s of skins) {
      const g = s.geometry;
      const at = (k, i, n) => Array.from({ length: n }, (_, c) => g.attributes[k].getComponent(i, c));
      const order = g.index ? Array.from(g.index.array) : Array.from({ length: g.attributes.position.count }, (_, i) => i);
      const groups = g.groups.length ? g.groups : [{ start: 0, count: order.length, materialIndex: 0 }];
      const materials = [s.material].flat();
      for (const { start, count, materialIndex } of groups) {
        const label = materials[materialIndex].name.toLowerCase();
        // Quarter of the sheet: face left above, body right above, hair left below.
        const [x, y] = label.includes('head') ? [0, 0] : label.includes('opacity') ? [0, 1] : [1, 0];
        for (let i = start; i < start + count; i++) {
          const k = order[i];
          const [p, n, uv, j, w] = [at('position', k, 3), at('normal', k, 3), at('uv', k, 2), at('skinIndex', k, 4), at('skinWeight', k, 4)];
          const own = j.map((b, c) => {
            if (!w[c]) return 0;
            const id = bones.findIndex((o) => o.s === s && o.b === b);
            return id >= 0 ? id : bones.push({ s, b }) - 1;
          });
          const total = w.reduce((a, b) => a + b, 0) || 1;
          const t = [(x + Math.min(0.998, Math.max(0.002, ((uv[0] % 1) + 1) % 1))) / 2, (y + 1 - Math.min(0.998, Math.max(0.002, ((uv[1] % 1) + 1) % 1))) / 2];
          const key = [p.map((c) => c.toFixed(2)), n.map((c) => c.toFixed(1)), t.map((c) => c.toFixed(4)), own, w.map((c) => c.toFixed(2))].join();
          let id = vertices.get(key);
          if (id === undefined) {
            vertices.set(key, (id = vertices.size));
            v.position.push(...p);
            v.normal.push(...n);
            v.uv.push(...t);
            v.joints.push(...own);
            v.weights.push(...w.map((c) => c / total));
          }
          index.push(id);
        }
      }
    }
    const pose = (time) => {
      mixer.setTime(time);
      m.updateMatrixWorld(true);
    };
    pose(0);
    const box = new THREE.Box3().setFromObject(m, true);
    const tall = box.max.y - box.min.y;
    // Feet at the origin, one unit tall.
    const norm = new THREE.Matrix4().makeScale(1 / tall, 1 / tall, 1 / tall).multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
    const { duration } = animations[0];
    const frames = Math.round(duration * fps);
    const pose3x4 = [];
    const M = new THREE.Matrix4();
    for (let f = 0; f < frames; f++) {
      pose((f / frames) * duration);
      for (const { s, b } of bones) {
        M.copy(norm).multiply(s.skeleton.bones[b].matrixWorld).multiply(s.skeleton.boneInverses[b]).multiply(s.bindMatrix);
        const e = M.elements;
        pose3x4.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
      }
    }
    const far = v.position.reduce((a, c) => Math.max(a, Math.abs(c)), 0);
    return { ...v, index, frames, duration, bones: bones.length, far, pose: pose3x4 };
  };
  window.sheet = async (files, size) => {
    const c = new OffscreenCanvas(size, size).getContext('2d');
    c.imageSmoothingQuality = 'high';
    for (const [file, x, y] of files) {
      if (!file) continue;
      const picture = await createImageBitmap(await (await fetch(file)).blob());
      c.drawImage(picture, (x * size) / 2, (y * size) / 2, size / 2, size / 2);
    }
    return Array.from(c.getImageData(0, 0, size, size).data);
  };
  document.body.dataset.ready = '1';
}

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => console.log(e.message));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.waitForFunction('document.body.dataset.ready');
  const f = await tab.evaluate(([a, c, fps]) => window.figure(a, c, fps), [AVATAR, CLIP, FPS]);
  const count = f.position.length / 3;
  const snorm = (list, k) => Int16Array.from(list, (c) => Math.round((c / k) * 32767));
  const four = (list) => Array.from({ length: count * 4 }, (_, i) => (i % 4 === 3 ? 0 : list[Math.floor(i / 4) * 3 + (i % 4)]));
  const arrays = {
    position: snorm(four(f.position), f.far),
    normal: Int8Array.from(four(f.normal), (c) => Math.round(c * 127)),
    uv: Uint16Array.from(f.uv, (c) => Math.round(c * 65535)),
    joints: Uint8Array.from(f.joints),
    weights: Uint8Array.from(f.weights, (c) => Math.round(c * 255)),
    index: Uint16Array.from(f.index),
    pose: Float32Array.from(f.pose),
  };
  if (count > 65535 || f.bones > 255) throw new Error('too large');
  let at = 0;
  const parts = {};
  const chunks = [];
  for (const [k, a] of Object.entries(arrays)) {
    const bytes = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
    parts[k] = [at, a.length];
    const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4);
    bytes.copy(padded);
    chunks.push(padded);
    at += padded.length;
  }
  let head = JSON.stringify({ frames: f.frames, duration: f.duration, bones: f.bones, far: f.far, parts });
  head = head.padEnd(Math.ceil(head.length / 4) * 4);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  writeFileSync(join(out, 'figure.bin'), Buffer.concat([size, Buffer.from(head), ...chunks]));
  const files = readdirSync(join(rocketbox, 'av', AVATAR));
  const url = (part) => {
    const name = files.find((n) => n.endsWith(`_${part}_color.png`));
    return name && `/rocketbox/av/${AVATAR}/${name}`;
  };
  const p = Buffer.from(await tab.evaluate(([files, n]) => window.sheet(files, n), [[[url('head'), 0, 0], [url('body'), 1, 0], [url('opacity'), 0, 1]], SIZE]));
  writeWebp(join(out, 'figure.webp'), SIZE, SIZE, p, { q: 80 });
  const s = shrink(SIZE, SIZE, p, 2);
  writeWebp(join(out, 'figure.s.webp'), s.w, s.h, s.pixels, { q: 70 });
  console.log(`${count} vertices, ${f.index.length / 3} triangles, ${f.bones} bones, ${f.frames} frames, ${f.duration.toFixed(1)} s`);
} finally {
  await browser.close();
  server.close();
}
