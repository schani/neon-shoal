import { fontStack } from './signFonts';
import { ATLAS_SIZE, type IconName, SIGN_ART, SIGN_RECTS, type SignArt, type SignRect } from './signs';

/** 24 × 24 line drawings, drawn as bent tube. */
const ICONS: Record<IconName, string> = {
  bowl: 'M3 11h18c0 5-3.500 8-6.500 9h-5C6.500 19 3 16 3 11z M8 8c-1-1.500 1-2.500 0-4 M12 8c-1-1.500 1-2.500 0-4 M16 8c-1-1.500 1-2.500 0-4',
  tooth: 'M7 3c-3 0-4.500 2.500-4 6 .5 3 1.500 4 2 8 .3 2.500 1 4 2 4 1.500 0 1.500-6 5-6s3.500 6 5 6c1 0 1.700-1.500 2-4 .5-4 1.500-5 2-8 .5-3.500-1-6-4-6-2 0-3 1.200-5 1.200S9 3 7 3z',
  cat: 'M4 4l4 4h8l4-4v9c0 5-4 8-8 8s-8-3-8-8z M8.500 12.500v1 M15.500 12.500v1 M11 16.500l1 1 1-1 M1.500 14l3.500.5 M22.500 14l-3.500.5',
  umbrella: 'M12 3C6 3 2.500 7 2.500 12h19C21.500 7 18 3 12 3z M12 12v6.500c0 3 4 3 4 .3 M12 1.500V3 M8.500 12c0-4 1.500-7 3.500-9 2 2 3.500 5 3.500 9',
  fish: 'M2.500 12c3-5 9-6.500 13-2.500L21 6c-1 4-1 8 0 12l-5.500-3.500C11.500 18.500 5.500 17 2.500 12z M7.500 10.800v.4 M11 8.500c1.500 2 1.500 5 0 7',
  moon: 'M19.500 14.500A8.500 8.500 0 1 1 10 4a7 7 0 0 0 9.500 10.500z M14 4h4l-4 4h4 M20 8.500h2l-2 2h2',
  keys: 'M3 5h18v14H3z M7.500 13v6 M12 13v6 M16.500 13v6 M6.300 5v8h2.400V5 M10.800 5v8h2.400V5 M15.300 5v8h2.400V5',
  plant: 'M7 15h10l-1.200 6H8.200z M12 15V8 M12 10C12 6 9 4 5 4c0 4 3 6 7 6 M12 8c0-3.500 2.500-5.500 7-5.500 0 4-3 6-7 6.500',
  wrench: 'M20.500 7a5 5 0 0 1-6.800 5.500L7 19.500a2.100 2.100 0 0 1-3-3l7-6.700A5 5 0 0 1 16.800 3.200L14 6l1 3 3 1z',
  glasses: 'M10.500 13a3.800 3.800 0 1 1-7.600 0 3.800 3.800 0 0 1 7.600 0z M21.100 13a3.800 3.800 0 1 1-7.600 0 3.800 3.800 0 0 1 7.600 0z M10.500 12.500c1-1 2-1 3 0 M2.900 12l1.500-4 M21.100 12l-1.500-4',
  octopus: 'M5.500 12V9.500a6.500 6.500 0 0 1 13 0V12c0 3 2.500 3 2.500 5.500 M5.500 12c0 3-2.500 3-2.500 5.500 M8.500 14c0 3-1.500 3.500-1.500 6.500 M12 14.500V21 M15.500 14c0 3 1.500 3.500 1.500 6.500 M9.500 9v.6 M14.500 9v.6',
  cup: 'M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z M17 10.500h1.500a2.500 2.500 0 0 1 0 5H17 M8 6c-.8-1.200.8-2 0-3.500 M12.500 6c-.8-1.200.8-2 0-3.500',
  scissors: 'M9 8.500L20 18 M9 15.500L20 6 M9 6.500a2.800 2.800 0 1 1-5.600 0 2.800 2.800 0 0 1 5.600 0z M9 17.500a2.800 2.800 0 1 1-5.600 0 2.800 2.800 0 0 1 5.600 0z',
  mushroom: 'M3 12c0-5 4-8.500 9-8.500S21 7 21 12z M9 12c.5 3-.5 5-1 8h8c-.5-3-1.500-5-1-8 M8 8v.5 M13 6.500v.5 M16.500 9v.5',
  bath: 'M6 12c-2.500 1-3.500 2.300-3.500 4 0 3 4.500 4.500 9.500 4.500s9.500-1.500 9.500-4.500c0-1.700-1-3-3.500-4 M8 15c-2-3 2-4 0-8 M12 15c-2-3.500 2-5 0-10 M16 15c-2-3 2-4 0-8',
  robot: 'M5 8h14v11H5z M12 8V4.500 M10.500 3.500h3 M2.500 12v4 M21.500 12v4 M9 12v1 M15 12v1 M9 16.300h6',
  lantern: 'M8 4h8 M8 20h8 M12 2v2 M12 20v2.500 M8 4c-5 3.500-5 12.500 0 16 M16 4c5 3.500 5 12.500 0 16 M4.700 9h14.600 M4.700 15h14.600',
  bubbles: 'M13 14a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M21 8a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0z M18.500 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  arrow: 'M4 12h15 M13 5.500l6.500 6.500-6.500 6.500',
  bolt: 'M13.500 2.500L5 13.500h6.500L10 21.500l9-11.500h-6.500z',
};

/** Channels: red = tube or ink in the sign's tint, green = its companion colour, blue = lit panel. */
const TINT = '#f00';
const MATE = '#0f0';
const PANEL = '#00f';
const BOARD = '#000';
const TINT_PANEL = '#5c0000';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Fonts whose own strokes are already as thin as a tube. */
const MONOLINE = new Set(['round', 'tilt', 'disco', 'dot']);

function icon(c: Ctx, name: IconName, x: number, y: number, size: number, color: string, width: number): void {
  c.save();
  c.translate(x - size / 2, y - size / 2);
  c.scale(size / 24, size / 24);
  c.lineWidth = (width * 24) / size;
  c.strokeStyle = color;
  c.stroke(new Path2D(ICONS[name]));
  c.restore();
}

/** One line of text centred on (x, y), shrunk to fit. `tube` outlines heavy fonts so they read as bent glass. */
function text(c: Ctx, a: SignArt, s: string, x: number, y: number, maxW: number, px: number, color: string, tube: number, rotate = false): void {
  c.font = `${px}px ${fontStack(a.font)}`;
  const fit = Math.min(1, maxW / c.measureText(s).width);
  c.save();
  c.translate(x, y);
  if (rotate) c.rotate(Math.PI / 2);
  c.scale(fit, fit);
  const m = c.measureText(s);
  const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  if (tube && !MONOLINE.has(a.font)) {
    c.lineWidth = tube / fit;
    c.strokeStyle = color;
    c.strokeText(s, 0, dy);
  } else {
    c.fillStyle = color;
    c.fillText(s, 0, dy);
  }
  c.restore();
}

function column(c: Ctx, a: SignArt, x: number, y0: number, y1: number, width: number, color: string, tube: number): void {
  const chars = [...a.text];
  const step = Math.min((y1 - y0) / chars.length, width * 1.12);
  const top = (y0 + y1 - step * (chars.length - 1)) / 2;
  chars.forEach((ch, i) => text(c, a, ch, x, top + i * step, width, Math.min(step * 0.98, width), color, tube, ch === 'ー'));
}

function frame(c: Ctx, w: number, h: number, inset: number, r: number, color: string, width: number): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.roundRect(inset, inset, w - inset * 2, h - inset * 2, r);
  c.stroke();
}

function plate(c: Ctx, w: number, h: number, inset: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(inset, inset, w - inset * 2, h - inset * 2, r);
  c.fill();
}

/** Lettering, icon and small print, laid out for the sign's proportions. */
function face(c: Ctx, a: SignArt, w: number, h: number, ink: string, mate: string, tube: number, pad: number): void {
  if (!a.text) {
    if (a.icon) icon(c, a.icon, w / 2, h / 2, w * 0.68, ink, tube * 1.25);
  } else if (a.shape === 'tall') {
    const iconH = a.icon ? w * 0.8 : 0;
    if (a.icon) icon(c, a.icon, w / 2, pad + iconH * 0.55, w * 0.58, mate, tube || 11);
    const subH = a.sub ? w * 0.9 : 0;
    column(c, a, w / 2, pad + iconH, h - pad - subH, w - pad * 2.3, ink, tube);
    if (a.sub) text(c, a, a.sub, w / 2, h - pad - subH * 0.45, w - pad * 2.4, w * 0.42, mate, tube * 0.8);
  } else {
    const iconW = a.icon ? h * 0.72 : 0;
    const x0 = pad + iconW;
    if (a.icon) icon(c, a.icon, pad + iconW * 0.52, h / 2, h * 0.56, mate, tube || 10);
    const cx = (x0 + w - pad) / 2;
    const cy = a.sub ? h * 0.4 : h * 0.5;
    text(c, a, a.text, cx, cy, w - x0 - pad * 1.4, h * (a.sub ? 0.46 : 0.62), ink, tube);
    if (a.sub) text(c, { ...a, font: /^[\x20-\x7e]*$/.test(a.sub) && a.font !== 'korean' ? a.font : a.font === 'stencil' ? 'heavy' : a.font }, a.sub, cx, h * 0.76, w - x0 - pad * 1.4, h * 0.2, mate, 0);
  }
}

/** Redraw what is on the canvas as lit dots on a faint matrix. */
function dots(c: Ctx, scratch: Ctx, a: SignArt, r: SignRect): void {
  const pitch = 8;
  const [w, h] = [r.w / pitch, r.h / pitch];
  scratch.setTransform(1, 0, 0, 1, 0, 0);
  scratch.fillStyle = BOARD;
  scratch.fillRect(0, 0, w, h);
  scratch.scale(1 / pitch, 1 / pitch);
  face(scratch, a, r.w, r.h, TINT, MATE, 10, 20);
  const { data } = scratch.getImageData(0, 0, w, h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      c.fillStyle = data[i]! > 90 ? TINT : data[i + 1]! > 90 ? MATE : '#160000';
      c.beginPath();
      c.arc((x + 0.5) * pitch, (y + 0.5) * pitch, 3.1, 0, 7);
      c.fill();
    }
}

function drawSign(c: Ctx, scratch: Ctx, a: SignArt, r: SignRect, i: number): void {
  const { w, h } = r;
  const s = Math.min(w, h);
  switch (a.kind) {
    case 'tube': {
      const style = i % 4;
      if (style === 0) frame(c, w, h, s * 0.055, s * 0.12, MATE, 6);
      if (style === 1) {
        frame(c, w, h, s * 0.05, s * 0.14, MATE, 6);
        frame(c, w, h, s * 0.105, s * 0.1, MATE, 4);
      }
      if (style === 2 && a.shape !== 'icon') {
        c.strokeStyle = MATE;
        c.lineWidth = 6;
        c.beginPath();
        for (const [x, y, dx, dy] of [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]] as const) {
          c.moveTo(x + dx * s * 0.3, y);
          c.lineTo(x, y);
          c.lineTo(x, y + dy * s * 0.3);
        }
        c.stroke();
      }
      face(c, a, w, h, TINT, i % 3 ? MATE : TINT, a.shape === 'wide' ? 7 : 8, s * 0.13);
      break;
    }
    case 'box':
      plate(c, w, h, 8, 14, PANEL);
      frame(c, w, h, 20, 8, i % 2 ? TINT : BOARD, 5);
      face(c, a, w, h, i % 3 ? BOARD : TINT, TINT, a.text ? 0 : 14, s * 0.13);
      break;
    case 'block':
      plate(c, w, h, 8, 14, TINT_PANEL);
      frame(c, w, h, 18, 8, MATE, 5);
      face(c, a, w, h, PANEL, PANEL, a.text ? 0 : 14, s * 0.13);
      break;
    case 'dots':
      dots(c, scratch, a, r);
      break;
    case 'stencil': {
      const pale = i % 2 === 0;
      if (pale) plate(c, w, h, 6, 6, PANEL);
      const ink = pale ? BOARD : TINT;
      if (i % 3 === 0) {
        c.fillStyle = pale ? TINT : MATE;
        for (let x = -h; x < w; x += 44) {
          c.beginPath();
          c.moveTo(x, h - 10);
          c.lineTo(x + 20, h - 30);
          c.lineTo(x + 42, h - 30);
          c.lineTo(x + 22, h - 10);
          c.fill();
        }
      } else frame(c, w, h, 16, 6, ink, 5);
      face(c, a, w, a.sub ? h * 0.96 : h, ink, pale ? TINT : MATE, a.text ? 0 : 12, s * 0.12);
    }
  }
}

/** Channel-coded artwork for every sign, laid out by SIGN_RECTS. Fonts must be loaded. */
export function drawSignAtlas(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(ATLAS_SIZE, ATLAS_SIZE);
  const c = canvas.getContext('2d', { alpha: false })!;
  const scratch = new OffscreenCanvas(256, 256).getContext('2d', { alpha: false, willReadFrequently: true })!;
  for (const x of [c, scratch]) {
    x.textAlign = 'center';
    x.lineCap = 'round';
    x.lineJoin = 'round';
  }
  SIGN_ART.forEach((a, i) => {
    const r = SIGN_RECTS[i]!;
    c.save();
    c.translate(r.x, r.y);
    c.beginPath();
    c.rect(0, 0, r.w, r.h);
    c.clip();
    drawSign(c, scratch, a, r, i);
    c.restore();
  });
  return canvas;
}
