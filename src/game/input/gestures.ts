/** One pointer sample in CSS pixels. */
export interface Sample {
  id: number;
  x: number;
  y: number;
  touch: boolean;
  /** 0 primary, 1 middle, 2 secondary. */
  button: number;
  shift: boolean;
  alt: boolean;
  space: boolean;
}

/** What gestures mean, free of any device. */
export interface GestureSink {
  hover(x: number, y: number): void;
  /** Primary press. Acts at once, so there is no wait for a release. */
  press(x: number, y: number): void;
  /** Primary still down and past the slop. */
  drag(x: number, y: number): void;
  release(): void;
  /** The press turned out to be a camera move. */
  cancel(): void;
  secondary(x: number, y: number): void;
  sample(x: number, y: number): void;
  orbit(dx: number, dy: number): void;
  pan(dx: number, dy: number): void;
  zoom(amount: number, x: number, y: number): void;
  /** A camera drag ended; let it coast. */
  settle(): void;
}

const SLOP_MOUSE = 5;
const SLOP_TOUCH = 12;
const LONG_PRESS = 0.45;

type Kind = 'idle' | 'stroke' | 'maybeStroke' | 'maybeRemove' | 'orbit' | 'pan' | 'pinch' | 'sample' | 'spent';

interface Finger {
  x: number;
  y: number;
}

/**
 * Tells clicks from drags. A mouse press builds immediately; a right press waits until it either leaves the
 * slop circle (orbit) or is released inside it (remove). Fingers wait for the slop, a long press or a second finger.
 */
export class Gestures {
  private kind: Kind = 'idle';
  private readonly fingers = new Map<number, Finger>();
  private startX = 0;
  private startY = 0;
  private x = 0;
  private y = 0;
  private held = 0;
  private spread = 0;
  private twist = 0;

  constructor(private readonly sink: GestureSink) {}

  /** A camera gesture is under way. */
  get steering(): boolean {
    return this.kind === 'orbit' || this.kind === 'pan' || this.kind === 'pinch';
  }

  down(s: Sample): void {
    this.fingers.set(s.id, { x: s.x, y: s.y });
    if (s.touch && this.fingers.size === 2) {
      if (this.kind === 'stroke') this.sink.cancel();
      this.kind = 'pinch';
      const p = this.span();
      this.spread = p.spread;
      this.twist = p.angle;
      [this.x, this.y] = [p.x, p.y];
      return;
    }
    if (this.kind !== 'idle') return;
    this.startX = this.x = s.x;
    this.startY = this.y = s.y;
    this.held = 0;
    if (s.touch) this.kind = 'maybeStroke';
    else if (s.button === 2) this.kind = 'maybeRemove';
    else if (s.button === 1 || s.shift || s.space) this.kind = 'pan';
    else if (s.alt) this.kind = 'sample';
    else {
      this.kind = 'stroke';
      this.sink.press(s.x, s.y);
    }
  }

  move(s: Sample): void {
    const f = this.fingers.get(s.id);
    if (f) [f.x, f.y] = [s.x, s.y];
    if (this.kind === 'pinch') {
      this.pinch();
      return;
    }
    if (!f || this.kind === 'idle') {
      if (!s.touch) this.sink.hover(s.x, s.y);
      return;
    }
    const far = Math.hypot(s.x - this.startX, s.y - this.startY) > (s.touch ? SLOP_TOUCH : SLOP_MOUSE);
    const dx = s.x - this.x;
    const dy = s.y - this.y;
    switch (this.kind) {
      case 'maybeStroke':
        if (!far) return;
        this.kind = 'stroke';
        this.sink.press(this.startX, this.startY);
        this.sink.drag(s.x, s.y);
        break;
      case 'stroke':
        if (far) this.sink.drag(s.x, s.y);
        break;
      case 'maybeRemove':
        // The slop itself is swallowed, so the camera does not jump.
        if (far) this.kind = 'orbit';
        else return;
        break;
      case 'orbit':
        this.sink.orbit(dx, dy);
        break;
      case 'pan':
        this.sink.pan(dx, dy);
        break;
    }
    [this.x, this.y] = [s.x, s.y];
  }

  up(s: Sample): void {
    if (!this.fingers.delete(s.id)) return;
    const { kind } = this;
    if (kind === 'pinch' || (kind === 'spent' && this.fingers.size)) {
      if (kind === 'pinch') this.sink.settle();
      this.kind = this.fingers.size ? 'spent' : 'idle';
      return;
    }
    this.kind = 'idle';
    if (kind === 'maybeStroke') {
      this.sink.press(this.startX, this.startY);
      this.sink.release();
    } else if (kind === 'stroke') this.sink.release();
    else if (kind === 'maybeRemove') this.sink.secondary(this.startX, this.startY);
    else if (kind === 'sample') this.sink.sample(this.startX, this.startY);
    else if (kind === 'orbit' || kind === 'pan') this.sink.settle();
  }

  /** The browser took the pointer away. What was built stays. */
  abort(id: number): void {
    if (!this.fingers.delete(id)) return;
    if (this.kind === 'stroke') this.sink.release();
    if (this.steering) this.sink.settle();
    this.kind = this.fingers.size ? 'spent' : 'idle';
  }

  /** Let go of everything. What was built stays. */
  reset(): void {
    if (this.kind === 'stroke') this.sink.release();
    if (this.steering) this.sink.settle();
    this.fingers.clear();
    this.kind = 'idle';
  }

  /** Long presses need a clock. */
  update(dt: number): void {
    if (this.kind !== 'maybeStroke') return;
    this.held += dt;
    if (this.held < LONG_PRESS) return;
    this.kind = 'spent';
    this.sink.secondary(this.startX, this.startY);
  }

  private span(): { x: number; y: number; spread: number; angle: number } {
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** Two fingers: moving together turns, spreading zooms, twisting turns too. */
  private pinch(): void {
    const p = this.span();
    this.sink.zoom(Math.log(p.spread / this.spread) * 1.15, p.x, p.y);
    const turn = Math.atan2(Math.sin(p.angle - this.twist), Math.cos(p.angle - this.twist));
    this.sink.orbit(p.x - this.x - turn * 190, p.y - this.y);
    this.spread = p.spread;
    this.twist = p.angle;
    [this.x, this.y] = [p.x, p.y];
  }
}
