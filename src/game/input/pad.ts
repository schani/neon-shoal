const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15 } as const;
type PadButton = keyof typeof PAD;

const DEAD = 0.16;

/** Standard-mapping gamepad: curved sticks, button edges and rumble. */
export class Pad {
  lx = 0;
  ly = 0;
  rx = 0;
  ry = 0;
  lt = 0;
  rt = 0;
  private now = 0;
  private before = 0;
  /** Asking for pads takes the browser a while, even if there is none. */
  private plugged = false;

  constructor() {
    globalThis.addEventListener?.('gamepadconnected', () => (this.plugged = true));
  }

  poll(): void {
    const p = this.device();
    this.before = this.now;
    this.now = 0;
    if (!p) {
      this.lx = this.ly = this.rx = this.ry = this.lt = this.rt = 0;
      return;
    }
    p.buttons.forEach((b, i) => {
      if (b.pressed) this.now |= 1 << i;
    });
    [this.lx, this.ly] = curve(p.axes[0] ?? 0, p.axes[1] ?? 0);
    [this.rx, this.ry] = curve(p.axes[2] ?? 0, p.axes[3] ?? 0);
    this.lt = p.buttons[PAD.lt]?.value ?? 0;
    this.rt = p.buttons[PAD.rt]?.value ?? 0;
  }

  /** Something on the pad moved this frame. */
  get active(): boolean {
    return this.now !== 0 || this.now !== this.before || Math.abs(this.lx) + Math.abs(this.ly) + Math.abs(this.rx) + Math.abs(this.ry) + this.lt + this.rt > 0.05;
  }

  down(b: PadButton): boolean {
    return (this.now >> PAD[b]) % 2 === 1;
  }
  pressed(b: PadButton): boolean {
    return this.down(b) && !((this.before >> PAD[b]) & 1);
  }
  released(b: PadButton): boolean {
    return !this.down(b) && ((this.before >> PAD[b]) & 1) === 1;
  }

  rumble(strong: number, weak: number, ms: number): void {
    void this.device()?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
  }

  private device(): Gamepad | null {
    if (!this.plugged) return null;
    return navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard') ?? null;
  }
}

/** Radial dead zone and a soft start, so small tilts steer finely. */
function curve(x: number, y: number): [number, number] {
  const l = Math.hypot(x, y);
  if (l < DEAD) return [0, 0];
  const k = Math.min(1, (l - DEAD) / (1 - DEAD)) ** 1.7 / l;
  return [x * k, y * k];
}
