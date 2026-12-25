const TYPING = 'input, textarea, select, [contenteditable], [role=slider]';

/** Held movement keys. Shortcuts that map to a single action belong to the interface. */
export class Keys {
  private readonly held = new Set<string>();

  constructor(
    target: Window,
    private readonly press: (code: string) => void,
  ) {
    target.addEventListener('keydown', (e) => {
      const el = e.target instanceof Element ? e.target : null;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || el?.closest(TYPING)) return;
      if (e.code === 'Space') {
        if (el?.closest('button, a, [role=button]')) return;
        e.preventDefault();
      }
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.press(e.code);
      this.held.add(e.code);
    });
    target.addEventListener('keyup', (e) => this.held.delete(e.code));
    target.addEventListener('blur', () => this.held.clear());
  }

  has(...codes: string[]): boolean {
    return codes.some((c) => this.held.has(c));
  }

  /** -1, 0 or 1 from two opposing groups. */
  axis(minus: string[], plus: string[]): number {
    return Number(this.has(...plus)) - Number(this.has(...minus));
  }

  clear(): void {
    this.held.clear();
  }
}
