import type { Ui } from '../core/context';
import { attr, clamp, clockText, fragment, h, icon, ja } from '../core/dom';
import { JA } from '../art/captions';

/** Sky near the horizon and overhead through the day: hour, low, high. */
const SKY: readonly (readonly [number, string, string])[] = [
  [0, '#2a2347', '#0b1024'],
  [5, '#4a3058', '#141a38'],
  [6.5, '#e8a088', '#48607e'],
  [9, '#c9c8b4', '#6b8ea2'],
  [12, '#d4d8c4', '#7ba3b2'],
  [16, '#e8bf90', '#7486a2'],
  [17.5, '#ff9a5c', '#5a5f8c'],
  [19.2, '#d24a7a', '#2a2350'],
  [21, '#4a2a5c', '#10142c'],
  [24, '#2a2347', '#0b1024'],
];

const PRESETS: readonly (readonly [string, number])[] = [
  ['Dawn', 6.5],
  ['Noon', 12],
  ['Golden', 17.25],
  ['Dusk', 19.75],
  ['Night', 22],
];

/** Noon at the top. */
const turn = (hour: number): number => (hour / 24) * 360 - 180;
const polar = (deg: number, r: number): string => `${(100 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)} ${(100 - r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;

const STEP = 5 / 60;

export function clockPanel(ui: Ui, box: HTMLElement): void {
  const { game, store } = ui;
  const ring = (i: 1 | 2) => `conic-gradient(from 180deg, ${SKY.map((k) => `${k[i]} ${((k[0] / 24) * 100).toFixed(1)}%`).join(', ')})`;
  let ticks = '';
  for (let i = 0; i < 24; i++) ticks += `M${polar(turn(i), 64)}L${polar(turn(i), i % 6 ? 67 : 71)}`;
  const face = fragment(
    `<svg viewBox="0 0 200 200" aria-hidden="true"><path class="ticks" d="${ticks}"/>${[0, 6, 12, 18].map((n) => `<text x="${polar(turn(n), 53).replace(' ', '" y="')}">${String(n).padStart(2, '0')}</text>`).join('')}</svg>`,
  );
  const hand = h('span.hand', {}, h('i'));
  const time = h('span.led.dial-time');
  const name = h('span.dial-name');
  const dial = h('div.dial', { role: 'slider', tabindex: 0, 'aria-label': 'Time of day', 'aria-valuemin': 0, 'aria-valuemax': 24 }, h('span.sky', { style: `background:${ring(2)}` }, h('i', { style: `background:${ring(1)}` })), face, hand, h('span.dial-mid', {}, time, name));

  const set = (hour: number) => {
    const v = (Math.round((hour + 24) / STEP) * STEP) % 24;
    if (Math.abs(v - store.view.hour) > 1e-4) game.setHour(v);
  };
  let grip: DOMRect | null = null;
  const point = (e: PointerEvent) => {
    if (!grip) return;
    const a = Math.atan2(e.clientX - grip.left - grip.width / 2, grip.top + grip.height / 2 - e.clientY);
    set((a / (Math.PI * 2)) * 24 + 12);
  };
  dial.addEventListener('pointerdown', (e) => {
    dial.setPointerCapture(e.pointerId);
    grip = dial.getBoundingClientRect();
    dial.classList.add('held');
    point(e);
  });
  dial.addEventListener('pointermove', point);
  for (const end of ['pointerup', 'pointercancel']) {
    dial.addEventListener(end, () => {
      if (grip) game.uiSound('select');
      grip = null;
      dial.classList.remove('held');
    });
  }
  dial.addEventListener('keydown', (e) => {
    const by = { ArrowRight: 0.25, ArrowUp: 0.25, ArrowLeft: -0.25, ArrowDown: -0.25, PageUp: 1, PageDown: -1 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    set(clamp(store.view.hour, 0, 24) + by);
  });
  store.watch((v) => Math.round(v.hour * 60), (m) => {
    hand.style.rotate = `${turn(m / 60)}deg`;
    attr(dial, 'aria-valuenow', (m / 60).toFixed(2));
  });
  store.watch((v) => `${clockText(v.hour)}, ${v.hourName}`, (t) => {
    const [clock, hour] = t.split(', ');
    time.textContent = clock!;
    name.textContent = hour!;
    attr(dial, 'aria-valuetext', t);
  });

  const run = h('button.btn.run', { type: 'button', role: 'switch', onclick: () => {
    game.uiSound('select');
    game.setClockRuns(!store.view.clockRuns);
  } });
  store.watch((v) => v.clockRuns, (on) => {
    attr(run, 'aria-checked', String(on));
    run.replaceChildren(icon(on ? 'pause' : 'play'), on ? 'Hold this hour' : 'Let time pass');
  });
  const presets = h('div.presets', {}, ...PRESETS.map(([label, hour]) => h('button', { type: 'button', onclick: () => {
    game.uiSound('select');
    game.setHour(hour);
  } }, label)));
  box.append(h('p.pop-title', {}, 'Time of day', ja(JA.time)), dial, presets, run);
}
