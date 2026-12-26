// Which parts of a head are hair: by colour where hair and skin differ enough, else by where hair grows.
import { sample } from './pix.mjs';

/** Hair or a hat painted on these is neither: bald men, one with a helmet, one in a knitted cap. */
const BARE = new Set(['Business_Male_07', 'Business_Male_04', 'Construction_Male_02', 'Delivery_Male_01']);
/** On these, skin above the hairline is meant. */
const THIN = new Set(['Male_Adult_14', 'Medical_Male_03', 'Male_Adult_13']);
/** Hair with strands as light as skin is told by its hue. */
const FAIR = new Set(['Business_Female_02', 'Female_Adult_14']);
/** Whose hat is painted on the head. */
const HATTED = new Set(['Security_Male_01', 'Police_Male_04', 'Male_Adult_17', 'Male_Adult_15']);
/** The hairline: height above the eyes, in metres, by degrees from the front to the nape. */
const LINE = [[0, 0.068], [30, 0.064], [50, 0.05], [65, 0.028], [80, 0.018], [95, 0], [110, -0.02], [130, -0.05], [180, -0.068]];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const log = (c) => c.slice(0, 3).map((v) => Math.log(v + 0.004));
const hue = ([r, g, b]) => [(r - g) * 12, (g - b) * 12, (r + g + b) * 0.6];
const middle = (list) => [0, 1, 2].map((a) => list.map((c) => c[a]).sort((x, y) => x - y)[list.length >> 1]);

/**
 * `islands`: lists of vertices that hang together in the picture `pic` of the head, without the eyes.
 * Returns per vertex how far above the hairline it lies, in metres, 9 on loose locks and -9 on what is no hair at all, the islands
 * that are hats or mouths, and `share`, which tells hair by colour and place.
 */
export function hairOn(name, { pos, uv, count }, eyes, islands, pic) {
  const above = new Float32Array(count).fill(-9);
  const told = FAIR.has(name) ? (c) => hue(log(c)) : log;
  const at = (i) => told(sample(pic, uv[i * 2], uv[i * 2 + 1]));
  const eye = eyes.reduce((s, i) => s + pos[i * 3 + 1], 0) / eyes.length;
  const middleOf = (l, k) => l.reduce((s, i) => s + pos[i * 3 + k], 0) / l.length;
  let front = -Infinity;
  for (const l of islands) for (const i of l) if (Math.abs(pos[i * 3 + 1] - eye) < 0.02) front = Math.max(front, pos[i * 3 + 2]);
  const featured = (l) => l.filter((i) => pos[i * 3 + 2] > front - 0.05 && Math.abs(pos[i * 3 + 1] - eye + 0.03) < 0.05).length;
  const [face, ...rest] = [...islands].sort((a, b) => featured(b) - featured(a));
  const mouths = rest.filter((l) => Math.abs(middleOf(l, 0)) < 0.02 && Math.abs(middleOf(l, 1) - eye + 0.065) < 0.035 && middleOf(l, 2) > front - 0.09);
  const others = rest.filter((l) => !mouths.includes(l));
  // Loose pieces: locks, buns and tails, or hats.
  const hats = others.filter((l) => {
    const mean = middle(l.map((i) => sample(pic, uv[i * 2], uv[i * 2 + 1])));
    return l.length > 20 && (HATTED.has(name) ? middleOf(l, 1) > eye + 0.02 : Math.min(...mean) > 0.3 && Math.max(...mean) < Math.min(...mean) * 1.25);
  });
  for (const l of others) if (!hats.includes(l)) for (const i of l) above[i] = 9;
  const none = { above, hats, mouths, share: (_, h) => (h > 5 ? 1 : 0) };
  if (BARE.has(name)) return none;
  let back = Infinity;
  for (const i of face) if (Math.abs(pos[i * 3 + 1] - eye) < 0.02) back = Math.min(back, pos[i * 3 + 2]);
  const axis = (back + front) / 2;
  for (const i of face) {
    const turn = (Math.atan2(Math.abs(pos[i * 3]), pos[i * 3 + 2] - axis) * 180) / Math.PI;
    const k = Math.max(1, LINE.findIndex(([a]) => a >= turn));
    const [[a0, h0], [a1, h1]] = [LINE[k - 1], LINE[k]];
    above[i] = pos[i * 3 + 1] - eye - (h0 + ((h1 - h0) * (turn - a0)) / (a1 - a0));
  }
  const cheeks = face.filter((i) => above[i] < -0.03 && pos[i * 3 + 1] < eye - 0.02 && pos[i * 3 + 1] > eye - 0.07 && pos[i * 3 + 2] > axis + 0.04 && Math.abs(pos[i * 3]) > 0.02);
  const crown = face.filter((i) => above[i] > 0.025);
  if (cheeks.length < 4 || crown.length < 4) return none;
  const [skin, hair] = [middle(cheeks.map(at)), middle(crown.map(at))];
  const axisOf = [0, 1, 2].map((a) => hair[a] - skin[a]);
  const apart = Math.hypot(...axisOf);
  const known = smooth(2, 4.5, apart);
  return {
    above,
    hats,
    mouths,
    /** Of a linear colour so far above the hairline. */
    share(c, h) {
      if (h > 5) return 1;
      if (h < -5) return 0;
      if (!THIN.has(name) && h > 0.03) return 1;
      const l = told(c);
      const t = axisOf.reduce((s, v, a) => s + v * (l[a] - skin[a]), 0) / (apart * apart);
      return Math.max(THIN.has(name) ? 0 : smooth(0.012, 0.03, h), 1 / (1 + Math.exp(-(9 * known + 2) * (Math.min(1.5, Math.max(-0.5, t)) - 0.45) - (1 - known * 0.75) * 2.6 * Math.min(1.6, Math.max(-1.6, h / 0.016)))));
    },
  };
}
