#!/usr/bin/env node
/**
 * Builds public/assets/people from the Rocketbox originals.
 *   node tools/assets/people/fetch.mjs <raw>            download into <raw>/av and <raw>/anim
 *   node tools/assets/people/build.mjs <raw> <out> motion | bodies | textures [names…]
 */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { AVATARS } from './avatars.mjs';
import { bakeBody } from './bodies.mjs';
import { bakeClip, CLIPS, REACH } from './clips.mjs';
import { bundle, Indices, optimize, pick, POSITION_SCALE, Vertices } from './pack.mjs';
import { BONES, MOVED, PARENT } from './rig.mjs';
import { bakeTextures } from './textures.mjs';

const [raw, out, what, ...names] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
/** Readers never see half a file. */
const save = (name, data) => {
  const at = join(out, name);
  writeFileSync(`${at}.part`, data);
  renameSync(`${at}.part`, at);
  console.log(name, (data.length / 1e6).toFixed(2), 'MB');
};
await MeshoptEncoder.ready;

if (what === 'motion') {
  const clips = CLIPS.map((c) => bakeClip(join(raw, 'anim'), c));
  const rows = clips[0].data.length / clips[0].count / 4;
  const total = clips.reduce((n, c) => n + c.count, 0);
  // One bone after the other through all frames, which compresses best.
  const all = new Int16Array(total * rows * 4);
  let first = 0;
  const list = clips.map(({ data, count, ...c }) => {
    for (let f = 0; f < count; f++) for (let r = 0; r < rows; r++) all.set(data.subarray((f * rows + r) * 4, (f * rows + r) * 4 + 4), (r * total + first + f) * 4);
    first += count;
    return { name: c.name, first: first - count, count, fps: c.fps, speed: c.speed, leg: c.leg, hip: c.hip };
  });
  const bytes = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(all.buffer), total * rows, 8);
  save('motion.bin', bytes);
  save('motion.json', JSON.stringify({ reach: REACH, frames: total, rows, clips: list }));
} else if (what === 'bodies') {
  const vertices = new Vertices();
  const indices = new Indices();
  const avatars = [];
  for (const [name, , sex, role] of AVATARS) {
    const b = await bakeBody(join(raw, 'av', name), name);
    const layer = avatars.length * 2;
    const flag = new Float32Array(b.count * 4);
    for (let i = 0; i < b.count; i++) flag.set([b.part[i] === 2 ? avatars.length : layer + b.part[i], b.region[i], Math.round(b.ao[i] * 255), 0], i * 4);
    const { order, lists } = optimize(b.count, b.lods.flat());
    const base = vertices.add(pick({ ...b, flag }, order, { pos: 3, nrm: 3, uv: 2, bone: 4, weight: 4, flag: 4 }));
    const lods = b.lods.map((_, l) => ({ solid: indices.add(lists[l * 2], base), hair: indices.add(lists[l * 2 + 1], base) }));
    avatars.push({ name, sex, role, hat: b.tex.hat, height: +b.height.toFixed(3), tones: b.tones, skin: b.skinTone, bind: b.bind, lods });
    console.log(name, order.length, lods.map((l) => l.solid[1] / 3).join(' '));
  }
  const { table, data } = bundle({ ...vertices.streams(), index: indices.stream() });
  save('bodies.bin', data);
  save('people.json', JSON.stringify({ scale: POSITION_SCALE, bones: BONES.map(([n]) => n), moved: MOVED.length, parents: PARENT, streams: table, avatars }));
} else if (what === 'textures') {
  for (const [name] of AVATARS) {
    if (names.length && !names.includes(name)) continue;
    const b = await bakeBody(join(raw, 'av', name), name);
    console.log(name, (bakeTextures(b, out) / 1e6).toFixed(2), 'MB');
  }
}
