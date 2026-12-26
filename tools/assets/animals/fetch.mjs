#!/usr/bin/env node
/**
 * Downloads the models that build.mjs reads, each into its own folder of <raw>; about 15 MB. Skips what is there.
 *   node tools/assets/animals/fetch.mjs <raw>
 * Needs curl and ffmpeg.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const raw = process.argv[2];
/** Of Objaverse, all CC BY: public/assets/animals/LICENSES.md names the authors. */
const OBJAVERSE = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs';
const SETS = { cat011: '000-125/0ab14bf98e754f8d90fe1bf1c84ca66c', cat305: '000-137/4ae3704cd65b423ab994545988d4db1a', dog029: '000-113/b21b9753332d4e46a3deee2b0151bd8e', dog175: '000-098/8a495827f4c245889ce9be6526e429cd' };
const ROCKETBOX = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/HEAD/Assets/Animals/Dog_GermanShepard_01';

const get = (url, set, name) => {
  const to = join(raw, set, name);
  if (existsSync(to)) return;
  mkdirSync(join(raw, set), { recursive: true });
  execFileSync('curl', ['-sfL', '--max-time', '300', '-A', 'game-asset-fetch/1.0', '-o', `${to}.part`, url]);
  if (url.endsWith('.tga')) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'image2', '-c:v', 'targa', '-i', `${to}.part`, to]);
    rmSync(`${to}.part`);
  } else renameSync(`${to}.part`, to);
  console.log(to);
};
for (const [set, path] of Object.entries(SETS)) get(`${OBJAVERSE}/${path}.glb`, set, 'm.glb');
get(`${ROCKETBOX}/Export/Dog_GermanShepard_01.fbx`, 'shepherd', 'Dog_GermanShepard_01.fbx');
get(`${ROCKETBOX}/Textures/shepherd_dog_color.tga`, 'shepherd', 'shepherd_dog_color.png');
