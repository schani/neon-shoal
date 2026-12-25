import type { PhotoState } from '../../game';
import { LENSES } from '../../game/api';
import { JA } from '../art/captions';
import { hoverSound, iconKey, onlyIn, type Ui } from '../core/context';
import { attr, clamp, h, icon, roving } from '../core/dom';

type Dial = 'aperture' | 'focus' | 'exposure' | 'roll';

interface DialSpec {
  id: Dial;
  name: string;
  min: number;
  max: number;
  /** Slider travel is logarithmic, for quantities that double rather than add. */
  log?: boolean;
  /** Snaps to this value when close. */
  rest?: number;
  read(v: number): string;
}

const DIALS: readonly DialSpec[] = [
  { id: 'aperture', name: 'Aperture', min: 1.2, max: 16, log: true, read: (v) => `f/${v < 10 ? v.toFixed(1) : v.toFixed(0)}` },
  { id: 'focus', name: 'Focus', min: 1, max: 400, log: true, read: (v) => (v >= 395 ? '∞' : `${v < 10 ? v.toFixed(1) : v.toFixed(0)} m`) },
  { id: 'exposure', name: 'Exposure', min: -2, max: 2, rest: 0, read: (v) => `${v > 0.04 ? '+' : v < -0.04 ? '−' : ''}${Math.abs(v).toFixed(1)}` },
  { id: 'roll', name: 'Roll', min: -30, max: 30, rest: 0, read: (v) => `${v > 0.4 ? '+' : v < -0.4 ? '−' : ''}${Math.abs(v).toFixed(0)}°` },
];

/** Shadow, middle and highlight of each film. */
const FILM: Record<string, readonly [string, string, string]> = {
  neutral: ['#1b2438', '#c0705c', '#f4dcae'],
  'Teal rain': ['#0c2c36', '#3f9c9a', '#f2c795'],
  'Kodak night': ['#20182a', '#d9803f', '#ffe2a0'],
  'Blue hour': ['#10182c', '#56709a', '#d9dff0'],
  Bleach: ['#23282b', '#8f938c', '#f3efe2'],
  Sodium: ['#26170c', '#d1852c', '#ffdf98'],
  Mono: ['#17181b', '#7f8286', '#eceae4'],
  Fog: ['#3b4146', '#8d9496', '#d6d8d4'],
};

export function mountPhoto(ui: Ui): void {
  const { game, store } = ui;
  const finder = h('div.finder', { 'aria-hidden': 'true' }, ...['tl', 'tr', 'bl', 'br'].map((c) => h('i', { class: c })), h('b'));
  store.watch((v) => v.photo.roll, (r) => finder.classList.toggle('level', Math.abs(r) < 0.5));

  const back = iconKey(ui, { icon: 'back', tip: { title: 'Back to building', key: 'Esc' }, onclick: () => game.build() });
  const matte = h('div.matte', { 'aria-hidden': 'true' });
  store.watch((v) => v.mode === 'photo' && v.photo.scope, (on) => matte.classList.toggle('on', on));
  const dials = h('div.dials', {}, bag(ui), ...DIALS.map((d) => ruler(ui, d)));
  const strips = h('div.strips.scroll', { role: 'radiogroup', 'aria-label': 'Film' });
  store.watch((v) => v.photo.grades, (grades) => {
    strips.replaceChildren(...grades.map((g) => {
      const [a, b, c] = FILM[g] ?? ['#1b2438', '#8a7a92', '#f0e0c0'];
      const name = g[0]!.toUpperCase() + g.slice(1);
      const s = h('button.film', { type: 'button', role: 'radio', 'data-grade': g, onclick: () => {
        game.uiSound('select');
        game.setPhoto({ grade: g });
      } }, h('span.frames', {}, ...[a, b, c].map((x) => h('i', { style: `background:${x}` }))), name);
      hoverSound(ui, s);
      return s;
    }));
    roving(strips);
  });
  store.watch((v) => v.photo.grade, (g) => {
    for (const s of strips.children) attr(s, 'aria-checked', String((s as HTMLElement).dataset.grade === g));
  });

  let busy = false;
  const shutter = h('button.shutter', { type: 'button', 'aria-label': 'Take the photo', onclick: async () => {
    if (busy) return;
    busy = true;
    shutter.classList.add('busy');
    flash.classList.remove('go');
    void flash.offsetWidth;
    flash.classList.add('go');
    await game.takePhoto().finally(() => {
      busy = false;
      shutter.classList.remove('busy');
    });
  } }, h('i'));
  ui.tips.attach(shutter, () => ({ title: 'Shutter', ja: JA.photo, key: 'Enter' }));
  ui.shoot = () => shutter.click();
  const flash = h('div.flash', { 'aria-hidden': 'true' });

  const camera = h('section.camera.plate.dock', { 'aria-label': 'Camera' }, back, h('div.camera-mid', {}, dials, strips), shutter);
  // A click with the mouse leaves Enter to the shutter.
  camera.addEventListener('click', (e) => e.detail > 0 && (document.activeElement as HTMLElement | null)?.blur());
  ui.root.append(matte, finder, flash, camera);
  onlyIn(ui, camera, 'photo');
  onlyIn(ui, finder, 'photo');
  game.onEvent((e) => {
    if (e.type === 'photo') print(ui, e.url, e.name);
  });
  store.watch((v) => v.mode, (m) => {
    if (m !== 'photo') putAway(ui);
  });
}

/** Four fixed lenses, and the wide anamorphic frame. */
function bag(ui: Ui): HTMLElement {
  const { store, game } = ui;
  const lenses = h('span.primes', { role: 'radiogroup', 'aria-label': 'Lens, in millimetres' });
  for (const mm of LENSES) {
    const b = h('button', { type: 'button', role: 'radio', onclick: () => {
      game.uiSound('select');
      game.setPhoto({ lens: mm });
    } }, String(mm));
    store.watch((v) => v.photo.lens === mm, (on) => attr(b, 'aria-checked', String(on)));
    lenses.append(b);
  }
  roving(lenses);
  const scope = h('button.scope', { type: 'button', role: 'switch', 'aria-label': 'Anamorphic frame, 2.39 to 1', onclick: () => {
    game.uiSound('select');
    game.setPhoto({ scope: !store.view.photo.scope });
  } }, '2.39');
  store.watch((v) => v.photo.scope, (on) => attr(scope, 'aria-checked', String(on)));
  return h('div.ruler.bag', {}, h('span', {}, 'Lens'), h('span.led', {}, 'mm'), h('span.primes-row', {}, lenses, scope));
}

function ruler(ui: Ui, d: DialSpec): HTMLElement {
  const { store, game } = ui;
  const warp = (v: number) => (d.log ? Math.log(v) : v);
  const lo = warp(d.min);
  const hi = warp(d.max);
  const input = h('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': d.name });
  const out = h('output.led');
  input.addEventListener('input', () => {
    const t = lo + ((hi - lo) * Number(input.value)) / 1000;
    let v = d.log ? Math.exp(t) : t;
    if (d.rest !== undefined && Math.abs(v - d.rest) < Math.abs(d.max - d.min) * 0.018) v = d.rest;
    game.setPhoto({ [d.id]: v } as Partial<PhotoState>);
  });
  input.addEventListener('dblclick', () => d.rest !== undefined && game.setPhoto({ [d.id]: d.rest } as Partial<PhotoState>));
  store.watch((v) => v.photo[d.id], (v) => {
    const t = clamp((warp(v) - lo) / (hi - lo), 0, 1);
    if (document.activeElement !== input || Math.abs(Number(input.value) - t * 1000) > 25) input.value = String(Math.round(t * 1000));
    out.textContent = d.read(v);
    attr(input, 'aria-valuetext', d.read(v));
  });
  return h('label.ruler', {}, h('span', {}, d.name), out, input);
}

/** Clears the print from the screen and its picture from memory. */
function putAway(ui: Ui): void {
  const veil = ui.root.querySelector('.print-veil');
  if (!veil) return;
  URL.revokeObjectURL(veil.querySelector('img')!.src);
  veil.remove();
}

/** The developed print: caption to write on, and a way to keep it. */
function print(ui: Ui, url: string, name: string): void {
  putAway(ui);
  const before = document.activeElement as HTMLElement | null;
  const veil = h('div.print-veil', { role: 'dialog', 'aria-label': 'Your photo', onclick: (e: MouseEvent) => e.target === veil && close() });
  const close = () => {
    ui.game.uiSound('close');
    putAway(ui);
    before?.focus({ preventScroll: true });
  };
  const day = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const save = h('a.btn.main', { href: url, download: /\.\w+$/.test(name) ? name : `${name}.png` }, icon('save'), 'Save image');
  const again = h('button.btn', { type: 'button', onclick: close }, 'Take another');
  const { hourName, hour } = ui.store.view;
  veil.append(
    h('figure.print', {}, h('img', { src: url, alt: 'The photo you just took' }), h('figcaption', {}, h('span', {}, 'Neon Shoal, ', hourName.toLowerCase()), h('small', {}, `${day} · ${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`))),
    h('div.print-keys', {}, save, again),
    h('p.print-note', {}, 'Photos are not kept in the game.'),
  );
  veil.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    close();
  });
  ui.root.append(veil);
  save.focus({ preventScroll: true });
  ui.game.uiSound('open');
}
