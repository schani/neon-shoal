/**
 * node tools/assets/vehicles/build.mjs [--art] [--grime] [--coarse n] [--lamps] [names...]: models, packs and publishes the fleet to
 * public/assets/vehicles. Without names it builds everything. `--lamps` renews lamps and rooms only, `--grime` the page of dirt.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { GRIMY } from '../../../src/engine/vehicles/grime.ts';
import { drawArt } from './drawArt.mjs';
import { drawGrime } from './grime.mjs';
import { bind, describe, open, pack, TIERS } from './pack.mjs';
import { rest } from './pool.mjs';

const OUT = resolve(import.meta.dirname, '../../../public/assets/vehicles');
export const FILES = { sedan: 'car', taxi: 'car', police: 'car', van: 'van', bus: 'bus', shuttle: 'bus', tram: 'bus', lifter: 'lifter', sampan: 'sampan', tourSampan: 'sampan', freightSampan: 'sampan', kitchenSampan: 'sampan', tug: 'tug', waterTaxi: 'waterTaxi', ferry: 'ferry', barge: 'barge', rowboat: 'rowboat', courier: 'drone', watcher: 'drone', airship: 'airship', scooter: 'scooter' };

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args.splice(i, name === '--coarse' ? 2 : 1)[1] ?? true;
};
const coarse = Number(flag('--coarse') ?? 1);
const art = flag('--art');
const lamps = flag('--lamps');
const grime = flag('--grime');
mkdirSync(OUT, { recursive: true });
const publish = (name, data) => {
  const path = join(OUT, name);
  writeFileSync(`${path}.tmp`, data);
  renameSync(`${path}.tmp`, path);
};

const picture = (png, sizes) => {
  for (const [name, size, q] of sizes) {
    execFileSync('cwebp', ['-quiet', '-q', String(q), '-alpha_q', '90', '-exact', '-resize', String(size), String(size), png, '-o', join(OUT, `${name}.tmp`)]);
    renameSync(join(OUT, `${name}.tmp`), join(OUT, `${name}.webp`));
  }
};

if (art) {
  const png = join(tmpdir(), 'vehicle-art.png');
  await drawArt(png);
  picture(png, [['art', 2048, 88], ['art.s', 512, 80]]);
}
const names = args.length || art || grime ? args : Object.keys(FILES);
for (const name of names) {
  const t0 = performance.now();
  const craft = (await import(`./models/${FILES[name]}.mjs`))[name](coarse);
  if (lamps) {
    for (const key in TIERS) {
      const { info, body } = open(readFileSync(join(OUT, `${name}.${key}.craft`)));
      publish(`${name}.${key}.craft`, bind({ ...info, ...describe(craft) }, body));
    }
    continue;
  }
  const levels = await craft.build();
  const files = await pack(craft, levels);
  for (const [key, data] of Object.entries(files)) publish(`${name}.${key}.craft`, data);
  console.log(name, `${((performance.now() - t0) / 1000).toFixed(0)} s, ${Object.values(files).map((d) => (d.length / 1e6).toFixed(2)).join(' + ')} MB, triangles`, levels.map((l) => l.index.length / 3).join(' '));
}
rest();
if (grime || (!lamps && names.some((n) => GRIMY.includes(n)))) {
  const png = join(tmpdir(), 'vehicle-grime.png');
  await drawGrime(OUT, png);
  picture(png, [['grime', 2048, 70], ['grime.s', 512, 60]]);
}
