// The skeleton everybody shares: Rocketbox's Biped with limbs hung from the torso instead of the neck, and fingers cut to two joints.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

THREE.TextureLoader.prototype.load = function (url) {
  const t = new THREE.Texture();
  t.name = url;
  return t;
};

const limb = (s) => [
  [`${s}_Clavicle`, 'Spine2'], [`${s}_UpperArm`, `${s}_Clavicle`], [`${s}_Forearm`, `${s}_UpperArm`], [`${s}_Hand`, `${s}_Forearm`],
];
const leg = (s) => [[`${s}_Thigh`, 'Pelvis'], [`${s}_Calf`, `${s}_Thigh`], [`${s}_Foot`, `${s}_Calf`], [`${s}_Toe0`, `${s}_Foot`]];
const fingers = (s) => [0, 1, 2, 3, 4].flatMap((f) => [[`${s}_Finger${f}`, `${s}_Hand`], [`${s}_Finger${f}1`, `${s}_Finger${f}`]]);

/** Bones with recorded motion: [name, parent]. Parents come first. */
export const MOVED = [
  ['Pelvis', null], ['Spine', 'Pelvis'], ['Spine1', 'Spine'], ['Spine2', 'Spine1'], ['Neck', 'Spine2'], ['Head', 'Neck'],
  ...limb('L'), ...limb('R'), ...leg('L'), ...leg('R'), ...fingers('L'), ...fingers('R'),
];
/** Bones posed by rule: jaw, eyes, upper lids. */
export const FACE = [['MJaw', 'Head'], ['LEye', 'Head'], ['REye', 'Head'], ['LEyeBlinkTop', 'Head'], ['REyeBlinkTop', 'Head']];
/** Hem of a long coat: front, back, left, right. */
export const HEM = [['HemF', 'Pelvis'], ['HemB', 'Pelvis'], ['HemL', 'Pelvis'], ['HemR', 'Pelvis']];

export const BONES = [...MOVED, ...FACE, ...HEM];
export const INDEX = new Map(BONES.map(([n], i) => [n, i]));
export const PARENT = BONES.map(([, p]) => (p === null ? -1 : INDEX.get(p)));

const short = (n) => n.replace(/^Bip01_/, '');

export function loadFbx(file) {
  const b = readFileSync(file);
  const root = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  root.updateMatrixWorld(true);
  const bones = new Map();
  root.traverse((o) => {
    if (o.isBone && !bones.has(short(o.name))) bones.set(short(o.name), o);
  });
  return { root, bones };
}

/** The kept bone a source bone's weights go to. */
export function keeper(bone) {
  for (let b = bone; b; b = b.parent) {
    const i = INDEX.get(short(b.name));
    if (i !== undefined) return i;
  }
  return 0;
}

export { THREE };
