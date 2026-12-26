import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

const here = import.meta.dirname;

export const ARGS = ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--disable-dawn-features=timestamp_quantization', '--enable-precise-memory-info'];
export const launch = () => chromium.launch({ channel: 'chrome', headless: true, args: ARGS });

/** Opens a city of the game built from `root`, ready to be measured. `run(name, …)` calls a scenario; `ready`: what the first picture took. `probe`: what is loaded before the game. */
export async function visit(browser, root, { demo, size, hour, weather, quality, scale, probe = 'probe.js' }) {
  const server = await serve(resolve(root));
  const [width, height] = size.split('x').map(Number);
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
  await page.addInitScript({ path: join(here, probe) });
  const seen = new Set();
  const say = (text) => seen.has(text) || (seen.add(text), console.log(text));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && say(`[error] ${m.text().slice(0, 600)}`));
  page.on('requestfailed', (r) => say(`[failed] ${r.url().slice(0, 200)} ${r.failure()?.errorText}`));
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800) ?? e.message));
  const start = Date.now();
  await page.goto(`${server.url}?demo=${demo}&noui`);
  await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 240_000 });
  const ready = { ms: Date.now() - start, bytes: server.sent() };
  await page.evaluate(readFileSync(join(here, 'scenarios.js'), 'utf8'));
  const run = (name, ...a) => page.evaluate(([name, a]) => window.__bench[name](...a), [name, a]);
  await run('setup', { hour: Number(hour), weather, quality, scale: Number(scale) });
  const close = async () => {
    await page.context().close();
    server.close();
  };
  return { page, run, ready, close };
}
