import { describe, expect, it } from 'vitest';
import { flag } from './bodies';
import { boneOf, corner, info, posed, regionOf, skinned, triangles } from './posed';

const [WIDTH, HEIGHT, TALL] = [280, 320, 2.1];
const [SKIN, UPPER, LOWER] = [0, 1, 2];
/** Every stride on everybody at three levels with `npm run test:long`. */
const { LONG } = process.env;
const STEPS = (LONG ? ['walkM', 'walkF', 'fastM', 'fastF', 'slowF', 'oldM', 'idleM', 'talkF'] : ['walkF', 'fastM']).flatMap((act) => (LONG ? [0.05, 0.3, 0.55, 0.8] : [0.2, 0.7]).map((at) => ({ act, at })));

/** Unbuttoned coats, a shirt slit up to the hips, an apron and a shawl: they open, and legs show. */
const OPEN = ['Male_Adult_15', 'Chef_Female_01', 'Medical_Male_01', 'Medical_Male_03', 'Medical_Female_02', 'Female_Adult_10', 'Business_Female_03'];

const LEG = /Pelvis|Spine1?$|Thigh|Calf/;
/** Set in the last flag of linings. */
const LINING = 2;

/** First corner of the triangle seen in every pixel from one side; -1 for none, -2 where one looks through to the back of one. */
function look(tris: Uint32Array, place: Float32Array, from: number, turn: number): Int32Array {
  const [c, s, k] = [Math.cos(turn), Math.sin(turn), HEIGHT / TALL];
  const flat = new Float32Array(place.length);
  for (let v = 0; v < place.length; v += 3) {
    flat[v] = WIDTH / 2 + (place[v]! * c - place[v + 2]! * s) * k;
    flat[v + 1] = HEIGHT - 6 - place[v + 1]! * k;
    flat[v + 2] = -(place[v]! * s + place[v + 2]! * c);
  }
  const [far, seen] = [new Float32Array(WIDTH * HEIGHT).fill(1e9), new Int32Array(WIDTH * HEIGHT).fill(-1)];
  for (let i = 0; i < tris.length; i += 3) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((j) => { const v = (tris[i + j]! - from) * 3; return [flat[v]!, flat[v + 1]!, flat[v + 2]!]; }) as [number, number, number, number, number, number, number, number, number];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); y + 0.5 <= Math.min(HEIGHT, Math.max(ay, by, cy)); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); x + 0.5 <= Math.min(WIDTH, Math.max(ax, bx, cx)); x++) {
        const v = ((x + 0.5 - ax) * (cy - ay) - (y + 0.5 - ay) * (cx - ax)) / area;
        const w = ((bx - ax) * (y + 0.5 - ay) - (by - ay) * (x + 0.5 - ax)) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        const [z, p] = [az * (1 - v - w) + bz * v + cz * w, y * WIDTH + x];
        // Backs are not drawn.
        if (area > 0) seen[p] = seen[p] === -1 ? -2 : seen[p]!;
        else if (z < far[p]!) (far[p] = z), (seen[p] = i);
      }
  }
  return seen;
}

/** Pixels of the largest patch in which legs that nobody sees at rest come through a jacket, of the largest hole, and of the most lining in the midst of cloth. */
function worst(avatar: number, level: number): { leg: number; hole: number; lining: number } {
  const tris = triangles(info.avatars[avatar]!.lods[level]!.solid);
  const used = [...new Set(tris)];
  const from = used.reduce((a, b) => Math.min(a, b));
  const place = new Float32Array((used.reduce((a, b) => Math.max(a, b)) - from + 1) * 3);
  for (const v of used) place.set(corner(v), (v - from) * 3);
  const known = new Uint8Array(tris.length);
  for (let side = 0; side < 12; side++) for (const i of look(tris, place, from, (side * Math.PI) / 6)) if (i >= 0) known[i] = 1;
  let [leg, hole, lining] = [0, 0, 0];
  STEPS.forEach(({ act, at }, n) => {
    const rows = posed({ avatar, seed: 0.37, right: 0, left: 0, act, at, speed: 1.3 });
    for (const v of used) place.set(skinned(rows, v), (v - from) * 3);
    for (let side = 0; side < 6; side += LONG ? 1 : 2) {
      const seen = look(tris, place, from, (side * Math.PI) / 3 + 0.4 + n);
      const through = Uint8Array.from(seen, (i) => (i < 0 ? (i === -2 ? 2 : 0) : known[i] ? 0 : flag[tris[i]! * 4 + 3]! & LINING ? 3 : [SKIN, LOWER].includes(regionOf(tris[i]!)) && LEG.test(boneOf(tris[i]!)) ? 1 : 0));
      for (let p = 0; p < through.length; p++) {
        const kind = through[p]!;
        if (!kind) continue;
        through[p] = 0;
        let [size, edge, cloth] = [0, 0, 0];
        for (const patch = [p]; patch.length; size++) {
          const here = patch.pop()!;
          for (const next of [here - 1, here + 1, here - WIDTH, here + WIDTH]) {
            if (through[next] === kind) (through[next] = 0), patch.push(next);
            else if (seen[next] !== undefined && (seen[next]! < 0 || known[seen[next]!])) edge++, (cloth += +(seen[next]! >= 0 && regionOf(tris[seen[next]!]!) === UPPER));
          }
        }
        if (kind === 2) hole = Math.max(hole, size);
        else if (kind === 3) lining = Math.max(lining, cloth > edge * 0.9 ? size : 0);
        else if (cloth > edge * 0.6) leg = Math.max(leg, size);
      }
    }
  });
  return { leg, hole, lining };
}

describe('clothes over clothes', () => {
  const long = info.avatars.flatMap((a, i) => (a.role !== 'android' && (LONG || a.hem < 0.82) ? [[a.name, i] as const] : []));
  it.each(long)('%s: legs stay under the jacket, and one never looks through', (name, i) => {
    for (const level of LONG ? [0, 1, 2] : [1, 2]) {
      const { leg, hole, lining } = worst(i, level);
      // Jackets part at their vents and below the last button.
      if (!OPEN.includes(name)) expect(leg, `level ${level}: legs`).toBeLessThanOrEqual(13);
      // At vents and under an arm; a scarf shows it on hers.
      if (![...OPEN, 'Female_Adult_06'].includes(name)) expect(lining, `level ${level}: lining`).toBeLessThanOrEqual(70);
      // Also between the fingers of a fist, and where simpler sleeves meet a shirt.
      expect(hole, `level ${level}: hole`).toBeLessThanOrEqual([6, 8, 15][level]!);
    }
  });
});
