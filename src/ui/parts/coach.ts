import type { GameView, Lesson } from '../../game';
import type { Ui } from '../core/context';
import { attr, h, hex } from '../core/dom';
import { roomName } from './lens';

type Line = readonly [key: string, what: string];

const LINES: Record<GameView['device'], Record<Lesson, Line>> = {
  mouse: {
    platform: ['Click', 'the water to raise a platform'],
    room: ['Click', 'the platform to put a house on it'],
    higher: ['Click', 'a roof to build higher'],
    alley: ['Drag', 'away from the street to lay a second one'],
    street: ['Drag', 'over the water to lay a street'],
    look: ['Right drag', 'to turn, wheel to come closer'],
    remove: ['Right click', 'takes a room away'],
  },
  touch: {
    platform: ['Tap', 'the water to raise a platform'],
    room: ['Tap', 'the platform to put a house on it'],
    higher: ['Tap', 'a roof to build higher'],
    alley: ['Drag', 'away from the street to lay a second one'],
    street: ['Drag', 'over the water to lay a street'],
    look: ['Two fingers', 'turn and zoom'],
    remove: ['Erase', 'in the bar below takes rooms away'],
  },
  gamepad: {
    platform: ['A', 'raises a platform from the water'],
    room: ['A', 'puts a house on the platform'],
    higher: ['A', 'on a roof builds higher'],
    alley: ['Hold A', 'away from the street to lay a second one'],
    street: ['Hold A', 'over the water to lay a street'],
    look: ['Right stick', 'turns, triggers zoom'],
    remove: ['X', 'takes a room away'],
  },
};

/** One line above the palette: the control that helps right now, or else the room the pointer rests on. */
export function mountCoach(ui: Ui): void {
  const key = h('kbd');
  const text = h('span');
  const who = h('span.probe-who');
  const el = h('p.coach.plate.dock', { role: 'status' }, key, text, who);
  ui.root.append(el);
  ui.store.watch((v) => (v.mode !== 'build' || v.uiHidden || v.lens ? null : v.lesson ? LINES[v.device][v.lesson] : v.hint?.refused ? null : v.probe), (now) => {
    el.hidden = !now;
    if (!now) return;
    const probe = 'room' in now ? now : null;
    attr(el, 'aria-live', probe ? 'off' : 'polite');
    key.hidden = !!probe;
    who.hidden = !probe?.who;
    if ('room' in now) text.textContent = roomName(now);
    else [key.textContent, text.textContent] = now;
    if (!probe?.who) return;
    who.textContent = `${probe.who.name} ${probe.who.happy ? 'lives here' : 'is restless here'}`;
    who.style.setProperty('--c', hex(probe.who.color));
  });
}
