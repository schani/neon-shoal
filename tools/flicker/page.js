/** Runs in the page before the game does: its frames come one at a time, as far apart as it is told, and the picture of each can be looked at. */
(() => {
  // Pointer lock would capture the real cursor, even from a headless browser.
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'));
  const next = window.requestAnimationFrame.bind(window);
  const rest = () => new Promise((r) => next(r));
  let waiting = new Map();
  let now = performance.now();
  let ids = 0;
  let held = false;
  let rate = 60;
  window.requestAnimationFrame = (f) => (waiting.set(++ids, f), ids);
  window.cancelAnimationFrame = (id) => waiting.delete(id);
  const step = () => {
    now += 1000 / rate;
    const all = waiting;
    waiting = new Map();
    for (const f of all.values()) f(now);
  };
  const run = () => next(() => (held || step(), run()));
  run();

  let glass;
  /** The picture as it is on the screen, straight after it was drawn. */
  const look = () => {
    const canvas = document.querySelector('canvas');
    glass ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    if (glass.canvas.width !== canvas.width || glass.canvas.height !== canvas.height) Object.assign(glass.canvas, { width: canvas.width, height: canvas.height });
    glass.drawImage(canvas, 0, 0);
    return glass.getImageData(0, 0, canvas.width, canvas.height);
  };
  const png = async (canvas) => {
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  };

  /** Brightness, softened by a pixel, or what lies between two pixels would tremble when it moves; in 64ths. */
  const brightness = ({ data, width: w, height: h }) => {
    const plain = new Float32Array(w * h);
    for (let p = 0; p < plain.length; p++) plain[p] = 0.2126 * data[p * 4] + 0.7152 * data[p * 4 + 1] + 0.0722 * data[p * 4 + 2];
    const out = new Uint16Array(w * h);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1, p = y * w + 1; x < w - 1; x++, p++)
        out[p] = 4 * (4 * plain[p] + 2 * (plain[p - 1] + plain[p + 1] + plain[p - w] + plain[p + w]) + plain[p - w - 1] + plain[p - w + 1] + plain[p + w - 1] + plain[p + w + 1]);
    return out;
  };

  const HALF = Float32Array.from({ length: 65536 }, (_, v) => {
    const [e, m] = [(v >> 10) & 31, v & 1023];
    return (v & 32768 ? -1 : 1) * (e ? (e === 31 ? Infinity : 2 ** (e - 15) * (1 + m / 1024)) : 2 ** -14 * (m / 1024));
  });

  /** The picture is followed in points so many pixels apart. */
  const CELL = 2;
  /** Pixels on a side of the pieces it is judged by. */
  const TILE = 32;
  /** Frames a point must have been in sight to be judged. */
  const LIFE = 30;

  /** Where everything in the picture was a frame ago, as the upscaler knows it: x, y and distance then, and distance now, for each cell. */
  const traces = async (before) => {
    const { engine } = window.__ns;
    const { frame } = engine.pipeline;
    const { camera, renderer } = engine;
    const [image, scene] = [frame.temporal.a, frame.scene];
    const matrix = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
    const { near, far } = camera;
    const [deep, moved] = [await renderer.readRenderTargetPixelsAsync(image, 0, 0, image.width, image.height, 0), await renderer.readRenderTargetPixelsAsync(scene, 0, 0, scene.width, scene.height, 2)];
    const [w, h] = [Math.floor(image.width / CELL), Math.floor(image.height / CELL)];
    const [wide, narrow] = [image.width * 4, scene.width * 4];
    const close = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) close[y * w + x] = HALF[deep[y * CELL * wide + x * CELL * 4 + 3]];
    const m = (before ?? matrix).clone().multiply(matrix.clone().invert()).elements;
    const out = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        // Outlines and thin things go with what is in front.
        let [fx, fy, best] = [x, y, close[y * w + x]];
        for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) if (close[v * w + u] > best * 1.02) [fx, fy, best] = [u, v, close[v * w + u]];
        const z = Math.min(1 / Math.max(best, 1e-6), far);
        const at = Math.floor(((fy + 0.5) / h) * scene.height) * narrow + Math.floor(((fx + 0.5) / w) * scene.width) * 4;
        const i = (y * w + x) * 4;
        if (HALF[moved[at + 3]] > 0.5) {
          out[i] = HALF[moved[at]] * image.width;
          out[i + 1] = HALF[moved[at + 1]] * image.height;
          out[i + 2] = z + HALF[moved[at + 2]];
        } else {
          const [nx, ny] = [((fx + 0.5) / w) * 2 - 1, 1 - ((fy + 0.5) / h) * 2];
          const [cx, cy, cz] = [nx * z, ny * z, (far / (far - near)) * (z - near)];
          const d = m[3] * cx + m[7] * cy + m[11] * cz + m[15] * z;
          out[i] = ((nx - (m[0] * cx + m[4] * cy + m[8] * cz + m[12] * z) / d) * image.width) / 2;
          out[i + 1] = (((m[1] * cx + m[5] * cy + m[9] * cz + m[13] * z) / d - ny) * image.height) / 2;
          out[i + 2] = d;
        }
        out[i + 3] = z;
      }
    return { matrix, back: out, w, h };
  };

  window.flicker = {
    /** From now on so many pictures a second. */
    pace(n) {
      rate = n;
    },

    /** Lets the game play on, for so many frames after everything has arrived. */
    async play(frames) {
      const { engine, scene } = window.__ns;
      const { boats } = scene.life.boats;
      const late = performance.now() + 90_000;
      for (let n = 0; n < frames && performance.now() < late; ) {
        await rest();
        if (!engine.busy && !engine.props.library.loading && boats.every((b) => engine.fleet.has(b.craft.model) && b.craft.presence === 1)) n++;
      }
    },

    /**
     * Follows every point of the last of `frames` pictures back through those before for as long as it is in sight, and counts how often its brightness
     * turns back by more than `swing` (of 255). It flickers from `turns` on, if some fall into every quarter of the time. Meanwhile somebody on foot walks
     * on by `pace` metres a second, and the camera of the builder turns by as many tenths of a radian.
     * Returns the share of those points, the worst pieces, a map of them over the darkened picture, and those pieces followed through `film` pictures.
     */
    async measure({ frames, swing, turns, worst, film, pace }) {
      const { scene, game } = window.__ns;
      const { body, yaw } = scene.walk;
      const { x, y, z } = body;
      const walks = game.view.mode === 'walk';
      const by = pace / rate;
      const go = (n) => {
        if (walks) body.place(x - Math.sin(yaw) * by * n, y, z - Math.cos(yaw) * by * n);
        else scene.orbit.yaw += by / 10;
        step();
      };
      held = true;
      // Get going first: the start is a jerk.
      for (let n = -20; n < 0; n++) (go(n), await rest());
      const every = frames / film;
      const shots = [];
      const seen = [];
      let matrix;
      let image;
      for (let n = 0; n < frames; n++) {
        go(n);
        image = look();
        const t = await traces(matrix);
        matrix = t.matrix;
        seen.push({ light: brightness(image), ...t });
        if (n % every === every - 1) shots.push(await createImageBitmap(image));
        await rest();
      }
      held = false;

      const { width, height, data } = image;
      const { w, h } = seen[0];
      const sum = new Float32Array(w * h);
      const life = new Uint8Array(w * h);
      const bad = new Uint8Array(w * h);
      /** Follows one point back, and tells `visit` where it was in every frame. */
      const follow = (cell, visit) => {
        let [px, py] = [((cell % w) + 0.5) * CELL, (Math.floor(cell / w) + 0.5) * CELL];
        for (let n = frames - 1; n >= 0; n--) {
          visit(n, px, py);
          const { back } = seen[n];
          const i = (Math.floor(py / CELL) * w + Math.floor(px / CELL)) * 4;
          const [dx, dy, was] = [back[i], back[i + 1], back[i + 2]];
          px -= dx;
          py -= dy;
          if (!n || !(px >= 2 && py >= 2 && px < width - 3 && py < height - 3)) return;
          const then = seen[n - 1].back;
          const j = (Math.floor(py / CELL) * w + Math.floor(px / CELL)) * 4;
          // Somebody else is there: the point was hidden.
          if (Math.abs(then[j + 3] / was - 1) > 0.05 && Math.hypot(then[j] - dx, then[j + 1] - dy) > 0.3) return;
        }
      };
      for (let cell = 0; cell < w * h; cell++) {
        let [last, way, count, when, total, alive] = [-1, 0, 0, 0, 0, 0];
        follow(cell, (n, px, py) => {
          const [x0, y0] = [Math.floor(px - 0.5), Math.floor(py - 0.5)];
          const [u, v] = [px - 0.5 - x0, py - 0.5 - y0];
          const { light } = seen[n];
          const p = y0 * width + x0;
          const now = ((light[p] * (1 - u) + light[p + 1] * u) * (1 - v) + (light[p + width] * (1 - u) + light[p + width + 1] * u) * v) / 64;
          alive++;
          const by = now - last;
          if (last < 0 || way * by > 0) last = now;
          else if (Math.abs(by) > swing) {
            if (way) (count++, (when |= 1 << Math.floor((n * 4) / frames)), (total += Math.abs(by)));
            way = Math.sign(by);
            last = now;
          }
        });
        life[cell] = alive;
        const quarters = 15 & ~((1 << Math.ceil(((frames - alive) * 4) / frames)) - 1);
        if (alive >= LIFE && count >= turns && (when & quarters) === quarters) {
          bad[cell] = 1;
          sum[cell] = total;
        }
      }

      const across = Math.ceil(width / TILE);
      const tiles = new Float32Array(across * Math.ceil(height / TILE));
      const pick = new Map();
      let [many, judged] = [0, 0];
      for (let cell = 0; cell < w * h; cell++) {
        const [cx, cy] = [(cell % w) * CELL, Math.floor(cell / w) * CELL];
        const k = Math.min(1, sum[cell] / (turns * swing * 6));
        if (life[cell] >= LIFE) judged++;
        if (bad[cell]) {
          many++;
          const t = Math.floor(cy / TILE) * across + Math.floor(cx / TILE);
          tiles[t] += sum[cell];
          if (!pick.has(t) || sum[pick.get(t)] < sum[cell]) pick.set(t, cell);
        }
        for (let v = 0; v < CELL; v++)
          for (let u = 0; u < CELL; u++) {
            const p = ((cy + v) * width + cx + u) * 4;
            // What was not in sight for long enough is grey.
            const dim = life[cell] >= LIFE ? 0.35 : 0.2;
            for (let c = 0; c < 3; c++) data[p + c] = bad[cell] ? [255, 220 * k, 40 * k][c] : data[p + c] * dim + (dim < 0.3 ? 12 : 0);
          }
      }
      const map = new OffscreenCanvas(width, height).getContext('2d');
      map.putImageData(image, 0, 0);
      const chosen = [];
      for (const t of [...pick.keys()].sort((a, b) => tiles[b] - tiles[a])) {
        const cell = pick.get(t);
        const [cx, cy] = [(cell % w) * CELL, Math.floor(cell / w) * CELL];
        if (chosen.length < worst && chosen.every((c) => Math.hypot(c.x - cx, c.y - cy) > TILE * 4)) chosen.push({ x: cx, y: cy, cell, sum: Math.round((tiles[t] * CELL * CELL) / TILE ** 2) });
      }
      map.strokeStyle = map.fillStyle = '#4cf';
      map.font = '20px sans-serif';
      chosen.forEach((c, i) => (map.strokeRect(c.x - TILE, c.y - TILE, TILE * 2, TILE * 2), map.fillText(i + 1, c.x + TILE + 4, c.y)));

      // The worst pieces, one row each, picture by picture.
      const [size, zoom] = [TILE * 2, 2];
      const strip = new OffscreenCanvas(film * size * zoom, Math.max(1, chosen.length * size * zoom)).getContext('2d');
      strip.imageSmoothingEnabled = false;
      chosen.forEach(({ cell }, i) =>
        follow(cell, (n, px, py) => {
          if (n % every === every - 1) strip.drawImage(shots[Math.floor(n / every)], Math.round(px) - TILE, Math.round(py) - TILE, size, size, Math.floor(n / every) * size * zoom, i * size * zoom, size * zoom, size * zoom);
        }),
      );
      return { share: many / Math.max(1, judged), judged: judged / (w * h), spots: chosen, map: await png(map.canvas), strip: chosen.length ? await png(strip.canvas) : null };
    },
  };
})();
