import type { Ui } from '../core/context';
import { clamp, h, hex } from '../core/dom';
import { accentOf } from '../art/diagrams';

const MOST = 3;

/** Whose windows these are, beside them. */
export function mountNameplate(ui: Ui): void {
  const name = h('strong');
  const floor = h('span');
  const el = h('div.nameplate', { 'aria-hidden': 'true' }, h('i'), h('p', {}, name, floor));
  ui.root.append(el);
  ui.store.watch((v) => (v.uiHidden ? null : v.nameplate), (n) => {
    el.classList.toggle('on', !!n);
    if (!n) return;
    name.textContent = n.name;
    floor.textContent = n.floor;
    el.style.setProperty('--c', hex(n.color));
    el.style.transform = `translate(${clamp(n.x, 40, innerWidth - 220)}px, ${clamp(n.y, 40, innerHeight - 40)}px)`;
  });
}

/** Little flag beside the ghost: what the next click would make, or "?" while that is still a secret, and who would care; or why there is nothing to build. */
export function mountHint(ui: Ui): void {
  const text = h('span');
  const shape = h('p', {}, h('i'), text);
  const people = h('ul');
  const el = h('div.hint', { 'aria-hidden': 'true' }, shape, people);
  ui.root.append(el);
  ui.store.watch((v) => (v.mode === 'build' && !v.uiHidden && !v.lens ? v.hint : null), (hint) => {
    el.hidden = !hint;
    if (!hint) return;
    shape.hidden = !hint.text;
    text.textContent = hint.text;
    el.classList.toggle('unknown', hint.text === '?');
    el.classList.toggle('refused', hint.refused);
    if (hint.kind) el.style.setProperty('--c', accentOf(hint.kind));
    const rest = hint.people.length - MOST;
    people.replaceChildren(
      ...hint.people.slice(0, MOST).map((p) => h(p.happy ? 'li.up' : 'li.down', { style: `--c:${hex(p.color)}` }, `${p.happy ? 'Suits' : 'Upsets'} ${p.name.split(' ')[0]}`)),
      ...(rest > 0 ? [h('li', {}, `and ${rest} more`)] : []),
    );
    el.style.transform = `translate(${clamp(hint.x, 40, innerWidth - 140)}px, ${clamp(hint.y, 40, innerHeight - 40)}px)`;
  });
}
