import type { CodexEntry, Resident } from '../../game';
import { FORMATION_JA, JA } from '../art/captions';
import { accentOf, diagramMarkup } from '../art/diagrams';
import { portraitMarkup } from '../art/portraits';
import { hoverSound, type Ui } from '../core/context';
import { attr, h, hex, icon, ja } from '../core/dom';
import { drawer } from './drawer';

/** Field guide: the sixteen formations, and everybody who might live here. */
export function mountGuide(ui: Ui, opener: HTMLElement): void {
  drawer(ui, { name: 'guide', title: 'Field guide', ja: JA.guide, side: 'right', opener, tabs: [
    { id: 'shapes', label: 'Formations', fill: (page, badge) => formations(ui, page, badge) },
    { id: 'people', label: 'Residents', fill: (page, badge) => residents(ui, page, badge) },
  ] });
}

function formations(ui: Ui, page: HTMLElement, badge: HTMLElement): void {
  const plates = new Map<string, { el: HTMLElement; shown: CodexEntry | null }>();
  const grid = h('ul.codex');
  page.append(grid);
  ui.store.watch((v) => v.codex, (codex) => {
    badge.textContent = `${codex.filter((c) => c.found).length}/${codex.length}`;
    codex.forEach((entry, i) => {
      let p = plates.get(entry.kind);
      if (!p) {
        p = { el: h('li.codex-plate', { style: `--c:${accentOf(entry.kind)}` }), shown: null };
        plates.set(entry.kind, p);
        grid.append(p.el);
      }
      if (p.shown === entry) return;
      const stale = p.shown?.found !== entry.found;
      p.shown = entry;
      if (stale) {
        const no = String(i + 1).padStart(2, '0');
        p.el.classList.toggle('found', entry.found);
        p.el.replaceChildren(
          h('span.codex-art', { html: diagramMarkup(entry.kind, entry.found) }),
          h('span.codex-no', {}, no),
          h('div.codex-body', {}, h('h3', {}, entry.found ? entry.name : 'Not found yet', ja(entry.found ? FORMATION_JA[entry.kind] : JA.unknown)), h('p', {}, entry.found ? entry.text : entry.hint)),
        );
        if (entry.found) {
          const show = h('button.text-key.strong', { type: 'button', onclick: () => {
            ui.game.uiSound('select');
            if (innerWidth < 720) ui.panels.close();
            ui.game.showFormation(entry.kind);
          } }, icon('locate'), h('span'));
          hoverSound(ui, show);
          p.el.append(show);
        }
      }
      const show = p.el.querySelector<HTMLButtonElement>('.text-key');
      if (show) {
        show.disabled = entry.count === 0;
        show.lastElementChild!.textContent = entry.count === 0 ? 'None standing' : entry.count === 1 ? 'Show me' : `Show me · ${entry.count}`;
        attr(show, 'aria-label', entry.count === 0 ? `No ${entry.name} standing` : `Show me ${entry.name}, ${entry.count} standing`);
      }
    });
  });
}

const ORDER: Record<Resident['state'], number> = { restless: 0, wishing: 1, home: 2, waiting: 3 };
const STATE: Record<Resident['state'], string> = { restless: 'Restless', wishing: 'Looking for a home', home: 'At home', waiting: 'On a later ferry' };

function residents(ui: Ui, page: HTMLElement, badge: HTMLElement): void {
  const list = h('ul.people');
  page.append(list);
  const rows = new Map<string, { el: HTMLElement; shown: Resident | null }>();
  ui.store.watch((v) => v.residents, (all) => {
    badge.textContent = `${all.filter((r) => r.state === 'home').length}/${all.length}`;
    const sorted = [...all].sort((a, b) => ORDER[a.state] - ORDER[b.state]);
    for (const r of sorted) {
      let row = rows.get(r.id);
      if (!row) {
        row = { el: h('li.person', { style: `--c:${hex(r.color)}` }), shown: null };
        rows.set(r.id, row);
      }
      if (row.shown === r) continue;
      row.shown = r;
      const known = r.state !== 'waiting';
      const said = { restless: r.complaint, wishing: r.ask, home: r.thanks, waiting: '' }[r.state];
      row.el.dataset.state = r.state;
      const show = known && h('button.key', { type: 'button', 'aria-label': `Show ${r.name}`, onclick: () => {
        ui.game.uiSound('select');
        if (innerWidth < 720) ui.panels.close();
        ui.game.showResident(r.id);
      } }, icon('locate'));
      row.el.replaceChildren(
        h('span.face', { html: portraitMarkup(r.id, r.color) }),
        h('div', {}, h('p.person-name', {}, h('strong', {}, known ? r.name : r.trade), known && h('span', {}, r.trade)), h('p.person-state', {}, h('i'), STATE[r.state]), said && h('p.person-said', {}, said)),
        ...(show ? [show] : []),
      );
    }
    const now = sorted.map((r) => rows.get(r.id)!.el);
    if (now.length !== list.children.length || now.some((el, i) => list.children[i] !== el)) list.replaceChildren(...now);
  });
}
