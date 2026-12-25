import { h } from '../core/dom';

/** Photograph of a resident. */
export const portrait = (id: string): HTMLElement => h('img.portrait', { src: `${import.meta.env.BASE_URL}assets/ui/faces/${id}.webp`, alt: '', width: 144, height: 144 });
