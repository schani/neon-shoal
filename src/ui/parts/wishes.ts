import type { Condition, Resident } from '../../game';
import { FORMATION_JA, JA } from '../art/captions';
import { portrait } from '../art/portraits';
import { hoverSound, type Ui } from '../core/context';
import { onHover } from '../core/tips';
import { attr, h, hex, icon, ja } from '../core/dom';
import { FIELDS } from './lens';

interface Ticket {
  el: HTMLElement;
  update(r: Resident): void;
  dispose(): void;
}

const STAMP_MS = 1900;
const LEAVE_MS = 260;
/** How long a new card shows what it asks, and a changed bar which way it went. */
const PEEK_MS = 6000;
const CUE_MS = 1300;

/** Folds the card that came last, so that two never fill the edge. */
let fold = (): void => {};

/** Ticket stubs along the left edge: one per wish, then a curled one for everybody whose home stopped working. */
export function mountWishes(ui: Ui): void {
  const { store, game } = ui;
  const list = h('ul.wishes', { 'aria-label': 'Residents’ wishes' });
  ui.root.append(list);
  const open = new Map<string, Ticket>();
  const stamped = new Set<string>();

  game.onEvent((e) => {
    if (e.type === 'moveIn') stamped.add(e.resident.id);
  });

  const leave = (id: string, t: Ticket) => {
    open.delete(id);
    t.dispose();
    const done = stamped.delete(id);
    t.el.classList.remove('open', 'peek');
    t.el.classList.add(done ? 'stamped' : 'gone');
    if (t.el.querySelector(':focus-visible')) open.values().next().value?.el.querySelector('button')?.focus({ preventScroll: true });
    t.el.inert = true;
    const calm = ui.calm();
    window.setTimeout(() => {
      t.el.classList.add('gone');
      window.setTimeout(() => t.el.remove(), calm ? 0 : LEAVE_MS);
    }, done ? STAMP_MS : 0);
  };

  let before: readonly Resident[] = [];
  const render = () => {
    const v = store.view;
    const shown = v.settings.wishes ? [...v.wishes, ...v.residents.filter((r) => r.state === 'restless').slice(0, 2)] : [];
    if (shown.length === before.length && shown.every((r, i) => r === before[i])) return;
    before = shown;
    for (const [id, t] of open) if (!shown.some((r) => r.id === id)) leave(id, t);
    for (const r of shown) {
      let t = open.get(r.id);
      if (!t) {
        t = ticket(ui, r);
        open.set(r.id, t);
        list.append(t.el);
      }
      t.update(r);
    }
  };
  store.watch((v) => v.wishes, render);
  store.watch((v) => v.residents, render);
  store.watch((v) => v.settings.wishes, render);
  store.watch((v) => v.mode === 'build' && !v.uiHidden, (on) => {
    list.hidden = !on;
  });
}

function ticket(ui: Ui, first: Resident): Ticket {
  const { game, store } = ui;
  const { id } = first;
  const words = h('p.ask');
  const say = h('span.say', { 'aria-hidden': 'true' });
  const pips = h('span.pips', { 'aria-hidden': 'true' });
  const rows = h('ul.conditions');
  const note = h('p.note', { hidden: true });
  const tag = h('span.tag');
  const go = () => {
    game.uiSound('select');
    game.showResident(id);
  };
  const stub = h('button.stub', { type: 'button', 'aria-expanded': 'false', onclick: go }, portrait(id), h('span.who', {}, h('strong', {}, first.name), h('small', {}, first.trade), say, pips));
  const skip = h('button.text-key', { type: 'button', onclick: () => {
    game.uiSound('close');
    game.skipWish(id);
  } }, 'Someone else');
  const show = h('button.text-key.strong', { type: 'button', onclick: go }, icon('locate'), 'Show me');
  const detail = h('div.detail', {}, h('div.detail-in', {}, words, rows, note, h('div.detail-keys', {}, show, skip)));
  const el = h('li.ticket', { style: `--c:${hex(first.color)}` }, h('div.paper', {}, tag, stub, detail, h('span.stamp', { 'aria-hidden': 'true' }, h('b', {}, 'Moving in'), ja(JA.settled))));
  hoverSound(ui, stub);

  // A new card shows what it asks for a moment and folds up to a portrait.
  let held = true;
  const expand = (on: boolean) => {
    el.classList.toggle('open', on);
    el.classList.toggle('peek', held && !on);
    attr(stub, 'aria-expanded', String(on));
  };
  const shut = () => {
    held = false;
    expand(el.matches(':hover') || el.contains(document.activeElement));
  };
  fold();
  fold = shut;
  let peek = window.setTimeout(shut, PEEK_MS);
  el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && expand(true));
  el.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && !el.contains(document.activeElement) && expand(false));
  el.addEventListener('focusin', () => expand(true));
  el.addEventListener('focusout', (e) => !el.contains(e.relatedTarget as Node | null) && !el.matches(':hover') && expand(false));
  expand(false);

  /** Hold the folded card open for a line of news. */
  const announce = (text: string) => {
    say.textContent = text;
    held = true;
    expand(el.classList.contains('open'));
    clearTimeout(peek);
    peek = window.setTimeout(() => {
      shut();
      say.textContent = words.textContent;
    }, PEEK_MS);
  };

  let noted: Resident['note'] = null;
  let weighing = false;
  let bars: ReturnType<typeof condition>[] = [];
  const stops: (() => void)[] = [];
  return {
    el,
    dispose: () => {
      clearTimeout(peek);
      if (weighing) game.weigh(null);
      stops.forEach((stop) => stop());
    },
    update(r) {
      const restless = r.state === 'restless';
      el.classList.toggle('restless', restless);
      const text = restless ? r.complaint : r.ask;
      if (words.textContent !== text) words.textContent = say.textContent = text;
      if (r.note !== noted) {
        noted = r.note;
        note.hidden = !noted;
        const line = noted ? `The last room: ${noted.text}` : '';
        note.textContent = line;
        if (noted?.close) announce(line);
      }
      tag.replaceChildren(restless ? 'Restless' : 'Looking for a home', ja(JA.wish));
      skip.hidden = restless;
      if (bars.length !== r.conditions.length) {
        bars = r.conditions.map((c, i) => condition(ui, c, i));
        rows.replaceChildren(...bars.map((b) => b.row));
        pips.replaceChildren(...bars.map((b) => b.pip));
      }
      r.conditions.forEach((c, i) => bars[i]!.update(c));
      attr(stub, 'aria-label', `${r.name}, ${r.trade}. ${r.conditions.filter((c) => c.met).length} of ${r.conditions.length} wishes met. Fly there`);
    },
  };

  /** One line of the ask: a live bar, and a shortcut to the lens or guide plate that explains it. */
  function condition(u: Ui, c: Condition, index: number) {
    const pip = h('i.pip');
    const bar = h('span.bar', {}, h('i'));
    const text = h('span');
    const line = h('span.cond-text', {}, text);
    if (c.formation) line.append(ja(FORMATION_JA[c.formation]));
    let aid: HTMLElement | null = null;
    if (c.field) {
      const field = c.field;
      aid = h('button.aid', { type: 'button', 'aria-label': `${FIELDS[field].name} lens`, onclick: () => {
        u.game.uiSound('select');
        u.game.setLens(store.view.lens === field ? null : field);
      } }, icon(field));
      stops.push(store.watch((v) => v.lens === field, (on) => attr(aid!, 'aria-pressed', String(on))));
    }
    const how = h('small.how');
    if (c.formation)
      stops.push(store.watch((v) => v.codex.find((e) => e.kind === c.formation)!, (e) => {
        how.textContent = e.count ? '' : e.hint;
      }));
    const row = h('li', {}, h('span.mark', {}, icon('check')), line, aid, bar, how);
    const weigh = (on: boolean) => {
      if (on === weighing) return;
      weighing = on;
      row.classList.toggle('weighing', on);
      u.game.weigh(on ? id : null, index);
    };
    onHover(row, () => weigh(true));
    row.addEventListener('pointerleave', () => weigh(false));
    let last = c.progress;
    let cue = 0;
    return {
      row,
      pip,
      update(n: Condition) {
        text.textContent = n.text;
        if (n.how) how.textContent = n.met ? '' : n.how;
        row.classList.toggle('met', n.met);
        for (const x of [row, pip]) x.style.setProperty('--v', String(n.met ? 1 : Math.min(0.96, n.progress)));
        pip.classList.toggle('met', n.met);
        if (Math.abs(n.progress - last) > 0.005) {
          clearTimeout(cue);
          const up = n.progress > last;
          const clear = () => [row, pip].forEach((x) => x.classList.remove('up', 'down'));
          clear();
          for (const x of [row, pip]) x.classList.add(up ? 'up' : 'down');
          cue = window.setTimeout(clear, CUE_MS);
        }
        last = n.progress;
      },
    };
  }
}
