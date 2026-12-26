// Resamples Rocketbox motion onto the shared skeleton: per frame the pelvis position and one local rotation per moved bone.
import { join } from 'node:path';
import { loadFbx, MOVED, PARENT, THREE } from './rig.mjs';

const IDLE = 15;
/** [name, file, frames per second, seconds to skip, seconds kept (0 = all)] */
export const CLIPS = [
  ['walkM', 'm_walk_neutral_01', 30],
  ['walkM2', 'm_walk_neutral_02', 30],
  ['slowM', 'm_walk_slow_01', 30],
  ['strollM', 'm_walk_stroll_01', 30],
  ['fastM', 'm_walk_fast_01', 30],
  ['coolM', 'm_walk_cool_01', 30],
  ['walkF', 'f_walk_neutral_01', 30],
  ['walkF2', 'f_walk_neutral_03', 30],
  ['slowF', 'f_walk_slow_01', 30],
  ['strollF', 'f_walk_stroll_01', 30],
  ['fastF', 'f_walk_fast_01', 30],
  ['sureF', 'f_walk_self-assured', 30],
  ['jogM', 'm_run_slow_01', 30],
  ['jogF', 'f_run_slow_01', 30],
  ['idleM', 'm_idle_neutral_01', IDLE],
  ['idleM2', 'm_idle_neutral_02', IDLE],
  ['waitM', 'm_idle_waiting_01', IDLE, 2, 14],
  ['idleF', 'f_idle_neutral_01', IDLE],
  ['idleF2', 'f_idle_neutral_03', IDLE],
  ['waitF', 'f_idle_waiting_01', IDLE, 2, 14],
  ['talkM', 'm_gestic_talk_neutral_01', IDLE, 1, 13],
  ['talkM2', 'm_gestic_talk_relaxed_01', IDLE, 1, 11],
  ['talkF', 'f_gestic_talk_relaxed_01', IDLE, 1, 13],
  ['talkF2', 'f_gestic_talk_neutral_01', IDLE, 1, 11],
  ['listenM', 'm_gestic_listen_neutral_01', IDLE, 1, 11],
  ['listenF', 'f_gestic_listen_neutral_01', IDLE, 1, 11],
  ['talkM3', 'm_gestic_talk_neutral_02', IDLE, 7, 13],
  ['talkF3', 'f_gestic_talk_neutral_03', IDLE, 1, 13],
  ['listenM2', 'm_gestic_listen_neutral_03', IDLE, 2, 12],
  ['listenF2', 'f_gestic_listen_relaxed_01', IDLE, 3, 12],
  ['listenM3', 'm_gestic_listen_relaxed_01', IDLE, 12, 11],
  ['listenF3', 'f_gestic_listen_neutral_03', IDLE, 6, 11],
  ['thinkM', 'm_gestic_thoughtful_01', IDLE, 3, 7],
  ['thinkF', 'f_gestic_thoughtful_01', IDLE, 2.5, 4],
  ['hipsM', 'm_gestic_listen_angry_01', IDLE, 5, 12],
  ['hipsF', 'f_idle_angry_01', IDLE, 7, 8],
  ['lookM', 'm_idle_neutral_08', IDLE, 28, 12],
  ['drinkM', 'm_drink_drinking', IDLE, 1, 14],
  ['drinkF', 'f_drink_idle', IDLE, 4, 8],
  ['textM', 'm_cell_phone_textmessage', IDLE, 4, 10],
  ['textF', 'f_cell_phone_textmessage', IDLE, 4, 9],
  ['callM', 'm_cell_phone_talk_01', IDLE, 4, 10],
  ['callF', 'f_cell_phone_talk_01', IDLE, 6, 10],
  ['sitM', 'm_sit_chair_idle_neutral_01', IDLE, 1, 12],
  ['sitF', 'f_sit_chair_idle_neutral_01', IDLE, 1, 12],
  ['sitM2', 'm_sit_chair_idle_relaxed_01', IDLE, 1, 11],
  ['tableM', 'm_sit_table_idle_neutral_01', IDLE, 1, 12],
  ['tableF', 'f_sit_table_idle_neutral_01', IDLE, 1, 12],
  ['workM', 'm_work_mid', IDLE],
  ['brollyM', 'm_umbrella_idle_01', IDLE, 6, 8],
  ['brollyF', 'f_umbrella_idle_01', IDLE, 6, 8],
  ['waveM', 'm_wave_01', IDLE],
  ['waveF', 'f_wave_01', IDLE],
  ['crouchM', 'm_crouch_idle', IDLE],
  ['walkM3', 'm_walk_neutral_03', 30],
  ['slowM2', 'm_walk_slow_02', 30],
  ['strollM2', 'm_walk_stroll_02', 30],
  ['coolM2', 'm_walk_cool_02', 30],
  ['fastM2', 'm_walk_fast_02', 30],
  ['oldM', 'm_walk_bruised', 30],
  ['walkF3', 'f_walk_neutral_02', 30],
  ['walkF4', 'f_walk_neutral_04', 30],
  ['slowF2', 'f_walk_slow_02', 30],
  ['strollF2', 'f_walk_stroll_02', 30],
  ['coolF', 'f_walk_cool_01', 30],
  ['coolF2', 'f_walk_cool_02', 30],
  ['fastF2', 'f_walk_fast_02', 30],
  ['talkM4', 'm_gestic_talk_excited_01', IDLE, 2, 13],
  ['talkM5', 'm_gestic_presentation_left_01', IDLE, 2, 13],
  ['talkM6', 'm_moderate_01', IDLE, 3, 11],
  ['argueM', 'm_gestic_talk_angry_01', IDLE, 6, 12],
  ['laughM', 'm_gestic_laugh_loud', IDLE, 2, 11],
  ['talkF4', 'f_gestic_talk_excited_01', IDLE, 2, 13],
  ['talkF5', 'f_gestic_talk_cool', IDLE, 3, 14],
  ['talkF6', 'f_moderate_01', IDLE, 3, 16],
  ['argueF', 'f_gestic_talk_angry_01', IDLE, 19, 12],
  ['laughF', 'f_gestic_laugh_loud', IDLE, 2, 9],
  ['sitM3', 'm_sit_chair_gestic_thoughtful', IDLE, 2, 12],
  ['sitM4', 'm_sit_chair_idle_waiting_01', IDLE, 38, 12],
  ['sitF2', 'f_sit_chair_idle_relaxed_01', IDLE, 3, 14],
  ['sitF3', 'f_sit_chair_idle_waiting_01', IDLE, 12, 13],
  ['tableM2', 'm_sit_table_idle_relaxed_01', IDLE, 4, 18],
  ['tableF2', 'f_sit_table_idle_relaxed_01', IDLE, 7, 12],
  ['crouchF', 'f_crouch_gestic', IDLE, 2, 14],
];
/** From one state to another: starts and stops, turns on the spot by so many degrees, and such turns that end in a walk. */
const MOVES = ['M', 'F'].flatMap((sex) => {
  const by = sex.toLowerCase();
  const turns = ['left', 'right'].flatMap((side) => [
    ...[60, 90, 120, 180].map((a) => [`turn${side[0].toUpperCase()}${a}${sex}`, `${by}_turn_${side}_${a}`]),
    ...[60, 120, 180].map((a) => [`veer${side[0].toUpperCase()}${a}${sex}`, `${by}_turn_${side}_${a}_to_walk`]),
  ]);
  return [...['start', 'stop'].flatMap((k) => [[`${k}R${sex}`, `${by}_walk_${k}`], [`${k}L${sex}`, `${by}_walk_${k}`, true]]), ...turns];
}).map(([name, file, mirrored = false]) => [name, file, 30, 0, 0, mirrored]);
CLIPS.push(...MOVES);


/** Seconds over which a clip that does not end where it began is led back. */
const SEAM = 0.7;
/** Pelvis positions are stored as a share of this many metres. */
export const REACH = 2;
/** Seconds over which the way of a body is smoothed: what is left is its sway. */
const SMOOTH = 0.13;
/** A point of the sole stands when it is slower than this, metres per second, and lower than that above where it stands, metres. */
const STANDS = [0.35, 0.022];
/** In the frame of a foot: the sole below the heel. */
const HEEL = [0.1, -0.045, 0];
/** Bones of the other side. */
const TWIN = MOVED.map(([n]) => MOVED.findIndex(([m]) => m === n.replace(/^[LR]_/, (s) => (s === 'L_' ? 'R_' : 'L_'))));
const HALF_TURN = new THREE.Quaternion(0, 1, 0, 0);

const wrapQuat = (a, b) => (a.dot(b) < 0 ? b.set(-b.x, -b.y, -b.z, -b.w) : b);
const about = (yaw) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
/** Left and right exchanged. */
const mirror = ({ x, y, z, w }) => new THREE.Quaternion(x, -y, -z, w).multiply(HALF_TURN);
/** Means over a window that goes on straight past both ends: `before` and `after` are changes per frame there. */
function smooth(values, sigma, before, after) {
  const n = values.length;
  const at = (i) => (i < 0 ? values[0] + i * before : i >= n ? values[n - 1] + (i - n + 1) * after : values[i]);
  const r = Math.ceil(sigma * 3);
  return values.map((_, i) => {
    let [sum, all] = [0, 0];
    for (let k = -r; k <= r; k++) {
      const w = Math.exp((-k * k) / (2 * sigma * sigma));
      sum += w * at(i + k);
      all += w;
    }
    return sum / all;
  });
}
/** Drops gaps and islands of up to two frames. */
function settle(flags, loops) {
  const n = flags.length;
  const at = (a, i) => (loops ? a[(i + n) % n] : a[Math.max(0, Math.min(n - 1, i))]);
  for (const want of [true, false])
    for (const size of [1, 2]) {
      const was = [...flags];
      for (let i = 0; i < n; i++) {
        if (at(was, i) === want || at(was, i - 1) !== want || at(was, i + size) !== want) continue;
        if (size === 2 && at(was, i + 1) === want) continue;
        for (let k = 0; k < size; k++) if (loops || i + k < n) flags[(i + k) % n] = want;
      }
    }
}

export function bakeClip(dir, [name, file, fps, skip = 0, keep = 0, mirrored = false]) {
  const { root, bones } = loadFbx(join(dir, `${file}.max.fbx`));
  const clip = root.animations[0];
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).setLoop(THREE.LoopOnce).play();
  mixer.clipAction(clip).clampWhenFinished = true;
  const kept = MOVED.map(([n]) => {
    const b = bones.get(n);
    if (!b) throw new Error(`${file}: no bone ${n}`);
    return b;
  });
  const moves = /_(start|stop)$|_turn_/.test(file);
  const gait = !moves && /walk|run/.test(file);
  const length = keep || clip.duration - skip;
  const count = Math.max(2, Math.round(length * fps));
  const s = new THREE.Vector3();
  const pose = (t) => {
    mixer.setTime(Math.min(Math.max(t, 0), clip.duration - 1e-4));
    root.updateMatrixWorld(true);
    const world = kept.map(() => new THREE.Quaternion());
    const place = kept.map((b, i) => (b.matrixWorld.decompose(s, world[i], new THREE.Vector3()), s.clone().multiplyScalar(0.01)));
    const turned = mirrored ? world.map((_, i) => mirror(world[TWIN[i]])) : world;
    const put = mirrored ? place.map((_, i) => place[TWIN[i]].clone().multiply(new THREE.Vector3(-1, 1, 1))) : place;
    const [hips, other] = [put[14], put[18]];
    return {
      at: put[0].clone(),
      local: kept.map((_, i) => (i ? turned[PARENT[i]].clone().invert().multiply(turned[i]) : turned[0].clone())),
      yaw: Math.atan2(other.z - hips.z, hips.x - other.x),
      /** Heel and ball of the left foot, then of the right. */
      soles: [16, 20].flatMap((f) => [new THREE.Vector3(...HEEL).applyQuaternion(turned[f]).add(put[f]), put[f + 1].clone()]),
    };
  };
  const frames = Array.from({ length: count + 1 }, (_, i) => pose(skip + (i * length) / count));
  // Travel is taken out; what remains is the sway about it.
  const first = frames[0].at.clone();
  const travel = frames[count].at.clone().sub(first).setY(0);
  const speed = gait ? travel.length() / length : 0;
  const lead = frames.map((f) => f.soles.map((p) => p.clone()));
  /** Per frame: the way of the body from where the clip began, its turn, and which points of the soles stand. */
  let way = frames.map((_, i) => ({ x: 0, z: gait ? (travel.length() * i) / count : 0, yaw: 0 }));
  if (moves) {
    const last = frames.length - 1;
    const pace = Math.min(12, last >> 1);
    for (let i = 1; i <= last; i++) frames[i].yaw += Math.round((frames[i - 1].yaw - frames[i].yaw) / (2 * Math.PI)) * 2 * Math.PI;
    const ends = (of) => [/_stop$/.test(file) ? (of(frames[pace]) - of(frames[0])) / pace : 0, /_start$|_to_walk$/.test(file) ? (of(frames[last]) - of(frames[last - pace])) / pace : 0];
    const track = (of, sigma) => smooth(frames.map(of), sigma * fps, ...ends(of));
    const [x, z] = [track((f) => f.at.x, SMOOTH), track((f) => f.at.z, SMOOTH)];
    // Starts and stops go straight.
    const yaw = /_turn_/.test(file) ? smooth(frames.map((f) => f.yaw), (SMOOTH / 2) * fps, 0, 0) : x.map(() => 0);
    way = frames.map((_, i) => ({ x: /_turn_/.test(file) ? x[i] - x[0] : 0, z: z[i] - z[0], yaw: yaw[i] - yaw[0] }));
    for (const [i, f] of frames.entries()) {
      const back = about(-way[i].yaw);
      f.at.set(f.at.x - x[0] - way[i].x, f.at.y, f.at.z - z[0] - way[i].z).applyQuaternion(back);
      f.local[0].premultiply(back);
    }
  } else {
    const mean = new THREE.Vector3();
    if (gait) for (const [i, f] of frames.entries()) f.at.addScaledVector(travel, -i / count);
    for (const f of frames.slice(0, count)) mean.add(f.at);
    mean.multiplyScalar(1 / count);
    for (const f of frames) f.at.set(f.at.x - mean.x, f.at.y, f.at.z - mean.z);
    if (!gait) {
      // Frames before the window fade in over its end, so the last one meets the first.
      const n = Math.round(Math.min(SEAM, length / 3) * fps);
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1);
        const w = k * k * (3 - 2 * k);
        const lead = skip > 0 ? pose(skip - (n + 1 - i) / fps) : frames[0];
        const f = frames[count - n - 1 + i];
        if (skip > 0) lead.at.set(lead.at.x - mean.x, lead.at.y, lead.at.z - mean.z);
        f.at.lerp(lead.at, w);
        f.local.forEach((q, b) => q.slerp(wrapQuat(q, lead.local[b].clone()), w));
      }
    }
  }
  const stands = [0, 1, 2, 3].map((p) => {
    const low = Math.min(...lead.map((f) => f[p].y));
    const flags = lead.slice(0, count).map((f, i) => {
      const [a, b] = [lead[Math.max(0, i - 1)][p], lead[i + 1][p]];
      return (Math.hypot(b.x - a.x, b.z - a.z) * fps) / (i ? 2 : 1) < STANDS[0] && f[p].y < low + STANDS[1];
    });
    settle(flags, !moves);
    return flags;
  });
  const stride = MOVED.length * 4 + 8;
  const data = new Int16Array(count * stride);
  const put = (v) => Math.max(-32767, Math.min(32767, Math.round(v * 32767)));
  for (let i = 0; i < count; i++) {
    const f = frames[i];
    data.set([put(f.at.x / REACH), put(f.at.y / REACH), put(f.at.z / REACH), 0], i * stride);
    f.local.forEach((q, b) => data.set([put(q.x), put(q.y), put(q.z), put(q.w)], i * stride + 4 + b * 4));
    data.set([put(way[i].x / REACH), put(way[i].z / REACH), put(way[i].yaw / 4), stands.reduce((bits, s, p) => bits + (s[i] ? 1 << p : 0), 0)], (i + 1) * stride - 4);
  }
  // Thigh and shin of the recorded body, to fit the motion to others.
  const leg = (bones.get('L_Calf').position.length() + bones.get('L_Foot').position.length()) * 0.01;
  return { name, fps, count, speed: +speed.toFixed(4), leg: +leg.toFixed(4), hip: +(frames.slice(0, count).reduce((a, f) => a + f.at.y, 0) / count).toFixed(4), once: moves, data };
}
