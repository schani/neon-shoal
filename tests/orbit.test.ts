import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { framing } from '../src/game/framing';
import { createGrid, demoTown, levelTop, Town } from '../src/model';
import { FreeRig } from '../src/scene/rig/freeRig';
import { OrbitRig } from '../src/scene/rig/orbitRig';

const grid = createGrid();
const load = (name: Parameters<typeof demoTown>[1]): Town => {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  return town;
};
const arrive = (town: Town): OrbitRig => {
  const yaw = 0.7;
  const rig = new OrbitRig(town);
  const { x, y, z, distance, pitch } = framing(town, 16 / 9, yaw);
  rig.target.set(x, y, z);
  Object.assign(rig, { yaw, pitch, distance });
  rig.snap();
  return rig;
};
const run = (rig: OrbitRig, seconds: number): void => {
  for (let t = 0; t < seconds; t += 1 / 60) rig.update(1 / 60);
};
const camera = ({ pose }: OrbitRig): PerspectiveCamera => {
  const c = new PerspectiveCamera(pose.fov, 16 / 9, pose.near, 5000);
  c.position.copy(pose.position);
  c.quaternion.copy(pose.rotation);
  c.updateMatrixWorld();
  return c;
};
/** Height of the horizon in the picture, -1..1. */
const horizon = (rig: OrbitRig): number => {
  const c = camera(rig);
  const ahead = new Vector3(0, 0, -1).applyQuaternion(c.quaternion).setY(0).normalize();
  return ahead.multiplyScalar(1e6).add(c.position).project(c).y;
};

describe('orbit camera', () => {
  it('keeps the horizon in the upper third of wide views while the player only zooms', () => {
    const rig = arrive(load('metropolis'));
    for (const amount of [...Array(16).fill(-0.13), ...Array(30).fill(0.13)] as number[]) {
      rig.zoom(amount);
      run(rig, 1.5);
      if (rig.distance < 55) break;
      expect(rig.pitch).toBeGreaterThan(0.2);
      expect(rig.pitch).toBeLessThan(0.28);
      expect(rig.pose.fov).toBeGreaterThan(20);
      expect(rig.pose.fov).toBeLessThan(35.1);
      expect(horizon(rig)).toBeGreaterThan(1 / 3);
      expect(horizon(rig)).toBeLessThan(0.8);
    }
  });

  it('starts a new town with the far shore above it', () => {
    const rig = arrive(new Town(grid));
    expect(rig.target.length()).toBeLessThan(2);
    expect(rig.pitch).toBeGreaterThan(0.26);
    expect(horizon(rig)).toBeGreaterThan(1 / 3);
    expect(horizon(rig)).toBeLessThan(0.8);
  });

  it('lets the player tilt from the water to straight above', () => {
    const rig = arrive(load('metropolis'));
    rig.rotate(0, 2000);
    expect(rig.pitch).toBeCloseTo(1.5);
    rig.zoom(0.4);
    expect(rig.pitch).toBeGreaterThan(1.4);
    rig.rotate(0, -2000);
    expect(rig.pitch).toBeCloseTo(0.03);
  });

  it('comes up for the builder, round the built spot, and down again', () => {
    const town = load('metropolis');
    const rig = arrive(town);
    const [low, before] = [rig.pitch, reachable(town, rig)];
    const spot = new Vector3(20, 5, -10);
    const seen = spot.clone().project(camera(rig));
    rig.rise(spot);
    run(rig, 2);
    expect(reachable(town, rig)).toBeGreaterThan(1.05 * before);
    expect(spot.clone().project(camera(rig)).distanceTo(seen)).toBeLessThan(0.01);
    rig.sink();
    run(rig, 2);
    expect(rig.pitch).toBeCloseTo(low);
  });

  it('turns unasked in its own time and stops dead when the player stirs', () => {
    const rig = arrive(load('first'));
    const { yaw, pitch, distance, target } = rig;
    const glide = () => rig.glide(target.x, target.y, target.z, distance, yaw + 0.3, pitch, 3);
    glide();
    run(rig, 1.5);
    expect(rig.yaw - yaw).toBeCloseTo(0.15, 1);
    rig.stir();
    const eye = rig.pose.position.clone();
    run(rig, 1);
    expect(rig.flying).toBe(false);
    expect(rig.pose.position.distanceTo(eye)).toBeLessThan(0.01);
    glide();
    run(rig, 2.8);
    expect(rig.flying).toBe(true);
    run(rig, 0.4);
    expect(rig.flying).toBe(false);
    rig.flyTo(target.x, target.y, target.z, distance, yaw);
    rig.stir();
    expect(rig.flying).toBe(true);
  });

  it('leaves the tilt alone where the player has chosen it', () => {
    const rig = arrive(load('metropolis'));
    rig.rotate(0, -30);
    const low = rig.pitch;
    rig.rise(new Vector3());
    run(rig, 2);
    expect(rig.pitch).toBeCloseTo(low);
    rig.rotate(0, 30);
    rig.rise(new Vector3());
    run(rig, 2);
    rig.rotate(0, 60);
    const high = rig.pitch;
    rig.sink();
    run(rig, 2);
    expect(rig.pitch).toBeCloseTo(high);
  });
});

it('the photo camera begins with the picture that stood, and shows what is close once it has flown there', () => {
  const orbit = arrive(load('metropolis'));
  orbit.distance = 140;
  orbit.snap();
  expect(orbit.pose.near).toBeGreaterThan(3);
  const free = new FreeRig();
  free.start(orbit.pose);
  free.update(1 / 60, 0, 0, 0, false);
  expect(free.pose.near).toBeCloseTo(orbit.pose.near, 2);
  const from = free.pose.position.clone();
  while (free.pose.position.distanceTo(from) < 25) free.update(1 / 60, 0, 0, 1, false);
  expect(free.pose.near).toBeCloseTo(0.1, 5);
});

/** Roofs and decks in the picture whose middle the pointer can touch. */
function reachable(town: Town, rig: OrbitRig): number {
  const c = camera(rig);
  let n = 0;
  for (let cell = 0; cell < grid.cellCount; cell++) {
    if (town.top(cell) < 0) continue;
    const p = new Vector3(grid.centers[cell * 2]!, levelTop(town.top(cell)), grid.centers[cell * 2 + 1]!);
    const at = p.clone().project(c);
    if (Math.abs(at.x) > 1 || Math.abs(at.y) > 1 || at.z > 1) continue;
    const [d, far] = [c.position.clone().sub(p).normalize(), c.position.distanceTo(p)];
    let free = true;
    for (let t = 1; t < far && free; t += 1.5) {
      const at = grid.cellAt(p.x + d.x * t, p.z + d.z * t);
      free = at < 0 || at === cell || town.top(at) < 0 || levelTop(town.top(at)) < p.y + d.y * t;
    }
    if (free) n++;
  }
  return n;
}
