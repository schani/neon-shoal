/** node licenses.mjs <models.json>   Writes public/assets/props/LICENSES.md. The list comes from https://api.polyhaven.com/assets?t=models */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LIST } from './recipe.mjs';
import { SCANS } from './models.mjs';

const known = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const used = new Map();
for (const e of LIST) if (e.source !== 'code') used.set(e.source, [...(used.get(e.source) ?? []), e.name]);
const rows = [...used].map(([id, names]) => `| ${known[id].name} | ${Object.keys(known[id].authors).join(', ')} | https://polyhaven.com/a/${id} | CC0 1.0 | ${names.join(', ')} |`);
const scans = SCANS.map((id) => (/^[A-Z]/.test(id) ? `| ${id} | ambientCG | https://ambientcg.com/a/${id} | CC0 1.0 |` : `| ${id} | Poly Haven | https://polyhaven.com/a/${id} | CC0 1.0 |`));
const own = LIST.filter((e) => e.source === 'code').map((e) => e.name);
writeFileSync(
  resolve(import.meta.dirname, '../../../public/assets/props/LICENSES.md'),
  `# Props

Scanned models from Poly Haven, reduced and repacked by tools/assets/props.

| Name | Author | Source | Licence | Used for |
| --- | --- | --- | --- | --- |
${rows.join('\n')}

Modelled in tools/assets/props/models.mjs: ${own.join(', ')}. Their surfaces are scans:

| Name | Author | Source | Licence |
| --- | --- | --- | --- |
${scans.join('\n')}
`,
);
console.log(rows.length, 'scans');
