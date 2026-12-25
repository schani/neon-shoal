#!/usr/bin/env node
/**
 * Photograph every district and every resident for the interface, in the game itself.
 *   node tools/assets/ui/stills.mjs [districts|faces]
 * Run it again when their looks change: the face on a card is the one met in the street.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const out = join(root, 'public/assets/ui');
for (const set of process.argv[2] ? [process.argv[2]] : ['districts', 'faces']) {
  const log = execFileSync('node', [join(root, 'tools/shot.mjs'), '--demo', 'empty', '--weather', 'mist', '--hour', '20.3', '--eval', `import('/tools/assets/ui/stage.ts').then((m) => m.${set}())`], { cwd: root, maxBuffer: 1 << 28 }).toString();
  for (const [name, data] of JSON.parse(log.match(/^eval: (.*)$/m)[1])) {
    const file = join(out, set, `${name}.webp`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, Buffer.from(data, 'base64'));
    renameSync(`${file}.tmp`, file);
  }
}
