import type { WeatherId } from '../../game';
import { JA, WEATHER_JA } from '../art/captions';
import type { IconName } from '../art/icons';
import type { Ui } from '../core/context';
import { attr, h, icon, ja, roving } from '../core/dom';

export const WEATHER: Record<WeatherId, { name: string; icon: IconName }> = {
  clear: { name: 'Clear', icon: 'clearSky' },
  mist: { name: 'Fine rain', icon: 'mist' },
  drizzle: { name: 'Drizzle', icon: 'drizzle' },
  downpour: { name: 'Downpour', icon: 'downpour' },
  smog: { name: 'Smog', icon: 'smog' },
  storm: { name: 'Storm', icon: 'storm' },
};

export function weatherPanel(ui: Ui, box: HTMLElement): void {
  const row = h('div.choices', { role: 'radiogroup', 'aria-label': 'Weather' });
  for (const id of Object.keys(WEATHER) as WeatherId[]) {
    const { name, icon: pic } = WEATHER[id];
    const b = h('button.choice', { type: 'button', role: 'radio', onclick: () => {
      ui.game.uiSound('select');
      ui.game.setWeather(id);
    } }, icon(pic), h('span', {}, name), ja(WEATHER_JA[id]));
    ui.store.watch((v) => v.weather === id, (on) => attr(b, 'aria-checked', String(on)));
    row.append(b);
  }
  roving(row);
  box.append(h('p.pop-title', {}, 'Weather', ja(JA.weather)), row);
}
