import { FIELD_KINDS, type FieldKind } from '../../model';
import { FIELD_JA, JA } from '../art/captions';
import type { Ui } from '../core/context';
import { attr, clamp, h, hex, icon, ja, roving } from '../core/dom';

export const FIELDS: Record<FieldKind, { name: string; low: string; high: string; text: string }> = {
  glow: { name: 'Glow', low: 'Dark', high: 'Bright', text: 'Neon spilling through open air' },
  hush: { name: 'Hush', low: 'Loud', high: 'Silent', text: 'Walls stop noise, open water carries it' },
  green: { name: 'Green', low: 'Bare', high: 'Lush', text: 'Plants within a few steps' },
  signal: { name: 'Signal', low: 'Dead', high: 'Strong', text: 'Reach of masts, blocked by towers' },
  view: { name: 'View', low: 'Walled in', high: 'Wide open', text: 'How much horizon a room can see' },
};

export function lensPanel(ui: Ui, box: HTMLElement): void {
  const row = h('div.choices', { role: 'radiogroup', 'aria-label': 'Lens' });
  for (const id of FIELD_KINDS) {
    const b = h('button.choice', { type: 'button', role: 'radio', style: `--c:var(--field-${id})`, onclick: () => {
      ui.game.uiSound('select');
      ui.game.setLens(ui.store.view.lens === id ? null : id);
    } }, icon(id), h('span', {}, FIELDS[id].name), ja(FIELD_JA[id]));
    ui.store.watch((v) => v.lens === id, (on) => attr(b, 'aria-checked', String(on)));
    row.append(b);
  }
  roving(row);
  box.append(h('p.pop-title', {}, 'Look at', ja(JA.lens)), row, h('p.pop-note', {}, 'Point at a room to read it. Residents care about these.'));
}

/** Key to the active lens, plus the readout that follows the cursor. */
export function mountLegend(ui: Ui): void {
  const { store } = ui;
  const name = h('strong');
  const caption = ja('');
  const text = h('span.legend-text');
  const low = h('span');
  const high = h('span');
  const pic = h('span.legend-icon');
  const off = h('button.key', { type: 'button', 'aria-label': 'Close the lens', onclick: () => {
    ui.game.uiSound('close');
    ui.game.setLens(null);
  } }, icon('close'));
  const legend = h('div.legend.plate.dock', { role: 'status' }, pic, h('div.legend-body', {}, h('p', {}, name, caption, text), h('div.scale', {}, low, h('span.ramp', {}, ...Array.from({ length: 10 }, (_, i) => h('i', { style: `--i:${i}` }))), high)), off);

  const value = h('span.led');
  const label = h('span.probe-name');
  const reading = h('p', {}, value, label);
  const room = h('span.probe-place');
  const who = h('span.probe-who');
  const probe = h('div.probe.plate', { 'aria-hidden': 'true' }, reading, room, who);
  ui.root.append(legend, probe);

  store.watch((v) => (v.mode === 'build' || v.mode === 'walk') && !v.uiHidden ? v.lens : null, (lens) => {
    legend.hidden = !lens;
    ui.root.classList.toggle('lensing', !!lens);
    if (!lens) return;
    const f = FIELDS[lens];
    for (const el of [legend, probe]) el.style.setProperty('--c', `var(--field-${lens})`);
    pic.replaceChildren(icon(lens));
    name.textContent = f.name;
    caption.textContent = FIELD_JA[lens];
    text.textContent = f.text;
    low.textContent = f.low;
    high.textContent = f.high;
    label.textContent = f.name;
  });
  store.watch((v) => (!v.uiHidden && v.mode === 'build' ? v.probe : null), (p) => {
    probe.hidden = !p;
    if (!p) return;
    const { lens } = store.view;
    reading.hidden = !lens;
    if (lens) value.textContent = p.fields[lens].toFixed(1);
    room.textContent = p.formation && p.formation !== '?' ? `${p.room} · ${p.formation}` : p.room;
    who.hidden = !p.who;
    if (p.who) {
      who.textContent = `${p.who.name} ${p.who.happy ? 'lives here' : 'is restless here'}`;
      who.style.setProperty('--c', hex(p.who.color));
    }
    const flip = p.x > innerWidth - 200;
    probe.style.transform = `translate(${clamp(p.x + (flip ? -18 : 18), 8, innerWidth - 8)}px, ${clamp(p.y + (lens ? -18 : 20), 60, innerHeight - 60)}px) translate(${flip ? '-100%' : '0'}, ${lens ? '-100%' : '0'})`;
  });
}
