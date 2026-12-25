import { type IconName, iconMarkup } from '../art/icons';

type Prop = string | number | boolean | null | undefined | ((e: never) => void);
type Child = Node | string | null | false | undefined;

/** Element from "tag.class.class", attributes and children. Functions become listeners, `html` sets markup. */
export function h<K extends keyof HTMLElementTagNameMap>(spec: K | `${K}.${string}`, props: Record<string, Prop> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag as K);
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as unknown as EventListener);
    else if (k === 'html') el.innerHTML = String(v);
    else attr(el, k, v);
  }
  el.append(...kids.filter((c): c is Node | string => c !== null && c !== false && c !== undefined));
  return el;
}

/** Sets, or removes when null, false or undefined. */
export function attr(el: Element, name: string, value: string | number | boolean | null | undefined): void {
  if (value === null || value === undefined || value === false) el.removeAttribute(name);
  else el.setAttribute(name, value === true ? '' : String(value));
}

export function fragment(markup: string): Element {
  const t = document.createElement('template');
  t.innerHTML = markup;
  return t.content.firstElementChild!;
}

export const icon = (name: IconName): Element => fragment(iconMarkup(name));

export const ja = (text: string): HTMLElement => h('span.ja', { lang: 'ja', 'aria-hidden': 'true' }, text);

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;

export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** 21.07 → "21:04". */
export const clockText = (hour: number): string => {
  const m = Math.floor(((hour % 24) + 24) * 60 + 1e-6) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** One Tab stop for a row of choices; arrow keys move inside it. */
export function roving(group: HTMLElement): void {
  const items = () => [...group.querySelectorAll<HTMLElement>('button:not(:disabled)')];
  const settle = (on?: HTMLElement) => {
    const all = items();
    const home = on ?? all.find((b) => b.getAttribute('aria-checked') === 'true') ?? all[0];
    for (const b of all) b.tabIndex = b === home ? 0 : -1;
  };
  group.addEventListener('focusin', (e) => settle(e.target as HTMLElement));
  group.addEventListener('focusout', (e) => {
    if (!group.contains(e.relatedTarget as Node | null)) settle();
  });
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const all = items();
    all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus();
  });
  settle();
}
