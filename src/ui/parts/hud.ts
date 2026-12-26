import { TIERS } from '../../game/api';
import { JA } from '../art/captions';
import { ledDots, ledMarkup } from '../art/led';
import { hoverSound, iconKey, onlyIn, type Ui } from '../core/context';
import { attr, clockText, fragment, h, icon, ja } from '../core/dom';
import { clockPanel } from './clock';
import { mountGuide } from './guide';
import { lensPanel } from './lens';
import { mountMenu } from './menu';
import { WEATHER, weatherPanel } from './weather';

/** Signs along the top edge: menu, clock and tier on the left, tools on the right. */
export function mountHud(ui: Ui): void {
  const { store, panels } = ui;
  const left = h('div.corner.left', {});
  const right = h('div.corner.right', {});
  ui.root.append(left, right);

  const menu = iconKey(ui, { icon: 'menu', tip: { title: 'Menu', ja: JA.menu, key: 'Esc' } });
  left.append(h('div.plate.hung.single.strip.dock', {}, menu), h('div.mount', {}, clockPlate(ui)), h('div.mount.tier-mount', {}, tierPlate(ui)));

  const undo = iconKey(ui, { icon: 'undo', tip: { title: 'Undo', ja: JA.undo, key: 'Ctrl Z' }, onclick: () => ui.game.undo() });
  const redo = iconKey(ui, { icon: 'redo', tip: { title: 'Redo', ja: JA.redo, key: 'Ctrl Y' }, onclick: () => ui.game.redo() });
  store.watch((v) => v.canUndo, (on) => attr(undo, 'disabled', !on));
  store.watch((v) => v.canRedo, (on) => attr(redo, 'disabled', !on));

  const lens = iconKey(ui, { icon: 'lens', tip: { title: 'Lens', ja: JA.lens, key: 'L', text: 'See light, noise, plants, signal and views' } });
  store.watch((v) => v.lens !== null, (on) => lens.classList.toggle('on', on));
  const weather = iconKey(ui, { icon: 'drizzle', tip: { title: 'Weather', ja: JA.weather } });
  store.watch((v) => v.weather, (w) => {
    weather.replaceChildren(icon(WEATHER[w].icon));
    attr(weather, 'aria-label', `Weather: ${WEATHER[w].name}`);
  });
  const photo = iconKey(ui, { icon: 'camera', tip: { title: 'Take a photo', ja: JA.photo, key: 'P' }, onclick: () => ui.game.photoMode() });
  const visit = iconKey(ui, { icon: 'visit', tip: { title: 'Walk the streets', ja: JA.visit, key: 'V' }, onclick: () => ui.game.visit() });
  const guide = iconKey(ui, { icon: 'guide', tip: { title: 'Field guide', ja: JA.guide, key: 'G' } });
  const hide = iconKey(ui, { icon: 'hide', tip: { title: 'Hide the panels', ja: JA.hide, key: 'H' }, onclick: () => ui.game.toggleUi() });

  const weatherBox = h('div.pop.plate.dock', { role: 'dialog', 'aria-label': 'Weather' });
  const lensBox = h('div.pop.plate.dock', { role: 'dialog', 'aria-label': 'Lens' });
  right.append(h('div.plate.hung.strip.fades.history.dock', { role: 'toolbar', 'aria-label': 'History' }, undo, redo), h('div.mount.tools', {}, h('div.plate.hung.strip.fades.dock', { role: 'toolbar', 'aria-label': 'Tools' }, lens, weather, photo, visit, h('i.rule'), guide, hide), weatherBox, lensBox));

  panels.add('weather', weatherBox, weather, () => weatherPanel(ui, weatherBox));
  panels.add('lens', lensBox, lens, () => lensPanel(ui, lensBox));
  mountMenu(ui, menu);
  mountGuide(ui, guide);

  onlyIn(ui, left, 'build');
  onlyIn(ui, right, 'build');

  const back = h('button.unhide', { type: 'button', 'aria-label': 'Show the panels', onclick: () => ui.game.toggleUi() }, icon('hide'));
  ui.root.append(back);
  store.watch((v) => v.uiHidden && v.mode === 'build', (on) => {
    back.hidden = !on;
    if (on) panels.close(true);
  });
}

function clockPlate(ui: Ui): Node {
  const { store } = ui;
  const led = fragment(ledMarkup());
  const on = led.querySelector('.on')!;
  const name = h('span.hour-name');
  const plate = h('button.plate.hung.clock.dock', { type: 'button' }, h('span.led-window', {}, led), name);
  hoverSound(ui, plate);
  ui.tips.attach(plate, () => ({ title: 'Time of day', ja: JA.time, key: 'T' }));
  store.watch((v) => clockText(v.hour), (t) => {
    attr(on, 'd', ledDots(t));
    attr(plate, 'aria-label', `Time of day: ${t}`);
  });
  store.watch((v) => v.hourName, (n) => {
    name.textContent = n;
  });
  const box = h('div.pop.plate.dock.dial-box', { role: 'dialog', 'aria-label': 'Time of day' });
  ui.panels.add('clock', box, plate, () => clockPanel(ui, box));
  const both = document.createDocumentFragment();
  both.append(plate, box);
  return both;
}

/** The city's growth as a little line map: five stops and a train on its way to the next. */
function tierPlate(ui: Ui): Node {
  const map = h('span.line-map', { 'aria-hidden': 'true' }, h('span.track', {}, h('span.done')), ...TIERS.map(() => h('i.stop')), h('span.train'));
  const name = h('span.tier-name');
  const count = h('span.tier-count');
  const plate = h('button.plate.hung.tier.dock', { type: 'button' }, h('span.tier-text', {}, name, count), map);
  hoverSound(ui, plate);
  ui.tips.attach(plate, () => {
    const { content, next, nextRooms } = ui.store.view.tier;
    return { title: 'Growth of the city', ja: JA.tier, text: next === null ? `${content} people have the home they wished for` : `${content} of ${next} people at home${nextRooms ? `, ${ui.store.view.rooms} of ${nextRooms} rooms` : ''} for the next stop` };
  });
  const stops = [...map.querySelectorAll('.stop')];
  const show = () => {
    const { tier: { index, name: label, next, nextRooms, content }, rooms } = ui.store.view;
    const from = TIERS[index]!;
    const people = next === null ? 0 : Math.min(1, (content - from.at) / (next - from.at));
    const size = nextRooms ? Math.min(1, Math.max(0, (rooms - from.rooms) / (nextRooms - from.rooms))) : 1;
    const part = Math.min(people, size);
    // People first; once enough of them are happy, what is missing is city.
    const small = next !== null && content >= next && size < 1;
    map.style.setProperty('--p', String((index + part) / (TIERS.length - 1)));
    stops.forEach((s, i) => s.classList.toggle('past', i <= index));
    name.textContent = label;
    count.textContent = next === null ? `${content}` : small ? `${rooms}/${nextRooms} rooms` : `${content}/${next}`;
    attr(plate, 'aria-label', `${label}: ${content} contented residents${next === null ? '' : `, ${next} and ${nextRooms} rooms for the next stop`}`);
  };
  ui.store.watch((v) => v.tier, show);
  ui.store.watch((v) => v.rooms, show);
  const box = h('div.pop.plate.dock.tier-box', { role: 'dialog', 'aria-label': 'Growth of the city' });
  ui.panels.add('tier', box, plate, () => {
    const rows = TIERS.map((t) => h('li', {}, h('i.stop'), h('span', {}, t.name), h('small', {}, t.at ? `${t.at} at home${t.rooms ? `, ${t.rooms} rooms` : ''}` : 'Open water')));
    box.append(h('p.pop-title', {}, 'Next stop', ja(JA.tier)), h('ol.stops', {}, ...rows), h('p.pop-note', {}, 'People move in when a home suits them. Contented residents and enough rooms carry the city to its next stop.'));
    ui.store.watch((v) => v.tier.index, (index) => rows.forEach((r, i) => {
      r.classList.toggle('past', i <= index);
      attr(r, 'aria-current', i === index ? 'step' : null);
    }));
  });
  const both = document.createDocumentFragment();
  both.append(plate, box);
  return both;
}
