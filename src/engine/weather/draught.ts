import { StorageBufferAttribute } from 'three/webgpu';
import { storage } from 'three/tsl';
import { G } from '../globals';
import { type N, u } from '../nodes';

/** Plumes near the camera that whoever passes stirs. The first place belongs to all others: there only the wind blows. */
const PLACES = 40;
/** Parcels of air on their way up, and the seconds between one and the next. */
export const PARCELS = 16;
export const GAP = 0.28;
/** Metres beyond which nobody sees a plume being stirred. */
const NEAR = 26;
/** Seconds until a parcel moves as the air around it does. */
const LAG = 0.35;
/** offset x, offset z, how much it was stirred, speed x, speed z. */
const SIZE = 5;

export interface Plume {
  x: number;
  y: number;
  z: number;
  /** Metres its source has moved since the last frame, if it does. */
  moved?: { x: number; z: number };
  /** Metres that a parcel has risen after so many seconds. */
  rise(age: number): number;
}
/** Somebody or something on its way: middle of its foot, speed, half width and height. */
export interface Mover {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  wide: number;
  tall: number;
}

/** What smokes on its way. */
export interface Funnel {
  by: object;
  x: number;
  y: number;
  z: number;
  size: number;
  /** 0..1 */
  strength: number;
}
/** This frame's traffic: whoever moves near the camera or smokes adds themselves, and the plumes empty it. */
export const traffic: { movers: Mover[]; funnels: Funnel[] } = { movers: [], funnels: [] };

/** Share of the wind that gets down between the houses. */
const shelter = (y: number): number => 0.22 + 0.4 * Math.min(1, Math.max(0, (y - 3) / 30));
/** Shader: the same. */
export const shelterAt = (y: N): N => y.sub(3).div(30).clamp(0, 1).mul(0.4).add(0.22);

/** Where the air carries what rises: lines of parcels, each let go at a source and since then blown about. */
export class Draught {
  /** Per place `PARCELS` vec4, the youngest first: offset in metres, how much it was stirred. */
  private readonly out = new Float32Array(PLACES * PARCELS * 4);
  private readonly attr = new StorageBufferAttribute(this.out, 4);
  readonly nodes: N = (storage(this.attr, 'vec4') as N).toReadOnly();
  /** Seconds since the last parcel was let go. */
  readonly since: N = u(0);
  private readonly parcels = new Float32Array(PLACES * PARCELS * SIZE);
  /** Which plume has which place, and the other way round. */
  private readonly taken: number[] = Array.from({ length: PLACES }, () => -1);

  /** The plumes have new numbers, -1 for those that are gone. */
  renumber(to: (plume: number) => number, place: (plume: number, at: number) => void): void {
    this.taken.forEach((n, p) => {
      if (n < 0) return;
      this.taken[p] = to(n);
      if (this.taken[p]! >= 0) place(this.taken[p]!, p);
    });
  }

  /** `place` hears which plume gets which place, 0 for none of its own. */
  update(dt: number, eye: { x: number; y: number; z: number }, plumes: readonly (Plume | undefined)[], place: (plume: number, at: number) => void): void {
    this.deal(eye, plumes, place);
    const { parcels, out, taken } = this;
    let since = this.since.value + Math.min(dt, 1);
    while (since >= GAP) {
      since -= GAP;
      for (let p = 0; p < PLACES; p++) {
        const o = p * PARCELS * SIZE;
        parcels.copyWithin(o + SIZE, o, o + (PARCELS - 1) * SIZE);
        parcels.fill(0, o, o + SIZE);
      }
    }
    this.since.value = since;
    const { x: wx, y: wz } = G.wind.value;
    const t = G.time.value;
    const settle = 1 - Math.exp(-Math.min(dt, 0.1) / LAG);
    for (let p = 0; p < PLACES; p++) {
      const plume = plumes[taken[p]!];
      if (p && !plume) continue;
      const near = plume ? traffic.movers.filter((m) => Math.hypot(m.x - plume.x, m.z - plume.z) < 4) : [];
      const own = plume && !plume.moved ? plume.x * 1.7 + plume.z * 2.3 : 0;
      const gust = 1 + 0.4 * Math.sin(t * 0.43 + own * 0.1) + 0.25 * Math.sin(t * 1.27 + own);
      for (let i = 0; i < PARCELS; i++) {
        const o = (p * PARCELS + i) * SIZE;
        const age = since + i * GAP;
        const y = plume ? plume.y + plume.rise(age) : 0;
        const share = (plume ? shelter(y) : 1) * gust;
        // Eddies wander past, never the same at two places.
        let ux = wx * share + 0.2 * Math.sin(t * 0.9 + own - age * 1.4);
        let uz = wz * share + 0.2 * Math.cos(t * 0.7 + own * 1.3 - age * 1.7);
        for (const m of near) {
          if (y > m.y + m.tall + 0.4 || y < m.y - 0.3) continue;
          const [dx, dz] = [plume!.x + parcels[o]! - m.x, plume!.z + parcels[o + 1]! - m.z];
          const away = Math.hypot(dx, dz);
          const k = Math.max(0, 1 - away / (m.wide * 2.4 + 0.3)) ** 1.5;
          if (!k) continue;
          const fast = Math.hypot(m.vx, m.vz);
          const aside = (k * (0.35 + fast * 0.8)) / Math.max(away, 0.15);
          ux += m.vx * 0.85 * k + dx * aside;
          uz += m.vz * 0.85 * k + dz * aside;
          parcels[o + 2] = Math.min(1, parcels[o + 2]! + k * fast * dt * 1.6);
        }
        parcels[o + 3]! += (ux - parcels[o + 3]!) * settle;
        parcels[o + 4]! += (uz - parcels[o + 4]!) * settle;
        parcels[o]! += parcels[o + 3]! * dt - (plume?.moved?.x ?? 0);
        parcels[o + 1]! += parcels[o + 4]! * dt - (plume?.moved?.z ?? 0);
        for (let c = 0; c < 3; c++) out[(p * PARCELS + i) * 4 + c] = parcels[o + c]!;
      }
    }
    traffic.movers.length = 0;
    this.attr.needsUpdate = true;
  }

  /** The nearest plumes get places of their own, where they go on as the wind has bent them so far. */
  private deal(eye: { x: number; y: number; z: number }, plumes: readonly (Plume | undefined)[], place: (plume: number, at: number) => void): void {
    const { taken, parcels } = this;
    const far = (p: Plume): number => (p.moved ? 0 : Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z));
    for (let p = 1; p < PLACES; p++) {
      const plume = plumes[taken[p]!];
      if (plume && far(plume) < NEAR * 1.15) continue;
      if (plume) place(taken[p]!, 0);
      taken[p] = -1;
    }
    const held = new Set(taken);
    plumes.forEach((plume, n) => {
      if (!plume || held.has(n) || far(plume) > NEAR) return;
      const p = taken.indexOf(-1, 1);
      if (p < 0) return;
      taken[p] = n;
      const share = shelter(plume.y);
      for (let i = 0; i < PARCELS * SIZE; i++) parcels[p * PARCELS * SIZE + i] = parcels[i]! * (i % SIZE === 2 ? 1 : share);
      place(n, p);
    });
  }
}
