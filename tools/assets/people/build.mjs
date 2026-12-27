#!/usr/bin/env node
/**
 * Builds public/assets/people from the Rocketbox originals.
 *   node tools/assets/people/fetch.mjs <raw>            download into <raw>/av, <raw>/anim, <raw>/fabric and <raw>/beasts
 *   node tools/assets/people/build.mjs <raw> <out> motion | bodies | machines [names…] | textures [names…] | shared | beasts [shapes]
 * What is `shared` needs <raw>/prints.png, which prints.mjs draws. `machines` keeps every piece in <raw>/chrome and makes those named anew.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { AVATARS, SOON } from './avatars.mjs';
import { beastTextures, bird, cat, dog } from './beasts.mjs';
import { bakeBody, girth, Region, spans } from './bodies.mjs';
import { arm, leg, machine, reach } from './chrome.mjs';
import { bakeClip, CLIPS, REACH } from './clips.mjs';
import { beam, HEADGEAR, headgear } from './gadgets.mjs';
import { OUTFITS } from './outfits.mjs';
import { ahead, bundle, Indices, optimize, packBeast, pick, POSITION_SCALE, Vertices } from './pack.mjs';
import { BONES, INDEX, MOVED, PARENT } from './rig.mjs';
import { avif, bakeFabrics, bakePrints, bakeShared, bakeTextures } from './textures.mjs';
import * as wardrobe from './wardrobe.mjs';

/** Whom no raincoat goes over, for what they do or for their bun; nor over anybody who comes later. */
const COATLESS = ['kit', 'android', 'veiled', 'coat', 'padded', 'builder', 'chef', 'guard', 'Female_Adult_04', 'Female_Adult_09', 'Business_Female_04', 'Female_Adult_12'];
/** Whose bones machines are built on. */
const MODELS = { m: 'Business_Male_01', f: 'Female_Adult_04' };
const [raw, out, what, ...names] = process.argv.slice(2);
/** Pieces that hang on anybody, by the name the game knows them by. */
const GEAR = ['umbrella', 'canopy', 'phone', 'pack', 'crate', 'bag', 'box', 'cup', 'smoke', 'tote', 'sack', 'guitar', 'parcel', 'tray', 'cart', 'broom', 'bowl', 'camera', 'cover', 'news', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans', 'purse', 'holdall', 'net', 'buns'];
mkdirSync(join(out, 'cast'), { recursive: true });
/** Readers never see half a file. */
const save = (name, data) => {
  const at = join(out, name);
  writeFileSync(`${at}.part`, data);
  renameSync(`${at}.part`, at);
  console.log(name, (data.length / 1e6).toFixed(2), 'MB');
};
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const WIDTHS = { pos: 3, nrm: 3, uv: 2, bone: 4, weight: 4, flag: 4 };
/** Triangle ranges per level. Belongings are made in four, bodies in six. */
const NONE = Array(6).fill([0, 0, 0]);
const hung = (vertices, indices, p) => {
  const { order, lists } = optimize(p.count, p.lods);
  const base = vertices.add(pick(p, order, WIDTHS));
  const ranges = lists.map((l) => indices.add(l, base));
  return [0, 1, 1, 2, 3, 3].map((l) => ranges[l]);
};
/** Cloth without a photograph shares the layer after the last body. */
const plain = AVATARS.length * 2;
/** What the folds of raincoats are taken from: a hooded jacket and a long dress. */
const sew = async () => wardrobe.sew(...(await Promise.all(['Male_Adult_18', 'Female_Adult_06'].map(async (n) => {
  const b = await bakeBody(join(raw, 'av', n), n);
  return { ...b, ...b.mesh };
}))));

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
    return { name: c.name, first: first - count, count, fps: c.fps, speed: c.speed, leg: c.leg, hip: c.hip, ...(c.once ? { once: true } : {}) };
  });
  const bytes = MeshoptEncoder.encodeVertexBuffer(new Uint8Array(all.buffer), total * rows, 8);
  save('acts.bin', bytes);
  save('acts.json', JSON.stringify({ reach: REACH, frames: total, rows, clips: list }));
} else if (what === 'bodies') {
  const vertices = new Vertices();
  const indices = new Indices();
  const avatars = [];
  const wear = (p) => (p ? hung(vertices, indices, p) : NONE);
  await sew();
  for (const [name, , sex, role] of AVATARS) {
    const b = await bakeBody(join(raw, 'av', name), name);
    const layer = avatars.length * 2;
    const { mesh: m } = b;
    const hat = b.hatted || wardrobe.bushy(b);
    const loose = wardrobe.loose(b);
    const coated = !hat && !loose && !COATLESS.includes(role) && !COATLESS.includes(name);
    const cut = avatars.length % wardrobe.CUTS.length;
    const hidden = wardrobe.covered({ ...b, ...m }, cut);
    const flag = new Float32Array(m.count * 4);
    for (let i = 0; i < m.count; i++) flag.set([m.part[i] === 2 ? avatars.length : layer + m.part[i], m.region[i], Math.round(m.ao[i] * 255), hidden[i] + m.shell[i] * 4], i * 4);
    const { order, lists } = optimize(m.count, [...b.lods.flat(), ...b.lods.map(([, hair]) => wardrobe.under({ ...b, ...m }, hair))]);
    const base = vertices.add(pick({ ...m, flag }, order, WIDTHS));
    const lods = b.lods.map((_, l) => ({ solid: indices.add(lists[l * 2], base), hair: indices.add(lists[l * 2 + 1], base) }));
    const under = b.lods.map((_, l) => indices.add(lists[b.lods.length * 2 + l], base));
    // How far down their own jacket reaches, but for a patch below it.
    const jacket = [];
    for (let i = 0; i < m.count; i++) if (m.region[i] === Region.upper && m.part[i] === 0 && Math.abs(m.pos[i * 3]) < 0.28) jacket.push(m.pos[i * 3 + 1]);
    const hem = jacket.sort((p, q) => p - q)[Math.floor(jacket.length / 100)] ?? b.height;
    let knees = 0;
    for (let i = 0; i < m.count; i++) if (m.part[i] === 0 && m.region[i] !== Region.skin && Math.abs(m.pos[i * 3]) < 0.05 && Math.abs(m.pos[i * 3 + 1] - 0.47) < 0.17 && Math.abs(m.nrm[i * 3 + 2]) > 0.8) knees++;
    const raincoat = coated ? wardrobe.raincoat(b, plain, cut) : null;
    // Only what src/scene/life/cast.ts may put on them.
    const [trade, covered] = [['chef', 'builder', 'guard'].includes(role), hat || ['hooded', 'veiled', 'suit'].includes(role)];
    const modelled = ['kit', 'android'].includes(role);
    const may = { mask: role !== 'chef', straps: !trade && !modelled && role !== 'veiled', phones: !covered && !b.bald, sling: !trade && !modelled && role !== 'veiled', cap: b.bald || !covered, beanie: b.bald || !covered, glasses: !trade };
    const without = role === 'android' ? [...Object.keys(may), ...Object.keys(HEADGEAR), 'armL', 'armR', 'legL', 'legR'] : (OUTFITS[name]?.without ?? []);
    const worn = { raincoat, ...Object.fromEntries(Object.entries(may).map(([k, on]) => [k, on && !without.includes(k) ? wardrobe[k](b, plain) : null])) };
    avatars.push({ name, sex, role, hem: +hem.toFixed(2), hat, loose, hood: coated && !wardrobe.CUTS[cut].roll, skirt: knees > 9, bald: b.bald, without, cards: !!b.tex.extra.color, height: +b.height.toFixed(3), tones: b.tones, skin: b.skinTone, girth: girth(b, raincoat), bind: b.bind, lods, under, wear: Object.fromEntries(Object.entries(worn).map(([k, p]) => [k, wear(p)])) });
    console.log(name, order.length, lods.map((l) => l.solid[1] / 3).join(' '));
  }
  const gear = Object.fromEntries(GEAR.map((k) => [k, wear({ ...wardrobe[k](), layer: plain })]));
  // Simpler bodies of some come first: the game begins with them.
  const FIRST = 3;
  const { runs, count } = ahead(vertices, indices, new Set([...avatars.slice(0, SOON).flatMap((a) => [...a.lods.flatMap((l, i) => (i < FIRST ? [] : [l.solid, l.hair])), ...a.under.slice(FIRST), ...Object.values(a.wear).flatMap((l) => l.slice(FIRST))]), ...Object.values(gear).flatMap((l) => l.slice(FIRST))]));
  const files = { early: bundle({ ...vertices.streams(runs[0]), index: indices.stream(2, 0, count) }), late: bundle({ ...vertices.streams(runs[1]), index: indices.stream(2, count) }) };
  for (const [name, { data }] of Object.entries(files)) save(`cast/${name}.bin`, gzipSync(data, { level: 9 }));
  save('cast/bodies.json', JSON.stringify({ scale: POSITION_SCALE, bones: BONES.map(([n]) => n), moved: MOVED.length, parents: PARENT, soon: SOON, first: FIRST, files: { early: { streams: files.early.table, runs: runs[0] }, late: { streams: files.late.table, runs: runs[1] } }, avatars, gear }));
} else if (what === 'machines') {
  // Everybody of a sex has the same bones, so that one of each will do.
  const cache = join(raw, 'chrome');
  mkdirSync(cache, { recursive: true });
  const bodies = {};
  const body = async (sex) => (bodies[sex] ??= await bakeBody(join(raw, 'av', MODELS[sex]), MODELS[sex]));
  const [arms, legs] = [[4800, 2300, -26, -10], [3600, 1700, -40, -16]];
  const pieces = [
    ...['m', 'f'].flatMap((sex) => [
      ...Object.keys(HEADGEAR).map((name) => [name, sex, async () => {
        const [, y, z] = (await body(sex)).bind[INDEX.get('LEye')];
        return machine(headgear(name, sex, raw, [0, y, z]), plain, [1]);
      }]),
      ['arm', sex, async () => {
        const b = await body(sex);
        return machine(arms.map((count, level) => ({ parts: arm(raw, b.bind, reach(b), level), count })), plain);
      }],
      ['poncho', sex, async () => wardrobe.draped(join(raw, 'scout', `poncho_${sex}_down.glb`), (await body(sex)).bind, plain)],
      ['leg', sex, async () => {
        const { bind } = await body(sex);
        return machine(legs.map((count, level) => ({ parts: leg(raw, bind, level), count })), plain);
      }],
    ]),
    ['beam', '', async () => machine(beam(), plain, [1])],
  ];
  const [vertices, indices] = [new Vertices(), new Indices()];
  const made = { wear: { m: {}, f: {} }, gear: {} };
  for (const [name, sex, make] of pieces) {
    const file = join(cache, `${name}${sex}.json`);
    if (!existsSync(file) || names.includes(name)) writeFileSync(file, JSON.stringify(await make()));
    const both = JSON.parse(readFileSync(file));
    const [one, other] = both.map((p) => hung(vertices, indices, p));
    Object.assign(sex ? made.wear[sex] : made.gear, other ? { [`${name}R`]: one, [`${name}L`]: other } : { [name]: one });
    console.log(name, sex, both[0].count, both[0].lods.map((l) => l.length / 3).join(' '));
  }
  const { table, data } = bundle({ ...vertices.streams([[0, vertices.count]]), index: indices.stream(2) });
  save('cast/chrome.bin', gzipSync(data, { level: 9 }));
  save('cast/chrome.json', JSON.stringify({ streams: table, ...made }));
} else if (what === 'textures') {
  // Which cloth everybody has on, how many metres of it a picture shows, and the skin's own colour go with the bodies.
  for (const [i, [name, , , , cloth, mend]] of AVATARS.entries()) {
    if (names.length && !names.includes(name)) continue;
    const b = await bakeBody(join(raw, 'av', name), name);
    const looks = { ...bakeTextures(b, join(out, 'cast'), mend), cloth, span: spans(b) };
    const info = JSON.parse(readFileSync(join(out, 'cast/bodies.json')));
    Object.assign(info.avatars[i], looks);
    save('cast/bodies.json', JSON.stringify(info));
    console.log(name, JSON.stringify(looks));
  }
} else if (what === 'shared') {
  bakeShared(out, await sew());
  bakeFabrics(join(raw, 'fabric'), out);
  bakePrints(join(raw, 'prints.png'), out);
} else if (what === 'beasts') {
  const SCALE = 0.5;
  const indices = new Indices();
  const streams = {};
  const models = {};
  for (const [name, m] of Object.entries({ dog: dog(join(raw, 'beasts', 'Dog_GermanShepard_01.fbx')), cat: cat(), gull: bird(true), pigeon: bird(false) })) {
    const { order, lists } = optimize(m.count, m.lods);
    const packed = packBeast(pick(m, order, { pos: 3, nrm: 3, uv: 2, rig: 3, part: 1, ao: 1 }), SCALE);
    for (const [k, v] of Object.entries(packed)) streams[`${name}.${k}`] = v;
    models[name] = lists.map((l) => indices.add(l, 0));
    console.log(name, order.length, lists.map((l) => l.length / 3).join(' '));
  }
  const { table, data } = bundle({ ...streams, index: indices.stream(4) });
  save('beasts.bin', data);
  save('beasts.json', JSON.stringify({ scale: SCALE, streams: table, models }));
  if (!names.includes('shapes')) beastTextures(join(raw, 'beasts'), out, avif);
}
