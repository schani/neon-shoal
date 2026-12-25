/** Opens Chrome on a sheet of drawings made with draw.js, fonts and photographs at hand. */
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

/** Openverse / StockSnap and Wikimedia Commons, all CC0; see LICENSES.md. */
const PHOTOS = {
  noodles: 'MOCF3JR8J4', pho: 'PGXW3EOZVU', padthai: '30DIV2QY3M', sushiset: '93VZ2AWQLV', nigiri: 'EZWO30D5TV', rolls: 'YJIGVWFX9L', grill: 'AV3IUF5EDB',
  margaritas: 'VJNRNBCITJ', whisky: 'NBCKWLMBGX', latte: 'CQQMILRZPU', sari: 'TNYTJ4YJBD', silk: 'TDLN0K7OLA', udon: 'R16PYWVG7N', pour: 'HHARYHGE7I', gin: 'PAWENRFMUL', coffee: 'FS8ZY8UZZ8',
};
/** Family names inside the files, for those whose name does not give it away. */
const family = (file) => ({ MPLUSRounded1c: 'M PLUS Rounded 1c', LXGWWenKaiTC: 'LXGW WenKai TC', RocknRollOne: 'RocknRoll One', DotGothic16: 'DotGothic16', ZCOOLQingKeHuangYou: 'ZCOOL QingKe HuangYou', BakbakOne: 'Bakbak One', DoHyeon: 'Do Hyeon', MaShanZheng: 'Ma Shan Zheng' })[file] ?? file.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/(Sans|Serif) ?([A-Z]{2})$/, '$1 $2');
const WEIGHTS = { Thin: 100, Light: 300, Regular: 400, Medium: 500, Bold: 700, ExtraBold: 800, Black: 900 };
/** `designs` exports DESIGNS: id → drawing. `paint` draws sheets of them; `shot` takes the picture in one of the passes art, tube, up, dark. */
export async function openSheet(designs, fonts, photos, size) {
  const faces = readdirSync(fonts).filter((f) => f.endsWith('.ttf') && !f.includes('Italic')).map((f) => {
    const variable = f.includes('[');
    const [name, style] = f.replace('.ttf', '').replace(/\[.*/, '').split('-');
    return `@font-face{font-family:"${family(name)}";src:url("/font/${encodeURIComponent(f)}");font-weight:${variable ? '100 900' : WEIGHTS[style] ?? 400}}`;
  }).join('\n') + `@font-face{font-family:"Heavy";src:url("/font/${encodeURIComponent('NotoSansJP[wght].ttf')}");font-weight:400;font-variation-settings:"wght" 900}`;
  const HTML = `<!doctype html><meta charset="utf-8"><style>${faces}
  html,body{margin:0;background:transparent}svg{position:absolute;overflow:hidden}
  .pass-art .tube{visibility:hidden}
  .pass-tube *,.pass-up *,.pass-dark *{visibility:hidden}
  .pass-tube .tube,.pass-tube .tube *,.pass-up .up,.pass-up .up *,.pass-dark .dark{visibility:visible}
  .pass-up .up,.pass-up .up *,.pass-dark .dark{fill:#fff}
  </style><body class="pass-art"><script type="module" src="/page.js"></script>`;
  const PAGE = `import { kit, FONTS } from '/draw.js'; import { DESIGNS } from '/designs.js';
  window.paint = async (signs) => {
    document.body.innerHTML = '';
    await Promise.all(Object.values(FONTS).map(([f, w]) => document.fonts.load(w + ' 40px "' + f + '"', 'aあ麺한ก')));
    const missing = Object.values(FONTS).filter(([f, w]) => ![...document.fonts].some((x) => x.family.replace(/["\']/g, '') === f && x.status === 'loaded')).map(([f]) => f);
    for (const { id, w, h, x, y } of signs) {
      if (!DESIGNS[id]) { missing.push(id); continue; }
      const svg = DESIGNS[id](kit(w, h, (name) => '/photo/' + name));
      document.body.insertAdjacentHTML('beforeend', '<svg xmlns="http://www.w3.org/2000/svg" style="left:' + x + 'px;top:' + y + 'px" width="' + w + '" height="' + h + '">' + svg + '</svg>');
    }
    await Promise.all([...document.querySelectorAll('image')].map((i) => { const p = new Image(); p.src = i.getAttribute('href'); return p.decode(); }));
    return missing;
  };
  document.body.dataset.ready = 1;`;
  const server = createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const send = (type, body) => res.setHeader('content-type', type).end(body);
    if (url === '/') return send('text/html', HTML);
    if (url === '/page.js') return send('text/javascript', PAGE);
    if (url === '/draw.js' || url === '/designs.js') return send('text/javascript', readFileSync(url === '/draw.js' ? join(import.meta.dirname, 'draw.js') : designs));
    const [, kind, name] = url.split('/');
    const file = kind === 'font' ? join(fonts, name) : kind === 'photo' ? ['jpg', 'webp'].map((e) => join(photos, `${PHOTOS[name] ?? name}.${e}`)).find((f) => existsSync(f)) : '';
    if (!file || !existsSync(file)) return res.writeHead(404).end();
    res.setHeader('content-type', kind === 'font' ? 'font/ttf' : file.endsWith('webp') ? 'image/webp' : 'image/jpeg');
    createReadStream(file).pipe(res);
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
  const tab = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  tab.on('pageerror', (err) => console.log(err.message));
  await tab.goto(`http://127.0.0.1:${server.address().port}/`);
  await tab.waitForFunction('document.body.dataset.ready');
  return {
    async paint(signs) {
      const missing = await tab.evaluate((s) => window.paint(s), signs);
      if (missing.length) console.log('missing', missing);
    },
    async shot(pass = 'art') {
      await tab.evaluate((p) => (document.body.className = `pass-${p}`), pass);
      const r = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: await tab.screenshot({ omitBackground: true, timeout: 0 }), maxBuffer: size * size * 5 });
      if (r.status) throw new Error(`${r.stderr}`);
      return r.stdout;
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}
