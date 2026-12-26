// What there is to know about each model besides where its joints are.
import { readFileSync } from 'node:fs';

/** Bones and the bone each hangs from; rig.ts has the same list. */
export const BONES = [
  ['pelvis', -1], ['loin', 0], ['chest', 1], ['neck', 2], ['head', 3],
  ...['L', 'R'].flatMap((s, i) => [[`arm${s}`, 2], [`forearm${s}`, 5 + i * 4], [`hand${s}`, 6 + i * 4], [`fingers${s}`, 7 + i * 4]]),
  ...['L', 'R'].flatMap((s, i) => [[`thigh${s}`, 0], [`shin${s}`, 13 + i * 4], [`foot${s}`, 14 + i * 4], [`toes${s}`, 15 + i * 4]]),
  ['tail1', 0], ['tail2', 21], ['tail3', 22], ['tail4', 23], ['earL', 4], ['earR', 4],
];
export const BONE = Object.fromEntries(BONES.map(([n], i) => [n, i]));

/**
 * spine: pelvis, loin, chest, neck, head and the tip of the nose. fore: shoulder, elbow, wrist, knuckles and the tip of the toes, left then right. hind: hip, knee, hock, toes, tip.
 * tail: from its root to its tip. ears: root and tip. skull: its middle and radius. hair: metres on body, neck, head, legs, tail and ears.
 * nose: its middle, seen from the tip, and radius. eyes: of the left one x, y, the radius of the ball and of what shows of it, and how far it looks aside; or `painted`: x, y and radius of each in the picture.
 * leg: may have a left hind leg of metal. whiskers: where they start on the left and their length. collar: how far up the neck, its width, thickness and how deep the hair around it is.
 */
const TRAITS = {
  /** 3d modelling my cat: Fripouille. */
  frip: {
    withers: 0.27, tris: [6400, 2200, 560],
    source: { set: 'cat011', loose: true, skip: /eye|whisk/i, flip: true, yaw: 'long', head: -1 },
    skull: [0, 0.322, 0.302, 0.06],
    nose: { at: [0, 0.002, -0.002], r: 0.008 },
    eyes: { at: [0.0228, 0.318, 0.34], r: 0.0115, rim: 0.0092, out: 0.3 },
    whiskers: { from: [0.013, 0.2915, 0.349], long: 0.062 },
    collar: { t: 0.5, wide: 0.011, thick: 0.0018, deep: 0.004 },
    hair: { body: 0.011, neck: 0.013, head: 0.0055, legs: 0.005, tail: 0.015, ears: 0.002 },
  },
  /** Kitten. */
  kitten: {
    withers: 0.2, tris: [9000, 2200, 560],
    source: { set: 'cat305', yaw: 180, skip: /^material$/ },
    skull: [0, 0.205, 0.1, 0.07],
    nose: { at: [0, -0.003, -0.002], r: 0.007 },
    eyes: { at: [0.0194, 0.1994, 0.14], r: 0.0088, rim: 0.0076, out: 0.2 },
    whiskers: { from: [0.011, 0.178, 0.15], long: 0.042 },
    hair: { body: 0.012, neck: 0.012, head: 0.007, legs: 0.006, tail: 0.012, ears: 0.0025 },
  },
  /** Doberman. */
  doberman: {
    withers: 0.68, tris: [9000, 2400, 600],
    source: { set: 'dog029', yaw: 0, skip: /eyeClear/ },
    skull: [0, 0.83, 0.37, 0.09],
    nose: { at: [0, -0.004, -0.01], r: 0.036 },
    eyes: { painted: [[0.041, 0.841, 0.0085], [-0.032, 0.8375, 0.0085]] },
    collar: { t: 0.5, wide: 0.026, thick: 0.004, deep: 0.001 },
    leg: true,
    hair: { body: 0.004, neck: 0.004, head: 0.0025, legs: 0.003, tail: 0.004, ears: 0.001 },
  },
  /** Blue eyed boxer dog. */
  boxer: {
    withers: 0.6, tris: [9500, 2400, 600],
    source: { set: 'dog175', yaw: 0 },
    skull: [0, 0.755, 0.34, 0.095],
    nose: { at: [0, 0.01, -0.008], r: 0.028 },
    eyes: { painted: [[0.0304, 0.7626, 0.0105], [-0.0304, 0.7626, 0.0105]], brown: true },
    collar: { t: 0.5, wide: 0.03, thick: 0.0045, deep: 0.001 },
    hair: { body: 0.004, neck: 0.004, head: 0.0025, legs: 0.003, tail: 0.004, ears: 0.001 },
  },
  /** The scanned shepherd of Rocketbox. */
  shepherd: {
    tris: [9000, 2230, 600],
    source: { fbx: 'Dog_GermanShepard_01.fbx' },
    skull: [0, 0.725, 0.53, 0.1],
    nose: { at: [0, -0.025, -0.008], r: 0.034 },
    eyes: { painted: [[0.0467, 0.714, 0.013], [-0.0453, 0.714, 0.013]] },
    collar: { t: 0.42, wide: 0.026, thick: 0.004, deep: 0.009 },
    hair: { body: 0.022, neck: 0.03, head: 0.008, legs: 0.009, tail: 0.035, ears: 0.004 },
  },
};
/** With their joints, read off cuts through the meshes: metres, standing on y = 0 and looking along +z; left is +x. */
export const MODELS = Object.fromEntries(Object.entries(JSON.parse(readFileSync(new URL('../../../src/engine/actors/animals/joints.json', import.meta.url)))).map(([name, joints]) => [name, { ...joints, ...TRAITS[name] }]));
