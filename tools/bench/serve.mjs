import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

const newest = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((t, e) => Math.max(t, e.isDirectory() ? newest(join(dir, e.name)) : statSync(join(dir, e.name)).mtimeMs), 0);

/**
 * Builds the game as players get it, unless that has been done since the last change, and serves it.
 * Isolated, because then performance.now() counts microseconds instead of tenths of milliseconds. `sent()`: bytes so far, text as packed by any server.
 * `asked()`: every request since `clear()`, and when it came. A browser that has a file is told so.
 */
export async function serve(root) {
  const out = join(root, '.vite/bench');
  const made = join(out, 'index.html');
  const changed = Math.max(newest(join(root, 'src')), statSync(join(root, 'index.html')).mtimeMs);
  if (!existsSync(made) || statSync(made).mtimeMs < changed) await build({ root, logLevel: 'error', build: { outDir: out, copyPublicDir: false, emptyOutDir: true, minify: false, sourcemap: 'hidden' } });
  const packed = new Map(readdirSync(join(out, 'assets')).filter((f) => /\.(js|css)$/.test(f)).map((f) => [join(out, 'assets', f), gzipSync(readFileSync(join(out, 'assets', f))).length]));
  let asked = [];
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/\/$/, '/index.html');
    const file = [out, join(root, 'public')].map((d) => join(d, path)).find((f) => existsSync(f));
    if (!file) return res.writeHead(404).end();
    const at = Date.now();
    const { mtimeMs, size: bytes } = statSync(file);
    const size = packed.get(file) ?? bytes;
    const headers = { ETag: `"${mtimeMs}-${bytes}"`, 'Cache-Control': 'no-cache', 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
    if (req.headers['if-none-match'] === headers.ETag) {
      asked.push({ path, size, sent: 0, at });
      return res.writeHead(304, headers).end();
    }
    readFile(file).then(
      (data) => {
        asked.push({ path, size, sent: size, at });
        res.writeHead(200, headers).end(data);
      },
      () => res.writeHead(500).end(),
    );
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, sent: () => asked.reduce((sum, a) => sum + a.sent, 0), asked: () => asked, clear: () => void (asked = []), close: () => server.close() };
}
