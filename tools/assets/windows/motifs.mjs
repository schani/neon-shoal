/** Lines of the figurative neon signs, on a square of 1000 units, y up. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AMBER, arc, BLUE, both, c, CYAN, frond, GREEN, l, limb, MINT, ORANGE, petal, PINK, put, rad, RED, ring, ripple, ROSE, shape, sparkle, star, surf, turn, VIOLET, WHITE, within, YELLOW } from './pens.mjs';
import { fit, GRID, svgPolygons, trace } from './trace.mjs';
import { flatten, openFont } from './ttf.mjs';

/**
 * Up to four groups of tubes each: colour, lines and, for signs that move, the steps of the cycle in which the group is lit.
 * `silhouettes`: folder of PhyloPic drawings by the first part of their id.
 */
export function motifs(silhouettes) {
  const drawn = (id, options = {}, drop = []) => trace(fit(svgPolygons(readFileSync(join(silhouettes, `${id}.svg`), 'utf8')), options), options).filter((p) => !drop.some((r) => within(r)(p)));

  const palm = () => {
    const [x, y] = [560, 640];
    const f = [[330, 150, 330, 95], [-350, 130, 330, 95], [230, 290, 260, 80], [-250, 280, 250, 80], [300, -40, 300, 80], [-300, -50, 290, 80]].map(([dx, dy, droop, w]) => frond(x, y, dx, dy, droop, w * 0.72));
    return {
      groups: [
        { colour: ORANGE, lines: [c([395, 100], [428, 230], [472, 380], [520, 520], [541, 606]), c([478, 100], [498, 230], [530, 370], [566, 505], [578, 600]), ...[170, 250, 330, 410, 490, 560].map((v, i) => c([420 + i * 22, v - 6], [450 + i * 20, v - 20], [478 + i * 17, v - 2]))] },
        { colour: GREEN, lines: [f[0], f[3], f[4]].flat() },
        { colour: MINT, lines: [f[1], f[2], f[5]].flat() },
        { colour: YELLOW, lines: [ring(522, 632, 24), ring(590, 622, 24), ring(556, 596, 22), c([200, 92], [320, 118], [380, 96]), c([500, 96], [600, 122], [760, 88])] },
      ],
    };
  };
  const sunset = () => {
    const [x, y, r] = [500, 520, 345];
    const chord = (h) => Math.sqrt(r * r - h * h) - 8;
    return {
      groups: [
        { colour: ORANGE, lines: [arc(x, y, r, r, 2, 88), arc(x, y, r, r, 92, 178), arc(x, y, r - 34, r - 34, 6, 174)] },
        { colour: PINK, lines: [0, 44, 84, 120, 152, 180].map((h) => l([x - chord(h), y - 14 - h], [x + chord(h), y - 14 - h])) },
        { colour: CYAN, lines: [ripple(110, 480, 268, 13, 4), ripple(520, 890, 268, 13, 4), ripple(190, 810, 214, 13, 6), ripple(300, 700, 160, 13, 4)] },
        { colour: YELLOW, lines: [c([330, 700], [362, 728], [392, 700]), c([396, 700], [428, 728], [458, 698]), c([520, 770], [545, 792], [568, 770]), c([572, 770], [596, 792], [620, 768])] },
      ],
    };
  };
  const martini = () => {
    const tilt = (p) => put(turn(p, 11, 500, 460), 0.9, 0, -30);
    return {
      steps: 3,
      groups: [
        { colour: CYAN, lines: tilt([arc(500, 790, 330, 46, 95, 265), arc(500, 790, 330, 46, -85, 85), l([178, 768], [486, 458]), l([822, 768], [514, 458]), l([486, 440], [486, 180]), l([514, 440], [514, 180]), arc(500, 160, 165, 30, 100, 440)]) },
        { colour: GREEN, lines: tilt([ring(545, 640, 52, 44, 40), l([300, 905], [500, 672]), l([590, 610], [622, 572])]) },
        { colour: PINK, on: [0, 1], lines: tilt([ripple(275, 480, 676, 9, 3), ring(420, 590, 15), ring(520, 520, 13), ring(700, 900, 20), ring(560, 930, 15), ring(545, 640, 14)]) },
        { colour: ROSE, on: [1, 2], lines: tilt([ripple(616, 725, 676, 9, 2), ring(470, 560, 13), ring(640, 872, 16), ring(760, 940, 14), ring(480, 900, 13)]) },
      ],
    };
  };
  const crescent = () => ({
    steps: 2,
    groups: [
      { colour: YELLOW, lines: [arc(455, 500, 370, 370, 52, 178), arc(455, 500, 370, 370, 182, 308), arc(596, 500, 306, 306, 107, 253)] },
      { colour: AMBER, lines: [arc(470, 500, 328, 328, 68, 292)] },
      { colour: WHITE, on: [0], lines: [...star(690, 640, 92), ...sparkle(880, 470, 58), ...sparkle(640, 330, 46)] },
      { colour: CYAN, on: [1], lines: [...star(790, 280, 66), ...sparkle(830, 810, 62), ...sparkle(560, 480, 44), ...star(640, 860, 40)] },
    ],
  });
  const dancer = () => {
    const body = [
      limb([478, 694, 21], [576, 702, 20]),
      limb([522, 672, 44], [512, 610, 39], [500, 556, 30], [498, 500, 38]),
      limb([576, 704, 19], [676, 756, 15], [650, 868, 10], [606, 916, 6]),
      limb([478, 692, 19], [372, 640, 15], [300, 556, 10], [262, 530, 6]),
    ].flat();
    const above = (lines, y) => lines.flatMap((p) => p.reduce((runs, v) => (v[1] > y ? runs.at(-1).push(v) : runs.at(-1).length && runs.push([]), runs), [[]]).filter((r) => r.length > 3));
    return {
      steps: 3,
      groups: [
        {
          colour: PINK,
          lines: [
            ...above(shape(body, { thin: 9, smooth: 4 }), 552),
            c([544, 872], [518, 860], [507, 834], [491, 812], [503, 805], [498, 791], [509, 780], [513, 765], [540, 762]),
            c([552, 874], [592, 868], [610, 836], [604, 800], [628, 772], [606, 736]),
            c([542, 860], [556, 832], [572, 806], [566, 780]),
            c([540, 752], [532, 736], [528, 724]),
            c([472, 652], [520, 626], [568, 664]),
            c([470, 214], [480, 160], [494, 112], [530, 92], [566, 84], [530, 108], [510, 128], [512, 170], [510, 214]),
          ],
        },
        { colour: RED, on: [0], lines: [c([464, 538], [400, 480], [300, 434], [170, 420]), c([164, 410], [215, 340], [285, 362], [350, 296], [420, 316], [480, 262], [548, 292]), c([534, 538], [562, 440], [564, 370], [554, 304]), c([474, 520], [420, 420], [354, 316])] },
        { colour: ORANGE, on: [1], lines: [c([464, 538], [424, 440], [344, 330], [296, 250]), c([302, 240], [370, 270], [430, 222], [500, 262], [570, 222], [640, 270], [704, 240]), c([534, 538], [580, 440], [662, 330], [712, 250]), c([500, 520], [496, 400], [500, 276])] },
        { colour: AMBER, on: [2], lines: [c([534, 538], [610, 484], [710, 446], [846, 436]), c([852, 426], [800, 346], [726, 366], [664, 298], [596, 318], [536, 262], [462, 292]), c([464, 538], [438, 440], [440, 370], [454, 304]), c([524, 520], [590, 420], [660, 314])] },
      ],
    };
  };
  const diver = () => {
    /** Swimmer in a dive, arms ahead; `bend` folds her at the hips. */
    const dive = (x, y, deg, bend) => {
      const joint = (long, a, from) => [from[0] + long * Math.cos(rad(a)), from[1] + long * Math.sin(rad(a))];
      const hip = [0, 0];
      const chest = joint(100, 0, hip);
      const head = joint(62, 14, chest);
      const hand = joint(150, -4, chest);
      const knee = joint(95, 180 + bend, hip);
      const toe = joint(125, 180 + bend * 1.25, knee);
      const at = (p, r) => [x + p[0] * Math.cos(rad(deg)) - p[1] * Math.sin(rad(deg)), y + p[0] * Math.sin(rad(deg)) + p[1] * Math.cos(rad(deg)), r];
      return shape([limb(at(toe, 5), at(knee, 15), at(hip, 27), at(joint(48, 0, hip), 21), at(chest, 25), at(hand, 7)), limb(at(head, 24), at(joint(4, 0, head), 23))].flat(), { thin: 8, smooth: 3, least: 60, spur: 30 });
    };
    return {
      steps: 4,
      groups: [
        { colour: CYAN, lines: [l([95, 742], [300, 742]), l([95, 716], [300, 716]), l([130, 716], [130, 100]), l([170, 716], [170, 100]), ...[180, 280, 380, 480, 580].map((y) => l([130, y], [170, y])), ripple(420, 910, 150, 14, 5), ripple(480, 860, 104, 12, 4)] },
        { colour: PINK, on: [0, 3], lines: dive(400, 818, 28, 10) },
        { colour: ROSE, on: [1, 3], lines: dive(650, 660, -42, -36) },
        { colour: WHITE, on: [2, 3], lines: [...dive(765, 350, -82, 4), c([690, 180], [660, 230], [610, 250]), c([830, 180], [862, 232], [905, 250]), c([716, 190], [706, 240], [690, 270])] },
      ],
    };
  };
  const lips = () => ({
    groups: [
      { colour: RED, lines: [c([108, 540], [230, 610], [360, 690], [430, 700], [494, 662]), c([506, 662], [570, 700], [640, 690], [770, 610], [892, 540]), c([112, 522], [200, 420], [330, 320], [494, 286]), c([506, 286], [670, 320], [800, 420], [888, 522])] },
      { colour: PINK, lines: [c([170, 532], [320, 566], [430, 572], [500, 548], [570, 572], [680, 566], [830, 532]), c([176, 516], [330, 480], [500, 462], [670, 480], [824, 516])] },
      { colour: ROSE, lines: [c([360, 384], [430, 356], [500, 348]), c([560, 354], [610, 368]), c([360, 644], [410, 656]), c([590, 656], [640, 640])] },
    ],
  });
  const sailboat = () => ({
    steps: 2,
    groups: [
      { colour: WHITE, lines: [l([508, 330], [508, 905]), c([534, 860], [650, 700], [730, 540], [780, 380]), c([534, 380], [660, 366], [774, 378]), c([484, 800], [390, 650], [310, 520], [230, 400]), c([238, 390], [360, 376], [484, 388]), l([484, 398], [484, 790]), l([534, 392], [534, 846])] },
      { colour: RED, lines: [c([170, 318], [400, 300], [640, 304], [860, 332]), c([866, 322], [800, 230], [700, 196], [420, 190], [260, 214], [168, 306]), l([522, 905], [600, 880], [522, 856])] },
      { colour: CYAN, on: [0], lines: surf(110, 900, 100, 62, 5) },
      { colour: BLUE, on: [1], lines: [...surf(180, 850, 148, 50, 4), ripple(200, 800, 96, 8, 6)] },
    ],
  });
  const cherries = () => ({
    groups: [
      { colour: RED, lines: [ring(330, 270, 158, 150, 60), ring(690, 300, 158, 150, 110), c([460, 330], [505, 300], [548, 340])] },
      { colour: ROSE, lines: [arc(330, 270, 112, 106, 120, 200), arc(690, 300, 112, 106, 120, 200)] },
      { colour: GREEN, lines: [c([345, 415], [400, 590], [500, 760], [610, 876]), c([690, 446], [690, 600], [660, 750], [622, 868]), c([590, 880], [480, 905], [340, 880], [220, 770], [350, 740], [480, 790], [585, 866]), c([270, 786], [400, 818], [540, 862]), c([360, 806], [350, 850]), c([440, 830], [440, 880])] },
    ],
  });
  const shoe = () => ({
    steps: 2,
    groups: [
      { colour: PINK, lines: [c([170, 720], [150, 640], [168, 540], [210, 470]), c([210, 455], [236, 340], [250, 220], [256, 118]), l([256, 104], [292, 104]), c([292, 118], [306, 230], [340, 340], [400, 402], [480, 390], [560, 320], [650, 210], [740, 140], [830, 110], [912, 112]), c([920, 126], [900, 190], [820, 260], [730, 330], [640, 430]), c([626, 440], [560, 400], [470, 430], [360, 540], [270, 660], [184, 726])] },
      { colour: ROSE, lines: [c([232, 470], [330, 450], [400, 432], [490, 420]), c([660, 256], [740, 186], [840, 150], [888, 150])] },
      { colour: WHITE, on: [0], lines: [...sparkle(600, 620, 92), ...sparkle(420, 800, 58)] },
      { colour: CYAN, on: [1], lines: [...sparkle(760, 520, 74), ...sparkle(560, 830, 66), ...sparkle(860, 700, 48)] },
    ],
  });
  const lotus = () => ({
    steps: 3,
    groups: [
      { colour: PINK, lines: petal(500, 260, 520, 230, 90) },
      { colour: ROSE, on: [1, 2], lines: both(petal(478, 256, 500, 190, 122)) },
      { colour: VIOLET, on: [2], lines: both(petal(452, 250, 440, 150, 152)) },
      { colour: CYAN, lines: [ripple(120, 470, 196, 14, 4), ripple(530, 880, 196, 14, 4), ripple(240, 760, 148, 12, 5)] },
    ],
  });
  const flutes = () => {
    const glass = [c([-88, 330], [-84, 180], [-60, 60], [-12, 0]), c([88, 330], [84, 180], [60, 60], [12, 0]), arc(0, 334, 88, 16, 100, 440), l([-9, -12], [-9, -250]), l([9, -12], [9, -250]), arc(0, -264, 86, 15, 100, 440)];
    const at = (deg, x, y) => glass.map((p) => p.map(([a, b]) => [x + a * Math.cos(rad(deg)) - b * Math.sin(rad(deg)), y + a * Math.sin(rad(deg)) + b * Math.cos(rad(deg))]));
    const fizz = (list) => list.map(([x, y, r]) => ring(x, y, r));
    return {
      steps: 3,
      groups: [
        { colour: CYAN, lines: [...at(-13, 300, 420), ...at(13, 700, 420)] },
        { colour: AMBER, on: [0, 2], lines: [...fizz([[330, 480, 12], [344, 590, 14], [664, 520, 13], [628, 640, 14], [380, 660, 11]]), c([276, 610], [330, 600], [430, 634]), c([570, 634], [670, 600], [724, 610])] },
        { colour: YELLOW, on: [1, 2], lines: fizz([[312, 540, 13], [362, 540, 11], [688, 470, 12], [650, 580, 13], [606, 690, 12], [386, 720, 13]]) },
        { colour: WHITE, on: [2], lines: [l([500, 800], [500, 905]), l([452, 790], [400, 880]), l([548, 790], [600, 880]), l([416, 775], [340, 822]), l([584, 775], [660, 822])] },
      ],
    };
  };
  const shell = () => {
    const rim = (i) => rad(168 - i * 19.5);
    const at = (a, r) => [500 + r * 0.84 * Math.cos(a), 280 + r * 0.98 * Math.sin(a)];
    return {
      groups: [
        { colour: ROSE, lines: Array.from({ length: 8 }, (_, i) => c(at(rim(i) - 0.02, 470), at(rim(i + 0.5), 560), at(rim(i + 1) + 0.02, 470))) },
        { colour: PINK, lines: [...Array.from({ length: 9 }, (_, i) => c(at(rim(i) + (i - 4) * 0.02, 70), at(rim(i) + (i - 4) * 0.006, 260), at(rim(i), 440)))] },
        { colour: AMBER, lines: [c([330, 214], [420, 190], [500, 184], [580, 190], [670, 214]), c([330, 200], [370, 130], [500, 108], [630, 130], [670, 200]), c([320, 230], [400, 276], [440, 290]), c([680, 230], [600, 276], [560, 290])] },
      ],
    };
  };
  const arrow = () => {
    // Nested heads run down a bent shaft.
    const head = (k) => [l([500 - 190 * k, 300 + 130 * (1 - k)], [500, 110 + 250 * (1 - k)], [500 + 190 * k, 300 + 130 * (1 - k)])];
    return {
      steps: 3,
      groups: [
        { colour: YELLOW, lines: [c([150, 905], [330, 905], [410, 860], [428, 740], [428, 330]), c([150, 760], [240, 760], [276, 735], [285, 690], [285, 330]), l([150, 900], [150, 765])].map((p) => p.map(([x, y]) => [x + 143, y])).concat([l([420, 330], [270, 330], [500, 96], [730, 330], [582, 330])]) },
        { colour: RED, on: [0], lines: [c([330, 832], [430, 830], [470, 806]), l([500, 520], [500, 440]), ...put(head(0.62), 1, 0, -28)] },
        { colour: ORANGE, on: [1], lines: [c([486, 786], [500, 750], [500, 650]), l([500, 420], [500, 330])] },
        { colour: PINK, on: [2], lines: [l([500, 630], [500, 540]), l([500, 310], [500, 230])] },
      ],
    };
  };
  const pineapple = () => {
    const half = (y) => 215 * Math.sqrt(Math.max(0, 1 - ((y - 345) / 255) ** 2));
    const cross = (s) => [-3, -2, -1, 0, 1, 2, 3].map((i) => {
      const p = [];
      for (let y = 100; y <= 590; y += 10) {
        const x = i * 105 + s * (y - 345) * 0.55;
        if (Math.abs(x) < half(y) - 26) p.push([500 + x, y]);
      }
      return p;
    }).filter((p) => p.length > 6);
    return {
      groups: [
        { colour: YELLOW, lines: [arc(500, 345, 215, 255, -86, 86), arc(500, 345, 215, 255, 94, 266)] },
        { colour: ORANGE, lines: [...cross(1), ...cross(-1)] },
        { colour: GREEN, lines: [...petal(500, 606, 310, 105, 90), ...petal(470, 604, 270, 90, 122), ...petal(530, 604, 270, 90, 58), ...petal(440, 596, 215, 74, 154), ...petal(560, 596, 215, 74, 26)] },
      ],
    };
  };
  const comet = () => ({
    steps: 3,
    groups: [
      { colour: WHITE, lines: star(700, 700, 215, 5, 0.42, 82) },
      { colour: YELLOW, on: [0], lines: [c([520, 640], [330, 500], [180, 300], [110, 110]), ...star(700, 700, 110, 5, 0.42, 82)] },
      { colour: PINK, on: [1], lines: [c([565, 540], [430, 420], [310, 270], [240, 110])] },
      { colour: VIOLET, on: [2], lines: [c([640, 500], [540, 400], [440, 270], [380, 130]), c([500, 730], [310, 610], [160, 450], [100, 330])] },
    ],
  });
  const butterfly = () => {
    const wing = [c([524, 560], [600, 760], [740, 880], [880, 860], [900, 720], [830, 580], [700, 500], [530, 510]), c([530, 480], [650, 470], [780, 400], [790, 270], [690, 170], [590, 220], [540, 330], [524, 440])];
    const cells = [c([570, 590], [650, 720], [760, 800], [840, 790], [840, 700], [770, 610], [660, 550], [586, 550]), c([570, 440], [660, 420], [730, 360], [720, 280], [670, 240], [610, 280], [580, 370], [568, 420])];
    const folded = (lines) => lines.map((p) => p.map(([x, y]) => [500 + (x - 500) * 0.42, y + (x - 500) * 0.1]));
    return {
      steps: 2,
      groups: [
        { colour: WHITE, lines: [c([500, 640], [512, 560], [506, 420], [500, 300]), c([500, 640], [488, 560], [494, 420], [500, 300]), c([494, 660], [470, 760], [420, 830]), c([506, 660], [530, 760], [580, 830])] },
        { colour: BLUE, on: [0], lines: both(wing) },
        { colour: CYAN, on: [0], lines: both(cells) },
        { colour: VIOLET, on: [1], lines: both(folded(wing)) },
      ],
    };
  };
  const hibiscus = () => {
    const leaf = (deg) => turn([c([486, 560], [410, 640], [370, 760], [400, 850], [450, 860], [500, 890], [550, 860], [600, 850], [630, 760], [590, 640], [514, 560])], deg);
    const vein = (deg) => turn([c([500, 600], [496, 690], [505, 780])], deg);
    return {
      groups: [
        { colour: RED, lines: [0, 72, 144, 216, 288].flatMap(leaf) },
        { colour: PINK, lines: [0, 72, 144, 216, 288].flatMap(vein) },
        { colour: YELLOW, lines: [c([505, 505], [580, 540], [660, 640], [700, 720]), ring(712, 748, 15), ring(664, 722, 14), ring(728, 700, 14), ring(640, 672, 12), ring(694, 650, 12)] },
      ],
    };
  };
  const tropical = () => ({
    steps: 2,
    groups: [
      { colour: MINT, lines: [c([320, 660], [310, 560], [350, 470], [400, 400], [380, 330], [410, 270], [480, 240]), c([680, 660], [690, 560], [650, 470], [600, 400], [620, 330], [590, 270], [520, 240]), arc(500, 668, 180, 28, 100, 440), l([486, 228], [486, 140]), l([514, 228], [514, 140]), arc(500, 122, 130, 22, 100, 440)] },
      { colour: ORANGE, on: [0], lines: [ripple(336, 664, 590, 9, 4), c([370, 460], [500, 440], [630, 460]), ring(690, 730, 92, 92, 200), ring(690, 730, 66, 66, 200), ...[20, 80, 140, 320].map((a) => l([690 + 16 * Math.cos(rad(a)), 730 + 16 * Math.sin(rad(a))], [690 + 58 * Math.cos(rad(a)), 730 + 58 * Math.sin(rad(a))]))] },
      { colour: PINK, lines: [c([180, 780], [250, 880], [370, 912], [480, 860], [530, 760]), c([180, 772], [220, 800], [262, 782]), c([266, 782], [310, 806], [350, 780]), c([356, 780], [400, 802], [440, 770]), c([446, 768], [490, 786], [524, 756]), l([366, 900], [268, 790]), l([370, 900], [352, 790]), l([376, 900], [442, 780])] },
      { colour: WHITE, on: [1], lines: [l([360, 770], [450, 500]), ring(440, 560, 14), ring(530, 520, 15), ring(570, 590, 12), ring(480, 350, 13), ring(530, 300, 11)] },
    ],
  });
  const clef = () => ({
    steps: 3,
    groups: [
      { colour: VIOLET, lines: [c([340, 160], [300, 130], [250, 160], [262, 215], [320, 226], [370, 190], [372, 120], [350, 90]), c([370, 190], [345, 430], [310, 700], [320, 820], [360, 900], [405, 820], [390, 720], [320, 620], [230, 520], [200, 420], [250, 320], [350, 300], [440, 350], [446, 440], [380, 490], [310, 460], [300, 400], [335, 366])] },
      { colour: PINK, on: [0, 2], lines: [turn([ring(540, 330, 56, 40, 0)], 0)[0], l([594, 345], [594, 620]), c([594, 620], [640, 570], [660, 500])] },
      { colour: CYAN, on: [1, 2], lines: [ring(690, 520, 52, 38, 0), ring(850, 560, 52, 38, 0), l([740, 535], [740, 800]), l([900, 575], [900, 840]), l([740, 800], [900, 840]), l([740, 764], [900, 804])] },
    ],
  });
  const breaker = () => ({
    steps: 3,
    groups: [
      { colour: CYAN, lines: [c([90, 250], [200, 300], [280, 440], [350, 640], [490, 800], [660, 830], [800, 760], [870, 640], [850, 530], [780, 480]), c([200, 180], [330, 240], [420, 370], [470, 520], [560, 630], [660, 650], [730, 600], [730, 530])] },
      { colour: BLUE, on: [0, 1], lines: [c([300, 170], [430, 230], [520, 350], [560, 460], [630, 530], [690, 500]), c([420, 160], [560, 200], [650, 290], [690, 380])] },
      { colour: WHITE, on: [1, 2], lines: [ring(770, 420, 22), ring(850, 440, 17), ring(700, 440, 14), ring(910, 560, 18), ring(820, 360, 14), c([660, 830], [710, 880], [780, 870], [800, 820]), c([810, 780], [870, 800], [910, 740], [890, 690])] },
      { colour: VIOLET, on: [2], lines: [ripple(90, 480, 120, 15, 4), ripple(520, 910, 120, 15, 4), ripple(700, 910, 190, 12, 2)] },
    ],
  });

  const flamingo = () => ({
    steps: 2,
    groups: [
      { colour: PINK, lines: [...put(drawn('a1244226', {}, [[380, 90, 640, 505]]), 0.94, 0, 40), c([420, 740], [500, 700], [620, 640], [690, 590]), c([445, 690], [540, 645], [640, 605]), c([470, 640], [550, 612])] },
      { colour: ORANGE, lines: [c([478, 545], [484, 460], [492, 380], [496, 150]), c([530, 552], [606, 484], [520, 404], [452, 356], [440, 290], [448, 250]), c([494, 140], [450, 126], [410, 130])] },
      { colour: CYAN, on: [0], lines: [arc(490, 130, 250, 34, 200, 262), arc(490, 130, 250, 34, 282, 340), arc(490, 130, 170, 22, 20, 160)] },
      { colour: BLUE, on: [1], lines: [arc(490, 130, 330, 48, 205, 335), arc(490, 130, 270, 36, 25, 155), ring(345, 893, 8)] },
    ],
  });
  const dolphin = () => ({
    steps: 2,
    groups: [
      { colour: CYAN, lines: [...put(drawn('4ac248c2'), 0.9, 10, 60), c([780, 440], [700, 478], [560, 566], [430, 622], [310, 570], [240, 450], [222, 380])] },
      { colour: WHITE, lines: [ring(800, 505, 11), c([770, 580], [690, 670], [560, 720])] },
      { colour: BLUE, on: [0], lines: surf(110, 560, 110, 84, 3) },
      { colour: VIOLET, on: [1], lines: [...surf(300, 900, 90, 70, 4), ring(120, 330, 13), ring(90, 260, 10), ring(150, 260, 12)] },
    ],
  });
  const koi = () => {
    const k = (p) => turn(p, 24);
    const scale = (x, y) => arc(x, y, 34, 40, 270, 90 + 360);
    return {
      steps: 2,
      groups: [
        { colour: ORANGE, lines: k(drawn('25a76141', { thin: 15 }, [[830, 280, 900, 380]])) },
        { colour: RED, lines: k([[430, 520], [500, 540], [570, 550], [640, 540], [465, 455], [535, 465], [605, 465], [670, 460], [500, 390], [570, 390]].map(([x, y]) => scale(x, y))) },
        { colour: WHITE, lines: k([ring(812, 470, 15), c([740, 570], [770, 500], [750, 430], [720, 380]), c([160, 620], [240, 570], [330, 530]), c([160, 440], [250, 460], [340, 490]), c([555, 690], [590, 640], [620, 610])]) },
        { colour: CYAN, on: [1], lines: [arc(560, 480, 400, 400, 205, 262), arc(560, 480, 400, 400, 30, 62), arc(430, 500, 330, 330, 110, 150), ring(860, 860, 18), ring(900, 790, 13)] },
      ],
    };
  };
  const parrot = () => ({
    groups: [
      { colour: RED, lines: drawn('0d19238f', { thin: 15 }, [[250, 440, 440, 540], [500, 90, 760, 380]]) },
      { colour: BLUE, lines: [c([545, 760], [590, 660], [640, 560], [660, 470]), c([490, 740], [540, 640], [590, 560], [650, 470]), c([470, 670], [520, 580], [600, 480]), c([560, 440], [600, 330], [660, 200], [690, 100]), c([600, 440], [650, 320], [710, 190], [740, 96]), c([640, 440], [690, 330], [750, 210])] },
      { colour: YELLOW, lines: [ring(400, 868, 13), c([318, 850], [350, 838], [360, 800]), c([430, 900], [470, 860], [470, 800])] },
      { colour: GREEN, lines: [c([110, 470], [260, 494], [420, 484], [600, 500]), c([110, 440], [260, 466], [420, 456], [560, 466]), ...petal(180, 490, 170, 66, 118), ...petal(230, 450, 180, 66, 236), ...petal(120, 440, 150, 56, 262)] },
    ],
  });
  const seahorse = () => ({
    steps: 3,
    groups: [
      { colour: AMBER, lines: drawn('6cf73e55', { thin: 11 }) },
      { colour: ORANGE, lines: [ring(385, 828, 15), ...[[500, 700], [488, 640], [480, 580], [492, 520], [520, 460], [560, 410], [600, 365], [640, 320], [670, 270]].map(([x, y], i) => c([x - 46 + i * 4, y - 12 - i], [x, y - 22], [x + 44 - i * 3, y + 2 + i * 2]))] },
      { colour: CYAN, on: [0, 1], lines: [ring(200, 640, 26), ring(250, 420, 18), ring(800, 720, 22)] },
      { colour: MINT, on: [1, 2], lines: [ring(170, 740, 18), ring(230, 540, 20), ring(840, 810, 16), ring(280, 330, 14)] },
    ],
  });
  const swallows = () => {
    const one = drawn('cf38be70', { thin: 16, smooth: 11 }, [[90, 360, 300, 440], [480, 200, 560, 270]]);
    return {
      steps: 3,
      groups: [
        { colour: VIOLET, on: [0, 2], lines: put(one, 0.62, -160, -170) },
        { colour: CYAN, on: [1, 2], lines: turn(put(one, 0.55, 190, 40), 14, 690, 540) },
        { colour: ROSE, on: [2], lines: turn(put(one, 0.42, -180, 280), -10, 320, 780) },
      ],
    };
  };
  const hummingbird = () => ({
    steps: 2,
    groups: [
      { colour: GREEN, lines: put(drawn('2bf1e800', { smooth: 6 }), 0.92, -40, 10) },
      { colour: MINT, on: [0], lines: put([c([248, 800], [288, 670], [352, 500]), c([318, 710], [350, 600], [400, 480]), c([356, 800], [388, 680], [440, 530]), c([346, 400], [300, 300], [262, 214]), c([372, 370], [350, 260], [342, 160])], 0.92, -40, 10) },
      { colour: PINK, lines: [petal(860, 470, 150, 90, 100), petal(870, 460, 150, 90, 30), petal(866, 450, 150, 90, -40), petal(850, 450, 150, 90, -110)].flat().map((p) => p.map(([x, y]) => [x - 50, y])) },
      { colour: YELLOW, on: [1], lines: [ring(546, 540, 11), ring(812, 458, 16), c([470, 512], [530, 480], [584, 508])] },
    ],
  });
  const turtle = () => {
    const swim = (p) => turn(p, -28);
    const hex = (x, y, r, k = 1.15) => { const p = Array.from({ length: 7 }, (_, i) => rad(i * 60 + 30)).map((a) => [x + r * Math.cos(a), y + r * k * Math.sin(a)]); return p; };
    return {
      steps: 2,
      groups: [
        { colour: GREEN, lines: swim(drawn('b76ae98d', { smooth: 7 })) },
        { colour: AMBER, lines: swim([hex(500, 610, 74), hex(500, 440, 74), hex(500, 280, 62), ...both([l([564, 653], [640, 690]), l([564, 567], [660, 526]), l([564, 397], [660, 440]), l([562, 397], [650, 340]), l([554, 316], [620, 290])])]) },
        { colour: CYAN, on: [0], lines: [ring(180, 800, 24), ring(130, 880, 16), ripple(600, 900, 130, 12, 3)] },
        { colour: BLUE, on: [1], lines: [ring(215, 880, 18), ring(110, 800, 13), ripple(540, 820, 84, 12, 3), ring(262, 850, 11)] },
      ],
    };
  };
  const carousel = () => ({
    steps: 2,
    groups: [
      { colour: WHITE, lines: put(drawn('1ca0863c', {}, [[720, 300, 820, 480]]), 0.9, 0, -10) },
      { colour: RED, lines: [c([330, 700], [400, 640], [520, 640], [640, 690]), c([420, 640], [430, 560], [500, 530], [560, 560], [570, 640]), c([200, 800], [170, 740], [160, 690]), c([250, 790], [240, 730])] },
      { colour: YELLOW, on: [0], lines: [l([486, 720], [486, 910]), l([514, 720], [514, 910]), ...[740, 780, 820, 860].map((y) => l([486, y], [514, y + 24])), l([486, 420], [486, 96]), l([514, 420], [514, 96]), ...[120, 180, 240, 300, 360].map((y) => l([486, y], [514, y + 24]))] },
      { colour: PINK, on: [1], lines: [c([260, 880], [310, 850], [340, 790], [380, 760]), c([220, 885], [290, 830], [320, 760], [370, 715]), ...star(640, 840, 48), ...star(330, 200, 34), ring(162, 812, 10)] },
    ],
  });
  const penguin = () => ({
    steps: 2,
    groups: [
      { colour: CYAN, lines: put(drawn('4c20cc68', { smooth: 6 }), 0.86, 30, 60) },
      { colour: WHITE, lines: put([c([600, 780], [540, 700], [500, 560], [500, 420], [530, 300]), c([610, 870], [590, 880]), ring(600, 872, 13)], 0.86, 30, 60) },
      { colour: ORANGE, lines: put([c([680, 890], [740, 878], [690, 866]), c([590, 800], [630, 770], [650, 740])], 0.86, 30, 60) },
      { colour: BLUE, on: [1], lines: [l([230, 190], [330, 220], [800, 220], [760, 100], [260, 100], [230, 190], [720, 190], [800, 220]), l([720, 190], [745, 108]), ...sparkle(220, 760, 60), ...sparkle(850, 640, 70), ...sparkle(180, 480, 44)] },
    ],
  });
  const manta = () => ({
    steps: 2,
    groups: [
      { colour: VIOLET, lines: turn(drawn('10b40b65', { smooth: 6 }), -14) },
      { colour: PINK, lines: turn(both([c([440, 700], [420, 640], [430, 590]), c([400, 690], [380, 630], [392, 570]), c([360, 660], [342, 610], [352, 560]), c([250, 540], [330, 500], [430, 470]), c([480, 380], [440, 420], [360, 450])]), -14) },
      { colour: CYAN, on: [0], lines: [ring(150, 780, 26), ring(860, 220, 22), ripple(100, 340, 160, 12, 3)] },
      { colour: BLUE, on: [1], lines: [ring(210, 850, 18), ring(110, 700, 15), ring(900, 290, 14), ripple(140, 420, 116, 12, 3)] },
    ],
  });
  const panther = () => ({
    steps: 2,
    groups: [
      { colour: VIOLET, lines: drawn('2d866913', { smooth: 6 }) },
      { colour: GREEN, lines: [c([140, 590], [165, 605], [188, 592]), c([140, 588], [165, 578], [188, 592]), c([105, 545], [160, 530], [205, 545]), c([110, 560], [160, 552], [210, 562])] },
      { colour: ROSE, lines: [c([330, 640], [300, 560], [320, 480]), c([650, 630], [600, 560], [620, 480]), c([200, 660], [230, 640], [240, 600])] },
      { colour: MINT, on: [0], lines: [...petal(170, 110, 200, 66, 84), ...petal(186, 110, 180, 58, 42), ...petal(154, 110, 140, 50, 128), ...petal(830, 110, 210, 66, 96), ...petal(814, 110, 190, 58, 138), ...petal(846, 110, 140, 50, 52)] },
    ],
  });

  return { palm: palm(), flamingo: flamingo(), sunset: sunset(), martini: martini(), dolphin: dolphin(), dancer: dancer(), crescent: crescent(), diver: diver(), lips: lips(), sailboat: sailboat(), cherries: cherries(), shoe: shoe(), lotus: lotus(), flutes: flutes(), shell: shell(), arrow: arrow(), pineapple: pineapple(), comet: comet(), butterfly: butterfly(), hibiscus: hibiscus(), tropical: tropical(), clef: clef(), breaker: breaker(), koi: koi(), parrot: parrot(), seahorse: seahorse(), swallows: swallows(), hummingbird: hummingbird(), turtle: turtle(), carousel: carousel(), penguin: penguin(), manta: manta(), panther: panther() };
}

const CAPITALS = {
  H: [l([0, 0], [0, 100]), l([58, 0], [58, 100]), l([6, 50], [52, 50])],
  O: [ring(33, 50, 33, 50)],
  T: [l([-2, 100], [62, 100]), l([30, 92], [30, 0])],
  E: [l([50, 100], [0, 100], [0, 0], [50, 0]), l([8, 52], [42, 52])],
  L: [l([0, 100], [0, 0], [48, 0])],
  M: [l([0, 0], [0, 100], [38, 30], [76, 100], [76, 0])],
  B: [l([0, 0], [0, 100]), c([6, 100], [44, 92], [44, 60], [6, 54]), c([6, 50], [52, 42], [52, 8], [6, 0])],
  A: [l([0, 0], [36, 100], [72, 0]), l([16, 34], [56, 34])],
  C: [arc(38, 50, 38, 50, 48, 312)],
  D: [l([0, 0], [0, 100]), c([8, 100], [50, 88], [62, 50], [50, 12], [8, 0])],
  G: [arc(38, 50, 38, 50, 48, 350), l([72, 42], [44, 42])],
  N: [l([0, 0], [0, 100], [56, 0], [56, 100])],
  P: [l([0, 0], [0, 100]), c([6, 100], [48, 92], [48, 56], [6, 48])],
  U: [c([0, 100], [0, 40], [10, 8], [30, 0], [50, 8], [60, 40], [60, 100])],
  R: [l([0, 0], [0, 100]), c([6, 100], [48, 92], [48, 58], [6, 50]), l([24, 48], [54, 0])],
};
const capitals = (word, x, y, k) => {
  const out = [];
  for (const ch of word) {
    const wide = Math.max(...CAPITALS[ch].flat().map((p) => p[0]));
    out.push(...CAPITALS[ch].map((p) => p.map(([a, b]) => [x + a * k, y + b * k])));
    x += (wide + 34) * k;
  }
  return out;
};

/** Words in one line of bent glass, with what the house is in capitals and a flourish: names of houses, and what else a sign says. */
export function words(fonts) {
  const write = (file, word) => {
    const font = openFont(join(fonts, `${file}-Regular.ttf`));
    let x = 0;
    const letters = [];
    const dots = [];
    for (const ch of word) {
      const g = font.glyphOf(ch.codePointAt(0));
      const parts = font.outline(g).map((p) => flatten(p, 1, 4).map(([a, b]) => [a + x, b]));
      if (ch === 'i') {
        const high = parts.findIndex((p) => Math.min(...p.map((v) => v[1])) === Math.max(...parts.map((q) => Math.min(...q.map((v) => v[1])))));
        const [dot] = parts.splice(high, 1);
        dots.push([0, 1].map((k) => (Math.min(...dot.map((v) => v[k])) + Math.max(...dot.map((v) => v[k]))) / 2));
      }
      letters.push(...parts);
      x += font.advance(g);
    }
    const whole = fit([...letters, ...dots.map(([a, b]) => [[a - 1, b], [a, b + 1], [a + 1, b]])]);
    const lines = trace(whole.slice(0, letters.length).map((p) => [...p].reverse()), { thin: 60, smooth: 4, spur: 26, gap: 6 });
    for (const [[a, b]] of whole.slice(letters.length)) lines.push(c([a - 9, b - 3], [a, b], [a + 9, b + 3]));
    const ys = lines.flat().map((p) => p[1]);
    return { lines, low: Math.min(...ys), high: Math.max(...ys) };
  };
  const sign = (file, word, kind, a, b, under, blinks = false) => {
    const { lines, low, high } = write(file, word);
    const k = kind.length > 3 ? 0.78 : 1;
    const wide = Math.max(...capitals(kind, 0, 0, k).flat().map((p) => p[0]));
    const extra = under === 'swash'
      ? [c([860, low - 26], [640, low - 52], [420, low - 58], [250, low - 40], [180, low - 62], [250, low - 84], [340, low - 74]), ...capitals(kind, 850 - wide, low - 176, k)]
      : under === 'rails'
        ? [l([110, low - 92], [470 - wide / 2, low - 92]), l([110, low - 118], [470 - wide / 2, low - 118]), l([530 + wide / 2, low - 92], [890, low - 92]), l([530 + wide / 2, low - 118], [890, low - 118]), ...capitals(kind, 500 - wide / 2, low - 150, k)]
        : [...capitals(kind, 500 - wide / 2, high + 44, k), c([120, high + 60], [240, high + 96], [440 - wide / 2, high + 88]), c([880, high + 60], [760, high + 96], [560 + wide / 2, high + 88])];
    return { steps: 2, groups: [{ colour: a, lines }, { colour: b, on: blinks ? [0] : [0, 1], lines: extra }] };
  };
  const names = {
    Lido: sign('Damion', 'Lido', 'BAR', PINK, CYAN, 'swash'),
    Miramar: sign('Sacramento', 'Miramar', 'HOTEL', CYAN, PINK, 'swash'),
    Royal: sign('Pacifico', 'Royal', 'HOTEL', AMBER, RED, 'rails'),
    Coral: sign('MrDafoe', 'Coral', 'MOTEL', ORANGE, MINT, 'swash'),
    Palace: sign('LeckerliOne', 'Palace', 'HOTEL', YELLOW, VIOLET, 'arch'),
    Oceana: sign('Damion', 'Oceana', 'MOTEL', MINT, BLUE, 'swash'),
    Celeste: sign('Sacramento', 'Celeste', 'HOTEL', VIOLET, ROSE, 'arch'),
    Tropic: sign('Pacifico', 'Tropic', 'BAR', GREEN, ORANGE, 'rails'),
    Luxor: sign('MrDafoe', 'Luxor', 'HOTEL', RED, YELLOW, 'swash'),
    Avalon: sign('Damion', 'Avalon', 'HOTEL', ROSE, BLUE, 'arch'),
    Rex: sign('LeckerliOne', 'Rex', 'BAR', RED, CYAN, 'rails'),
    Carlton: sign('MrDafoe', 'Carlton', 'MOTEL', WHITE, PINK, 'arch'),
  };
  const others = {
    Cocktails: sign('Pacifico', 'Cocktails', 'BAR', PINK, CYAN, 'swash', true),
    Casino: sign('LeckerliOne', 'Casino', 'CLUB', AMBER, RED, 'rails', true),
    Paradise: sign('Damion', 'Paradise', 'CLUB', CYAN, ROSE, 'arch'),
    Starlite: sign('Sacramento', 'Starlite', 'LOUNGE', WHITE, BLUE, 'swash'),
    Rumba: sign('MrDafoe', 'Rumba', 'CLUB', RED, AMBER, 'arch', true),
    Mambo: sign('Pacifico', 'Mambo', 'BAR', VIOLET, YELLOW, 'rails'),
    Aloha: sign('LeckerliOne', 'Aloha', 'BAR', GREEN, PINK, 'swash'),
    Dancing: sign('MrDafoe', 'Dancing', 'OPEN', ROSE, CYAN, 'swash', true),
    Riviera: sign('Damion', 'Riviera', 'CLUB', BLUE, WHITE, 'rails'),
    Sands: sign('Sacramento', 'Sands', 'MOTEL', ORANGE, CYAN, 'arch'),
    Vacancy: sign('Damion', 'Vacancy', 'ROOM', RED, GREEN, 'arch', true),
    Moonlight: sign('Sacramento', 'Moonlight', 'LOUNGE', BLUE, YELLOW, 'arch'),
  };
  return { names, others };
}

/** Patterns that repeat along a façade, a square each. The first group has the colour of the house, the second goes with it. */
export function bands() {
  const w = GRID;
  const along = (n, f) => Array.from({ length: n }, (_, i) => f(((i + 0.5) * w) / n, i)).flat();
  const gap = 9;
  return {
    swell: { steps: 3, groups: [0, 1, 2].map((i) => ({ on: i === 2 ? [0, 1, 2] : [i, 2], lines: [ripple(gap, w - gap, 585 - i * 82, 72, 2)] })) },
    crests: { steps: 2, groups: [{ on: [0], lines: surf(0, w, 440, 150, 3) }, { on: [1], lines: surf(0, w, 440, 150, 3).map((p) => p.map(([x, y]) => [x + 60, y - 70])) }] },
    scales: { groups: [{ lines: along(5, (x) => [arc(x, 420, 88, 130, 8, 172)]) }, { lines: along(5, (x) => [arc(x, 420, 52, 80, 14, 166), arc(x - 100, 520, 88, 130, 12, 168)]) }] },
    zigzag: { steps: 2, groups: [{ lines: along(5, (x) => [l([x - 98, 440], [x - 4, 560]), l([x + 4, 560], [x + 98, 440])]) }, { on: [0], lines: along(5, (x) => [l([x - 90, 378], [x, 492], [x + 90, 378])]) }] },
    deco: { groups: [{ lines: [l([gap, 560], [w - gap, 560]), l([gap, 440], [w - gap, 440])] }, { lines: along(4, (x) => [ring(x, 500, 34), l([x + 52, 500], [x + 198, 500])]) }] },
    arrows: { steps: 3, groups: [0, 1, 2].map((i) => ({ on: [i], lines: along(2, (x) => [l([x - 210 + i * 160, 570], [x - 130 + i * 160, 500], [x - 210 + i * 160, 430])]) })) },
  };
}
