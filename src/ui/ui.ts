import type { GameApi } from '../game';
import type { Ui } from './core/context';
import { attr, h } from './core/dom';
import { Panels } from './core/panels';
import { bindShortcuts } from './core/shortcuts';
import { Store } from './core/store';
import { Tips } from './core/tips';
import { mountCoach } from './parts/coach';
import { mountHint } from './parts/hint';
import { mountHud } from './parts/hud';
import { mountLegend } from './parts/lens';
import { mountMoments } from './parts/moments';
import { mountPalette } from './parts/palette';
import { mountPhoto } from './parts/photo';
import { mountTitle } from './parts/title';
import { mountWalk } from './parts/walk';
import { mountWishes } from './parts/wishes';
import './styles/base.css';
import './styles/hud.css';
import './styles/palette.css';
import './styles/wishes.css';
import './styles/moments.css';
import './styles/drawer.css';
import './styles/modes.css';

/** Mounts the whole interface into `root` and keeps it in step with the game. */
export function mountUi(root: HTMLElement, game: GameApi): void {
  const live = h('div.live', { 'aria-live': 'polite' });
  const store = new Store(game);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const ui: Ui = {
    root,
    game,
    store,
    panels: new Panels(game, root),
    tips: new Tips(root),
    say: (text) => {
      live.textContent = text;
    },
    calm: () => store.view.settings.reducedMotion || still.matches,
    skipMoment: () => false,
    start: () => {},
    shoot: () => {},
  };
  root.append(live);
  root.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).matches('.field')) e.preventDefault();
  });

  mountHint(ui);
  mountWishes(ui);
  mountPalette(ui);
  mountHud(ui);
  mountLegend(ui);
  mountCoach(ui);
  mountMoments(ui);
  mountWalk(ui);
  mountPhoto(ui);
  mountTitle(ui);
  bindShortcuts(ui);

  store.watch((v) => v.mode, (mode) => {
    root.dataset.mode = mode;
    ui.panels.close(true);
    ui.tips.hide();
  });
  const calm = () => attr(document.documentElement, 'data-calm', ui.calm());
  store.watch((v) => v.settings.reducedMotion, calm);
  still.addEventListener('change', calm);
}
