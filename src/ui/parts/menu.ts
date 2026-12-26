import type { Credit, QualityId, Settings, Span } from '../../game';
import { JA } from '../art/captions';
import type { Ui } from '../core/context';
import { attr, h, icon, ja, roving } from '../core/dom';
import { drawer } from './drawer';

export function mountMenu(ui: Ui, opener: HTMLElement): void {
  drawer(ui, { name: 'menu', title: 'Neon Shoal', ja: JA.menu, side: 'left', opener, tabs: [
    { id: 'cities', label: 'Cities', fill: (page) => cities(ui, page) },
    { id: 'settings', label: 'Settings', fill: (page) => settings(ui, page) },
    { id: 'controls', label: 'Controls', fill: (page) => controls(page) },
    { id: 'credits', label: 'Credits', late: true, fill: (page) => void credits(ui, page) },
  ] });
}

const section = (title: string, caption: string, ...kids: (Node | string)[]): HTMLElement => h('section.group', {}, h('h3', {}, title, caption ? ja(caption) : null), ...kids);

/** A button that asks once more, in place, before doing something that hurts. */
function confirmKey(ui: Ui, label: string, question: string, yes: string, run: () => void): HTMLElement {
  const box = h('div.confirm');
  const ask = h('button.btn', { type: 'button' }, label);
  const go = h('button.btn.main', { type: 'button' }, yes);
  const no = h('button.btn', { type: 'button' }, 'Keep it');
  const prompt = h('div.confirm-ask', { role: 'alertdialog', 'aria-label': question, hidden: true }, h('p', {}, question), h('div', {}, go, no));
  const flip = (asking: boolean) => {
    ask.hidden = asking;
    prompt.hidden = !asking;
    (asking ? no : ask).focus();
  };
  ask.addEventListener('click', () => {
    ui.game.uiSound('deny');
    flip(true);
  });
  no.addEventListener('click', () => {
    ui.game.uiSound('close');
    flip(false);
  });
  go.addEventListener('click', () => {
    ui.game.uiSound('select');
    flip(false);
    run();
  });
  box.append(ask, prompt);
  return box;
}

function cities(ui: Ui, page: HTMLElement): void {
  const { game, store } = ui;
  const name = h('input.field', { type: 'text', maxlength: 32, placeholder: 'Name this city', 'aria-label': 'Name for the saved city' });
  const keep = h('button.btn', { type: 'submit' }, icon('save'), 'Save');
  const save = h('form.save-row', { onsubmit: async (e: Event) => {
    e.preventDefault();
    await game.save(name.value);
    name.value = '';
    game.uiSound('select');
  } }, name, keep);

  const list = h('ul.saves');
  store.watch((v) => v.saves, (saves) => {
    list.replaceChildren(
      ...saves.map((s) => {
        const when = new Date(s.savedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const open = h('button.save', { type: 'button', onclick: () => {
          game.uiSound('select');
          game.load(s.id);
        } }, h('span.save-thumb', s.thumb ? { style: `background-image:url("${s.thumb}")` } : {}, s.thumb ? null : icon('city')), h('span', {}, h('strong', {}, s.name), h('small', {}, `${s.rooms} rooms · ${when}`)));
        const del = h('button.key', { type: 'button', 'aria-label': `Delete ${s.name}` }, icon('trash'));
        const row = h('li', {}, open, del);
        del.addEventListener('click', () => {
          if (row.classList.toggle('sure')) {
            game.uiSound('deny');
            del.replaceChildren('Delete?');
            attr(del, 'aria-label', `Really delete ${s.name}?`);
          } else {
            keep.focus();
            game.deleteSave(s.id);
          }
        });
        del.addEventListener('blur', () => {
          row.classList.remove('sure');
          del.replaceChildren(icon('trash'));
        });
        return row;
      }),
    );
    if (!saves.length) list.append(h('li.empty', {}, 'Nothing saved yet. The city in front of you is kept on its own.'));
  });

  const said = h('p.said', { role: 'status' });
  const tell = (text: string, bad = false) => {
    said.textContent = text;
    said.classList.toggle('bad', bad);
  };
  const code = h('textarea.field.code', { rows: 2, spellcheck: false, placeholder: 'Paste a city code here', 'aria-label': 'City code' });
  const give = async (text: string, done: string) => {
    code.value = text;
    game.uiSound('select');
    try {
      await navigator.clipboard.writeText(text);
      tell(done);
    } catch {
      code.select();
      tell('Press Ctrl or Cmd C to copy the selected text.');
    }
  };
  const copy = h('button.btn', { type: 'button', onclick: () => give(game.exportCode(), 'Copied. Send it to a friend.') }, icon('copy'), 'Copy this city');
  const report = h('button.text-key', { type: 'button', onclick: () => give(game.report(), 'Copied: the city, the view and the last clicks that built nothing. Nothing was sent.') }, 'Copy a report of a fault');
  const load = h('button.btn', { type: 'button', onclick: () => {
    const ok = !!code.value.trim() && game.importCode(code.value.trim());
    game.uiSound(ok ? 'select' : 'deny');
    tell(ok ? 'City built. Undo brings the old one back.' : 'That is not a city code. Check that all of it was copied.', !ok);
  } }, 'Build from code');

  page.append(
    section('Saved cities', '', save, list),
    section('City code', '', code, h('div.btn-row', {}, copy, load), report, said),
    section('Start over', '', confirmKey(ui, 'Clear the city', 'Take down every building?', 'Clear it', () => game.clearCity())),
  );
}

function settings(ui: Ui, page: HTMLElement): void {
  const { game, store } = ui;

  const quality = h('div.seg', { role: 'radiogroup', 'aria-label': 'Picture quality' });
  for (const [q, name] of Object.entries({ performance: 'Fast', high: 'High', ultra: 'Ultra' } satisfies Record<QualityId, string>) as [QualityId, string][]) {
    const b = h('button', { type: 'button', role: 'radio', onclick: () => {
      game.uiSound('select');
      game.setSettings({ quality: q });
    } }, name);
    store.watch((v) => v.settings.quality === q, (on) => attr(b, 'aria-checked', String(on)));
    quality.append(b);
  }
  roving(quality);

  type Level = 'master' | 'music' | 'effects' | 'ambience' | 'shake' | 'sensitivity';
  const level = (id: Level, label: string) => {
    const input = h('input', { type: 'range', min: 0, max: 100, step: 1 });
    const out = h('output.led');
    input.addEventListener('input', () => game.setSettings({ [id]: Number(input.value) / 100 } as Partial<Settings>));
    input.addEventListener('change', () => game.uiSound('select'));
    store.watch((v) => Math.round(v.settings[id] * 100), (n) => {
      input.value = String(n);
      input.style.setProperty('--v', `${n}%`);
      out.textContent = String(n);
    });
    return h('label.level', {}, h('span', {}, label), input, out);
  };

  type Flag = 'wishes' | 'invertY' | 'reducedMotion';
  const flag = (id: Flag, label: string, note: string) => {
    const b = h('button.switch', { type: 'button', role: 'switch', onclick: () => {
      game.uiSound('select');
      game.setSettings({ [id]: !store.view.settings[id] } as Partial<Settings>);
    } }, h('span', {}, h('strong', {}, label), h('small', {}, note)), h('i'));
    store.watch((v) => v.settings[id], (on) => attr(b, 'aria-checked', String(on)));
    return b;
  };

  const fps = h('p.stats.led');
  store.watch((v) => v.stats, (s) => {
    fps.textContent = `${s.fps.toFixed(0)} fps  gpu ${s.gpuMs.toFixed(1)} ms  ${(s.triangles / 1e6).toFixed(1)}M tri`;
  });

  page.append(
    section('Picture', '', quality, fps),
    section('Sound', '', level('master', 'Everything'), level('music', 'Music'), level('effects', 'Effects'), level('ambience', 'Harbour')),
    section('Play', '', flag('wishes', 'Residents’ wishes', 'Off leaves a sandbox without goals'), flag('invertY', 'Invert looking up and down', 'On foot'), flag('reducedMotion', 'Less motion', 'Signs and camera stay still'), level('sensitivity', 'Look speed on foot'), level('shake', 'Camera shake')),
  );
}

const SHEET: readonly (readonly [string, readonly (readonly [string, string])[]])[] = [
  ['Building', [
    ['Click', 'Add a room'],
    ['Drag', 'Lay a street'],
    ['Right click', 'Take a room away'],
    ['1 – 6', 'District'],
    ['[  ]', 'Colour'],
    ['B  X  C', 'Build, erase, paint'],
    ['Ctrl Z / Y', 'Undo, redo'],
  ]],
  ['Camera', [
    ['Right drag', 'Turn'],
    ['Space drag', 'Slide'],
    ['Wheel', 'Closer, further'],
    ['W A S D', 'Slide'],
    ['Q  E', 'Turn'],
    ['F', 'The town'],
    ['Two fingers', 'Turn and zoom by touch'],
  ]],
  ['Panels', [
    ['V', 'Walk the streets'],
    ['L', 'Lens'],
    ['T', 'Time of day'],
    ['G', 'Field guide'],
    ['P', 'Photo'],
    ['H', 'Hide the panels'],
    ['Esc', 'Close, go back'],
  ]],
  ['On foot', [
    ['W A S D', 'Walk'],
    ['Shift', 'Run'],
    ['Space', 'Jump'],
    ['E', 'Talk, ride, enter'],
  ]],
];

function controls(page: HTMLElement): void {
  page.append(...SHEET.map(([title, rows]) => section(title, '', h('dl.sheet', {}, ...rows.flatMap(([k, what]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, what)])))));
}

const away = (text: string, href: string): HTMLElement => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const words = (line: readonly Span[]): HTMLElement => h('p', {}, ...line.map((s) => (s.href ? away(s.text, s.href) : s.text)));
const work = (c: Credit): HTMLElement => h('li', {}, away(c.title, c.href), h('small', {}, `${c.author} · ${c.licence}`));

async function credits(ui: Ui, page: HTMLElement): Promise<void> {
  page.classList.add('credits');
  page.append(h('p', { role: 'status' }, 'Fetching the names…'));
  try {
    const chapters = await ui.game.credits();
    page.replaceChildren(...chapters.map((c) => h('section', {}, c.title ? h(c.sub ? 'h4' : 'h3', {}, c.title) : null, h('ul', {}, ...c.lines.map((l) => ('title' in l ? work(l) : h('li', {}, words(l))))))));
  } catch {
    const again = h('button.btn', { type: 'button', onclick: () => {
      page.replaceChildren();
      void credits(ui, page);
    } }, 'Try again');
    page.replaceChildren(h('p', { role: 'status' }, 'The list could not be loaded.'), again);
  }
}
