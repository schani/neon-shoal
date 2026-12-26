/** Runs in the page after scenarios.js: what the main thread does per frame, for tools/cpu.mjs. */
(() => {
  const { game, town, grid } = window.__ns;
  const { place, PATHS, VIEWS, settle } = window.__bench;
  const DT = 1 / 60;
  const step = () => game.update(DT);
  /** Milliseconds of a million dependent steps: how fast the core is just now. */
  const pace = () => {
    const start = performance.now();
    let x = 1;
    for (let i = 0; i < 1e6; i++) x = (Math.imul(x, 48271) + i) | 0;
    return x === 0 ? 0 : performance.now() - start;
  };
  for (let i = 0; i < 20; i++) pace();
  const turn = () => new Promise(requestAnimationFrame);
  /** Frames at the display's pace. `before(i)` may do something; its time counts. */
  const frames = async (count, before = () => {}) => {
    const ms = [];
    const extra = [];
    for (let i = 0; i < count; i++) {
      await turn();
      const start = performance.now();
      before(i);
      const middle = performance.now();
      step();
      ms.push(performance.now() - start);
      extra.push(middle - start);
      if (i % 3 === 2) await window.__probe.device.queue.onSubmittedWorkDone();
    }
    return { ms, extra, pace: Array.from({ length: 9 }, pace).sort((a, b) => a - b)[4] };
  };
  const rooms = () => {
    const cells = [];
    for (let c = 0; c < grid.cellCount; c++) if (town.top(c) >= 1 && town.top(c) < 22 && Math.hypot(grid.centers[c * 2], grid.centers[c * 2 + 1]) < 70) cells.push(c);
    return cells;
  };
  window.__thread = {
    async ready(name) {
      if (name === 'edits') place(VIEWS.orbit60);
      else if (PATHS[name]) PATHS[name](0, 1);
      else place(VIEWS[name]);
      await settle(60);
    },
    async measure(name, count) {
      if (name === 'edits') {
        const cells = rooms();
        return frames(count, (i) => {
          if (i % 4) return;
          const n = i / 4;
          const cell = cells[(n * 7919) % cells.length];
          const level = town.top(cell) + 1;
          if (n % 3 === 2) town.undo();
          else town.apply([{ cell, level, to: town.get(cell, level - 1) }]);
        });
      }
      const path = PATHS[name];
      return frames(count, path ? (i) => path(i / (count - 1), count * DT) : undefined);
    },
  };
})();
