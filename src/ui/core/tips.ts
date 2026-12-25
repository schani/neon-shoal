import { clamp, h, ja } from './dom';

export interface Tip {
  title: string;
  ja?: string;
  key?: string;
  text?: string;
}

const DELAY = 280;

/** One shared tooltip plate. Appears on hover or while moving the focus by keyboard, never on touch. */
export class Tips {
  private readonly el = h('div.tip.plate', { role: 'tooltip', hidden: true });
  private timer = 0;
  private seen = 0;
  private lastKey = '';

  constructor(root: HTMLElement) {
    root.append(this.el);
    addEventListener('keydown', (e) => (this.lastKey = e.key), true);
  }

  attach(target: HTMLElement, content: () => Tip): void {
    target.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.show(target, content()), performance.now() - this.seen < 250 ? 0 : DELAY);
    });
    target.addEventListener('focus', () => {
      if (/^(Tab|Arrow)/.test(this.lastKey) && target.matches(':focus-visible')) this.show(target, content());
    });
    for (const type of ['pointerleave', 'blur', 'pointerdown']) target.addEventListener(type, () => this.hide());
  }

  hide(): void {
    clearTimeout(this.timer);
    if (this.el.hidden) return;
    this.seen = performance.now();
    this.el.hidden = true;
  }

  private show(target: HTMLElement, tip: Tip): void {
    const { el } = this;
    el.replaceChildren(h('p.tip-title', {}, tip.title, tip.ja ? ja(tip.ja) : null, tip.key ? h('kbd', {}, tip.key) : null), ...(tip.text ? [h('p.tip-text', {}, tip.text)] : []));
    el.hidden = false;
    const at = target.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    const below = at.top < innerHeight / 2;
    const x = clamp(at.left + at.width / 2 - own.width / 2, 8, innerWidth - own.width - 8);
    el.style.left = `${x}px`;
    el.style.top = `${below ? at.bottom + 10 : at.top - own.height - 10}px`;
    el.dataset.side = below ? 'below' : 'above';
    el.style.setProperty('--at', `${at.left + at.width / 2 - x}px`);
  }
}
