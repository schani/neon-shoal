/** Runs in the page after scenarios.js: what the main thread does per frame, for tools/cpu.mjs. */
(() => {
  const { game, town, grid, engine } = window.__ns;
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
  /** Milliseconds that the engine had of this frame. */
  let drawing = 0;
  const { frame } = engine;
  engine.frame = function (dt) {
    const start = performance.now();
    frame.call(this, dt);
    drawing = performance.now() - start;
  };
  /** Frames at the display's pace. `before(i)` may do something; its time counts. `sides`: two settings that take turns every four frames, A B B A. */
  const frames = async (count, sides, before = () => {}) => {
    const ms = [];
    const extra = [];
    const engine = [];
    const change = sides?.map((js) => new Function(js));
    for (let i = 0; i < count; i++) {
      await turn();
      if (change && i % 4 === 0) change[sideOf(i)]();
      const start = performance.now();
      before(i);
      const middle = performance.now();
      step();
      ms.push(performance.now() - start);
      extra.push(middle - start);
      engine.push(drawing);
      if (i % 3 === 2) await window.__probe.device.queue.onSubmittedWorkDone();
    }
    return { ms, extra, engine, side: ms.map((_, i) => sideOf(i)), pace: Array.from({ length: 9 }, pace).sort((a, b) => a - b)[4] };
  };
  const sideOf = (i) => [0, 1, 1, 0][(i >> 2) & 3];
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
    async measure(name, count, sides) {
      if (name === 'edits') {
        const cells = rooms();
        return frames(count, sides, (i) => {
          if (i % 4) return;
          const n = i / 4;
          const cell = cells[(n * 7919) % cells.length];
          const level = town.top(cell) + 1;
          if (n % 3 === 2) town.undo();
          else town.apply([{ cell, level, to: town.get(cell, level - 1) }]);
        });
      }
      const path = PATHS[name];
      return frames(count, sides, path ? (i) => path(i / (count - 1), count * DT) : undefined);
    },
  };
})();
