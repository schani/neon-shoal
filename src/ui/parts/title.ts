import type { Ui } from '../core/context';
import { h } from '../core/dom';

/** The sign from the loading screen lights up over the living city, with one thing to press. */
export function mountTitle(ui: Ui): void {
  const { store, game } = ui;
  const sign = document.querySelector<HTMLElement>('#sign');
  const start = h('button.btn.main.start', { type: 'button', onclick: () => {
    game.uiSound('select');
    game.begin();
  } });
  const fresh = h('button.btn.quiet', { type: 'button', onclick: () => {
    game.uiSound('select');
    game.begin(true);
  } }, 'Start a new city');
  const el = h('section.title', { 'aria-label': 'Neon Shoal' }, sign, h('div.title-keys', {}, start, fresh));
  ui.root.append(el);
  store.watch((v) => v.canContinue, (on) => {
    start.textContent = on ? 'Continue' : 'Start building';
    fresh.hidden = !on;
  });
  store.watch((v) => v.mode === 'title', (on) => {
    el.hidden = !on;
  });
  ui.start = () => start.click();
}
