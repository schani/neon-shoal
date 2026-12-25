import type { Ui } from '../core/context';
import { clamp, h } from '../core/dom';
import { accentOf } from '../art/diagrams';

/** Little flag beside the ghost: what the next room would make, or "?" while that is still a secret. */
export function mountHint(ui: Ui): void {
  const text = h('span');
  const el = h('div.hint', { 'aria-hidden': 'true' }, h('i'), text);
  ui.root.append(el);
  ui.store.watch((v) => (v.mode === 'build' && !v.uiHidden && !v.lens ? v.hint : null), (hint) => {
    el.hidden = !hint;
    if (!hint) return;
    text.textContent = hint.text;
    el.classList.toggle('unknown', hint.text === '?');
    el.style.setProperty('--c', accentOf(hint.kind));
    el.style.transform = `translate(${clamp(hint.x, 40, innerWidth - 40)}px, ${clamp(hint.y, 40, innerHeight - 40)}px)`;
  });
}
