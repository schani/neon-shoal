import type { GameEvent } from '../../game';
import { FORMATION_KINDS } from '../../model';
import { TIERS } from '../../game/api';
import { FORMATION_JA, JA } from '../art/captions';
import { accentOf } from '../art/diagrams';
import { portraitMarkup } from '../art/portraits';
import type { Ui } from '../core/context';
import { h, hex, ja } from '../core/dom';

const REEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ';
const FLIP_MS = 62;

interface Moment {
  /** Shown before anything still waiting. */
  urgent: boolean;
  /** Shown even while a photo is being framed. */
  always?: boolean;
  hold: number;
  /** Two of the same key never queue behind each other. */
  key: string;
  /** The same news for screen readers. */
  spoken: string;
  build(): HTMLElement;
}

/** Announcements under the top edge: a split-flap board for discoveries and tiers, slim plates for the rest. */
export function mountMoments(ui: Ui): void {
  const dock = h('div.moments', { 'aria-hidden': 'true' });
  ui.root.append(dock);
  const queue: Moment[] = [];
  let live: { el: HTMLElement; timer: number } | null = null;

  const open = () => !ui.store.view.uiHidden && (ui.store.view.mode === 'build' || ui.store.view.mode === 'walk');
  const next = () => {
    const at = open() ? 0 : queue.findIndex((q) => q.always);
    const m = queue[at];
    if (!m) return;
    queue.splice(at, 1);
    const el = m.build();
    el.classList.add('dock');
    el.addEventListener('click', end);
    dock.append(el);
    live = { el, timer: window.setTimeout(end, m.hold) };
  };
  const end = () => {
    if (!live) return;
    const { el, timer } = live;
    live = null;
    clearTimeout(timer);
    el.hidden = true;
    window.setTimeout(() => {
      el.remove();
      if (!live) next();
    }, ui.calm() ? 0 : 180);
  };
  const push = (m: Moment) => {
    ui.say(m.spoken);
    if (queue.some((q) => q.key === m.key)) return;
    const at = m.urgent ? queue.findIndex((q) => !q.urgent) : -1;
    if (at < 0) queue.push(m);
    else queue.splice(at, 0, m);
    if (!live) next();
    else if (queue.length > 2) {
      clearTimeout(live.timer);
      live.timer = window.setTimeout(end, 1400);
    }
  };
  // News waits while a photo is being framed or the signs are hidden.
  ui.store.watch(open, (on) => {
    if (!on) end();
    else if (!live) next();
  });
  ui.skipMoment = () => {
    const had = !!live;
    end();
    return had;
  };

  ui.game.onEvent((e) => {
    const m = moment(ui, e);
    if (m) push(m);
  });
}

function moment(ui: Ui, e: GameEvent): Moment | null {
  switch (e.type) {
    case 'discover': {
      const { kind, name, text } = e.entry;
      return {
        urgent: true,
        hold: 4000 + text.length * 40,
        key: kind,
        spoken: `Discovered: ${name}. ${text}`,
        build: () => board(ui, accentOf(kind), String(FORMATION_KINDS.indexOf(kind) + 1).padStart(2, '0'), 'Discovered', JA.discovery, name, FORMATION_JA[kind], text),
      };
    }
    case 'tier': {
      const { index, name, next } = e.tier;
      return {
        urgent: true,
        hold: 6800,
        key: `tier${index}`,
        spoken: `The city is now ${name}.`,
        build: () => {
          const el = board(ui, 'var(--coral)', String(index), 'Now arriving', JA.tier, name, '', next === null ? 'The end of the line, and nobody wants to get off.' : `New life moves in. Next stop, ${TIERS[index + 1]!.name}, at ${next} residents.`);
          const map = h('span.line-map.big', { style: `--p:${(index - 1) / (TIERS.length - 1)}` }, h('span.track', {}, h('span.done')), ...TIERS.map((_, i) => h(i <= index ? 'i.stop.past' : 'i.stop')), h('span.train'));
          el.append(map);
          window.setTimeout(() => map.style.setProperty('--p', String(index / (TIERS.length - 1))), ui.calm() ? 0 : 500);
          return el;
        },
      };
    }
    case 'moveIn':
    case 'restless': {
      const { id, name, color, thanks, complaint } = e.resident;
      const home = e.type === 'moveIn';
      return {
        urgent: false,
        hold: 3000 + (home ? thanks : complaint).length * 40,
        key: `${e.type}${id}`,
        spoken: `${name} ${home ? 'moved in' : 'is restless'}. ${home ? thanks : complaint}`,
        build: () => h('div.word.plate', { style: `--c:${hex(color)}` }, h('span', { html: portraitMarkup(id, color) }), h('p', {}, h('strong', {}, `${name} ${home ? 'moved in' : 'is restless'}`), h('span', {}, home ? thanks : complaint))),
      };
    }
    case 'notice':
      return { urgent: false, always: true, hold: 2600, key: e.text, spoken: e.text, build: () => h('div.notice.plate', {}, e.text) };
    default:
      return null;
  }
}

function board(ui: Ui, color: string, num: string, kicker: string, kickerJa: string, name: string, nameJa: string, text: string): HTMLElement {
  const flaps = h('div.flaps');
  const cells = [...name.toUpperCase()].map((ch) => {
    const c = h('span.flap', {}, h('b', {}, ' '));
    flaps.append(c);
    return { el: c, face: c.firstElementChild as HTMLElement, ch };
  });
  cells.forEach(({ el, face, ch }, i) => {
    if (ui.calm()) {
      face.textContent = ch;
      return;
    }
    let left = 3 + Math.floor(i * 0.8) + (i % 3);
    const tick = () => {
      left--;
      face.textContent = left <= 0 ? ch : REEL[(REEL.indexOf(ch) + REEL.length * 2 - left * 5) % REEL.length]!;
      face.animate([{ transform: 'rotateX(-85deg)' }, { transform: 'none' }], { duration: FLIP_MS, easing: 'ease-in' });
      if (left > 0) window.setTimeout(tick, FLIP_MS + 8);
      else el.classList.add('set');
    };
    window.setTimeout(tick, 160);
  });
  return h('div.board.plate.hung', { style: `--c:${color};--len:${name.length}` }, h('p.board-kicker', {}, h('span.bullet', {}, num), kicker, ja(nameJa || kickerJa)), flaps, h('p.board-text', {}, text));
}
