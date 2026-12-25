import type { Gestures, Sample } from './gestures';

/** What the pointer steers right now: the building tools, a first-person head, or the photo camera. */
export type PointerMode = 'none' | 'build' | 'walk' | 'photo';

export interface PointerHost {
  pointerMode(): PointerMode;
  readonly gestures: Gestures;
  spaceHeld(): boolean;
  look(dx: number, dy: number): void;
  /** Click or tap that was not a drag, on foot or in photo mode. */
  tap(x: number, y: number, touch: boolean): void;
  leave(): void;
  wheel(amount: number, x: number, y: number, shift: boolean): void;
  used(device: 'mouse' | 'touch'): void;
  locked(on: boolean): void;
}

export interface Stick {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const STICK = 56;

/** Binds one canvas. Capture, lock, sticks and wheel units are handled here; meaning is left to the host. */
export class Pointer {
  /** Touch stick under the left thumb, on foot. */
  stick: Stick | null = null;
  locked = false;
  private stickId = -1;
  private lookId = -1;
  private last = { x: 0, y: 0 };
  private travelled = 0;
  private refused = false;

  constructor(
    private readonly canvas: HTMLElement,
    private readonly host: PointerHost,
  ) {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('pointerup', (e) => this.up(e));
    canvas.addEventListener('pointercancel', (e) => {
      host.gestures.abort(e.pointerId);
      this.drop(e.pointerId);
    });
    canvas.addEventListener('pointerleave', () => host.leave());
    canvas.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      host.locked(this.locked);
      // The browser may answer after the walk is over.
      if (host.pointerMode() !== 'walk') this.unlock();
    });
  }

  /** Ask for the pointer; must follow a user gesture. When refused, dragging looks around instead. */
  lock(): void {
    if (this.locked || this.refused || !this.canvas.requestPointerLock) return;
    const ask = (o?: PointerLockOptions) => Promise.resolve(this.canvas.requestPointerLock(o));
    ask({ unadjustedMovement: true }).catch((e: unknown) => {
      if (e instanceof DOMException && e.name === 'NotSupportedError')
        ask().catch(() => {
          this.refused = true;
        });
    });
  }

  unlock(): void {
    if (this.locked) document.exitPointerLock();
  }

  cursor(name: string): void {
    if (this.canvas.style.cursor !== name) this.canvas.style.cursor = name;
  }

  reset(): void {
    this.stick = null;
    this.stickId = this.lookId = -1;
  }

  private sample(e: PointerEvent): Sample {
    return { id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch', button: Math.max(0, e.button), shift: e.shiftKey, alt: e.altKey, space: this.host.spaceHeld() };
  }

  private down(e: PointerEvent): void {
    const touch = e.pointerType === 'touch';
    this.host.used(touch ? 'touch' : 'mouse');
    if (document.activeElement instanceof HTMLElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.button === 1) e.preventDefault();
    const mode = this.host.pointerMode();
    if (mode === 'none') return;
    if (!this.locked) this.canvas.setPointerCapture(e.pointerId);
    if (mode === 'build') {
      this.host.gestures.down(this.sample(e));
      return;
    }
    if (mode === 'walk' && touch && this.stickId < 0 && e.clientX < innerWidth * 0.42) {
      this.stickId = e.pointerId;
      this.stick = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      return;
    }
    if (this.lookId >= 0) return;
    this.lookId = e.pointerId;
    this.last = { x: e.clientX, y: e.clientY };
    this.travelled = 0;
    if (mode === 'walk' && !touch) this.lock();
  }

  private move(e: PointerEvent): void {
    const mode = this.host.pointerMode();
    if (mode === 'none') return;
    if (mode === 'build') {
      this.host.gestures.move(this.sample(e));
      return;
    }
    if (this.locked) {
      // Chrome occasionally reports one huge jump.
      if (Math.abs(e.movementX) < 300 && Math.abs(e.movementY) < 300) this.host.look(e.movementX, e.movementY);
      return;
    }
    if (e.pointerId === this.stickId && this.stick) {
      const dx = e.clientX - this.stick.x;
      const dy = e.clientY - this.stick.y;
      const k = Math.min(1, STICK / Math.max(1, Math.hypot(dx, dy)));
      this.stick = { ...this.stick, dx: dx * k, dy: dy * k };
      return;
    }
    if (e.pointerId !== this.lookId) return;
    const dx = e.clientX - this.last.x;
    const dy = e.clientY - this.last.y;
    this.last = { x: e.clientX, y: e.clientY };
    this.travelled += Math.hypot(dx, dy);
    const k = e.pointerType === 'touch' ? 2 : 1.4;
    this.host.look(dx * k, dy * k);
  }

  private up(e: PointerEvent): void {
    if (this.host.pointerMode() === 'build') {
      this.host.gestures.up(this.sample(e));
      return;
    }
    if (e.pointerId === this.lookId && this.travelled < 10) this.host.tap(e.clientX, e.clientY, e.pointerType === 'touch');
    this.drop(e.pointerId);
  }

  private drop(id: number): void {
    if (id === this.stickId) {
      this.stickId = -1;
      this.stick = null;
    }
    if (id === this.lookId) this.lookId = -1;
  }

  /** Normalised so that one notch of a wheel is about 0.12, whatever the unit. */
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    const delta = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * unit;
    const amount = -Math.max(-240, Math.min(240, delta)) * (e.ctrlKey ? 0.009 : 0.0012);
    this.host.wheel(amount, e.clientX, e.clientY, e.shiftKey);
  }
}

/** How far the stick is pushed, each axis -1..1 with y forward. */
export const stickAxes = (s: Stick | null): { x: number; y: number } => (s ? { x: s.dx / STICK, y: -s.dy / STICK } : { x: 0, y: 0 });
