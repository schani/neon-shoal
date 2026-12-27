import type { Tool } from '../../game';
import { STYLES, type Swatch } from '../../model';
import { DISTRICT_JA, TOOL_JA } from '../art/captions';
import { hoverSound, iconKey, onlyIn, type Ui } from '../core/context';
import { attr, fragment, h, hex, ja, roving } from '../core/dom';

const TOOLS: readonly { id: Tool; name: string; key: string; text: string }[] = [
  { id: 'build', name: 'Build', key: 'B', text: 'Click water, a wall or a roof to build' },
  { id: 'erase', name: 'Erase', key: 'X', text: 'Take rooms away. Right click does too' },
  { id: 'paint', name: 'Paint', key: 'C', text: 'Change district and colour of what stands' },
];

const swatchVars = (s: Swatch): string => `--w:${hex(s.wall)};--t:${hex(s.trim)};--n:${hex(s.neon)};--m:${hex(s.neon2)}`;

/** The bottom sign: tools, then the district line with its six stops, then the colours of the chosen district. */
export function mountPalette(ui: Ui): void {
  const { game, store } = ui;

  const tools = h('div.tools-row', { role: 'radiogroup', 'aria-label': 'Tool' });
  for (const t of TOOLS) {
    const b = iconKey(ui, { icon: t.id, tip: { title: t.name, ja: TOOL_JA[t.id], key: t.key, text: t.text }, onclick: () => game.setTool(t.id) });
    attr(b, 'role', 'radio');
    store.watch((v) => v.tool === t.id, (on) => attr(b, 'aria-checked', String(on)));
    tools.append(b);
  }

  const line = h('div.districts', { role: 'radiogroup', 'aria-label': 'District' });
  for (const s of STYLES) {
    const b = h('button.stop-key', { type: 'button', role: 'radio', 'aria-label': `${s.name}. ${s.blurb}`, 'aria-keyshortcuts': s.id + 1, style: `--c:var(--line-${s.key})`, onclick: () => {
      game.uiSound('select');
      game.setStyle(s.id);
    } }, h('img.thumb', { src: `${import.meta.env.BASE_URL}assets/ui/districts/${s.key}.webp`, alt: '', width: 168, height: 140 }), h('span.leg', {}, h('i')), h('span.stop-name', {}, s.name, ja(DISTRICT_JA[s.key])));
    hoverSound(ui, b);
    ui.tips.attach(b, () => ({ title: s.name, ja: DISTRICT_JA[s.key], key: String(s.id + 1), text: s.blurb }));
    store.watch((v) => v.style === s.id, (on) => attr(b, 'aria-checked', String(on)));
    line.append(b);
  }

  const swatches = h('div.swatches', { role: 'radiogroup', 'aria-label': 'Colour' });
  STYLES[0]!.hues.forEach((_, i) => {
    const b = h('button.swatch', { type: 'button', role: 'radio', onclick: () => {
      game.uiSound('select');
      game.setHue(i);
    } }, fragment('<svg viewBox="0 0 36 36" aria-hidden="true"><rect class="wall" width="36" height="36" rx="7"/><path class="trim" d="M0 26h36v3a7 7 0 0 1-7 7H7a7 7 0 0 1-7-7Z"/><path class="tube" d="M8 18.500h13"/><path class="tube two" d="M26 18.500h2"/></svg>'));
    hoverSound(ui, b);
    ui.tips.attach(b, () => ({ title: STYLES[store.view.style]!.hues[i]!.name, key: '[ ]' }));
    store.watch((v) => v.hue === i, (on) => attr(b, 'aria-checked', String(on)));
    store.watch((v) => v.style, (style) => {
      const s = STYLES[style]!.hues[i]!;
      attr(b, 'style', swatchVars(s));
      attr(b, 'aria-label', s.name);
    });
    swatches.append(b);
  });

  for (const g of [tools, line, swatches]) roving(g);
  const el = h('div.palette.plate.hung.fades.dock', { role: 'toolbar', 'aria-label': 'Building' }, tools, h('i.rule'), line, h('i.rule'), swatches);
  ui.root.append(el);
  onlyIn(ui, el, 'build');
}
