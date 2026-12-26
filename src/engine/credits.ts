import { download } from './download';

/** Folders of `public/assets`. Each says in its LICENSES.md whose work is in it. */
export const AREAS = ['animals', 'leaves', 'people', 'props', 'steam', 'street', 'surfaces', 'ui', 'vehicles', 'windows'] as const;

/** Those files, as they are. */
export const licenceTexts = (): Promise<string[]> => Promise.all(AREAS.map((a) => download(`${import.meta.env.BASE_URL}assets/${a}/LICENSES.md`, (r) => r.text())));
