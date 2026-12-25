import type { GameView, Lesson } from '../../game';
import type { Ui } from '../core/context';
import { h } from '../core/dom';

type Line = readonly [key: string, what: string];

const LINES: Record<GameView['device'], Record<Lesson, Line>> = {
  mouse: {
    platform: ['Click', 'the water to raise a platform'],
    room: ['Click', 'the platform to put a house on it'],
    higher: ['Click', 'a roof to build higher'],
    street: ['Drag', 'over the water to lay more platform'],
    look: ['Right drag', 'to turn, wheel to come closer'],
    remove: ['Right click', 'takes a room away'],
  },
  touch: {
    platform: ['Tap', 'the water to raise a platform'],
    room: ['Tap', 'the platform to put a house on it'],
    higher: ['Tap', 'a roof to build higher'],
    street: ['Drag', 'over the water to lay more platform'],
    look: ['Two fingers', 'turn and zoom'],
    remove: ['Erase', 'in the bar below takes rooms away'],
  },
  gamepad: {
    platform: ['A', 'raises a platform from the water'],
    room: ['A', 'puts a house on the platform'],
    higher: ['A', 'on a roof builds higher'],
    street: ['Hold A', 'over the water to lay more platform'],
    look: ['Right stick', 'turns, triggers zoom'],
    remove: ['X', 'takes a room away'],
  },
};

/** One line above the palette: the control that helps right now. */
export function mountCoach(ui: Ui): void {
  const key = h('kbd');
  const text = h('span');
  const el = h('p.coach.plate.dock', { role: 'status' }, key, text);
  ui.root.append(el);
  ui.store.watch((v) => (v.mode === 'build' && !v.uiHidden && !v.lens && v.lesson ? LINES[v.device][v.lesson] : null), (line) => {
    el.hidden = !line;
    if (line) [key.textContent, text.textContent] = line;
  });
}
