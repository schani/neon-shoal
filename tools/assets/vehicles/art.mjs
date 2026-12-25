/**
 * Lettering, plates and labels of the fleet: where each picture sits in the atlas, and how it is drawn (in a browser's
 * canvas, by drawArt.mjs). Every name on it is invented.
 */
export const SIZE = 2048;
const MARGIN = 6;
/** Atlas pixels per unit of the drawings. */
export const SCALE = 0.88;

const BLACK = '#0c0c0c';
const WHITE = '#e6e3da';
const YELLOW = '#d9a520';
const RED = '#a8231c';

// Helpers for the drawings below. They run inside the page, so each drawing gets them as `k`.
export const KIT = {
  text(g, s, x, y, size, font, fill, { align = 'center', wide = 0, space = 0, squeeze = 1 } = {}) {
    g.save();
    g.font = `${size}px ${font}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.letterSpacing = `${space}px`;
    g.fillStyle = fill;
    g.translate(x, y);
    const w = g.measureText(s).width * squeeze;
    g.scale(squeeze * (wide && w > wide ? wide / w : 1), 1);
    g.fillText(s, 0, 0);
    g.restore();
  },
  stripes(g, w, h, a, b, step) {
    g.fillStyle = a;
    g.fillRect(0, 0, w, h);
    g.fillStyle = b;
    for (let x = -h; x < w + h; x += step * 2) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h, 0);
      g.lineTo(x + h + step, 0);
      g.lineTo(x + step, h);
      g.fill();
    }
  },
  sign(g, cx, cy, r, fill) {
    g.beginPath();
    for (let i = 0; i < 3; i++) g.lineTo(cx + Math.sin((i * 2 * Math.PI) / 3) * r, cy + r * 0.2 - Math.cos((i * 2 * Math.PI) / 3) * r);
    g.closePath();
    g.fillStyle = fill;
    g.lineJoin = 'round';
    g.fill();
  },
};
const PLUS = '"M PLUS Rounded 1c"';
const DELA = '"Dela Gothic One"';
const STENCIL = '"Saira Stencil One"';
const DOT = 'DotGothic16';
const PARK = '"National Park Variable"';
const F = { PLUS, DELA, STENCIL, DOT, PARK, BLACK, WHITE, YELLOW, RED };

const plate = (city, code, bg, fg) => ({
  w: 440, h: 130, city, code, bg, fg,
  draw(g, w, h, k, c) {
    g.fillStyle = c.bg;
    g.beginPath();
    g.roundRect(2, 2, w - 4, h - 4, 14);
    g.fill();
    g.strokeStyle = c.fg;
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(9, 9, w - 18, h - 18, 9);
    g.stroke();
    k.text(g, c.city, w * 0.5, 30, 24, F.PLUS, c.fg, { space: 6 });
    k.text(g, c.code, w * 0.5, 82, 84, F.PARK, c.fg, { wide: 390, space: 2 });
  },
});
const lit = (text, colour, w = 640, h = 128, size = 104) => ({
  w, h, text, colour, size,
  draw(g, w, h, k, c) {
    g.fillStyle = '#050404';
    g.fillRect(0, 0, w, h);
    k.text(g, c.text, w / 2, h / 2 + 2, c.size, F.DOT, c.colour, { wide: w * 0.94 });
    g.fillStyle = '#050404';
    for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 1.6, h);
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1.6);
  },
});
const lines = (w, h, rows, more = {}) => ({
  w, h, rows, ...more,
  draw(g, w, h, k, c) {
    if (c.bg) {
      g.fillStyle = c.bg;
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, c.round ?? 6);
      g.fill();
    }
    if (c.frame) {
      g.strokeStyle = c.frame;
      g.lineWidth = 5;
      g.strokeRect(8, 8, w - 16, h - 16);
    }
    for (const [s, x, y, size, font, fill, o] of c.rows) k.text(g, s, x * w, y * h, size, font, fill, { wide: w * 0.96, ...o });
  },
});

const CELLS = {
  plateA: plate('NEON SHOAL', 'KZ·44-07', '#d8d6cc', '#1b2a24'),
  plateB: plate('NEON SHOAL', 'HC·88-214', '#c9a227', '#14120c'),
  plateC: plate('NEON SHOAL', 'PV·20-19', '#23382f', '#d8d6c8'),
  plateD: plate('NEON SHOAL', 'BT·61-30', '#d8d6cc', '#1b2a24'),
  vent: {
    w: 220, h: 70,
    draw(g, w, h) {
      g.fillStyle = '#050505';
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.roundRect(6, 6 + i * 13, w - 12, 6, 3);
        g.fill();
      }
    },
  },
  jack: lines(240, 74, [['▲ LIFT POINT', 0.5, 0.36, 30, PARK, BLACK], ['吊上位置', 0.5, 0.74, 24, PLUS, BLACK, { space: 8 }]], { bg: YELLOW }),
  noStep: lines(300, 90, [['NO STEP', 0.5, 0.36, 46, STENCIL, WHITE, { space: 3 }], ['足場にするな', 0.5, 0.78, 26, PLUS, WHITE]]),
  hot: {
    w: 330, h: 150,
    draw(g, w, h, k) {
      g.fillStyle = F.YELLOW;
      g.beginPath();
      g.roundRect(1, 1, w - 2, h - 2, 6);
      g.fill();
      k.sign(g, 70, 74, 54, F.BLACK);
      k.text(g, '!', 70, 84, 62, F.DELA, F.YELLOW);
      k.text(g, 'HOT EXHAUST', 224, 34, 30, F.PARK, F.BLACK, { wide: 184 });
      k.text(g, '高温注意', 224, 80, 42, F.DELA, F.RED, { wide: 184 });
      k.text(g, 'KEEP 3 m CLEAR', 224, 124, 22, F.PARK, F.BLACK, { wide: 184 });
    },
  },
  hazard: { w: 512, h: 56, draw: (g, w, h, k) => k.stripes(g, w, h, F.YELLOW, F.BLACK, 40) },
  check: {
    w: 512, h: 64,
    draw(g, w, h) {
      for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) if ((x + y) % 2) (g.fillStyle = F.BLACK), g.fillRect(x * 32, y * 32, 32, 32);
    },
  },
  taxiDoor: lines(520, 250, [['HARBOUR CAB', 0.5, 0.2, 66, STENCIL, BLACK, { space: 2 }], ['港湾交通', 0.5, 0.53, 74, DELA, BLACK, { space: 10 }], ['088-2217', 0.5, 0.86, 44, PARK, BLACK, { space: 6 }]]),
  taxiNumber: lines(170, 110, [['417', 0.5, 0.52, 96, STENCIL, BLACK]]),
  taxiRoof: lit('TAXI', '#ffd9a0', 420, 130, 128),
  taxiFree: lit('空車', '#ff3b1f', 200, 100, 88),
  policeSide: lines(820, 170, [['POLICE', 0.36, 0.46, 170, STENCIL, WHITE, { space: 10, wide: 560 }], ['警察', 0.86, 0.46, 104, DELA, WHITE, { wide: 210 }]]),
  policeFoot: lines(640, 60, [['SHOAL CONSTABULARY · AIR PATROL', 0.5, 0.5, 36, PARK, WHITE, { space: 4 }]]),
  policeRoof: lines(260, 220, [['61', 0.5, 0.52, 220, STENCIL, WHITE]]),
  policeLit: lit('停止 STOP', '#ff2a18', 420, 90, 76),
  vanSide: {
    w: 1000, h: 330,
    draw(g, w, h, k) {
      g.fillStyle = '#1d4a57';
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(150, 165, 130 - i * 38, Math.PI * (1.02 + i * 0.1), Math.PI * (1.98 - i * 0.04));
        g.arc(150, 165, 108 - i * 38, Math.PI * (1.98 - i * 0.04), Math.PI * (1.02 + i * 0.1), true);
        g.fill();
      }
      k.text(g, '黒潮冷蔵', 640, 100, 158, F.DELA, '#1d4a57', { wide: 680 });
      k.text(g, 'KUROSHIO COLD CHAIN', 640, 216, 62, F.STENCIL, '#1d4a57', { wide: 680 });
      k.text(g, 'PIER 9 · DAY AND NIGHT · 088-4031', 640, 284, 38, F.PARK, '#7a2a20', { wide: 680 });
    },
  },
  vanBack: lines(420, 150, [['黒潮冷蔵', 0.5, 0.34, 80, DELA, '#1d4a57'], ['088-4031', 0.5, 0.8, 44, PARK, '#1d4a57', { space: 5 }]]),
  busFront: lit('27 第九埠頭 PIER 9', '#ffb050', 900, 110, 92),
  busSide: lit('27 PIER 9', '#ffb050', 420, 96, 80),
  busName: lines(900, 130, [['SHOAL TRANSIT', 0.32, 0.52, 104, STENCIL, WHITE, { wide: 520, space: 4 }], ['市営航空バス', 0.82, 0.52, 62, PLUS, WHITE, { wide: 300 }]]),
  busNumber: lines(200, 110, [['2704', 0.5, 0.52, 92, STENCIL, WHITE]]),
  liftName: lines(900, 190, [['HALCYON FREIGHT', 0.5, 0.36, 118, STENCIL, WHITE, { space: 4 }], ['ハルシオン貨物 — HEAVY LIFT DIVISION', 0.5, 0.82, 44, PLUS, WHITE]]),
  liftMax: lines(360, 110, [['MAX LIFT 9.5 t', 0.5, 0.34, 48, STENCIL, BLACK], ['最大荷重 9.5 t', 0.5, 0.76, 36, PLUS, BLACK]], { bg: YELLOW }),
  tugName: lines(560, 200, [['大龍', 0.5, 0.36, 120, DELA, WHITE, { space: 20 }], ['TAI LUNG', 0.5, 0.82, 64, STENCIL, WHITE, { space: 8 }]]),
  tugStern: lines(420, 150, [['TAI LUNG', 0.5, 0.32, 66, STENCIL, WHITE, { space: 4 }], ['NEON SHOAL', 0.5, 0.76, 42, PARK, WHITE, { space: 6 }]]),
  ferryName: lines(760, 120, [['朝潮  MORNING TIDE', 0.5, 0.52, 88, DELA, '#d8c9a0']]),
  ferryLine: lines(980, 96, [['THE OLD HARBOUR FERRY COMPANY · 港内渡船', 0.5, 0.52, 58, PLUS, '#d8c9a0', { space: 3 }]]),
  ferryLit: lit('PIER 9 ⇄ LOW DOCKS', '#ffc070', 760, 100, 78),
  taxiBoat: lines(760, 130, [['WATER TAXI 水上的士', 0.5, 0.52, 88, DELA, BLACK]]),
  bargeName: lines(560, 110, [['LIGHTER 19', 0.5, 0.52, 100, STENCIL, WHITE, { space: 6 }]]),
  sampanName: lines(420, 90, [['M61-2230 順', 0.5, 0.52, 72, PLUS, WHITE, { space: 3 }]]),
  draught: {
    w: 60, h: 420,
    draw(g, w, h, k) {
      for (let i = 0; i < 7; i++) k.text(g, String((9 - i) * 2), w / 2, 32 + i * 60, 40, F.STENCIL, F.WHITE);
    },
  },
  boxA: lines(620, 240, [['MERIDIAN', 0.5, 0.42, 150, STENCIL, WHITE, { space: 4 }], ['EASTERN CONTAINER LINES', 0.5, 0.86, 44, PARK, WHITE, { space: 5 }]]),
  boxB: lines(620, 240, [['東亜海運', 0.5, 0.42, 150, DELA, WHITE, { space: 6 }], ['TOA KAIUN', 0.5, 0.86, 56, STENCIL, WHITE, { space: 16 }]]),
  boxC: lines(620, 240, [['KESTREL', 0.5, 0.48, 158, STENCIL, WHITE, { space: 2 }]]),
  boxCode: lines(380, 150, [['MRDU 448201 6', 0.5, 0.26, 48, STENCIL, WHITE], ['22G1', 0.17, 0.68, 40, STENCIL, WHITE], ['MAX 30 480 KG', 0.64, 0.6, 26, PARK, WHITE], ['TARE 2 230 KG', 0.64, 0.82, 26, PARK, WHITE]]),
  shipCode: lines(420, 170, [['SX-117', 0.5, 0.52, 150, STENCIL, WHITE, { space: 4 }]]),
  shipName: lines(980, 140, [['SHOAL OUTDOOR MEDIA', 0.5, 0.52, 112, STENCIL, WHITE, { space: 6 }]]),
  droneCode: lines(260, 90, [['COURIER 0319', 0.5, 0.34, 38, STENCIL, WHITE], ['落下注意', 0.5, 0.76, 32, PLUS, '#d9a520']]),
  parcel: lines(300, 200, [['速達 EXPRESS', 0.5, 0.2, 40, DELA, RED], ['HANDLE WITH CARE', 0.5, 0.46, 30, PARK, BLACK], ['▌▌▏▌▏▏▌▌▏▌▏▌▌▏▌▏▌', 0.5, 0.76, 52, PARK, BLACK]]),
};
/** Added later, below the others, which models already refer to. */
const ROUTES = {
  shuttleFront: lit('8 夜市場 NIGHT MKT', '#8dffb0', 900, 110, 92),
  shuttleSide: lit('8 夜市場', '#8dffb0', 420, 96, 80),
  shuttleName: lines(900, 130, [['HILL SHUTTLE', 0.3, 0.52, 104, STENCIL, WHITE, { wide: 480, space: 4 }], ['坂の上循環', 0.8, 0.52, 78, DELA, WHITE, { wide: 330 }]]),
  shuttleNumber: lines(200, 110, [['813', 0.5, 0.52, 92, STENCIL, WHITE]]),
  tramFront: lit('63 天文台 OBSERVATORY', '#ffe9c8', 900, 110, 92),
  tramSide: lit('63 天文台', '#ffe9c8', 420, 96, 80),
  tramName: lines(900, 130, [['PEAK LINE', 0.2, 0.52, 104, STENCIL, WHITE, { wide: 330, space: 4 }], ['山頂電車 · SINCE 2031', 0.7, 0.52, 72, PLUS, WHITE, { wide: 500 }]]),
  tramNumber: lines(200, 110, [['63-2', 0.5, 0.52, 92, STENCIL, WHITE]]),
};

// Tallest first, each as high up as it fits.
const placed = {};
const STEP = 4;
const depth = new Array(SIZE / STEP).fill(0);
const sorted = (cells) => Object.entries(cells).map(([name, c]) => [name, { ...c, w: Math.round(c.w * SCALE), h: Math.round(c.h * SCALE) }]).sort((a, b) => b[1].h - a[1].h || b[1].w - a[1].w);
for (const [name, c] of [...sorted(CELLS), ...sorted(ROUTES)]) {
  const n = Math.ceil((c.w + MARGIN * 2) / STEP);
  let best = [Infinity, 0];
  for (let i = 0; i + n <= depth.length; i++) {
    const y = Math.max(...depth.slice(i, i + n));
    if (y < best[0]) best = [y, i];
  }
  const [y, i] = best;
  depth.fill(y + c.h + MARGIN * 2, i, i + n);
  placed[name] = { ...c, x: i * STEP + MARGIN, y: y + MARGIN };
}
if (Math.max(...depth) > SIZE) throw new Error(`the atlas is ${Math.max(...depth)} pixels high`);
export const PLACED = placed;
export const FONTS = F;
/** [left, bottom, right, top] of each picture, v up. */
export const ART = Object.fromEntries(Object.entries(placed).map(([k, c]) => [k, [c.x / SIZE, 1 - (c.y + c.h) / SIZE, (c.x + c.w) / SIZE, 1 - c.y / SIZE]]));
