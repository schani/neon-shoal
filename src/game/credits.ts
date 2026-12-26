/** A few words, perhaps with a link. */
export interface Span {
  text: string;
  href?: string;
}

/** Somebody's work. */
export interface Credit {
  title: string;
  href: string;
  author: string;
  licence: string;
}

export interface CreditChapter {
  title: string;
  /** Belongs to the chapter before it. */
  sub: boolean;
  lines: (Credit | readonly Span[])[];
}

const LICENCE = /CC0(?: 1\.0)?|CC BY 4\.0|Creative Commons Attribution 4\.0|\bMIT\b|Apache License 2\.0|SIL Open Font License 1\.1|\bOFL\b/;
const SPAN = /\[([^\]]*)\]\((https?:\S+?)\)(?=[\s,.;:)]|$)|https?:\/\/[^\s|]+/g;
/** Collections whose works may be used without naming anybody. */
const HOUSES: Readonly<Record<string, string>> = { 'polyhaven.com': 'Poly Haven', 'ambientcg.com': 'ambientCG', 'stocksnap.io': 'StockSnap', 'commons.wikimedia.org': 'Wikimedia Commons', 'www.phylopic.org': 'PhyloPic' };

const plain = (text: string): string => text.replaceAll('`', '');

function spans(line: string): Span[] {
  const out: Span[] = [];
  let from = 0;
  const say = (text: string): void => void (text && out.push({ text: plain(text) }));
  for (const m of line.matchAll(SPAN)) {
    let [all] = m;
    let href = m[2] ?? all;
    if (!m[2]) {
      href = href.replace(/[.,;:]+$/, '');
      while (href.endsWith(')') && href.split(')').length > href.split('(').length) href = href.slice(0, -1).replace(/[.,;:]+$/, '');
      all = href;
    }
    say(line.slice(from, m.index));
    out.push({ text: m[2] ? plain(m[1]!) : href.replace(/^https?:\/\/(www\.)?/, ''), href });
    from = m.index + all.length;
  }
  say(line.slice(from));
  return out;
}

/** What a page is called, from its address. */
const named = (href: string): string =>
  decodeURIComponent(new URL(href).pathname.split('/').pop()!)
    .replace(/^File:|\.\w{3,4}$|-[A-Z0-9]{10}$/g, '')
    .replace(/[_-]+/g, ' ');

const house = (href: string): string => HOUSES[new URL(href).hostname] ?? '';

/** Read one LICENSES.md: headings, paragraphs, lists and tables. What a work does not say of itself holds from the lines before it. */
export function readCredits(text: string): CreditChapter[] {
  const chapters: CreditChapter[] = [];
  let [page, lead] = ['', ''];
  let columns: string[] | null = null;
  const chapter = (title: string, sub: boolean): void => void chapters.push({ title: plain(title).replace(/,? https?:\S+|\//g, ''), sub, lines: [] });
  const licence = (own: string): string => [own, lead, chapters.at(-1)!.title, page].map((t) => LICENCE.exec(t)?.[0]).find(Boolean) ?? '';
  const add = (line: Credit | Span[]): void => void chapters.at(-1)!.lines.push(line);

  for (const block of text.split(/\n(?=#|\||\s*- |Changed: )|\n\s*\n/)) {
    const line = block.trim().replace(/\s*\n\s*/g, ' ');
    if (!line) continue;
    if (line.startsWith('#')) {
      chapter(line.replace(/^#+ /, ''), line.startsWith('##'));
      [lead, columns] = ['', null];
      continue;
    }
    if (!chapters.length) chapter('', false);
    if (line.startsWith('|')) {
      const cells = line.slice(1, -1).split('|').map((c) => c.trim());
      if (!columns) columns = cells;
      else if (!/^[-: ]+$/.test(cells[0]!)) {
        const cell = (...names: string[]): string => cells[columns!.findIndex((c) => names.includes(c))] ?? '';
        const href = spans(cell('Source', 'URL')).find((s) => s.href)?.href;
        add(href ? { title: plain(cell('Name', 'Scan')).replaceAll('_', ' '), href, author: cell('Author') || house(href), licence: licence(cell('Licence')) } : spans(cells.join(' · ')));
      }
      continue;
    }
    columns = null;
    const item = line.startsWith('- ');
    const said = spans(item ? line.slice(2) : line);
    const links = said.filter((s) => s.href);
    const at = said.indexOf(links[0]!);
    const before = said[at - 1]?.text ?? '';
    const quoted = /“(.+)”(?: by (.+?),? ?$)?/.exec(before);
    if (!item || links.length !== 1 || before.includes(',') !== !!quoted) {
      if (!line.startsWith('Changed: ')) lead = line;
      if (chapters.length === 1) page += ` ${line}`;
      add(said);
    } else {
      const { text: words, href } = links[0]!;
      const linked = line.includes('](');
      add({
        title: linked ? words.replace(/^"(.*)"$/, '$1') : (quoted?.[1] ?? (before.replace(/:\s*$/, '') || named(href!))),
        href: href!,
        author: quoted?.[2] ?? /^ by (.+?)\.?$/.exec(said[at + 1]?.text ?? '')?.[1] ?? house(href!),
        licence: licence(line),
      });
    }
  }
  return chapters.filter((c) => c.lines.length);
}
