import type { GameView, Lesson } from '../../game';
import type { Ui } from '../core/context';
import { roomName } from './lens';
import { h, hex } from '../core/dom';

type Line = readonly [key: string, what: string];

const LINES: Record<GameView['device'], Record<Lesson, Line>> = {
  mouse: {
    platform: ['Click', 'the water to raise a platform'],
    room: ['Click', 'the platform to put a house on it'],
    higher: ['Click', 'a roof to build higher'],
    street: ['Drag', 'over the water to lay a street'],
    look: ['Right drag', 'to turn, wheel to come closer'],
    remove: ['Right click', 'takes a room away'],
  },
  touch: {
    platform: ['Tap', 'the water to raise a platform'],
    room: ['Tap', 'the platform to put a house on it'],
    higher: ['Tap', 'a roof to build higher'],
    street: ['Drag', 'over the water to lay a street'],
    look: ['Two fingers', 'turn and zoom'],
    remove: ['Erase', 'in the bar below takes rooms away'],
  },
  gamepad: {
    platform: ['A', 'raises a platform from the water'],
    room: ['A', 'puts a house on the platform'],
    higher: ['A', 'on a roof builds higher'],
    street: ['Hold A', 'over the water to lay a street'],
    look: ['Right stick', 'turns, triggers zoom'],
    remove: ['X', 'takes a room away'],
  },
};

/** One line above the palette: the control that helps right now, or else the room the pointer rests on. */
export function mountCoach(ui: Ui): void {
  const key = h('kbd');
  const text = h('span');
  const el = h('p.coach.plate.dock', { role: 'status' }, key, text);
  const place = h('span');
  const who = h('span.probe-who');
  const about = h('p.coach.plate.dock', { 'aria-hidden': 'true' }, place, who);
  ui.root.append(el, about);
  ui.store.watch((v) => (v.mode === 'build' && !v.uiHidden && !v.lens && v.lesson ? LINES[v.device][v.lesson] : null), (line) => {
    el.hidden = !line;
    if (line) [key.textContent, text.textContent] = line;
  });
  ui.store.watch((v) => (v.mode === 'build' && !v.uiHidden && !v.lens && !v.lesson ? v.probe : null), (p) => {
    about.hidden = !p;
    if (!p) return;
    place.textContent = roomName(p);
    who.hidden = !p.who;
    if (!p.who) return;
    who.textContent = `${p.who.name} ${p.who.happy ? 'lives here' : 'is restless here'}`;
    who.style.setProperty('--c', hex(p.who.color));
  });
}
