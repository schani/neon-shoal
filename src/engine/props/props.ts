import type { PropRef } from './catalog';

/** Draws every scanned model in the city, instanced. */
export class Props {
  private readonly groups = new Map<string, readonly PropRef[]>();

  /** Replace the models of one group (a city chunk or a set-piece). Empty removes it. */
  set(group: string, refs: readonly PropRef[]): void {
    if (refs.length) this.groups.set(group, refs);
    else this.groups.delete(group);
  }
}
