#!/usr/bin/env node
/**
 * Downloads the Microsoft Rocketbox originals (MIT) that build.mjs reads; about 2 GB on the way, 300 MB kept.
 *   node tools/assets/people/fetch.mjs <raw>
 * Needs curl and ffmpeg. Skips what is there.
 */
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { AVATARS } from './avatars.mjs';
import { CLIPS } from './clips.mjs';

const run = promisify(execFile);
const raw = process.argv[2];
const REPO = 'microsoft/Microsoft-Rocketbox';
const curl = (url, ...more) => run('curl', ['-sfL', '--max-time', '120', '-A', 'game-asset-fetch/1.0', ...more, url], { maxBuffer: 1 << 28 });

const { tree } = JSON.parse((await curl(`https://api.github.com/repos/${REPO}/git/trees/HEAD?recursive=1`)).stdout);
const files = tree.filter((f) => f.type === 'blob').map((f) => f.path);
const jobs = [];
for (const [name, folder] of AVATARS)
  for (const from of files) if (from.startsWith(`Assets/Avatars/${folder}/${name}/`) && !/\.png$|_facial\.fbx$/.test(from)) jobs.push([from, join(raw, 'av', name, basename(from).replace(/\.tga$/, '.png'))]);
for (const clip of new Set(CLIPS.map(([, file]) => file))) jobs.push([`Assets/Animations/all_animations_max_motextr_xy/${clip}.max.fbx`, join(raw, 'anim', `${clip}.max.fbx`)]);
for (const name of ['Export/Dog_GermanShepard_01.fbx', 'Textures/shepherd_dog_color.tga', 'Textures/shepherd_dog_bump.tga']) jobs.push([`Assets/Animals/Dog_GermanShepard_01/${name}`, join(raw, 'beasts', basename(name).replace(/\.tga$/, '.png'))]);

const work = async () => {
  for (let job = jobs.pop(); job; job = jobs.pop()) {
    const [from, to] = job;
    if (existsSync(to)) continue;
    mkdirSync(dirname(to), { recursive: true });
    await curl(`https://raw.githubusercontent.com/${REPO}/HEAD/${encodeURI(from)}`, '-o', `${to}.part`);
    if (from.endsWith('.tga')) {
      await run('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2', '-c:v', 'targa', '-i', `${to}.part`, to]);
      rmSync(`${to}.part`);
    } else renameSync(`${to}.part`, to);
    console.log(to);
  }
};
await Promise.all(Array.from({ length: 8 }, work));
