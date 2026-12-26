/** Runs in the page before the game, for tools/start.mjs: notes when things happen, and changes nothing. */
(() => {
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'));
  const marks = [];
  const pipelines = [];
  const tasks = [];
  const { setProperty } = CSSStyleDeclaration.prototype;
  CSSStyleDeclaration.prototype.setProperty = function (name, value, ...more) {
    if (name === '--boot') marks.push([`${Math.round(value * 100)} %`, performance.now()]);
    return setProperty.call(this, name, value, ...more);
  };
  const { mark } = performance;
  performance.mark = function (name, ...more) {
    marks.push([name, performance.now()]);
    return mark.call(this, name, ...more);
  };
  for (const kind of ['Render', 'Compute']) {
    const [now, later] = [`create${kind}Pipeline`, `create${kind}PipelineAsync`];
    const own = { now: GPUDevice.prototype[now], later: GPUDevice.prototype[later] };
    const name = (d) => (d.label || d.compute?.entryPoint || '?').replace(/^(render|compute)Pipeline_(compute_)?/, '').replace(/_\d+$/, '');
    GPUDevice.prototype[now] = function (d) {
      const from = performance.now();
      const made = own.now.call(this, d);
      pipelines.push({ name: `${name(d)}, at once`, from, to: performance.now() });
      return made;
    };
    GPUDevice.prototype[later] = function (d) {
      const p = { name: name(d), from: performance.now(), to: Infinity };
      pipelines.push(p);
      return own.later.call(this, d).finally(() => (p.to = performance.now()));
    };
  }
  new PerformanceObserver((list) => list.getEntries().forEach((e) => tasks.push({ at: e.startTime, ms: e.duration }))).observe({ type: 'longtask', buffered: true });
  let ready = 0;
  addEventListener('DOMContentLoaded', () => new MutationObserver(() => document.body.dataset.ready && (ready ||= performance.now())).observe(document.body, { attributes: true }));
  window.__start = () => ({ epoch: performance.timeOrigin, ready, marks, pipelines: pipelines.filter((p) => p.from < ready), tasks: tasks.filter((t) => t.at < ready) });
})();
