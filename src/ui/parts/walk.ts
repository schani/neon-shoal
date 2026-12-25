import type { GameView } from '../../game';
import { JA } from '../art/captions';
import { onlyIn, type Ui } from '../core/context';
import { attr, h, hex, icon, ja } from '../core/dom';

type Device = 'mouse' | 'touch' | 'gamepad';

const CONTROLS: Record<Device, readonly (readonly [string, string])[]> = {
  mouse: [['W A S D', 'Walk'], ['Mouse', 'Look'], ['Shift', 'Run'], ['Space', 'Jump'], ['E', 'Talk, ride, enter']],
  touch: [['Left thumb', 'Walk'], ['Right thumb', 'Look'], ['Tap the sign', 'Talk, ride, enter']],
  gamepad: [['Left stick', 'Walk'], ['Right stick', 'Look'], ['A', 'Talk, ride, enter'], ['B', 'Back']],
};

const HINT_MS = 7000;

const coarse = matchMedia('(hover: none) and (pointer: coarse)');
/** The game learns of fingers from the canvas, and a phone can get here by buttons alone. */
const using = (v: GameView): Device => (v.device === 'mouse' && coarse.matches ? 'touch' : v.device);

/** On foot: a dot, a prompt, somebody's words, and the way out. */
export function mountWalk(ui: Ui): void {
  const { store, game } = ui;
  const reticle = h('i.reticle', { 'aria-hidden': 'true' });

  const promptText = h('span');
  const promptKey = h('kbd', {}, 'E');
  const prompt = h('button.prompt.plate.dock', { type: 'button', onclick: () => game.act() }, promptKey, promptText);
  store.watch((v) => (v.mode === 'walk' ? v.prompt : null), (p) => {
    prompt.hidden = !p;
    reticle.classList.toggle('near', !!p);
    if (p) promptText.textContent = p;
  });

  const who = h('strong');
  const words = h('span');
  const speech = h('div.speech.plate.dock', { role: 'status' }, h('i.speech-mark', { 'aria-hidden': 'true' }), h('p', {}, who, words));
  store.watch((v) => (v.mode === 'walk' ? v.speech : null), (s) => {
    speech.hidden = !s;
    if (!s) return;
    speech.style.setProperty('--c', hex(s.color));
    who.textContent = s.name;
    words.textContent = s.text;
  });

  const leave = h('button.leave.plate.hung.dock', { type: 'button', onclick: () => {
    game.uiSound('close');
    game.build();
  } }, icon('walkOut'), h('span', {}, 'Back to building', ja(JA.leave)), h('kbd', {}, 'Esc'));
  onlyIn(ui, leave, 'walk');

  const keys = h('dl');
  const hints = h('div.walk-hints.plate.dock', {}, keys);
  hints.hidden = true;
  let timer = 0;
  const teach = (on: boolean) => {
    clearTimeout(timer);
    hints.hidden = !on;
    if (!on) return;
    keys.replaceChildren(...CONTROLS[using(store.view)].flatMap(([k, what]) => [h('dt', {}, h('kbd', {}, k)), h('dd', {}, what)]));
    timer = window.setTimeout(() => (hints.hidden = true), HINT_MS);
  };
  store.watch((v) => (v.mode === 'walk' && !v.uiHidden ? using(v) : null), (d) => {
    teach(!!d);
    if (d) promptKey.textContent = d === 'gamepad' ? 'A' : d === 'touch' ? 'Tap' : 'E';
  });

  const grab = h('p.grab.dock', { 'aria-hidden': 'true' }, 'Click to look around');
  store.watch((v) => v.mode === 'walk' && using(v) === 'mouse' && !v.pointerLocked && !v.uiHidden, (on) => {
    grab.hidden = !on;
  });

  const knob = h('i');
  const stick = h('div.stick', { 'aria-hidden': 'true' }, knob);
  store.watch((v) => v.stick, (s) => {
    stick.hidden = !s;
    if (!s) return;
    stick.style.transform = `translate(${s.x}px, ${s.y}px)`;
    knob.style.transform = `translate(${s.dx}px, ${s.dy}px)`;
  });

  ui.root.append(leave, reticle, grab, stick, h('div.walk-foot', {}, speech, prompt, hints));
  store.watch((v) => v.mode === 'walk' && !v.uiHidden, (on) => attr(reticle, 'hidden', !on));
}
