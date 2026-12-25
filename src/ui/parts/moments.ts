import type { GameEvent } from '../../game';
import { FORMATION_KINDS } from '../../model';
import { TIERS } from '../../game/api';
import { FORMATION_JA, JA } from '../art/captions';
import { accentOf, diagramMarkup } from '../art/diagrams';
import { portraitMarkup } from '../art/portraits';
import type { Ui } from '../core/context';
import { h, hex, ja } from '../core/dom';

const REEL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ ';
const FLIP_MS = 62;
/** Older news than this many is dropped. */
const WAITING = 4;

interface Moment {
  /** Shown at the edge, out of the way of the hands. */
  side: boolean;
  /** Shown even while a photo is being framed. */
  always?: boolean;
  hold: number;
  /** Two of the same key never queue behind each other. */
  key: string;
  /** The same news for screen readers. */
  spoken: string;
  build(): HTMLElement;
}

interface Lane {
  push(m: Moment): void;
  /** Take down the oldest announcement; false when there was none. */
  skip(): boolean;
}

/** Announcements: a split-flap board in the middle for the first discovery and for tiers, slim plates at the side for the rest. */
export function mountMoments(ui: Ui): void {
  const middle = lane(ui, 'moments', 1);
  const side = lane(ui, 'moments.side', 3);
  ui.skipMoment = () => middle.skip() || side.skip();
  ui.game.onEvent((e) => {
    const m = moment(ui, e);
    if (!m) return;
    ui.say(m.spoken);
    (m.side ? side : middle).push(m);
  });
}

/** A place on screen with room for so many at once. */
function lane(ui: Ui, spec: string, room: number): Lane {
  const dock = h(`div.${spec}`, { 'aria-hidden': 'true' });
  ui.root.append(dock);
  const queue: Moment[] = [];
  const live: { el: HTMLElement; timer: number }[] = [];
  const open = () => !ui.store.view.uiHidden && (ui.store.view.mode === 'build' || ui.store.view.mode === 'walk');

  const next = () => {
    while (dock.childElementCount < room) {
      const at = open() ? 0 : queue.findIndex((q) => q.always);
      const m = queue[at];
      if (!m) return;
      queue.splice(at, 1);
      const el = m.build();
      el.classList.add('dock');
      const shown = { el, timer: window.setTimeout(() => end(shown), m.hold) };
      el.addEventListener('click', () => end(shown));
      dock.append(el);
      live.push(shown);
    }
  };
  const end = (shown: (typeof live)[number] | undefined) => {
    const at = shown ? live.indexOf(shown) : -1;
    if (at < 0) return false;
    const [{ el, timer }] = live.splice(at, 1) as [(typeof live)[number]];
    clearTimeout(timer);
    el.hidden = true;
    window.setTimeout(() => {
      el.remove();
      next();
    }, ui.calm() ? 0 : 180);
    return true;
  };
  // News waits while a photo is being framed or the signs are hidden.
  ui.store.watch(open, (on) => {
    if (on) next();
    else while (live.length) end(live[0]);
  });
  return {
    push(m) {
      if (queue.some((q) => q.key === m.key)) return;
      if (queue.length >= WAITING) queue.shift();
      queue.push(m);
      next();
    },
    skip: () => end(live[0]),
  };
}

function moment(ui: Ui, e: GameEvent): Moment | null {
  switch (e.type) {
    case 'discover': {
      const { kind, name, text } = e.entry;
      const spoken = `Discovered: ${name}. ${text}`;
      if (ui.store.view.codex.filter((c) => c.found).length > 1)
        return {
          side: true,
          hold: 3400 + text.length * 22,
          key: kind,
          spoken,
          build: () => h('div.word.found.plate', { style: `--c:${accentOf(kind)}` }, h('span.word-art', { html: diagramMarkup(kind, true) }), h('p', {}, h('strong', {}, name), h('span', {}, text))),
        };
      return {
        side: false,
        hold: 3000 + text.length * 25,
        key: kind,
        spoken,
        build: () => board(ui, accentOf(kind), String(FORMATION_KINDS.indexOf(kind) + 1).padStart(2, '0'), 'Discovered', JA.discovery, name, FORMATION_JA[kind], text),
      };
    }
    case 'tier': {
      const { index, name, next } = e.tier;
      return {
        side: false,
        hold: 5000,
        key: `tier${index}`,
        spoken: `The city is now ${name}.`,
        build: () => {
          const el = board(ui, 'var(--coral)', String(index), 'Now arriving', JA.tier, name, '', next === null ? 'The end of the line, and nobody wants to get off.' : `New life moves in. Next stop, ${TIERS[index + 1]!.name}: ${next} residents, ${TIERS[index + 1]!.rooms} rooms.`);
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
        side: true,
        hold: 2600 + (home ? thanks : complaint).length * 28,
        key: `${e.type}${id}`,
        spoken: `${name} ${home ? 'moved in' : 'is restless'}. ${home ? thanks : complaint}`,
        build: () => h('div.word.plate', { style: `--c:${hex(color)}` }, h('span', { html: portraitMarkup(id, color) }), h('p', {}, h('strong', {}, `${name} ${home ? 'moved in' : 'is restless'}`), h('span', {}, home ? thanks : complaint))),
      };
    }
    case 'notice':
      return { side: false, always: true, hold: 2600, key: e.text, spoken: e.text, build: () => h('div.notice.plate', {}, e.text) };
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
