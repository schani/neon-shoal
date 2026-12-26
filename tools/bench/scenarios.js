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
  /** Points a metre apart around the city's centre through every sector, along streets, over water or roofs only where there is no other way. */
  const ROUND = 48;
  const round = () => {
    const { centers, neighbors, cellCount } = grid;
    const X = (c) => centers[c * 2];
    const Z = (c) => centers[c * 2 + 1];
    const price = (c) => (town.top(c) < 0 ? 3 : town.get(c, 1) || town.get(c, 2) ? 60 : 1);
    const cells = Array.from({ length: cellCount }, (_, c) => c);
    const stops = [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const far = (c) => Math.hypot(X(c) - ROUND * Math.cos(((i + 0.5) * Math.PI) / 3), Z(c) - ROUND * Math.sin(((i + 0.5) * Math.PI) / 3)) + (price(c) > 1 ? 30 : 0);
      return cells.reduce((a, c) => (far(c) < far(a) ? c : a));
    });
    const leg = (from, to) => {
      const cost = new Float64Array(cellCount).fill(Infinity);
      const back = new Int32Array(cellCount).fill(-1);
      const open = new Set([to]);
      cost[to] = 0;
      while (open.size) {
        const c = [...open].reduce((a, o) => (cost[o] < cost[a] ? o : a));
        if (c === from) break;
        open.delete(c);
        for (const n of neighbors.subarray(c * 4, c * 4 + 4)) {
          const sum = n < 0 ? Infinity : cost[c] + Math.hypot(X(c) - X(n), Z(c) - Z(n)) * price(n);
          if (sum < cost[n]) [cost[n], back[n]] = [sum, c], open.add(n);
        }
      }
      const out = [];
      for (let c = from; c !== to; c = back[c]) out.push([X(c), Z(c)]);
      return out;
    };
    let corners = stops.slice(1).flatMap((s, i) => leg(stops[i], s));
    for (let k = 0; k < 3; k++) corners = corners.map((p, i) => p.map((v, a) => (v * 2 + (corners[i - 1] ?? p)[a] + (corners[i + 1] ?? p)[a]) / 4));
    return corners.slice(1).flatMap((p, i) => {
      const q = corners[i];
      const steps = Math.max(1, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1])));
      return Array.from({ length: steps }, (_, k) => [0, 1].map((a) => q[a] + ((p[a] - q[a]) * k) / steps));
    });
  };
  /** Metres a second when running. */
  const RUN = 5.6;
  let points;
  /** Running that way. Every ten seconds one looks back over one's shoulder for two. */
  const run = (seconds) => {
    points ??= round();
    const at = (d) => points[Math.min(points.length - 1, Math.floor(d))].map((v, a) => v + ((points[Math.min(points.length - 1, Math.floor(d) + 1)][a] - v) * (d % 1)));
    const [x, z] = at(seconds * RUN);
    const [ax, az] = at(seconds * RUN + 4);
    const turned = (after) => Math.min(1, Math.max(0, ((seconds % 10) - after) * 4));
    const yaw = Math.atan2(x - ax, z - az) + Math.PI * (turned(6) - turned(8));
    if (seconds) {
      const { body } = scene.walk;
      body.place(x, Math.min(2.4, Math.max(1.6, body.y)), z);
      Object.assign(scene.walk, { yaw, pitch: 0.04 });
    } else place({ walk: [x, 1.62, z, yaw, 0.04].join() });
  };
  /** `t` from 0 to 1 within `seconds`. */
  const PATHS = {
    orbit: (t) => place({ orbit: `${t * Math.PI * 2},0.45,${220 - 60 * Math.sin(t * Math.PI)}` }, t > 0),
    zoom: (t) => place({ orbit: `0.9,${0.5 - 0.35 * smooth(t)},${300 * (12 / 300) ** smooth(t)},${-40 * smooth(t)},${6 - 2 * smooth(t)},${-4 * smooth(t)}` }, t > 0),
    walk: (t, seconds) => run(t * seconds),
    /** A street from four in the morning for a day and a night, dry, and for another two under clouds. */
    day: (t) => {
      if (!t) place(VIEWS.street);
      game.setHour((4 + t * 48) % 24);
      game.setWeather(t < 0.5 ? 'clear' : 'storm');
    },
    hours: (t) => {
      if (!t) place(VIEWS.street);
      game.setHour((4 + t * 24) % 24);
    },
  };

  /** `moving`: without a cut, as the player moves. */
  function place(v, moving = false) {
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
      if (!moving) scene.orbit.snap();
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
    /** Every step and full-screen pass on its own: the least it took in any of the frames. */
    async alone(name, frames, times) {
      place(VIEWS[name]);
      await settle(40);
      const least = new Map();
      for (let i = 0; i < frames; i++) {
        const { passes } = await probe.frame(step, { alone: times });
        const now = new Map();
        for (const p of passes) now.set(p.name, (now.get(p.name) ?? 0) + p.ms);
        for (const [k, ms] of now) least.set(k, Math.min(least.get(k) ?? Infinity, ms));
      }
      return [...least].sort((a, b) => b[1] - a[1]);
    },
    async path(name, frames) {
      PATHS[name](0, 1);
      await settle(20);
      const f = await collect(frames, (t) => PATHS[name](t, frames * DT));
      return { ...summary(f), worst: f.map((x, i) => ({ i, cpu: x.cpu, gpu: x.gpu, pipelines: x.pipelines.length, uploaded: x.uploaded, systems: x.systems })).sort((a, b) => b.cpu + b.gpu - a.cpu - a.gpu).slice(0, 4) };
    },
    /** Frame intervals as a player gets them: the display's clock, dynamic resolution, nothing instrumented. */
    async live(name, seconds) {
      pipeline.pin(0);
      PATHS[name](0, 1);
      await settle(60);
      const start = performance.now();
      const gaps = [];
      let last = start;
      while (last - start < seconds * 1000) {
        const now = await new Promise(requestAnimationFrame);
        PATHS[name](Math.min(1, Math.max(0, now - start) / 1000 / seconds), seconds);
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
    /** Every weather by day and night, houses that rise and a giant that comes and goes. Returns what was compiled since the first picture. */
    async play(frames) {
      for (const weather of ['clear', 'mist', 'drizzle', 'downpour', 'smog', 'storm']) {
        game.setWeather(weather);
        await this.path('hours', frames / 6);
      }
      await this.edits(60);
      const { cells } = scene.formations.find((f) => f.kind === 'crown');
      town.apply(cells.map((cell) => ({ cell, level: town.top(cell) + 1, to: town.get(cell, town.top(cell)) })));
      await settle(300);
      town.undo();
      await settle(300);
      return probe.late;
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
    /** What is held once the pictures under way are in: compressing them takes some more. */
    async memory() {
      for (let i = 0; i < 60 && (engine.pictures.active || engine.pictures.uploading); i++) await settle(20);
      return { ...probe.memory(), heap: performance.memory?.usedJSHeapSize ?? 0, rooms: town.roomCount(), people: scene.life.people.people?.length ?? 0, props: engine.props.count };
    },
  };
})();
