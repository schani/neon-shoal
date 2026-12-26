/**
 * Runs in the page before the game: watches the WebGPU API itself, so that it sees every pass whoever issues it.
 * window.__probe.frame(fn, { count }) runs one frame and resolves to its passes, uploads and pipelines.
 */
(() => {
  // A script must never take the real cursor, even from a headless browser.
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'));

  const PASSES = 256;
  const labels = new WeakMap();
  const memory = { buffers: 0, textures: 0, largest: new Map() };
  const totals = { pipelines: 0, uploaded: 0 };
  /** Bytes uploaded so far by what they went to. */
  const uploads = new Map();
  const upload = (to, bytes) => {
    totals.uploaded += bytes;
    const name = to.label || `${(to.size / 1024) | 0} KB buffer`;
    uploads.set(name, (uploads.get(name) ?? 0) + bytes);
  };
  /** Names of every pipeline made so far. */
  const compiled = [];
  const nameOf = (p) => (p.label || '?').replace(/^(render|compute)Pipeline_(compute_)?/, '').replace(/_\d+$/, '');
  /** Shaders written and pipelines compiled while somebody sees the picture. Each is a hitch. */
  const late = { shaders: [], pipelines: [] };
  let ns;
  const seen = () => document.body?.dataset.ready && !ns.engine.hidden;
  Object.defineProperty(window, '__ns', {
    get: () => ns,
    set(v) {
      ns = v;
      ns.engine.renderer.debug.onNodeBuilderCreated = (_, { object, material, name }) => seen() && late.shaders.push(object ? `${object.name || object.parent?.name || object.type}/${material.name || material.type}` : name);
    },
  });
  /** What the game's own render targets are for. */
  const TARGETS = { 'output×5/Scene depth': 'OPAQUE', 'output×2/Scene depth': 'TRANSPARENT', 'output/Depth behind': 'Air', output: 'MIRROR', '/Lamp shadows': 'LAMP SHADOWS', '/Lamp shadows, still': 'LAMP SHADOWS', '/Shadow city': 'SUN SHADOWS', '/Shadow focus': 'SUN SHADOWS' };
  let device = null;
  let queries = null;
  let frame = null;

  const patch = (proto, name, make) => {
    const original = proto[name];
    proto[name] = make(original);
  };

  patch(GPUAdapter.prototype, 'requestDevice', (request) => async function (d = {}) {
    const features = new Set(d.requiredFeatures ?? []);
    if (this.features.has('timestamp-query')) features.add('timestamp-query');
    device = await request.call(this, { ...d, requiredFeatures: [...features] });
    if (features.has('timestamp-query')) queries = device.createQuerySet({ type: 'timestamp', count: PASSES * 2 });
    return device;
  });

  const block = (format) => {
    if (/^bc[14]/.test(format)) return [4, 8];
    if (/^bc|^astc/.test(format)) return [4, 16];
    const channels = /^rgba|^bgra/.test(format) ? 4 : /^rg(?!b)/.test(format) ? 2 : 1;
    if (/^rgb10a2|^rg11b10|^rgb9e5|^depth24|^depth32float$/.test(format)) return [1, 4];
    if (/^depth16/.test(format)) return [1, 2];
    return [1, (channels * Number(/\d+/.exec(format)?.[0] ?? 8)) / 8];
  };
  const textureBytes = (t) => {
    const [side, bytes] = block(t.format);
    let sum = 0;
    for (let m = 0; m < t.mipLevelCount; m++) {
      const w = Math.max(1, t.width >> m);
      const h = Math.max(1, t.height >> m);
      const layers = t.dimension === '3d' ? Math.max(1, t.depthOrArrayLayers >> m) : t.depthOrArrayLayers;
      sum += Math.ceil(w / side) * Math.ceil(h / side) * bytes * layers;
    }
    return sum * t.sampleCount;
  };
  const track = (kind, object, bytes) => {
    memory[kind] += bytes;
    const size = kind === 'buffers' ? `${bytes} bytes` : `${object.format} ${object.width}×${object.height}×${object.depthOrArrayLayers}`;
    const key = `${kind === 'buffers' ? 'buffer' : 'texture'} ${object.label || size}`;
    memory.largest.set(key, (memory.largest.get(key) ?? 0) + bytes);
    const destroy = object.destroy.bind(object);
    let alive = true;
    object.destroy = () => {
      if (alive) {
        memory[kind] -= bytes;
        memory.largest.set(key, memory.largest.get(key) - bytes);
      }
      alive = false;
      destroy();
    };
  };
  patch(GPUDevice.prototype, 'createBuffer', (create) => function (d) {
    const usage = d.usage & GPUBufferUsage.INDIRECT ? d.usage | GPUBufferUsage.COPY_SRC : d.usage;
    const b = create.call(this, { ...d, usage });
    track('buffers', b, d.size);
    if (d.mappedAtCreation) totals.uploaded += d.size;
    return b;
  });
  patch(GPUDevice.prototype, 'createTexture', (create) => function (d) {
    const t = create.call(this, d);
    track('textures', t, textureBytes(t));
    return t;
  });
  patch(GPUTexture.prototype, 'createView', (create) => function (d) {
    const v = create.call(this, d);
    labels.set(v, { name: this.label, width: this.width, height: this.height });
    return v;
  });
  for (const name of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync'])
    patch(GPUDevice.prototype, name, (create) => function (d) {
      if (d.label === 'probe') return create.call(this, d);
      totals.pipelines++;
      compiled.push(nameOf(d));
      if (seen()) late.pipelines.push(nameOf(d));
      return create.call(this, d);
    });
  patch(GPUQueue.prototype, 'writeBuffer', (write) => function (b, at, data, offset = 0, size) {
    const unit = data.BYTES_PER_ELEMENT ?? 1;
    upload(b, size === undefined ? data.byteLength - offset * unit : size * unit);
    return size === undefined ? write.call(this, b, at, data, offset) : write.call(this, b, at, data, offset, size);
  });

  patch(GPUQueue.prototype, 'writeTexture', (write) => function (to, data, layout, size) {
    const [side, bytes] = block(to.texture.format);
    const { width, height = 1, depthOrArrayLayers = 1 } = Array.isArray(size) ? { width: size[0], height: size[1], depthOrArrayLayers: size[2] } : size;
    upload(to.texture, Math.ceil(width / side) * Math.ceil(height / side) * depthOrArrayLayers * bytes);
    return write.call(this, to, data, layout, size);
  });

  /** Steps that give the same whenever they run, and may run many times over to be timed well. */
  const PURE = /^(Air|Temporal|Develop|Occlusion|Reflection|Lamps|Motion|Depth of field|Glare|Streak|Lens|Local|fog)/;

  const stamp = (kind, d) => {
    if (!frame || frame.passes.length >= PASSES) return [d, null];
    const i = frame.passes.length;
    const p = { kind, names: new Set(), draws: 0, triangles: 0, instances: 0, dispatches: 0, target: '', indirect: [] };
    frame.passes.push(p);
    if (queries && !frame.count) d = { ...d, timestampWrites: { querySet: queries, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } };
    return [d, p];
  };

  patch(GPUCommandEncoder.prototype, 'beginRenderPass', (begin) => function (d) {
    const colors = [...(d.colorAttachments ?? [])].filter(Boolean);
    const [made, p] = stamp('render', { label: d.label, colorAttachments: d.colorAttachments, depthStencilAttachment: d.depthStencilAttachment, occlusionQuerySet: d.occlusionQuerySet, timestampWrites: d.timestampWrites });
    const pass = p && frame.alone && (!d.depthStencilAttachment || (colors.length === 1 && d.depthStencilAttachment.depthLoadOp === 'clear')) ? again((first, last) => begin.call(this, { ...made, timestampWrites: whole(made.timestampWrites, first, last) }), frame.alone, p) : begin.call(this, made);
    if (p) {
      const depth = d.depthStencilAttachment && labels.get(d.depthStencilAttachment.view);
      const color = colors[0] && labels.get(colors[0].view);
      p.target = [color?.name, colors.length > 1 ? `×${colors.length}` : '', depth?.name && `/${depth.name}`].filter(Boolean).join('');
      p.pixels = (color ?? depth)?.width * (color ?? depth)?.height || 0;
      watch(this, pass, p);
    }
    return pass;
  });
  /** What the first and the last of several passes write of the time that all of them take. */
  const whole = (t, first, last) => t && (first || last) ? { querySet: t.querySet, ...(first && { beginningOfPassWriteIndex: t.beginningOfPassWriteIndex }), ...(last && { endOfPassWriteIndex: t.endOfPassWriteIndex }) } : undefined;
  const CALLS = ['setPipeline', 'setBindGroup', 'setVertexBuffer', 'setIndexBuffer', 'setViewport', 'setScissorRect', 'setBlendConstant', 'setStencilReference', 'draw', 'drawIndexed', 'drawIndirect', 'drawIndexedIndirect', 'executeBundles'];
  /** A render pass that is noted down, and at its end drawn `times` over if it is all pure steps. */
  const again = (begin, times, p) => {
    const calls = [];
    const pass = Object.fromEntries(CALLS.map((k) => [k, (...a) => calls.push([k, a])]));
    pass.end = () => {
      p.times = [...p.names].every((n) => PURE.test(n)) ? times : 1;
      for (let i = 0; i < p.times; i++) {
        const real = begin(i === 0, i === p.times - 1);
        for (const [k, a] of calls) real[k](...a);
        real.end();
      }
    };
    return pass;
  };
  patch(GPUCommandEncoder.prototype, 'beginComputePass', (begin) => function (d = {}) {
    if (frame?.alone) {
      // Every step in a pass of its own.
      const groups = [];
      let pipeline;
      const step = (k) => (...a) => {
        const [made, p] = stamp('compute', { label: d.label });
        const pass = begin.call(this, made);
        pass.setPipeline(pipeline);
        groups.forEach((g, i) => g && pass.setBindGroup(i, ...g));
        const n = PURE.test(nameOf(pipeline)) ? frame.alone : 1;
        for (let i = 0; i < n; i++) pass[k](...a);
        pass.end();
        if (p) Object.assign(p, { times: n, dispatches: 1 }).names.add(nameOf(pipeline));
      };
      return { setPipeline: (p) => (pipeline = p), setBindGroup: (i, ...g) => (groups[i] = g), dispatchWorkgroups: step('dispatchWorkgroups'), dispatchWorkgroupsIndirect: step('dispatchWorkgroupsIndirect'), end() {} };
    }
    const [made, p] = stamp('compute', { label: d.label, timestampWrites: d.timestampWrites });
    const pass = begin.call(this, made);
    if (p) watch(this, pass, p);
    return pass;
  });

  const watch = (encoder, pass, p) => {
    let material = '';
    const by = (p.by = {});
    const add = (triangles, instances) => {
      p.draws++;
      p.triangles += triangles * instances;
      p.instances += instances;
      const m = (by[material] ??= { draws: 0, triangles: 0, instances: 0 });
      m.draws++;
      m.triangles += triangles * instances;
      m.instances += instances;
    };
    const own = (name, fn) => {
      const original = pass[name]?.bind(pass);
      if (original) pass[name] = (...a) => (fn(...a), original(...a));
    };
    own('setPipeline', (pipeline) => p.names.add((material = nameOf(pipeline))));
    own('draw', (n, i = 1) => add(n / 3, i));
    own('drawIndexed', (n, i = 1) => add(n / 3, i));
    const indirect = (indexed) => (buffer, offset) => {
      p.draws++;
      (by[material] ??= { draws: 0, triangles: 0, instances: 0 }).draws++;
      if (frame?.count) p.indirect.push({ buffer, offset, material, indexed });
    };
    own('drawIndirect', indirect(false));
    own('drawIndexedIndirect', indirect(true));
    own('dispatchWorkgroups', () => p.dispatches++);
    const end = pass.end.bind(pass);
    pass.end = () => {
      end();
      if (!p.indirect.length) return;
      // The arguments are written anew for every view, so keep what this pass saw.
      const copies = new Map();
      for (const i of p.indirect)
        if (!copies.has(i.buffer)) {
          const copy = device.createBuffer({ label: 'probe', size: i.buffer.size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
          encoder.copyBufferToBuffer(i.buffer, 0, copy, 0, i.buffer.size);
          copies.set(i.buffer, copy);
        }
      p.copies = copies;
    };
  };

  const settle = async (p) => {
    if (p.copies) {
      const words = new Map();
      for (const [from, copy] of p.copies) {
        await copy.mapAsync(GPUMapMode.READ);
        words.set(from, new Uint32Array(copy.getMappedRange().slice(0)));
        copy.destroy();
      }
      for (const { buffer, offset, material } of p.indirect) {
        const [count, instances] = words.get(buffer).subarray(offset / 4);
        const m = p.by[material];
        m.triangles += (count / 3) * instances;
        m.instances += instances;
        p.triangles += (count / 3) * instances;
        p.instances += instances;
      }
    }
    const one = p.names.size === 1 ? [...p.names][0] : '';
    p.name = p.kind === 'compute' ? `[${[...p.names].join('+')}]` : p.draws === 1 && one && p.target !== 'output/Scene depth' ? one : (TARGETS[p.target] ?? p.target) || 'unnamed';
    return { kind: p.kind, name: p.name, draws: p.draws, triangles: Math.round(p.triangles), instances: p.instances, pixels: p.pixels, by: p.by };
  };

  /** Run one frame. With `count`, draws are counted and nothing is timed. With `alone`, every step gets a pass of its own and pure ones run so many times. */
  const run = async (fn, { count = false, alone = 0 } = {}) => {
    frame = { passes: [], count, alone };
    const before = { ...totals };
    const t0 = performance.now();
    fn();
    const cpu = performance.now() - t0;
    const { passes } = frame;
    let read = null;
    if (queries && !count && passes.length) {
      const size = passes.length * 16;
      const resolve = device.createBuffer({ label: 'probe', size, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      read = device.createBuffer({ label: 'probe', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const encoder = device.createCommandEncoder();
      frame = null;
      encoder.resolveQuerySet(queries, 0, passes.length * 2, resolve, 0);
      encoder.copyBufferToBuffer(resolve, 0, read, 0, size);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      resolve.destroy();
    }
    frame = null;
    const out = { cpu, gpu: 0, uploaded: totals.uploaded - before.uploaded, pipelines: compiled.slice(before.pipelines), passes: [] };
    for (const p of passes) out.passes.push(await settle(p));
    if (read) {
      const t = new BigInt64Array(read.getMappedRange());
      const zero = t[0];
      const at = Array.from(t, (v) => Number(v - zero) / 1e6);
      read.unmap();
      read.destroy();
      // Passes overlap on a tiling GPU: each is charged for the time after the one before it ended.
      let clock = -Infinity;
      out.passes.forEach((p, i) => {
        const [from, to] = [at[i * 2], at[i * 2 + 1]];
        p.ms = Math.max(0, to - Math.max(clock, from)) / (passes[i].times ?? 1);
        clock = Math.max(clock, to);
        out.gpu += p.ms;
      });
    }
    return out;
  };

  /** Milliseconds that `KNOWN` takes a million times on an M2 Max with nobody else on its GPU, as compute and as pixels. */
  const ALONE = { compute: 16.8, render: 10.8 };
  const KNOWN = `fn known(p: vec2f) -> vec4f {
      var a = vec4f(p.x, 1, 2, 3); var b = vec4f(0.3, p.y, 0.1, 0.7); var c = vec4f(p.x * 0.1); var d = c + 1;
      for (var i = 0; i < 1216; i++) { a = fma(a, b, c); b = fma(b, c, d); c = fma(c, d, a); d = fma(d, a, b); }
      return a + b + c + d;
    }
    @group(0) @binding(0) var<storage, read_write> o: array<vec4f>;
    @compute @workgroup_size(64) fn compute(@builtin(global_invocation_id) g: vec3u) { let k = known(vec2f(g.xy)); if (k.x == 1.2345) { o[0] = k; } }
    @group(0) @binding(1) var t: texture_2d<f32>;
    @vertex fn corners(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2 - 1, 0, 1); }
    @fragment fn work(@builtin(position) p: vec4f) -> @location(0) vec4f { return known(p.xy) + textureLoad(t, vec2i(0), 0); }
    @fragment fn nothing(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(t, vec2i(0), 0); }`;
  const LINKS = 8;
  let known = null;
  /** The same for one of the CPU's fast cores: a million steps of four cycles, each needing the one before, at 3.6 GHz. */
  const STEPS_ALONE = 1.1;
  const steps = () => {
    const start = performance.now();
    let x = 1;
    for (let i = 0; i < 1e6; i++) x = (Math.imul(x, 48271) + i) | 0;
    return x === 0 ? 0 : performance.now() - start;
  };
  /**
   * What the others on the machine do to us just now. `compute`, `render`, `cpu`: how many times longer than alone work of known size
   * takes. `wait`: milliseconds a render pass waits for its turn, whatever it draws, from a chain of passes that draw nothing.
   */
  const crowd = async () => {
    if (!known) {
      const module = device.createShaderModule({ code: KNOWN });
      const target = (side) => device.createTexture({ label: 'probe', size: [side, side], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }).createView();
      const draw = (entryPoint) => device.createRenderPipeline({ label: 'probe', layout: 'auto', vertex: { module }, fragment: { module, entryPoint, targets: [{ format: 'rgba8unorm' }] } });
      const group = (pipeline, binding, resource) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding, resource }] });
      const compute = device.createComputePipeline({ label: 'probe', layout: 'auto', compute: { module } });
      const [work, nothing, large, small] = [draw('work'), draw('nothing'), target(1024), [target(8), target(8)]];
      known = [
        [large, work, group(work, 1, small[0])],
        ...Array.from({ length: LINKS }, (_, i) => [small[i % 2], nothing, group(nothing, 1, i ? small[1 - (i % 2)] : large)]),
      ];
      known.compute = [compute, group(compute, 0, { buffer: device.createBuffer({ label: 'probe', size: 16, usage: GPUBufferUsage.STORAGE }) })];
    }
    const send = (record) =>
      run(() => {
        const encoder = device.createCommandEncoder();
        record(encoder);
        device.queue.submit([encoder.finish()]);
      });
    // One after the other: passes of both kinds run side by side.
    const [work] = (
      await send((encoder) => {
        const pass = encoder.beginComputePass();
        pass.setPipeline(known.compute[0]);
        pass.setBindGroup(0, known.compute[1]);
        pass.dispatchWorkgroups(1024, 16);
        pass.end();
      })
    ).passes;
    const [large, ...links] = (
      await send((encoder) => {
        for (const [view, pipeline, group] of known) {
          const link = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
          link.setPipeline(pipeline);
          link.setBindGroup(0, group);
          link.draw(3);
          link.end();
        }
      })
    ).passes;
    const wait = links.reduce((s, p) => s + p.ms, 0) / LINKS;
    return { compute: Math.max(1, work.ms / ALONE.compute), render: Math.max(1, (large.ms - wait) / ALONE.render), wait, cpu: steps() / STEPS_ALONE };
  };

  window.__probe = {
    frame: run,
    crowd,
    totals,
    compiled,
    late,
    uploads,
    memory: (most = 25) => ({
      buffers: memory.buffers,
      textures: memory.textures,
      largest: [...memory.largest].sort((a, b) => b[1] - a[1]).slice(0, most),
    }),
    get device() {
      return device;
    },
  };
})();
