/**
 * Photographs scanned models (Poly Haven, CC0) and people (Microsoft Rocketbox, MIT) as cut-out cards that stand behind panes.
 *   node tools/assets/windows/studio.mjs <models folder> <rocketbox folder with av/ and anim/> [folder for faces]
 * Soft even light, so that the room behind and the street in front can do the rest. Four cards (or eight people) to a picture.
 * With a third folder it only takes portraits there, backlit, for adverts.mjs.
 */
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { shrink, writeWebp } from './image.mjs';

const [models, rocketbox, portraits] = process.argv.slice(2).map((p) => resolve(p));
const root = resolve(import.meta.dirname, '../../..');
const out = join(root, 'public/assets/windows/panes');

/** Least metres across a card, then what stands on it: model, x, z, turn, scale, y. */
const CARDS = {
  plants: [
    [0.9, ['potted_plant_01', 0, 0, 0.4, 1]],
    [0.9, ['potted_plant_02', 0, 0, 0, 1]],
    [1.0, ['potted_plant_04', -0.2, 0, 0, 1], ['anthurium_botany_01', 0.22, 0, 1, 1]],
    [1.2, ['calathea_orbifolia_01', -0.2, 0, 0.3, 1], ['pachira_aquatica_01', 0.3, -0.1, 0, 1]],
  ],
  sill: [
    [0.7, ['wine_bottles_01', -0.05, 0, 0, 1], ['jug_01', 0.25, 0.05, 0.6, 1]],
    [0.8, ['book_encyclopedia_set_01', -0.15, 0, 0, 1], ['alarm_clock_01', 0.22, 0.03, 0.3, 1.2], ['brass_vase_01', 0.33, 0, 0, 0.9]],
    [0.8, ['concrete_cat_statue', -0.18, 0, 0.5, 1], ['ceramic_vase_01', 0.2, 0, 0, 1]],
    [0.9, ['vintage_radio_transceiver', -0.15, 0, 0.3, 1], ['all_purpose_cleaner', 0.2, 0, 0.2, 1], ['bleach_bottle', 0.31, 0, 1, 1]],
  ],
  stock: [
    [1.3, ['cardboard_box_01', -0.3, 0, 0.1, 1], ['cardboard_box_01', 0.27, -0.05, 1.5, 0.9], ['cardboard_box_01', -0.22, 0, 1.75, 0.8, 0.36]],
    [1.3, ['wooden_crate_01', -0.25, 0, 0.1, 1], ['plastic_crate_01', 0.35, 0, 0.3, 1], ['plastic_crate_01', 0.33, 0, 0.1, 1, 0.3]],
    [1.2, ['television_02', 0, 0, 0.35, 1]],
    [1.2, ['vintage_suitcase', -0.2, 0, 0.2, 1], ['tea_set_01', 0.3, 0, 0, 1.2]],
  ],
};
/** What presses against greenhouse glass: 2.4 m of leaves that repeat sideways, back to front, without a pot in sight. */
const THICKET = 2.4;
const LEAVES = ['fern_02', 'pachira_aquatica_01', 'calathea_orbifolia_01', 'anthurium_botany_01', 'fern_02'];
const thicket = () => {
  const r = (i, k) => (((Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1) + 1) % 1;
  return Array.from({ length: 46 }, (_, i) => {
    const deep = i / 46;
    return [LEAVES[Math.floor(r(i, 1) * LEAVES.length)], (r(i, 2) - 0.5) * THICKET, -1.6 + deep * 1.6, r(i, 3) * 6.3, 0.9 + r(i, 4) * 0.7, -0.75 + r(i, 5) * (2.5 - deep * 1.1)];
  });
};
/** Avatar, animation, seconds into it, turn. */
const PEOPLE = {
  people: [
    ['Female_Adult_03', 'f_cell_phone_textmessage', 2, 0.6],
    ['Male_Adult_03', 'm_idle_neutral_01', 1, 2.7],
    ['Chef_Female_01', 'f_work_table', 2, 0.35],
    ['Male_Adult_07', 'm_drink_idle', 1.5, 1.3],
    ['Female_Adult_07', 'f_idle_waiting_01', 2, 3.5],
    ['Business_Male_01', 'm_cell_phone_talk_01', 2, 1.6],
    ['Female_Adult_09', 'f_gestic_talk_neutral_01', 1.4, 5.5],
    ['Male_Adult_09', 'm_idle_look_around_01', 2, 0.1],
  ],
};
/** Backlit heads: avatar, animation, seconds, turn, metres across, height of the frame's middle against the head, rim and fill colours. */
const FACES = {
  profile: ['Female_Adult_07', 'f_idle_waiting_01', 2, 1.5, 0.44, -0.01, 0xff5a5a, 0x3a78ff],
  gaze: ['Business_Female_01', 'f_idle_waiting_01', 2, 0.75, 0.4, 0.0, 0x58d0ff, 0x6a3aff],
  smoke: ['Male_Adult_10', 'm_idle_neutral_01', 1, -1.35, 0.46, -0.01, 0xffa050, 0x7a2a3a],
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'model/gltf+json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const HTML = `<!doctype html><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><canvas id="c"></canvas><script type="module" src="/page.js"></script>`;
const PAGE = `(${page})();`;
const bases = { '/three/': join(root, 'node_modules/three'), '/models/': models, '/rocketbox/': rocketbox };
const server = createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') return res.setHeader('content-type', 'text/html').end(HTML);
  if (url === '/page.js') return res.setHeader('content-type', 'text/javascript').end(PAGE);
  const base = Object.keys(bases).find((b) => url.startsWith(b));
  const file = base && resolve(bases[base], url.slice(base.length));
  if (!file?.startsWith(bases[base]) || !existsSync(file) || !statSync(file).isFile()) return res.writeHead(404).end();
  res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));

const skinsOf = (name) => {
  const files = readdirSync(join(rocketbox, 'av', name));
  return Object.fromEntries(['body', 'head', 'opacity'].map((part) => [part, files.find((f) => f.endsWith(`_${part}_color.png`))]));
};

/** Runs in the browser. */
async function page() {
  const THREE = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js');
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha: false });
  renderer.toneMapping = THREE.NoToneMapping;
  const light = () => {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xffffff, 0x8a8a8a, 2.2));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(-1, 2, 3);
    s.add(key);
    return s;
  };
  const shoot = (scene, wide, tall, w, h) => {
    // Twice the size, then averaged with weighted alpha.
    renderer.setSize(w * 2, h * 2, false);
    const cam = new THREE.OrthographicCamera(-wide / 2, wide / 2, tall, 0, 0.1, 20);
    cam.position.set(0, 0, 8);
    renderer.setClearColor(0, 0);
    renderer.render(scene, cam);
    const c = new OffscreenCanvas(w, h).getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(renderer.domElement, 0, 0, w, h);
    return Array.from(c.getImageData(0, 0, w, h).data);
  };
  /** The colour maps are JPEG, so leaves have their outline in a picture beside them. */
  const load = async (name) => {
    const { scene } = await new GLTFLoader().loadAsync('/models/' + name + '/' + name + '.gltf');
    const cut = [];
    scene.traverse((o) => o.isMesh && o.material.alphaTest && /leaves$|_\d+$/.test(o.material.name) && cut.push(o.material));
    for (const m of new Set(cut)) {
      m.alphaMap = await new THREE.TextureLoader().loadAsync('/models/' + name + '/textures/' + m.name + '_alpha_1k.png');
      m.alphaMap.flipY = false;
      m.alphaMap.anisotropy = 8;
    }
    return scene;
  };
  window.card = async ([wide, ...things], size) => {
    const scene = light();
    for (const [name, x, z, turn, scale, y = 0] of things) {
      const m = await load(name);
      m.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(m);
      const g = new THREE.Group();
      m.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
      g.add(m);
      g.rotation.y = turn;
      g.scale.setScalar(scale);
      g.position.set(x, y, z);
      scene.add(g);
    }
    scene.updateMatrixWorld(true);
    const all = new THREE.Box3().setFromObject(scene, true);
    const side = Math.max(wide, (all.max.x - all.min.x) * 1.04, all.max.y * 1.04);
    scene.position.x = -(all.min.x + all.max.x) / 2;
    return shoot(scene, side, side, size, size);
  };
  window.thicket = async (things, wide, size) => {
    const scene = light();
    const models = {};
    for (const [name, x, z, turn, scale, y] of things) {
      models[name] ??= await load(name);
      const b = new THREE.Box3().setFromObject(models[name]);
      for (const lap of [-wide, 0, wide]) {
        const m = models[name].clone();
        m.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
        const g = new THREE.Group();
        g.add(m);
        g.rotation.y = turn;
        g.scale.setScalar((scale * 0.8) / (b.max.y - b.min.y));
        g.position.set(x + lap, y, z);
        scene.add(g);
      }
    }
    return shoot(scene, wide, wide, size, size);
  };
  const pose = async ([name, clip, at, turn], prefix, roughness) => {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((u) => (/\.(tga|png)$/i.test(u) ? 'data:,' : u));
    const m = await new FBXLoader(manager).loadAsync('/rocketbox/av/' + name + '/' + name + '.fbx');
    const skins = {};
    for (const part of ['body', 'head', 'opacity']) {
      if (!prefix[part]) continue;
      skins[part] = await new THREE.TextureLoader().loadAsync('/rocketbox/av/' + name + '/' + prefix[part]);
      skins[part].colorSpace = THREE.SRGBColorSpace;
    }
    const { animations } = await new FBXLoader().loadAsync('/rocketbox/anim/' + clip + '.max.fbx');
    const mixer = new THREE.AnimationMixer(m);
    mixer.clipAction(animations[0]).play();
    mixer.setTime(at);
    m.traverse((o) => {
      o.frustumCulled = false;
      if (!o.isMesh) return;
      o.material = [o.material].flat().map((k) => {
        const part = ['opacity', 'head', 'body'].find((p) => k.name.toLowerCase().includes(p)) ?? 'body';
        return new THREE.MeshStandardMaterial({ map: skins[part], roughness, transparent: part === 'opacity', side: THREE.DoubleSide });
      });
    });
    const g = new THREE.Group();
    g.add(m);
    g.rotation.y = turn;
    g.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(m, true);
    const s = new THREE.Vector3();
    b.getSize(s);
    // Rocketbox works in centimetres.
    const k = s.y > 10 ? 0.01 : 1;
    g.scale.setScalar(k);
    g.position.set((-(b.min.x + b.max.x) / 2) * k, -b.min.y * k, 0);
    return { g, m };
  };
  window.person = async (who, prefix, w, h) => {
    const scene = light();
    scene.add((await pose(who, prefix, 0.9)).g);
    return shoot(scene, 0.95, 1.9, w, h);
  };
  window.face = async ([, , , , across, lift, rim, key], who, prefix, size) => {
    const { g, m } = await pose(who, prefix, 0.62);
    const scene = new THREE.Scene();
    scene.add(g);
    g.updateMatrixWorld(true);
    let head;
    m.traverse((o) => { if (/head$/i.test(o.name) && o.isBone) head ??= o; });
    const at = head.getWorldPosition(new THREE.Vector3());
    at.y += 0.07 + lift;
    const lamp = (color, power, x, y, z) => {
      const l = new THREE.DirectionalLight(color, power);
      l.position.set(at.x + x, at.y + y, at.z + z);
      l.target.position.copy(at);
      scene.add(l, l.target);
    };
    lamp(rim, 14, -2, 0.5, -2.2);
    lamp(rim, 10, 2, 0.4, -2.6);
    lamp(key, 0.7, 1.4, 0.2, 0.9);
    const cam = new THREE.PerspectiveCamera(2 * Math.atan(across / 2 / 2.4) * (180 / Math.PI), 1, 0.1, 10);
    cam.position.set(at.x, at.y, at.z + 2.4);
    cam.lookAt(at);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.setSize(size * 2, size * 2, false);
    renderer.setClearColor(0, 0);
    renderer.render(scene, cam);
    const c = new OffscreenCanvas(size, size).getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(renderer.domElement, 0, 0, size, size);
    return Array.from(c.getImageData(0, 0, size, size).data);
  };
  document.body.dataset.ready = '1';
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
try {
  const tab = await browser.newPage();
  tab.on('pageerror', (e) => console.log(e.message));
  tab.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 300)));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.waitForFunction('document.body.dataset.ready');
  const N = 1024;
  const paste = (sheet, card, x0, y0, w, h) => {
    for (let y = 0; y < h; y++) sheet.set(card.slice(y * w * 4, (y + 1) * w * 4), ((y0 + y) * N + x0) * 4);
  };
  const finish = (name, sheet) => {
    bleed(sheet, N);
    writeWebp(join(out, `${name}.webp`), N, N, sheet, { q: 80, alphaQ: 80 });
    const s = shrink(N, N, sheet, 2);
    writeWebp(join(out, `${name}.s.webp`), s.w, s.h, s.pixels, { q: 70, alphaQ: 60 });
  };
  if (portraits) for (const [name, f] of Object.entries(FACES)) writeWebp(join(resolve(portraits), `${name}.webp`), N, N, Buffer.from(await tab.evaluate(([f, skins]) => window.face(f, f, skins, 1024), [f, skinsOf(f[0])])), { q: 92 });
  for (const [name, cards] of portraits ? [] : Object.entries(CARDS)) {
    const sheet = Buffer.alloc(N * N * 4);
    for (const [i, c] of cards.entries()) paste(sheet, await tab.evaluate((c) => window.card(c, 512), c), (i % 2) * 512, Math.floor(i / 2) * 512, 512, 512);
    finish(name, sheet);
  }
  if (!portraits) finish('thicket', Buffer.from(await tab.evaluate(([t, wide, n]) => window.thicket(t, wide, n), [thicket(), THICKET, N])));
  for (const [name, people] of portraits ? [] : Object.entries(PEOPLE)) {
    const sheet = Buffer.alloc(N * N * 4);
    for (const [i, p] of people.entries()) paste(sheet, await tab.evaluate(([p, skins]) => window.person(p, skins, 256, 512), [p, skinsOf(p[0])]), (i % 4) * 256, Math.floor(i / 4) * 512, 256, 512);
    finish(name, sheet);
  }
} finally {
  await browser.close();
  server.close();
}

/** Spread colour outwards under the transparent parts, so that mips and compression do not darken the edges. */
function bleed(p, n) {
  for (let pass = 0; pass < 24; pass++) {
    const from = Buffer.from(p);
    for (let y = 1; y < n - 1; y++)
      for (let x = 1; x < n - 1; x++) {
        const i = (y * n + x) * 4;
        if (from[i + 3] > 8 || from[i] + from[i + 1] + from[i + 2] > 0) continue;
        const s = [0, 0, 0, 0];
        for (const d of [-4, 4, -n * 4, n * 4]) {
          const k = i + d;
          if (from[k] + from[k + 1] + from[k + 2] > 0) for (let c = 0; c < 4; c++) s[c] += c < 3 ? from[k + c] : 1;
        }
        if (s[3]) for (let c = 0; c < 3; c++) p[i + c] = s[c] / s[3];
      }
  }
}
