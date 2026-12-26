/** Instead of probe.js where the main thread is measured: nothing is wrapped, so the profile shows the game alone. */
(() => {
  // A script must never take the real cursor, even from a headless browser.
  Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'));
  window.__probe = {
    plain: true,
    get device() {
      return window.__ns.engine.renderer.backend.device;
    },
  };
})();
