/** Runs in the page before the game: a screen of `__screen.hz` in place of the headless one, and what it would have shown. */
(() => {
  const screen = window.__screen;
  const { hz, queue } = screen;
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'));
  const beat = 1000 / hz;
  let asked = new Map();
  let ids = 0;
  window.requestAnimationFrame = (f) => (asked.set(++ids, f), ids);
  window.cancelAnimationFrame = (id) => void asked.delete(id);

  /** Frames as sent: when, how long the script took, when the GPU was through. */
  const frames = [];
  let first = 0;
  let under = 0;
  let turned = 0;
  let watched = false;
  let current = null;
  const device = () => window.__ns?.engine.renderer.backend.device;
  const tick = (t) => {
    first ||= t;
    const now = performance.now();
    // The next beat is already waiting in line.
    if (now > t + beat || !asked.size || screen.paused) return;
    if (under >= queue) return void turned++;
    const list = asked;
    asked = new Map();
    const { __ns } = window;
    const engine = __ns?.engine;
    if (engine && !watched) {
      watched = true;
      const [draw, { clock }] = [engine.frame, engine.pipeline];
      engine.frame = function (...a) {
        frames.push(current);
        draw.apply(this, a);
      };
      const end = clock.end.bind(clock);
      clock.end = () => {
        const f = current;
        return end().then((ms) => (f.gpu = ms));
      };
    }
    const f = (current = { t, script: 0, done: 0, gpu: 0 });
    for (const each of list.values()) each(t);
    f.script = performance.now() - now;
    if (frames.at(-1) !== f) return;
    f.scale = __ns?.engine.pipeline.scale;
    f.relief = __ns?.engine.pipeline.governor.relief;
    under++;
    (device()?.queue.onSubmittedWorkDone() ?? Promise.resolve()).then(() => {
      f.done = performance.now();
      under--;
    });
  };
  // A thread that sleeps keeps better time than setTimeout, and costs nothing.
  const sleeper = new Worker(URL.createObjectURL(new Blob([`const nap = new Int32Array(new SharedArrayBuffer(4)), from = performance.now(), base = performance.timeOrigin;
    for (let i = 1; ; i++) { const at = from + i * ${beat}, left = at - performance.now(); if (left > 0) Atomics.wait(nap, 0, 0, left); else if (left < -${beat}) continue; postMessage(base + at); }`])));
  sleeper.onmessage = ({ data }) => tick(data - performance.timeOrigin);

  const at = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
  /** Milliseconds from the GPU's last pass until the picture can be shown, spent by the browser. */
  const COMPOSE = 1;
  Object.assign(screen, {
    clear: () => void ((frames.length = 0), (turned = 0)),
    /** What was on the screen since `clear`. */
    async shown() {
      screen.paused = true;
      const list = frames.slice();
      while (list.some((f) => !f.done)) await new Promise((next) => setTimeout(next, 5));
      await new Promise((next) => setTimeout(next, 50));
      let last = -Infinity;
      const beats = list.map((f) => (last = Math.max(last + 1, Math.ceil((f.done + COMPOSE - first) / beat - 0.02))));
      const gaps = beats.slice(1).map((b, i) => b - beats[i]);
      const share = (test) => gaps.filter(test).length / gaps.length;
      const scales = list.map((f) => f.scale);
      const gpu = list.map((f) => f.gpu);
      const script = list.map((f) => f.script);
      return {
        fps: (gaps.length / (beats.at(-1) - beats[0])) * hz,
        gaps: [1, 2, 3].map((n) => share((g) => g === n)).concat(share((g) => g > 3)),
        /** Pictures that stay for longer or shorter than the one before. */
        uneven: share((g, i) => i && g !== gaps[i - 1]),
        longest: Math.max(...gaps) * beat,
        lag: at(list.map((f, i) => beats[i] * beat + first - f.t), 0.5),
        turned,
        scales: scales.filter((s, i) => i === 0 || s !== scales[i - 1]),
        relief: Math.max(...list.map((f) => f.relief)),
        gpu: [0.1, 0.5, 0.95].map((q) => at(gpu, q)),
        script: [0.5, 0.95, 1].map((q) => at(script, q)),
      };
    },
  });
})();
