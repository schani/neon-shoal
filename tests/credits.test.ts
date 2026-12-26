import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AREAS } from '../src/engine/credits';
import { type Credit, readCredits } from '../src/game/credits';

const folders = readdirSync('public/assets', { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')).map((d) => d.name);

describe('the credits', () => {
  it('cover every folder of assets', () => {
    expect([...AREAS].sort()).toEqual(folders.sort());
  });

  it.each(folders)('name author, page and licence of everything in %s', (area) => {
    const file = `public/assets/${area}/LICENSES.md`;
    expect(existsSync(file)).toBe(true);
    const text = readFileSync(file, 'utf8');
    const chapters = readCredits(text);
    expect(chapters.length).toBeGreaterThan(0);
    const works = chapters.flatMap((c) => c.lines).filter((l): l is Credit => 'title' in l);
    expect(works.filter((w) => !w.title || !w.author || !w.licence || !w.href.startsWith('https://'))).toEqual([]);
    // Works that ask for a name are listed one by one, and what was changed is said.
    const asking = works.filter((w) => /BY|Attribution/.test(w.licence));
    expect(asking.length).toBe(text.split('https://sketchfab.com/3d-models/').length - 1);
    if (asking.length) expect(text).toMatch(/^Changed: /m);
    // Nothing that is written there is lost.
    const shown = JSON.stringify(chapters);
    for (const [url] of text.replaceAll(/^#.*$/gm, '').matchAll(/https:\/\/[\w./?=&%-]+[\w/]/g)) expect(shown).toContain(url);
  });

  it('are read from tables, lists and sentences', () => {
    const [cats, more] = readCredits('# Cats\n\nUnder CC BY 4.0:\n\n- `a`: ["Cat"](https://x.org/cat) by Ann (Annie)\n- b: “Tom, a cat” by Bo, https://x.org/tom\n\nChanged: `fur`.\n\n## More, https://x.org\n\n| Scan | Author | URL | Licence |\n| --- | --- | --- | --- |\n| cat_01 | Cy | https://x.org/01 | CC0 1.0 |\n');
    expect(cats).toEqual({ title: 'Cats', sub: false, lines: [
      [{ text: 'Under CC BY 4.0:' }],
      { title: 'Cat', href: 'https://x.org/cat', author: 'Ann (Annie)', licence: 'CC BY 4.0' },
      { title: 'Tom, a cat', href: 'https://x.org/tom', author: 'Bo', licence: 'CC BY 4.0' },
      [{ text: 'Changed: fur.' }],
    ] });
    expect(more).toEqual({ title: 'More', sub: true, lines: [{ title: 'cat 01', href: 'https://x.org/01', author: 'Cy', licence: 'CC0 1.0' }] });
  });
});
