/** Runs in the page: cameras, paths and measurements for tools/bench.mjs, on top of probe.js and the game's `__ns`. */
(() => {
  const DT = 1 / 60;
  const { engine, scene, game, town, grid } = window.__ns;
  const { pipeline } = engine;
  const probe = window.__probe;
  const n = (v) => v.split(',').map(Number);

  /** Fixed cameras: `orbit` yaw,pitch,distance[,x,y,z]; `walk` x,y,z,yaw,pitch; `face`: a metre from somebody near x,z. */
  const VIEWS = {
    aerial300: { orbit: '0.9,0.5,300' },
    aerial190: { orbit: '0.9,0.42,190' },
    aerial130: { orbit: '0.9,0.42,130' },
    orbit60: { orbit: '2.2,0.35,60,10,10,-10' },
    orbit46: { orbit: '0.9,0.42,46' },
    roof: { orbit: '-0.6,0.16,26,4,30,4' },
    street: { walk: '-54.2,1.7,-9.4,-2.214,0.05' },
    lane: { walk: '7.4,1.7,-48.2,-2.214,0.05' },
    face: { face: '-54,-9' },
  };

  const smooth = (t) => t * t * (3 - 2 * t);
  const between = (points, t) => {
    const f = Math.min(points.length - 1.0001, Math.max(0, t) * (points.length - 1));
    const i = Math.floor(f);
    return points[i].map((v, k) => v + (points[i + 1][k] - v) * (f - i));
  };
  /** On foot through the stacks and the market street. */
  const WALK = [[-54.2, 1.7, -9.4, -2.214, 0.05], [-42, 1.7, 0.2, -2.0, 0.05], [-33.4, 1.7, 6.2, 2.498, 0.1], [-33.4, 1.7, 6.2, 4.2, 0.35], [7.4, 1.7, -48.2, -2.214, 0.05], [14, 1.7, -39, -2.4, 0.05], [20, 1.7, -31, -1.2, 0.3]];
  const PATHS = {
    orbit: (t) => place({ orbit: `${t * Math.PI * 2},0.45,${220 - 60 * Math.sin(t * Math.PI)}` }),
    zoom: (t) => place({ orbit: `0.9,${0.5 - 0.35 * smooth(t)},${300 * (12 / 300) ** smooth(t)},${-40 * smooth(t)},${6 - 2 * smooth(t)},${-4 * smooth(t)}` }),
    walk: (t) => place({ walk: between(WALK, t).join() }),
  };

  function place(v) {
    const { mode } = game.view;
    if (v.walk) {
      const [x, y, z, yaw = 0, pitch = 0] = n(v.walk);
      if (mode !== 'walk') game.visit();
      scene.walk.place(x, y, z, yaw);
      scene.walk.pitch = pitch;
    } else if (v.orbit) {
      if (mode === 'walk') game.build();
      const [yaw, pitch, distance, x = 0, y = 6, z = 0] = n(v.orbit);
      Object.assign(scene.orbit, { yaw, pitch, distance });
      scene.orbit.target.set(x, y, z);
      scene.orbit.snap();
    } else if (v.face) {
      const [x, z] = n(v.face);
      const t = scene.life.treads;
      const feet = Array.from({ length: t.length / 3 }, (_, i) => ({ x: t[i * 3], y: t[i * 3 + 1] + 1.6, z: t[i * 3 + 2] })).filter((p) => p.y > 1.2 && p.y < 2.4).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? { x, y: 1.6, z };
      place({ walk: `${feet.x + 0.7},${feet.y},${feet.z + 0.7},${Math.PI / 4},0` });
    }
  }

  const sorted = (a) => [...a].sort((x, y) => x - y);
  const at = (a, q) => sorted(a)[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
  const spread = (a) => ({ min: at(a, 0), p50: at(a, 0.5), p95: at(a, 0.95), max: at(a, 1) });

  // Who spends the main thread's time: every call below is timed, less what it calls that is timed itself.
  const cpu = new Map();
  const nest = [];
  const watch = (object, method, name) => {
    const own = object?.[method];
    if (typeof own !== 'function') return;
    object[method] = function (...a) {
      const t0 = performance.now();
      nest.push(0);
      try {
        return own.apply(this, a);
      } finally {
        const all = performance.now() - t0;
        const inner = nest.pop();
        if (nest.length) nest[nest.length - 1] += all;
        cpu.set(name, (cpu.get(name) ?? 0) + all - inner);
      }
    };
  };
  for (const k of ['lights', 'gi', 'fog', 'sky', 'water', 'weather', 'fleet', 'fieldLens', 'city']) watch(engine[k], 'update', k);
  watch(engine.lights.shadows, 'update', 'lamp shadows');
  watch(pipeline, 'render', 'pipeline');
  watch(pipeline.shadows, 'update', 'sun shadows');
  watch(scene.life, 'update', 'life');
  for (const k of ['traffic', 'parked', 'boats', 'people', 'drones', 'airship', 'animals']) watch(scene.life[k], 'update', `life.${k}`);
  watch(scene.sound, 'update', 'sound');
  watch(scene.formationView, 'update', 'formations');
  watch(scene.architecture, 'update', 'architecture');
  watch(scene, 'moveCamera', 'camera');
  watch(engine, 'frame', 'engine');
  watch(scene, 'update', 'scene');
  const renderer = engine.renderer;
  watch(renderer, 'render', 'three.render');
  watch(renderer, 'compute', 'three.compute');
  watch(scene.architecture, 'flush', 'edit: architecture');
  watch(scene.architecture, 'build', 'edit: room');
  watch(scene.formationView, 'rebuild', 'edit: formations');
  watch(scene.voxelizer, 'update', 'edit: voxels');
  watch(scene.sound, 'rebuild', 'edit: sound');
  watch(scene.shoreline, 'update', 'edit: shore');
  watch(scene, 'onEdits', 'edit: other');

  renderer.setAnimationLoop(null);
  const step = () => game.update(DT);
  const collect = async (frames, before = () => {}) => {
    const out = [];
    for (let i = 0; i < frames; i++) {
      before(i / Math.max(1, frames - 1), i);
      cpu.clear();
      const f = await probe.frame(step);
      f.systems = Object.fromEntries(cpu);
      f.crowd = await probe.crowd();
      out.push(f);
    }
    return out;
  };

  /** Mean without the tenth at either end. */
  const mean = (a) => {
    const cut = Math.floor(a.length / 10);
    const kept = sorted(a).slice(cut, a.length - cut);
    return kept.reduce((s, v) => s + v, 0) / kept.length;
  };
  /**
   * Equal passes of a frame together, as if nobody else used the GPU: what is left without the waiting, over how many times
   * longer work takes. Of passes shorter than the waiting nothing would be left: there the luckiest tenth had no company.
   */
  const byPass = (frames, crowd) => {
    const all = new Map();
    frames.forEach((f, i) => {
      for (const p of f.passes) {
        const e = all.get(p.name) ?? all.set(p.name, { ms: new Float64Array(frames.length), each: [], kind: p.kind }).get(p.name);
        e.ms[i] += p.ms ?? 0;
        e.each.push(p.ms ?? 0);
      }
    });
    return [...all]
      .map(([name, e]) => {
        const times = e.each.length / frames.length;
        return { name, times, ms: Math.max((mean(e.ms) - (e.kind === 'render' ? times * crowd.wait : 0)) / crowd[e.kind], at(e.each, 0.1) * times) };
      })
      .sort((a, b) => b.ms - a.ms);
  };
  const systems = (frames) => {
    const names = new Set(frames.flatMap((f) => Object.keys(f.systems)));
    return Object.fromEntries([...names].map((k) => [k, at(frames.map((f) => f.systems[k] ?? 0), 0.5)]).sort((a, b) => b[1] - a[1]));
  };
  const summary = (frames) => {
    const crowd = Object.fromEntries(['compute', 'render', 'wait', 'cpu'].map((k) => [k, mean(frames.map((f) => f.crowd[k]))]));
    const passes = byPass(frames, crowd);
    return {
      crowd,
      gpu: passes.reduce((s, p) => s + p.ms, 0),
      cpu: spread(frames.map((f) => f.cpu)),
      systems: systems(frames),
      uploaded: at(frames.map((f) => f.uploaded), 0.5),
      pipelines: frames.flatMap((f) => f.pipelines),
      passes,
    };
  };
  const counts = async () => {
    // Two frames, because the sea is mirrored every other one.
    const passes = [...(await probe.frame(step, { count: true })).passes, ...(await probe.frame(step, { count: true })).passes];
    const by = new Map();
    for (const p of passes) {
      const e = by.get(p.name) ?? by.set(p.name, { name: p.name, draws: 0, triangles: 0, instances: 0, by: {} }).get(p.name);
      for (const k of ['draws', 'triangles', 'instances']) e[k] += p[k] / 2;
      for (const [m, v] of Object.entries(p.by ?? {})) {
        const t = (e.by[m] ??= { draws: 0, triangles: 0, instances: 0 });
        for (const k of ['draws', 'triangles', 'instances']) t[k] += v[k] / 2;
      }
    }
    const list = [...by.values()].filter((e) => e.triangles > 100).sort((a, b) => b.triangles - a.triangles);
    return { draws: list.reduce((s, e) => s + e.draws, 0), triangles: list.reduce((s, e) => s + e.triangles, 0), counted: list };
  };

  const setup = (o) => {
    game.setHour(o.hour);
    game.setWeather(o.weather);
    engine.setQuality(o.quality);
    pipeline.pin(o.scale || pipeline.scale);
    engine.env.hour = o.hour;
    engine.env.weather = o.weather;
    engine.env.settle();
  };

  const settle = async (frames) => {
    for (let i = 0; i < frames; i++) {
      step();
      if (i % 4 === 3) await probe.device.queue.onSubmittedWorkDone();
    }
  };

  window.__bench = {
    setup,
    settle,
    place,
    PATHS,
    collect,
    counts,
    summary,
    views: Object.keys(VIEWS),
    async view(name, frames) {
      place(VIEWS[name]);
      await settle(40);
      const counted = await counts();
      return { ...summary(await collect(frames)), ...counted };
    },
    async path(name, frames) {
      PATHS[name](0);
      await settle(20);
      const f = await collect(frames, PATHS[name]);
      return { ...summary(f), worst: f.map((x, i) => ({ i, cpu: x.cpu, gpu: x.gpu, pipelines: x.pipelines.length, uploaded: x.uploaded, systems: x.systems })).sort((a, b) => b.cpu + b.gpu - a.cpu - a.gpu).slice(0, 4) };
    },
    /** Frame intervals as a player gets them: the display's clock, dynamic resolution, nothing instrumented. */
    async live(name, seconds) {
      const start = performance.now();
      const gaps = [];
      pipeline.pin(0);
      let last = start;
      while (last - start < seconds * 1000) {
        const now = await new Promise(requestAnimationFrame);
        PATHS[name](Math.min(1, (now - start) / 1000 / seconds));
        step();
        gaps.push(now - last);
        last = now;
      }
      const scale = pipeline.scale;
      return { gaps: spread(gaps.slice(5)), slow: gaps.slice(5).filter((g) => g > 25).length, frames: gaps.length, scale };
    },
    /** Rooms added and taken away around the city, one per frame: main-thread time of the call and of the frames after it. */
    async edits(count) {
      place(VIEWS.orbit60);
      await settle(20);
      const cells = [];
      for (let c = 0; c < grid.cellCount; c++) if (town.top(c) >= 1 && town.top(c) < 22 && Math.hypot(grid.centers[c * 2], grid.centers[c * 2 + 1]) < 70) cells.push(c);
      const apply = [];
      const bytes = [];
      const frames = [];
      const parts = {};
      const pipelines = [];
      const into = new Map();
      for (let i = 0; i < count; i++) {
        const cell = cells[(i * 7919) % cells.length];
        const level = town.top(cell) + 1;
        const to = town.get(cell, level - 1);
        cpu.clear();
        const t0 = performance.now();
        const before = probe.totals.uploaded;
        const earlier = new Map(probe.uploads);
        if (i % 3 === 2) town.undo();
        else town.apply([{ cell, level, to }]);
        apply.push(performance.now() - t0);
        for (const [k, v] of cpu) (parts[k] ??= []).push(v);
        for (let k = 0; k < 4; k++) {
          const f = await probe.frame(step);
          if (k === 0) {
            bytes.push(probe.totals.uploaded - before);
            for (const [name, sum] of probe.uploads) into.set(name, (into.get(name) ?? 0) + (sum - (earlier.get(name) ?? 0)) / count);
          }
          pipelines.push(...f.pipelines);
          frames.push(f.cpu + (k ? 0 : apply.at(-1)));
        }
      }
      return { apply: spread(apply), frame: spread(frames), bytes: spread(bytes), into: [...into].sort((a, b) => b[1] - a[1]).slice(0, 12), pipelines, parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, at(v, 0.5)])) };
    },
    async heap(frames) {
      const used = () => performance.memory?.usedJSHeapSize ?? 0;
      let sum = 0;
      let last = used();
      for (let i = 0; i < frames; i++) {
        step();
        const now = used();
        if (now > last) sum += now - last;
        last = now;
        if (i % 4 === 3) await probe.device.queue.onSubmittedWorkDone();
        last = used();
      }
      return sum / frames;
    },
    memory: () => ({ ...probe.memory(), heap: performance.memory?.usedJSHeapSize ?? 0, rooms: town.roomCount(), people: scene.life.people.people?.length ?? 0, props: engine.props.count }),
  };
})();
