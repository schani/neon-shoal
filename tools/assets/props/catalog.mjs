/** node catalog.mjs <raw models>   Measures every model and writes src/engine/props/catalog.ts. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LIST } from './recipe.mjs';
import { bounds, place } from './place.mjs';

const file = resolve(import.meta.dirname, '../../../src/engine/props/catalog.ts');
const raw = process.argv[2];
const lines = LIST.map((e) => {
  const size = (e.size ?? bounds(place(raw, e).parts).size).map((v) => +v.toFixed(2));
  return `  ${e.name}: ['${e.mount}', '${e.category}', [${size.join(', ')}], '${e.description.replace(/'/g, "\\'")}'],`;
});
const src = readFileSync(file, 'utf8');
const mark = /(\/\/ <models>\n)[\s\S]*?( *\/\/ <\/models>)/;
writeFileSync(file, src.replace(mark, (_, a, b) => a + lines.join('\n') + '\n' + b));
console.log(LIST.length, 'models');
