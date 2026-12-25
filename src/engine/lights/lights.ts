import type { Light } from './light';

/** Every direct light of the city. */
export class Lights {
  private readonly groups = new Map<string, readonly Light[]>();

  /** Replace the lights of one group (a city chunk or a set-piece). Empty removes it. */
  set(group: string, lights: readonly Light[]): void {
    if (lights.length) this.groups.set(group, lights);
    else this.groups.delete(group);
  }
}
