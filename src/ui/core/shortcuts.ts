import { HUE_COUNT, STYLE_COUNT, type StyleId } from '../../model';
import type { Ui } from './context';

/** Keyboard shortcuts for everything that is a call on the game. Movement keys belong to the game itself. */
export function bindShortcuts(ui: Ui): void {
  const { game, store, panels } = ui;

  const build: Record<string, () => void> = {
    KeyB: () => game.setTool('build'),
    KeyX: () => game.setTool('erase'),
    KeyC: () => game.setTool('paint'),
    KeyF: () => game.showTown(),
    KeyV: () => game.visit(),
    KeyP: () => game.photoMode(),
    KeyG: () => panels.toggle('guide'),
    KeyL: () => panels.toggle('lens'),
    KeyT: () => panels.toggle('clock'),
    BracketLeft: () => game.setHue((store.view.hue + HUE_COUNT - 1) % HUE_COUNT),
    BracketRight: () => game.setHue((store.view.hue + 1) % HUE_COUNT),
  };
  for (let i = 0; i < STYLE_COUNT; i++) build[`Digit${i + 1}`] = () => game.setStyle(i as StyleId);

  const escape = () => {
    const { mode, uiHidden, lens } = store.view;
    if (panels.current) panels.close();
    else if (uiHidden) game.toggleUi();
    else if (mode === 'walk' || mode === 'photo') game.build();
    else if (mode === 'build' && lens) game.setLens(null);
    else if (mode === 'build' && !ui.skipMoment()) panels.open('menu');
  };

  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const typing = e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && e.target.type !== 'range');
    if (e.code === 'Escape') {
      escape();
      e.preventDefault();
      return;
    }
    if (typing || e.altKey) return;
    const { mode } = store.view;
    if (e.ctrlKey || e.metaKey) {
      if (mode !== 'build') return;
      if (e.code === 'KeyY' || (e.code === 'KeyZ' && e.shiftKey)) game.redo();
      else if (e.code === 'KeyZ') game.undo();
      else return;
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    const pressing = e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement;
    if (e.code === 'KeyH' && mode !== 'title') game.toggleUi();
    else if (e.code === 'Enter' && !pressing && mode === 'photo') ui.shoot();
    else if (e.code === 'Enter' && !pressing && mode === 'title') ui.start();
    else if (mode === 'build' && build[e.code]) build[e.code]!();
    else return;
    e.preventDefault();
  });
}
