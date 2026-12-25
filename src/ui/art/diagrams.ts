import type { FormationKind } from '../../model';

/** Isometric line drawings of the formations, 160 × 112, drawn from little block scenes. */
interface Box {
  x: number;
  y: number;
  z: number;
  /** Height in floors. */
  h: number;
  w?: number;
  d?: number;
  kind: 'deck' | 'room' | 'focus' | 'water';
}

type Pt = readonly [number, number];
const TILE = 15;
const FLOOR = 10;
const iso = (x: number, y: number, z: number): Pt => [(x - y) * TILE, (x + y) * TILE * 0.5 - z * FLOOR];
const at = (x: number, y: number, z: number): string => iso(x, y, z).map((v) => v.toFixed(1)).join(' ');
/** Closed outline, always wound the same way so overlapping ones merge under the nonzero rule. */
function poly(...pts: Pt[]): string {
  let area = 0;
  pts.forEach(([x, y], i) => {
    const [u, v] = pts[(i + 1) % pts.length]!;
    area += x * v - u * y;
  });
  if (area < 0) pts.reverse();
  return `M${pts.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
}

const DECK = 0.35;
const room = (x: number, y: number, h: number, z = 0): Box => ({ x, y, z, h, kind: 'room' });
const focus = (x: number, y: number, h: number, z = 0): Box => ({ x, y, z, h, kind: 'focus' });
const deck = (x: number, y: number, w = 1, d = 1): Box => ({ x, y, z: -DECK, h: DECK, w, d, kind: 'deck' });
/** Tint laid over open cells. */
const ground = (x: number, y: number, w = 1, d = 1, z = 0): Box => ({ x, y, z, h: 0, w, d, kind: 'focus' });
const water = (x: number, y: number, w = 1, d = 1): Box => ({ x, y, z: -DECK, h: 0, w, d, kind: 'water' });

/** Things drawn in the accent colour, anchored to a spot in the scene. */
const g = (x: number, y: number, z: number, art: string): string => `<g transform="translate(${at(x, y, z)})">${art}</g>`;
const TREE = '<path d="M0 0v-6"/><circle class="a" cy="-9" r="4.5"/>';
const LANTERN = '<path d="M0-5v2"/><ellipse class="a" rx="2.2" ry="2.8"/>';
const STEAM = '<path d="M-3 0c-2-3 2-4 0-7M3-1c-2-3 2-4 0-7"/>';
const BOAT = '<path class="a" d="M-9-2 9 2.5 5 6-6 3Z"/><path d="M-1 0v-6l5 4"/>';
const STALL = '<path class="a" d="M-6-5 0-8l6 3-6 3Z"/><path d="M-6-5v4M6-5v4M0-2v4"/>';

interface Scene {
  accent: string;
  boxes: readonly Box[];
  /** Drawn on top, once found. */
  extra?: string;
}

const SCENES: Record<FormationKind, Scene> = {
  courtyard: {
    accent: '#8fd06a',
    boxes: [deck(0, 0, 3, 3), ground(1, 1), room(0, 0, 3), room(1, 0, 2), room(2, 0, 3), room(0, 1, 2), room(0, 2, 2), room(2, 1, 1), room(1, 2, 1), room(2, 2, 1)],
    extra: g(1.4, 1.4, 0, TREE),
  },
  commons: {
    accent: '#6cc77a',
    boxes: [deck(0, 0, 5, 5), ground(1, 1, 3, 3), ...[0, 1, 2, 3, 4].flatMap((i) => [room(i, 0, i % 2 ? 2 : 3), ...(i ? [room(0, i, i % 2 ? 3 : 2)] : [])]), ...[1, 2, 3, 4].map((i) => room(4, i, 1)), ...[1, 2, 3].map((i) => room(i, 4, 1))],
    extra: g(1.6, 1.6, 0, TREE) + g(2.9, 1.7, 0, TREE) + g(1.7, 2.9, 0, TREE) + `<path d="M${at(1.3, 3.6, 0)}Q${at(2.4, 2.4, 0)} ${at(3.7, 2.9, 0)}"/>`,
  },
  lagoon: {
    accent: '#3fd0c2',
    boxes: [water(1, 1, 3, 2), deck(0, 0, 5, 1), deck(0, 1, 1, 2), deck(4, 1, 1, 2), deck(0, 3, 5, 1), room(0, 0, 2), room(1, 0, 1), room(4, 0, 2), room(0, 3, 1)],
    extra: g(2.1, 2, -DECK, '<path d="M-9 0q4.5-4 9 0t9 0M-3 6q3-3 6 0"/>') + g(3.2, 1.7, -DECK, '<ellipse class="a" rx="4" ry="2"/>'),
  },
  arch: {
    accent: '#ffb454',
    boxes: [deck(0, 0, 4, 2), ground(1, 0, 2, 2), room(0, 0, 3), room(3, 0, 3), room(0, 1, 2), focus(1, 0, 1, 2), focus(2, 0, 1, 2), room(3, 1, 1)],
    extra: g(1.5, 0.9, 1.4, LANTERN) + g(2.5, 0.9, 1.4, LANTERN),
  },
  skybridge: {
    accent: '#6fb7f2',
    boxes: [deck(0, 0, 1, 2), deck(4, 0, 1, 2), room(0, 0, 5), room(4, 0, 5), focus(1, 0, 1, 3), focus(2, 0, 1, 3), focus(3, 0, 1, 3), room(0, 1, 2), room(4, 1, 1)],
    extra: `<path d="M${at(1, 0.5, 5)}L${at(2.5, 0.5, 4.1)}L${at(4, 0.5, 5)}" stroke-dasharray="1 2.5"/>`,
  },
  canyon: {
    accent: '#ff7fae',
    boxes: [deck(0, 0, 4, 3), ground(0, 1, 4, 1), room(0, 0, 4), room(1, 0, 5), room(2, 0, 4), room(3, 0, 5), room(0, 2, 4), room(1, 2, 1.5), room(2, 2, 1), room(3, 2, 1)],
    extra: `<path d="M${at(1, 1, 4)}L${at(1, 2, 3.2)}M${at(3, 1, 3.5)}L${at(3, 2, 1)}"/>` + g(2.5, 1.05, 2.6, '<path class="a" d="M-3-7 3-4V7L-3 4Z"/>'),
  },
  crown: {
    accent: '#ff6f61',
    boxes: [deck(0, 0, 3, 3), room(1, 1, 7), focus(1, 1, 1, 7), room(0, 0, 3), room(1, 0, 2), room(2, 1, 2), room(0, 1, 3), room(1, 2, 1), room(2, 2, 1), room(2, 0, 2), room(0, 2, 2)],
    extra: g(1.5, 1.5, 8, '<path d="M0 0v-15M-3.5-5h7M-2.2-9h4.4"/><circle class="a" cy="-16.5" r="2"/><path d="M-7-20a9 9 0 0 0 0 7M7-20a9 9 0 0 1 0 7"/>'),
  },
  relay: {
    accent: '#ffd35c',
    boxes: [water(-1, -1, 4, 4), deck(0, 0, 2, 2), room(0, 0, 5), focus(0, 0, 0.8, 5), room(1, 0, 1)],
    extra: g(0.5, 0.5, 5.5, '<path class="a" opacity=".55" stroke="none" d="M0-1 44-15V-1Z"/><path class="a" opacity=".3" stroke="none" d="M0-1-40 4v10Z"/>'),
  },
  nightmarket: {
    accent: '#ff9a4a',
    boxes: [deck(0, 0, 4, 4), ground(1, 1, 3, 3), room(0, 0, 3), room(1, 0, 2), room(2, 0, 4), room(3, 0, 2), room(0, 1, 2), room(0, 2, 3), room(0, 3, 1)],
    extra: g(1.7, 1.7, 0.3, STALL) + g(3, 1.9, 0.3, STALL) + g(1.9, 3, 0.3, STALL) + `<path d="M${at(1, 1, 2)}Q${at(2.2, 1.6, 1)} ${at(3.8, 1, 2)}" stroke-dasharray=".1 3.2" stroke-width="2.4"/>`,
  },
  terrace: {
    accent: '#58cfd8',
    boxes: [deck(0, 0, 3, 3), room(0, 0, 4), room(1, 0, 4), room(2, 0, 3), room(0, 1, 4), room(0, 2, 3), room(1, 1, 2), ground(1.12, 1.12, 0.76, 0.76, 2), room(2, 1, 2.6), room(1, 2, 2.6), room(2, 2, 1)],
    extra: g(1.4, 1.4, 2, STEAM),
  },
  skyport: {
    accent: '#7ee0ff',
    boxes: [deck(0, 0, 3, 2), room(0, 0, 5), room(1, 0, 5), room(0, 1, 5), room(1, 1, 5), ground(0.1, 0.1, 1.8, 1.8, 5), room(2, 0, 3), room(2, 1, 2)],
    extra: g(1, 1, 5, '<ellipse rx="10" ry="5"/><path d="M-3-2.5v5M3-2.5v5M-3 0h6"/>') + g(1.3, 0.7, 6.9, '<path class="a" d="M-9 0q2-4.5 9-4.5T9 0q-9 4-18 0Z"/><path d="M-11-1.5h4M7-1.5h4"/>'),
  },
  stair: {
    accent: '#8fd06a',
    boxes: [deck(0, 0, 5, 2), ...[5, 4, 3, 2, 1].flatMap((h, i) => [room(i, 0, h), { ...ground(i + 0.1, 0.1, 0.8, 0.8, h) }]), room(0, 1, 1), room(1, 1, 1)],
    extra: [5, 4, 3, 2, 1].map((h, i) => g(i + 0.5, 0.6, h, '<path d="M-3-1q0-4-2-5M0 0v-6M3-1q0-4 2-5"/>')).join(''),
  },
  pier: {
    accent: '#e8b45a',
    boxes: [water(0, -1.5, 6, 4), deck(0, 0, 2, 2), { ...deck(2, 0, 3, 1) }, ground(2, 0, 3, 1), room(0, 0, 2), room(1, 0, 1), room(0, 1, 1)],
    extra: g(4, 1.8, -DECK, BOAT) + g(4.7, 0.4, 0, '<path d="M0 0v-8"/><circle class="a" cy="-9" r="1.8"/>'),
  },
  stilt: {
    accent: '#c79bff',
    boxes: [water(0, -0.5, 5, 3.5), deck(0, 0, 2, 2), room(0, 0, 4), room(1, 0, 3), focus(2, 0, 1, 2), focus(3, 0, 1, 2), room(0, 1, 2), room(1, 1, 1)],
    extra: g(2.7, 0.8, 1.5, LANTERN) + g(3.6, 0.8, 1.5, LANTERN) + g(3.2, 1, 0, '<path d="M-10 4q5-3 10 0t10 0" opacity=".8"/>'),
  },
  monolith: {
    accent: '#ff5f9e',
    boxes: [deck(0, 0, 3, 3), room(0, 0, 7), room(1, 0, 7), room(0, 1, 7), room(1, 1, 7), room(2, 0, 2), room(2, 1, 1), room(0, 2, 1), room(1, 2, 1)],
    extra: `<path class="a" d="${poly(iso(0.2, 2, 6.5), iso(1.8, 2, 6.5), iso(1.8, 2, 2.2), iso(0.2, 2, 2.2))}"/>` + g(1, 2, 4.3, '<path d="M-6-6 6 0M-6-1 3 3.5M-6 4l8 4" stroke="#141924" stroke-width="1.8"/>'),
  },
  orbital: {
    accent: '#5fe0d0',
    boxes: [water(1, 1, 4, 4), deck(0, 0, 6, 1), deck(0, 1, 1, 4), deck(5, 1, 1, 4), deck(0, 5, 6, 1), focus(2.5, 2.5, DECK, -DECK), focus(2.5, 2.5, 2), room(0, 0, 2), room(1, 0, 1), room(5, 0, 1), room(0, 5, 1)],
    extra: g(3, 3, 4.2, '<ellipse rx="34" ry="13" stroke-dasharray="2 3" transform="rotate(-8)"/><path class="a" d="M-35-3c4-9 17-12 28-5 4 2.5 7 2 10-2 1 4-1 7-4 8 3 1.5 5 4 4 7-4-2.5-7-3-11-1.5-11 4-23 2-27-6.5Z"/><path d="M-29-3h.1" stroke="#141924" stroke-width="2"/>'),
  },
};

const PAPER = '#f3ecdc';

function faces(b: Box): readonly { d: string; tone: number }[] {
  const { x, y, z, h } = b;
  const w = b.w ?? 1;
  const d = b.d ?? 1;
  const top = { d: poly(iso(x, y, z + h), iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x, y + d, z + h)), tone: 0 };
  if (!h) return [top];
  return [
    { d: poly(iso(x, y + d, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x, y + d, z)), tone: 1 },
    { d: poly(iso(x + w, y, z + h), iso(x + w, y + d, z + h), iso(x + w, y + d, z), iso(x + w, y, z)), tone: 2 },
    top,
  ];
}

const FILL = {
  room: ['#46536e', '#2f3950', '#232b3e'],
  deck: ['#38425a', '#262e42', '#1f2638'],
  water: ['#1b3f52', '#1b3f52', '#1b3f52'],
} as const;

/** Windows on the two visible walls. */
function windows(b: Box): string {
  let d = '';
  for (let f = 0.5; f < b.h; f++) {
    d += `M${at(b.x + 0.3, b.y + 1, b.z + f)}L${at(b.x + 0.7, b.y + 1, b.z + f)}M${at(b.x + 1, b.y + 0.3, b.z + f)}L${at(b.x + 1, b.y + 0.7, b.z + f)}`;
  }
  return `<path d="${d}" stroke="#ffd9a0" stroke-width="2.2" opacity=".8" stroke-linecap="butt"/>`;
}

export function diagramMarkup(kind: FormationKind, found: boolean): string {
  const { accent, boxes, extra = '' } = SCENES[kind];
  const order = [...boxes].sort((a, b) => Number(b.kind === 'water') - Number(a.kind === 'water') || Number(b.z < 0) - Number(a.z < 0) || a.x + a.y - (b.x + b.y) + (a.z + a.h - b.z - b.h) * 0.001 || a.z - b.z);
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const b of boxes) {
    for (const [px, py] of [iso(b.x, b.y + (b.d ?? 1), b.z), iso(b.x + (b.w ?? 1), b.y, b.z), iso(b.x, b.y, b.z + b.h), iso(b.x + (b.w ?? 1), b.y + (b.d ?? 1), b.z)]) {
      x0 = Math.min(x0, px);
      x1 = Math.max(x1, px);
      y0 = Math.min(y0, py);
      y1 = Math.max(y1, py);
    }
  }
  const top = { crown: 22, skyport: 24, orbital: 14, relay: 4 }[kind as string] ?? 0;
  y0 -= top;
  const s = Math.min(1.35, 146 / (x1 - x0), 100 / (y1 - y0));
  const frame = `translate(${(80 - ((x0 + x1) / 2) * s).toFixed(1)} ${(56 - ((y0 + y1) / 2) * s).toFixed(1)}) scale(${s.toFixed(3)})`;
  let body: string;
  if (found) {
    body = order
      .map((b) => {
        const lit = b.kind === 'focus';
        const f = faces(b)
          .map(({ d, tone }) =>
            lit
              ? `<path d="${d}" fill="${accent}" fill-opacity="${b.h ? [0.9, 0.62, 0.48][tone] : 0.34}" stroke="${accent}"/>`
              : `<path d="${d}" fill="${FILL[b.kind as 'room'][tone]}" stroke="${b.kind === 'water' ? '#3b6f82' : PAPER}" stroke-opacity="${b.kind === 'room' ? 0.75 : 0.5}"/>`,
          )
          .join('');
        return f + (b.kind === 'room' ? windows(b) : '');
      })
      .join('');
    body += `<g class="extra" stroke="${accent}" stroke-width="1.5" style="--a:${accent}">${extra}</g>`;
  } else {
    const all = order.filter((b) => b.kind !== 'water' && (b.h > 0)).flatMap(faces).map((f) => f.d).join('');
    body = `<path d="${all}" stroke="#9fc0ea" stroke-width="3.4"/><path d="${all}" fill="#1f3a63" stroke="#1f3a63" stroke-width="1"/><path d="${all}" fill="url(#hatch)" stroke="none"/>`;
  }
  return `<svg class="diagram" viewBox="0 0 160 112" aria-hidden="true"><g transform="${frame}" fill="none" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}

export const accentOf = (kind: FormationKind): string => SCENES[kind].accent;
