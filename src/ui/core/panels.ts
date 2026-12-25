import type { GameApi } from '../../game';
import { attr } from './dom';

export type PanelName = 'menu' | 'guide' | 'clock' | 'weather' | 'lens' | 'tier';

interface Panel {
  el: HTMLElement;
  opener: HTMLElement | null;
  fill: (() => void) | null;
}

/** Drawers and popovers: one open at a time, Escape closes it, focus goes in and comes back. */
export class Panels {
  current: PanelName | null = null;
  private readonly all = new Map<PanelName, Panel>();

  constructor(
    private readonly game: GameApi,
    private readonly root: HTMLElement,
  ) {}

  /** `fill` builds the content the first time the panel opens. */
  add(name: PanelName, el: HTMLElement, opener: HTMLElement | null, fill: () => void): void {
    el.hidden = true;
    el.tabIndex = -1;
    if (opener) {
      el.id ||= `panel-${name}`;
      attr(opener, 'aria-expanded', 'false');
      attr(opener, 'aria-controls', el.id);
      opener.addEventListener('click', () => this.toggle(name));
    }
    this.all.set(name, { el, opener, fill });
  }

  toggle(name: PanelName): void {
    if (this.current === name) this.close();
    else this.open(name);
  }

  open(name: PanelName): void {
    if (this.current === name) return;
    this.close(true);
    const p = this.all.get(name)!;
    p.fill?.();
    p.fill = null;
    this.current = name;
    p.el.hidden = false;
    this.root.dataset.panel = name;
    if (p.opener) attr(p.opener, 'aria-expanded', 'true');
    p.el.focus({ preventScroll: true });
    this.game.uiSound('open');
  }

  close(quiet = false): void {
    if (!this.current) return;
    const p = this.all.get(this.current)!;
    const inside = p.el.contains(document.activeElement);
    this.current = null;
    p.el.hidden = true;
    delete this.root.dataset.panel;
    if (p.opener) attr(p.opener, 'aria-expanded', 'false');
    if (inside && !quiet) p.opener?.focus({ preventScroll: true });
    if (!quiet) this.game.uiSound('close');
  }
}
