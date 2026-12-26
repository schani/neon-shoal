import type { Ui } from '../core/context';
import type { PanelName } from '../core/panels';
import { attr, h, icon, ja, roving } from '../core/dom';

interface Tab {
  id: string;
  label: string;
  /** Filled when it is first looked at. */
  late?: true;
  fill(page: HTMLElement, badge: HTMLElement): void;
}

interface Spec {
  name: PanelName;
  title: string;
  ja: string;
  side: 'left' | 'right';
  opener: HTMLElement;
  tabs: readonly Tab[];
}

/** Tall plate at one side of the screen, with tabs. */
export function drawer(ui: Ui, spec: Spec): void {
  const close = h('button.key', { type: 'button', 'aria-label': 'Close', onclick: () => ui.panels.close() }, icon('close'));
  const head = h('header', {}, h('h2', {}, spec.title, ja(spec.ja)), close);
  const el = h(`div.drawer.${spec.side}.plate.hung.dock`, { role: 'dialog', 'aria-label': spec.title }, head);
  ui.root.append(el);
  ui.panels.add(spec.name, el, spec.opener, () => {
    const bar = h('div.tabs', { role: 'tablist' });
    const pages = spec.tabs.map((t) => {
      const badge = h('small');
      const page = h('div.page.scroll', { role: 'tabpanel', id: `${spec.name}-${t.id}`, 'aria-label': t.label, hidden: true });
      const tab = h('button.tab', { type: 'button', role: 'tab', 'aria-controls': page.id, onclick: () => {
        ui.game.uiSound('select');
        pick(t.id);
      } }, t.label, badge);
      bar.append(tab);
      return { t, tab, page, badge, empty: true };
    });
    const fill = (p: (typeof pages)[number]) => {
      if (p.empty) p.t.fill(p.page, p.badge);
      p.empty = false;
    };
    const pick = (id: string) => {
      for (const p of pages) {
        const on = p.t.id === id;
        attr(p.tab, 'aria-selected', String(on));
        attr(p.tab, 'aria-checked', String(on));
        p.page.hidden = !on;
        if (on) fill(p);
      }
    };
    for (const p of pages) if (!p.t.late) fill(p);
    el.append(bar, ...pages.map((p) => p.page));
    pick(spec.tabs[0]!.id);
    roving(bar);
  });
}
