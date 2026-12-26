import type { Ui } from './context';

const REST_MS = 4000;

/** Sets `data-rest` on the root while nobody points, presses or types. */
export function bindRest({ root, store }: Ui): void {
  let timer = 0;
  const wake = () => {
    if (root.dataset.rest !== undefined) delete root.dataset.rest;
    clearTimeout(timer);
    timer = window.setTimeout(() => (root.dataset.rest = ''), REST_MS);
  };
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(type, wake, { capture: true, passive: true });
  store.watch((v) => `${v.mode} ${v.tool} ${v.style} ${v.hue}`, wake);
}
