/**
 * node fetch.mjs <raw models>   Downloads what is missing: the models of recipe.mjs with their opacity pictures from Poly Haven,
 * the plain surfaces of kit.mjs from Poly Haven and ambientCG into <raw>/../kit/<id>/, and the list of authors.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { SCANS } from './kit.mjs';
import { LIST } from './recipe.mjs';

const raw = resolve(process.argv[2]);
const get = async (url) => {
  const r = await fetch(url, { headers: { 'user-agent': 'game-asset-fetch/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
};
const save = async (url, file) => {
  if (existsSync(file)) return;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.part`, Buffer.from(await (await get(url)).arrayBuffer()));
  renameSync(`${file}.part`, file);
  console.log(file);
};
const files = async (id) => (await get(`https://api.polyhaven.com/files/${id}`)).json();

await save('https://api.polyhaven.com/assets?t=models', join(raw, '../meta/models.json'));
for (const id of new Set(LIST.map((e) => e.source))) {
  if (id === 'code' || existsSync(join(raw, id, `${id}.gltf`))) continue;
  const list = await files(id);
  const main = list.gltf['2k'].gltf;
  for (const [name, { url }] of Object.entries(main.include)) {
    if (name.includes('..') || name.startsWith('/')) throw new Error(`bad path ${name}`);
    await save(url, join(raw, id, name));
  }
  for (const [key, sizes] of Object.entries(list)) {
    const [type, file] = Object.entries(sizes['2k'] ?? {}).find(([t]) => t === 'png' || t === 'jpg') ?? [];
    if (/alpha|opac/i.test(key) && file) await save(file.url, join(raw, id, 'textures', `${id}_${key}.${type}`));
  }
  await save(main.url, join(raw, id, `${id}.gltf`));
}

/** ambientCG archives hold <id>_1K-JPG_<name>.jpg. */
const NAMES = { Color: 'color', NormalGL: 'normal', Roughness: 'rough', Metalness: 'metal', AmbientOcclusion: 'ao', Opacity: 'alpha' };
for (const id of SCANS) {
  const dir = join(raw, '../kit', id);
  if (existsSync(join(dir, 'color.jpg'))) continue;
  if (/^[A-Z]/.test(id)) {
    const zip = join(dir, 'all.zip');
    await save(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, zip);
    for (const [from, to] of Object.entries(NAMES)) {
      const r = spawnSync('unzip', ['-p', zip, `${id}_1K-JPG_${from}.jpg`], { maxBuffer: 1 << 28 });
      if (r.status === 0 && r.stdout.length) writeFileSync(join(dir, `${to}.jpg`), r.stdout);
    }
    rmSync(zip);
  } else {
    const list = await files(id);
    for (const [from, to] of [['nor_gl', 'normal'], ['arm', 'arm'], ['Diffuse', 'color']]) await save(list[from]['1k'].jpg.url, join(dir, `${to}.jpg`));
  }
}
