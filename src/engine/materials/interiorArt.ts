/** Artwork for rooms behind windows: 8 back walls, 4 pieces of furniture, 4 people, 4 window sills. Layout is read by wgsl/rooms.ts. */
export const INTERIOR_SIZE = 2048;

type Ctx = OffscreenCanvasRenderingContext2D;
const pick = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const BOOKS = ['#c8553d', '#e0a458', '#4f7c78', '#8a5a83', '#d8cdb4', '#3d5a80', '#7d8f4e', '#e8e0cf', '#b23a48'];

function rect(c: Ctx, color: string, x: number, y: number, w: number, h: number, r = 0): void {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}
function blob(c: Ctx, color: string, x: number, y: number, rx: number, ry = rx, turn = 0): void {
  c.fillStyle = color;
  c.beginPath();
  c.ellipse(x, y, rx, ry, turn, 0, 7);
  c.fill();
}
function line(c: Ctx, color: string, width: number, ...pts: number[]): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
  c.stroke();
}
function shelf(c: Ctx, r: () => number, x: number, y: number, w: number, h: number): void {
  let at = x + 4;
  while (at < x + w - 14) {
    const bw = 8 + r() * 14;
    const bh = h * (0.55 + r() * 0.38);
    if (r() > 0.12) rect(c, BOOKS[Math.floor(r() * BOOKS.length)]!, at, y + h - bh, bw - 1, bh);
    at += bw;
  }
  rect(c, '#5b3c26', x, y + h, w, 7);
}
function pot(c: Ctx, r: () => number, x: number, y: number, s: number): void {
  for (let i = 0; i < 9; i++) blob(c, ['#4d7a45', '#6c9a52', '#355f3f'][i % 3]!, x + (r() - 0.5) * s * 1.3, y - s * (0.7 + r() * 0.9), s * 0.16, s * 0.42, (r() - 0.5) * 2);
  rect(c, '#b5633f', x - s * 0.35, y - s * 0.55, s * 0.7, s * 0.55, s * 0.08);
}

const WALLS: readonly ((c: Ctx, r: () => number) => void)[] = [
  (c, r) => {
    rect(c, '#6b4a30', 30, 60, 452, 452);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) shelf(c, r, 40 + x * 148, 70 + y * 88, 138, 78);
  },
  (c, r) => {
    rect(c, '#b9c7c0', 0, 210, 512, 130);
    for (let x = 0; x < 512; x += 32) line(c, '#94a69e', 2, x, 210, x, 340);
    for (let y = 210; y < 340; y += 32) line(c, '#94a69e', 2, 0, y, 512, y);
    for (let x = 0; x < 4; x++) rect(c, '#4d6f73', 8 + x * 126, 60, 118, 130, 6);
    rect(c, '#dcd3c0', 0, 340, 512, 16);
    for (let x = 0; x < 4; x++) rect(c, '#3f5c60', 8 + x * 126, 362, 118, 150, 6);
    for (let i = 0; i < 6; i++) rect(c, BOOKS[i]!, 40 + i * 74 + r() * 20, 300 - r() * 14, 26, 44, 6);
    line(c, '#777', 4, 30, 222, 300, 222);
    for (let i = 0; i < 4; i++) blob(c, '#444a4d', 60 + i * 62, 262, 22);
  },
  (c, r) => {
    for (const [x, y, w, h, k] of [[50, 90, 110, 140, 0], [180, 70, 90, 90, 3], [180, 180, 90, 70, 5], [300, 100, 150, 110, 2]] as const) {
      rect(c, '#2f241c', x, y, w, h);
      rect(c, BOOKS[k]!, x + 8, y + 8, w - 16, h - 16);
      blob(c, BOOKS[(k + 4) % 9]!, x + w * (0.3 + r() * 0.4), y + h * 0.6, w * 0.18);
    }
    rect(c, '#5b3c26', 40, 300, 420, 10);
    for (let i = 0; i < 5; i++) pot(c, r, 80 + i * 86, 300, 36);
    rect(c, '#7a5538', 60, 400, 390, 112, 8);
  },
  (c, r) => {
    rect(c, '#9a7a52', 30, 60, 452, 260);
    for (let i = 0; i < 22; i++) rect(c, ['#40474a', '#c8553d', '#d8a24a', '#59666b'][i % 4]!, 50 + (i % 8) * 54, 80 + Math.floor(i / 8) * 80, 10 + r() * 18, 34 + r() * 30, 5);
    rect(c, '#5b4630', 0, 360, 512, 22);
    for (let i = 0; i < 6; i++) rect(c, ['#6f7f86', '#a8743f', '#4a5a52'][i % 3]!, 16 + i * 82, 400, 72, 112, 4);
  },
  (c, r) => {
    rect(c, '#d9a0a8', 60, 60, 120, 170);
    blob(c, '#f4e1c1', 120, 130, 36);
    rect(c, '#53708a', 330, 80, 120, 120);
    line(c, '#2f241c', 3, 0, 40, 128, 62, 256, 42, 384, 62, 512, 40);
    for (let i = 0; i < 13; i++) blob(c, '#fff3c0', 20 + i * 39, 52 + Math.sin(i * 1.55) * 9, 8);
    rect(c, '#6b4a30', 90, 320, 340, 192, 20);
    rect(c, '#e8dcc4', 110, 380, 140, 70, 18);
    rect(c, '#e8dcc4', 268, 380, 140, 70, 18);
    pot(c, r, 470, 512, 90);
  },
  (c, r) => {
    for (let y = 0; y < 3; y++) {
      rect(c, '#3a281c', 20, 130 + y * 88, 472, 8);
      for (let i = 0; i < 17; i++) {
        const h = 40 + r() * 32;
        rect(c, ['#3d7d5c', '#a8552f', '#c9a13e', '#5d7fa6', '#8d3f4d'][Math.floor(r() * 5)]!, 30 + i * 27, 130 + y * 88 - h, 16, h, 5);
        rect(c, '#d8d0be', 35 + i * 27, 122 + y * 88 - h, 6, 10);
      }
    }
    rect(c, '#52341f', 0, 370, 512, 142);
    rect(c, '#8a5c38', 0, 362, 512, 16);
  },
  (c, r) => {
    rect(c, '#e6e8e4', 60, 80, 270, 180, 6);
    for (let i = 0; i < 16; i++) rect(c, ['#f2c14e', '#7fb7be', '#f08a8a', '#a9d18e'][i % 4]!, 76 + (i % 6) * 40, 96 + Math.floor(i / 6) * 48 + r() * 6, 28, 28);
    line(c, '#3d5a80', 4, 80, 236, 140, 210, 190, 226, 300, 190);
    for (let x = 0; x < 3; x++) for (let y = 0; y < 4; y++) rect(c, '#8f999c', 360 + x * 46, 250 + y * 64, 42, 58, 3);
    pot(c, r, 120, 512, 110);
  },
  (c, r) => {
    for (let x = 0; x < 4; x++) {
      rect(c, '#23282c', 14 + x * 124, 70, 112, 442, 4);
      for (let y = 0; y < 13; y++) {
        rect(c, '#363d42', 22 + x * 124, 82 + y * 32, 96, 24, 2);
        for (let i = 0; i < 5; i++) blob(c, ['#7dffb0', '#ffd166', '#66d9ff', '#ff7a7a', '#363d42'][Math.floor(r() * 5)]!, 34 + x * 124 + i * 15, 94 + y * 32, 4);
      }
    }
  },
];

const FURNITURE: readonly ((c: Ctx, r: () => number) => void)[] = [
  (c) => {
    line(c, '#2c2622', 7, 440, 512, 440, 160);
    c.fillStyle = '#f3dcae';
    c.beginPath();
    c.moveTo(405, 90);
    c.lineTo(475, 90);
    c.lineTo(500, 165);
    c.lineTo(380, 165);
    c.fill();
    rect(c, '#7d3f3a', 20, 330, 330, 120, 30);
    rect(c, '#94504a', 5, 380, 60, 110, 24);
    rect(c, '#94504a', 305, 380, 60, 110, 24);
    rect(c, '#a45c54', 50, 410, 270, 60, 16);
    rect(c, '#d9a45b', 80, 360, 70, 60, 14);
  },
  (c) => {
    rect(c, '#7b5434', 90, 370, 330, 20, 6);
    line(c, '#5b3c26', 14, 125, 390, 115, 512);
    line(c, '#5b3c26', 14, 385, 390, 395, 512);
    for (const x of [40, 410]) {
      line(c, '#3f2a1c', 11, x + 30, 290, x + 30, 512);
      rect(c, '#3f2a1c', x, 410, 66, 14, 4);
      line(c, '#3f2a1c', 9, x + 60, 420, x + 62, 512);
      line(c, '#3f2a1c', 9, x + 4, 420, x + 2, 512);
    }
    blob(c, '#e9e2d2', 200, 362, 34, 9);
    blob(c, '#c8553d', 300, 350, 26, 18);
  },
  (c, r) => {
    for (let i = 0; i < 16; i++) blob(c, ['#3f6b43', '#588a4d', '#2e5236'][i % 3]!, 330 + (r() - 0.5) * 220, 250 + (r() - 0.5) * 240, 24, 74, (r() - 0.5) * 2.4);
    line(c, '#4a3524', 9, 330, 420, 330, 250);
    rect(c, '#d7cdb8', 270, 410, 120, 102, 14);
    rect(c, '#476a6f', 30, 340, 190, 130, 34);
    rect(c, '#5b8187', 50, 410, 150, 60, 14);
  },
  (c) => {
    rect(c, '#c6bfae', 60, 380, 400, 16, 4);
    line(c, '#59626a', 10, 90, 396, 90, 512);
    line(c, '#59626a', 10, 430, 396, 430, 512);
    rect(c, '#1c2126', 170, 260, 170, 100, 6);
    rect(c, '#8fd3e8', 178, 268, 154, 84, 3);
    rect(c, '#1c2126', 246, 360, 18, 20);
    rect(c, '#31474f', 360, 300, 90, 120, 22);
    line(c, '#31474f', 12, 405, 420, 405, 500);
    line(c, '#31474f', 8, 370, 508, 440, 508);
  },
];

/** Heads, shirts and trousers; the third is a robot. */
const PEOPLE: readonly ((c: Ctx) => void)[] = [
  (c) => {
    rect(c, '#33415c', 88, 280, 34, 226, 12);
    rect(c, '#33415c', 132, 280, 34, 226, 12);
    rect(c, '#d9822b', 74, 120, 106, 190, 34);
    line(c, '#c06f20', 28, 172, 150, 206, 215, 160, 232);
    blob(c, '#c98f6a', 156, 226, 14);
    rect(c, '#f2efe6', 142, 204, 24, 28, 4);
    blob(c, '#c98f6a', 127, 80, 34, 40);
    blob(c, '#2b1d16', 122, 62, 40, 30);
  },
  (c) => {
    rect(c, '#6b3f5c', 82, 260, 92, 246, 26);
    rect(c, '#b7506f', 78, 124, 98, 170, 34);
    line(c, '#a54663', 26, 88, 160, 70, 220, 112, 240);
    rect(c, '#e8e0cf', 92, 214, 66, 46, 4);
    blob(c, '#e3b48f', 127, 84, 32, 38);
    blob(c, '#4a2b1d', 127, 62, 38, 28);
    blob(c, '#4a2b1d', 127, 26, 20);
  },
  (c) => {
    rect(c, '#7c8a90', 92, 330, 26, 176, 8);
    rect(c, '#7c8a90', 138, 330, 26, 176, 8);
    rect(c, '#c9d2d2', 66, 160, 124, 180, 22);
    rect(c, '#4fc3c7', 98, 200, 60, 40, 6);
    line(c, '#9aa7aa', 18, 190, 190, 216, 260);
    line(c, '#9aa7aa', 18, 66, 190, 34, 130);
    rect(c, '#c9d2d2', 76, 60, 104, 84, 26);
    rect(c, '#1d2529', 90, 82, 76, 34, 14);
    blob(c, '#8ff5e8', 112, 99, 8);
    blob(c, '#8ff5e8', 146, 99, 8);
    line(c, '#9aa7aa', 6, 128, 60, 128, 30);
    blob(c, '#ff7a59', 128, 26, 9);
  },
  (c) => {
    rect(c, '#3f5a3c', 86, 330, 34, 176, 12);
    rect(c, '#3f5a3c', 134, 330, 34, 176, 12);
    rect(c, '#e6d5a8', 72, 170, 110, 180, 36);
    line(c, '#d6c390', 24, 82, 200, 40, 110);
    line(c, '#d6c390', 24, 172, 200, 214, 130);
    blob(c, '#8a5a3c', 127, 130, 33, 38);
    blob(c, '#d8d8d8', 127, 112, 38, 26);
  },
];

const SILLS: readonly ((c: Ctx, r: () => number) => void)[] = [
  (c) => {
    line(c, '#2a2320', 22, 330, 236, 420, 240, 440, 190);
    blob(c, '#2a2320', 250, 180, 78, 76);
    blob(c, '#2a2320', 190, 108, 50, 44);
    c.beginPath();
    for (const [x, y] of [[146, 90], [150, 34], [186, 70], [200, 70], [232, 34], [234, 92]] as const) c.lineTo(x, y);
    c.fill();
    blob(c, '#ffd76a', 174, 104, 7, 9);
    blob(c, '#ffd76a', 208, 104, 7, 9);
  },
  (c, r) => {
    for (let i = 0; i < 4; i++) pot(c, r, 70 + i * 124, 256, 66 + r() * 34);
  },
  (c, r) => {
    line(c, '#5b3c26', 16, 180, 230, 200, 150, 150, 100);
    for (const [x, y] of [[130, 90], [200, 70], [240, 130], [170, 60]] as const) blob(c, '#55803f', x, y, 48, 24);
    rect(c, '#7a4a35', 110, 216, 150, 40, 6);
    let x = 320;
    for (let i = 0; i < 7; i++) {
      const w = 14 + r() * 12;
      rect(c, BOOKS[i]!, x, 90 + r() * 40, w, 170);
      x += w + 1;
    }
  },
  (c) => {
    blob(c, '#f4efe2', 150, 190, 58, 68);
    blob(c, '#f4efe2', 150, 104, 48, 42);
    line(c, '#f4efe2', 24, 190, 160, 214, 70);
    rect(c, '#c8463a', 112, 138, 76, 14, 6);
    blob(c, '#e8b23a', 150, 164, 13);
    blob(c, '#33251d', 134, 100, 5);
    blob(c, '#33251d', 166, 100, 5);
    for (const [x, color] of [[300, '#4f9a8a'], [350, '#c9a13e'], [400, '#8d5a9a']] as const) {
      rect(c, color, x, 120, 34, 136, 10);
      rect(c, color, x + 11, 80, 12, 50, 4);
    }
  },
];

export function drawInteriors(): OffscreenCanvas {
  const canvas = new OffscreenCanvas(INTERIOR_SIZE, INTERIOR_SIZE);
  const c = canvas.getContext('2d')!;
  c.lineCap = c.lineJoin = 'round';
  const tile = (x: number, y: number, w: number, h: number, seed: number, draw: (c: Ctx, r: () => number) => void, back?: string) => {
    c.save();
    c.beginPath();
    c.rect(x, y, w, h);
    c.clip();
    c.translate(x, y);
    if (back) rect(c, back, 0, 0, w, h);
    draw(c, pick(seed * 7919 + 13));
    c.restore();
  };
  WALLS.forEach((d, i) => tile((i % 4) * 512, i < 4 ? 512 : 0, 512, 512, i, d, '#cfc6b6'));
  FURNITURE.forEach((d, i) => tile(i * 512, 1024, 512, 512, i, d));
  PEOPLE.forEach((d, i) => tile(i * 256, 1536, 256, 512, i, d));
  SILLS.forEach((d, i) => tile(1024 + Math.floor(i / 2) * 512, i % 2 ? 1536 : 1792, 512, 256, i, d));
  return canvas;
}
