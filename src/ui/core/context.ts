import type { GameApi, GameView } from '../../game';
import type { IconName } from '../art/icons';
import { h, icon } from './dom';
import type { Panels } from './panels';
import type { Store } from './store';
import type { Tip, Tips } from './tips';

/** What every part of the interface is given. */
export interface Ui {
  root: HTMLElement;
  game: GameApi;
  store: Store;
  panels: Panels;
  tips: Tips;
  /** Reads a line out to screen readers. */
  say(text: string): void;
  /** No movement: chosen in the settings or by the system. */
  calm(): boolean;
  /** Dismisses the announcement on screen; false when there was none. */
  skipMoment(): boolean;
  /** Presses the title's main button. */
  start(): void;
  /** Presses the shutter. */
  shoot(): void;
}

interface KeySpec {
  icon: IconName;
  tip: Tip;
  class?: string;
  onclick?: () => void;
}

/** Square pictogram button. */
export function iconKey(ui: Ui, { icon: name, tip, class: cls = '', onclick }: KeySpec): HTMLButtonElement {
  const el = h('button.key', { type: 'button', 'aria-label': tip.title, 'aria-keyshortcuts': tip.key ?? null }, icon(name));
  if (cls) el.classList.add(...cls.split(' '));
  if (onclick) {
    el.addEventListener('click', () => {
      ui.game.uiSound('select');
      onclick();
    });
  }
  hoverSound(ui, el);
  ui.tips.attach(el, () => tip);
  return el;
}

export function hoverSound(ui: Ui, el: HTMLElement): void {
  el.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'mouse') ui.game.uiSound('hover');
  });
}

/** Shows `el` only in the given modes. */
export function onlyIn(ui: Ui, el: HTMLElement, ...modes: GameView['mode'][]): void {
  ui.store.watch(
    (v) => modes.includes(v.mode) && !v.uiHidden,
    (on) => {
      el.hidden = !on;
    },
  );
}
