// A shepherd dog from its scan and a street cat modelled as a distance field, both on the four-legged skeleton of animalPoses.ts.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { Bvh, occlusion } from './bvh.mjs';
import { loadFbx, THREE } from './rig.mjs';
import { grid, join as blend, levels, normalsOf, relax, tidy } from './shell.mjs';

const PAW = { hips: 0, chest: 1, head: 2, foreL: 3, wristL: 4, foreR: 5, wristR: 6, thighL: 7, hockL: 8, thighR: 9, hockR: 10, tail1: 11, tail2: 12, tail3: 13, earL: 14, earR: 15 };
/** Skeleton units per metre of a real shepherd; dog.ts has the inverse. */
export const DOG_SIZE = 2.37;

/** Which bones a scanned bone's share goes to. */
const TO = {
  Pelvis: [[0, 1]], Spine: [[0, 1]], Spine1: [[0, 0.5], [1, 0.5]], Spine2: [[1, 1]], Neck: [[1, 1]], Neck1: [[1, 0.6], [2, 0.4]], Neck2: [[2, 1]], Head: [[2, 1]], Xtra_Eye_L: [[2, 1]], Xtra_Eye_R: [[2, 1]], Xtra_Mouth: [[2, 1]],
  Ear_L: [[14, 1]], Ear_R: [[15, 1]], Tail: [[11, 1]], Tail1: [[11, 0.35], [12, 0.65]], Tail2: [[12, 0.4], [13, 0.6]], Tail3: [[13, 1]],
};
for (const [s, f, w, t, h] of [['L', 3, 4, 7, 8], ['R', 5, 6, 9, 10]]) Object.assign(TO, { [`${s}_Clavicle`]: [[1, 1]], [`${s}_UpperArm`]: [[f, 1]], [`${s}_Forearm`]: [[w, 1]], [`${s}_Hand`]: [[w, 1]], [`${s}_Finger0`]: [[w, 1]], [`${s}_Thigh`]: [[t, 1]], [`${s}_Calf`]: [[h, 1]], [`${s}_Foot`]: [[h, 1]], [`${s}_Toe0`]: [[h, 1]] });

/** Two bones and the second one's share, as the rig wants them. */
const pair = (w) => {
  const [a, b] = [...w].sort((p, q) => q[1] - p[1]);
  return b ? [a[0], b[0], b[1] / (a[1] + b[1])] : [a[0], a[0], 0];
};

function finish(m, counts) {
  const ao = occlusion(new Bvh(m.pos, m.tris), m.pos, m.nrm);
  return { count: m.pos.length / 3, pos: m.pos, nrm: m.nrm, uv: m.uv, rig: m.rig, part: m.part ?? new Array(m.pos.length / 3).fill(0), ao, lods: levels(m.pos, Float32Array.from(m.nrm), m.tris, counts) };
}

export function dog(file) {
  const { root } = loadFbx(file);
  const out = { pos: [], nrm: [], uv: [], rig: [], tris: [] };
  const seen = new Map();
  const at = new THREE.Vector3();
  const n = new THREE.Vector3();
  // The scanned tail hangs; at rest the skeleton's points straight back.
  const base = new THREE.Vector3(0, 0.53, -0.311);
  const lift = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -0.368, -0.245).normalize(), new THREE.Vector3(0, 0, -1));
  root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const { position, normal, uv, skinIndex, skinWeight } = mesh.geometry.attributes;
    for (let i = 0; i < position.count; i++) {
      at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).multiplyScalar(0.01);
      n.fromBufferAttribute(normal, i).transformDirection(mesh.matrixWorld);
      const w = new Map();
      for (let k = 0; k < 4; k++) {
        const share = skinWeight.getComponent(i, k);
        const name = mesh.skeleton.bones[skinIndex.getComponent(i, k)].name.replace(/^dog_/, '');
        if (share > 0) for (const [b, s] of TO[name] ?? [[0, 1]]) w.set(b, (w.get(b) ?? 0) + s * share);
      }
      const tail = [11, 12, 13].reduce((s, b) => s + (w.get(b) ?? 0), 0);
      if (tail > 0) {
        const up = at.clone().sub(base).applyQuaternion(lift).add(base);
        at.lerp(up, tail);
        n.lerp(n.clone().applyQuaternion(lift), tail).normalize();
      }
      const p = [at.x, at.y, at.z].map((v) => v / DOG_SIZE);
      const t = [uv.getX(i), 1 - uv.getY(i)];
      const key = [...p.map((v) => Math.round(v * 3e4)), ...t.map((v) => Math.round(v * 4096)), ...n.toArray().map((v) => Math.round(v * 12))].join();
      if (!seen.has(key)) {
        seen.set(key, out.pos.length / 3);
        out.pos.push(...p);
        out.nrm.push(...n.toArray());
        out.uv.push(...t);
        out.rig.push(...pair(w));
      }
      out.tris.push(seen.get(key));
    }
  });
  return finish(out, [1e9, 700, 180]);
}

// The cat, in skeleton units; about a metre is four of them.
const len = Math.hypot;
const ball = (c, r) => (x, y, z) => {
  const [a, b, d] = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]];
  const k = len(a, b, d);
  return ((k - 1) * k) / Math.max(1e-6, len(a / r[0], b / r[1], d / r[2]));
};
const limb = (a, b, ra, rb) => {
  const u = b.map((v, k) => v - a[k]);
  const l = u.reduce((s, v) => s + v * v, 0);
  return (x, y, z) => {
    const p = [x - a[0], y - a[1], z - a[2]];
    const t = Math.min(1, Math.max(0, (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / l));
    return len(p[0] - u[0] * t, p[1] - u[1] * t, p[2] - u[2] * t) - ra - (rb - ra) * t;
  };
};
/** Ears are wide and thin: a cone squeezed from the front, `out` from the middle. */
const leaf = (s, shape, out) => (x, y, z) => shape((s * x - out) * 0.62, y, 0.162 + (z - 0.162) * 1.35);
/** [shape, bone, bone to blend towards, blend by position, softness of the joint] */
const spine = (_x, _y, z) => Math.min(1, Math.max(0, (z + 0.07) / 0.14));
function catParts() {
  const { hips, chest, head } = PAW;
  const parts = [
    [ball([0, 0.211, 0.04], [0.047, 0.056, 0.1]), hips, chest, spine, 0.03],
    [ball([0, 0.204, -0.05], [0.046, 0.049, 0.1]), hips, chest, spine, 0.03],
    [ball([0, 0.219, -0.125], [0.047, 0.05, 0.064]), hips, chest, spine, 0.03],
    [limb([0, 0.224, 0.095], [0, 0.283, 0.157], 0.044, 0.033), chest, head, (_x, y) => Math.min(1, Math.max(0, (y - 0.24) / 0.05)), 0.03],
    [ball([0, 0.302, 0.176], [0.036, 0.0325, 0.037]), head, head, null, 0.018],
    [ball([0, 0.286, 0.207], [0.0155, 0.0105, 0.0145]), head, head, null, 0.012],
    [ball([0, 0.2775, 0.2], [0.011, 0.0075, 0.013]), head, head, null, 0.01],
    [limb([0, 0.316, 0.193], [0, 0.2955, 0.2165], 0.0155, 0.0062), head, head, null, 0.012],
  ];
  for (const s of [1, -1]) {
    const [f1, f2, b1, b2, ear] = s > 0 ? [PAW.foreL, PAW.wristL, PAW.thighL, PAW.hockL, PAW.earL] : [PAW.foreR, PAW.wristR, PAW.thighR, PAW.hockR, PAW.earR];
    const low = (top, bottom) => (_x, y) => Math.min(1, Math.max(0, (top - y) / (top - bottom)));
    parts.push(
      [ball([s * 0.017, 0.291, 0.184], [0.0195, 0.0175, 0.02]), head, head, null, 0.012],
      [leaf(s, limb([0, 0.322, 0.165], [0.0045, 0.3575, 0.158], 0.0135, 0.0015), 0.0235), head, ear, (_x, y) => Math.min(1, Math.max(0, (y - 0.328) / 0.015)), 0.008],
      [ball([s * 0.026, 0.218, 0.083], [0.023, 0.043, 0.036]), chest, f1, low(0.22, 0.17), 0.02],
      [limb([s * 0.037, 0.195, 0.095], [s * 0.0425, 0.1, 0.1], 0.021, 0.0135), f1, f2, low(0.12, 0.08), 0.02],
      [limb([s * 0.0425, 0.1, 0.1], [s * 0.0435, 0.02, 0.107], 0.0135, 0.0105), f2, f2, null, 0.01],
      [ball([s * 0.0435, 0.0105, 0.116], [0.0142, 0.0108, 0.02]), f2, f2, null, 0.008],
      [ball([s * 0.029, 0.196, -0.122], [0.023, 0.052, 0.045]), hips, b1, low(0.22, 0.17), 0.02],
      [limb([s * 0.036, 0.17, -0.115], [s * 0.042, 0.108, -0.105], 0.027, 0.0165), b1, b2, low(0.125, 0.085), 0.02],
      [limb([s * 0.042, 0.108, -0.105], [s * 0.044, 0.062, -0.162], 0.0165, 0.0092), b2, b2, null, 0.012],
      [limb([s * 0.044, 0.062, -0.162], [s * 0.044, 0.018, -0.144], 0.0092, 0.0098), b2, b2, null, 0.008],
      [ball([s * 0.044, 0.0105, -0.128], [0.0138, 0.0108, 0.0225]), b2, b2, null, 0.008],
    );
  }
  const links = [[-0.165, -0.24, 0.018, 0.0165, hips, PAW.tail1, 0.05], [-0.24, -0.33, 0.0165, 0.0155, PAW.tail1, PAW.tail2, 0.06], [-0.33, -0.455, 0.0155, 0.0085, PAW.tail2, PAW.tail3, 0.06]];
  for (const [from, to, ra, rb, a, b, soft] of links) parts.push([limb([0, 0.247, from], [0, 0.247, to], ra, rb), a, b, (_x, _y, z) => Math.min(1, Math.max(0, 0.5 + ((b === PAW.tail1 ? -0.19 : b === PAW.tail2 ? -0.285 : -0.38) - z) / soft)), 0.0015]);
  return parts;
}
const EYE = [0.0168, 0.3045, 0.2008];

export function cat() {
  const { fill, surface } = grid({ H: 0.0045, LO: [-0.085, -0.01, -0.49], N: [39, 88, 166], FAR: 0.02 });
  const parts = catParts();
  const d = fill((x, y, z) => {
    let v = 9;
    for (const [shape, , , , soft] of parts) {
      const w = shape(x, y, z);
      if (w < v + soft) v = blend(v, w, soft);
    }
    // Sockets, and hollow ears.
    for (const s of [1, -1]) {
      v = -blend(-v, ball([s * EYE[0], EYE[1], EYE[2] + 0.005], [0.0078, 0.0062, 0.005])(x, y, z), 0.003);
      v = -blend(-v, leaf(s, limb([0, 0.329, 0.174], [0.0045, 0.35, 0.1645], 0.0085, 0.001), 0.0235)(x, y, z), 0.003);
    }
    return v;
  });
  const whole = surface(d);
  relax(whole, 2);
  const m = tidy(whole);
  const n = m.pos.length / 3;
  m.uv = [];
  m.rig = [];
  m.part = [];
  for (let v = 0; v < n; v++) {
    const [x, y, z] = [m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]];
    const w = new Map();
    for (const [shape, a, b, by] of parts) {
      const near = Math.exp(-Math.max(0, shape(x, y, z)) / 0.0045);
      const t = by ? by(x, y, z) : 0;
      w.set(a, (w.get(a) ?? 0) + near * (1 - t));
      w.set(b, (w.get(b) ?? 0) + near * t);
    }
    m.rig.push(...pair(w));
    // Hair runs back along the body and down the legs.
    const leg = y < 0.15;
    m.uv.push(leg ? 0.3 - y * 4 : 0.5 - z * 4 * 0.5, leg ? 0.5 + Math.atan2(x - Math.sign(x) * 0.043, z - (z > 0 ? 0.1 : -0.13)) * 0.06 : 0.5 + Math.atan2(x, y - 0.21) * 0.11);
    m.part.push(0);
  }
  // Eyes are balls of their own.
  const { head } = PAW;
  for (const s of [1, -1]) {
    const first = m.pos.length / 3;
    const [rows, cols] = [8, 12];
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const [a, b] = [(j / rows) * Math.PI * 0.6, (i / cols) * Math.PI * 2];
        const dir = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(a) * Math.sin(b), Math.cos(a)).applyAxisAngle(new THREE.Vector3(0, 1, 0), s * 0.38);
        m.pos.push(s * EYE[0] + dir.x * 0.0078, EYE[1] + dir.y * 0.0078, EYE[2] + dir.z * 0.0078);
        m.uv.push((Math.sin(a) * Math.cos(b)) / 2 + 0.5, (Math.sin(a) * Math.sin(b)) / 2 + 0.5);
        m.rig.push(head, head, 0);
        m.part.push(1);
        if (j && i) {
          const k = first + j * (cols + 1) + i;
          m.tris.push(k, k - cols - 1, k - 1, k - 1, k - cols - 1, k - cols - 2);
        }
      }
  }
  m.nrm = Array.from(normalsOf(m.pos, m.tris));
  return finish(m, [3400, 900, 220]);
}

/** Pictures: the dog's coat, and a patch of its black saddle made to repeat, for the cats. */
export function beastTextures(raw, out, webp) {
  const px = (args, w, h) => execFileSync('ffmpeg', ['-loglevel', 'error', ...args, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${w}x${h}`, '-'], { maxBuffer: 1 << 28 });
  const SIZE = 1024;
  const coat = px(['-i', join(raw, 'shepherd_dog_color.png')], SIZE, SIZE);
  const bump = px(['-i', join(raw, 'shepherd_dog_bump.png')], SIZE, SIZE);
  const patch = 470;
  const crop = (name) => px(['-i', join(raw, name), '-vf', `crop=${patch}:${patch}:1000:640,scale=${SIZE}:${SIZE}`], SIZE, SIZE);
  const [fur, furBump] = [crop('shepherd_dog_color.png'), crop('shepherd_dog_bump.png')];
  const grey = (b) => Float32Array.from({ length: SIZE * SIZE }, (_, i) => (b[i * 3] + b[i * 3 + 1] + b[i * 3 + 2]) / 765);
  /** Overlays the picture with itself shifted by half, so that the edges meet. */
  const repeat = (g) => {
    const at = (x, y) => g[(y & (SIZE - 1)) * SIZE + (x & (SIZE - 1))];
    const edge = (v) => Math.min(1, Math.max(0, (Math.abs(v / SIZE - 0.5) - 0.3) / 0.16));
    return Float32Array.from({ length: SIZE * SIZE }, (_, i) => {
      const [x, y] = [i % SIZE, (i / SIZE) | 0];
      const k = Math.max(edge(x), edge(y));
      return at(x, y) * (1 - k) + at(x + SIZE / 2, y + SIZE / 2) * k;
    });
  };
  const slopes = (h, gain, gloss) => {
    const at = (x, y) => h[(y & (SIZE - 1)) * SIZE + (x & (SIZE - 1))];
    const flat = Buffer.alloc(SIZE * 3 * SIZE);
    const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        flat[y * SIZE * 3 + x] = byte(0.5 - (at(x + 1, y) - at(x - 1, y)) * gain);
        flat[y * SIZE * 3 + SIZE + x] = byte(0.5 + (at(x, y + 1) - at(x, y - 1)) * gain);
        flat[y * SIZE * 3 + SIZE * 2 + x] = byte(gloss(at(x, y)));
      }
    return flat;
  };
  const save = (name, data, w, opts) => {
    webp(data, w, SIZE, join(out, `${name}.webp`), { quality: 78, ...opts });
    webp(data, w, SIZE, join(out, `${name}.s.webp`), { quality: 70, scale: 0.25, ...opts });
  };
  const rgba = (f) => {
    const b = Buffer.alloc(SIZE * SIZE * 4, 255);
    for (let i = 0; i < SIZE * SIZE; i++) for (let k = 0; k < 3; k++) b[i * 4 + k] = Math.max(0, Math.min(255, Math.round(f(i, k))));
    return b;
  };
  save('dog', rgba((i, k) => coat[i * 3 + k]), SIZE, {});
  save('dog.n', slopes(grey(bump), 2, (v) => 0.2 + v * 0.5), SIZE * 3, { gray: true });
  const strands = repeat(grey(fur));
  const mean = strands.reduce((s, v) => s + v, 0) / strands.length;
  save('fur', rgba((i) => 128 * (strands[i] / mean) ** 1.3), SIZE, {});
  save('fur.n', slopes(repeat(grey(furBump)), 2.4, (v) => 0.2 + v * 0.6), SIZE * 3, { gray: true });
}
