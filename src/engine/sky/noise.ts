import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping, Storage3DTexture, StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { dot, float, Fn, instanceIndex, Loop, mix, smoothstep, texture, texture3D, textureStore, uint, uvec2, uvec3, vec2, vec3, vec4 } from 'three/tsl';
import type { N } from '../nodes';

const F = Fn as N;

/** Hash without sine, stable for coordinates up to a few thousand. */
export const hash21: N = F(([p]: N[]) => {
  const q: N = vec3(p.xyx).mul(0.1031).fract().toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return q.x.add(q.y).mul(q.z).fract();
}).setLayout({ name: 'hash21', type: 'float', inputs: [{ name: 'p', type: 'vec2' }] });

export const hash22: N = F(([p]: N[]) => {
  const q: N = vec3(p.xyx).mul(vec3(0.1031, 0.103, 0.0973)).fract().toVar();
  q.addAssign(dot(q, q.yzx.add(33.33)));
  return q.xx.add(q.yz).mul(q.zy).fract();
}).setLayout({ name: 'hash22', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });

export const hash33: N = F(([p]: N[]) => {
  const q: N = p.mul(vec3(0.1031, 0.103, 0.0973)).fract().toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return q.xxy.add(q.yxx).mul(q.zyx).fract();
}).setLayout({ name: 'hash33', type: 'vec3', inputs: [{ name: 'p', type: 'vec3' }] });

const gradient: N = F(([cell, f, period, seed]: N[]) => {
  const a: N = hash21(cell.mod(period).add(seed)).mul(6.2832);
  return dot(vec2(a.cos(), a.sin()), f);
}).setLayout({
  name: 'tileGradient',
  type: 'float',
  inputs: [
    { name: 'cell', type: 'vec2' },
    { name: 'f', type: 'vec2' },
    { name: 'period', type: 'float' },
    { name: 'seed', type: 'float' },
  ],
});

const perlin: N = F(([p, period, seed]: N[]) => {
  const i: N = p.floor().toVar();
  const f: N = p.fract().toVar();
  const w: N = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const g = (x: number, y: number) => gradient(i.add(vec2(x, y)), f.sub(vec2(x, y)), period, seed);
  return mix(mix(g(0, 0), g(1, 0), w.x), mix(g(0, 1), g(1, 1), w.x), w.y);
}).setLayout({
  name: 'tilePerlin',
  type: 'float',
  inputs: [
    { name: 'p', type: 'vec2' },
    { name: 'period', type: 'float' },
    { name: 'seed', type: 'float' },
  ],
});

/** Distance to the nearest and second-nearest feature point, in cells. */
const worley: N = F(([p, period, seed]: N[]) => {
  const i: N = p.floor().toVar();
  const f: N = p.fract().toVar();
  const best: N = vec2(8).toVar();
  Loop(9, ({ i: k }: { i: N }) => {
    const o: N = vec2(float(k.mod(3)), float(k.div(3))).sub(1).toVar();
    const d: N = o.add(hash22(i.add(o).mod(period).add(seed))).sub(f).length().toVar();
    best.assign(d.lessThan(best.x).select(vec2(d, best.x), vec2(best.x, best.y.min(d))));
  });
  return best;
}).setLayout({
  name: 'tileWorley',
  type: 'vec2',
  inputs: [
    { name: 'p', type: 'vec2' },
    { name: 'period', type: 'float' },
    { name: 'seed', type: 'float' },
  ],
});

const SIZE = 512;

/**
 * Tiling noise shared by clouds, waves, sea floor and smoke. All channels centred on 0.5.
 * r: broad fbm. g: independent fbm. b: billowy cells. a: caustic web, bright on the lines.
 */
export function createNoise(renderer: WebGPURenderer): StorageTexture {
  const tex = new StorageTexture(SIZE, SIZE);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  const bake: N = F(() => {
    const id: N = uvec2(instanceIndex.mod(uint(SIZE)), instanceIndex.div(uint(SIZE)));
    const p: N = vec2(id).add(0.5).div(SIZE).toVar();
    const fbm = (base: number, seed: number) => {
      let sum: N = float(0);
      for (let o = 0; o < 6; o++) sum = sum.add(perlin(p.mul(base * 2 ** o), float(base * 2 ** o), float(seed + o * 17)).mul(0.5 ** o));
      return sum.mul(0.62).add(0.5);
    };
    let cells: N = float(0);
    for (let o = 0; o < 4; o++) cells = cells.add(worley(p.mul(6 * 2 ** o), float(6 * 2 ** o), float(91 + o * 13)).x.oneMinus().mul(0.55 * 0.5 ** o));
    const bend: N = vec2(perlin(p.mul(8), float(8), float(201)), perlin(p.mul(8), float(8), float(222))).mul(0.045);
    const w: N = worley(p.add(bend).mul(9), float(9), float(301)).toVar();
    const web: N = smoothstep(0.0, 0.22, w.y.sub(w.x)).oneMinus();
    textureStore(tex, id, vec4(fbm(4, 3), fbm(5, 57), cells, web.mul(web)).clamp(0, 1)).toWriteOnly();
  })().compute(SIZE * SIZE);
  renderer.compute(bake);
  return tex;
}

/** Sample a tiling noise at a position in tiles. */
export const tile = (tex: StorageTexture, uv: N, level?: number | N): N => (level === undefined ? texture(tex, uv) : (texture(tex, uv) as N).level(level));

const cells3: N = F(([p, period]: N[]) => {
  const i: N = p.floor().toVar();
  const f: N = p.fract().toVar();
  const best: N = float(9).toVar();
  Loop(27, ({ i: k }: { i: N }) => {
    const o: N = vec3(float(k.mod(3)), float(k.div(3).mod(3)), float(k.div(9))).sub(1).toVar();
    const d: N = o.add(hash33(i.add(o).mod(period).add(period.mul(7)))).sub(f).toVar();
    best.assign(best.min(d.dot(d)));
  });
  return best.sqrt().oneMinus().max(0);
}).setLayout({ name: 'tileCells3', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'period', type: 'float' }] });

const value3: N = F(([p, period]: N[]) => {
  const i: N = p.floor().toVar();
  const f: N = p.fract().toVar();
  const w: N = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10)).toVar();
  const g = (x: number, y: number, z: number): N => hash33(i.add(vec3(x, y, z)).mod(period).add(period.mul(3))).mul(2).sub(1).dot(f.sub(vec3(x, y, z)));
  const at = (z: number): N => mix(mix(g(0, 0, z), g(1, 0, z), w.x), mix(g(0, 1, z), g(1, 1, z), w.x), w.y);
  return mix(at(0), at(1), w.z);
}).setLayout({ name: 'tileGradient3', type: 'float', inputs: [{ name: 'p', type: 'vec3' }, { name: 'period', type: 'float' }] });

const DEEP = 96;

/** Tiling volume for clouds. r: billows with wispy edges (gradient noise swollen by cells). g: fine cells for eroding edges. */
export function createCloudNoise(renderer: WebGPURenderer): Storage3DTexture {
  const tex = new Storage3DTexture(DEEP, DEEP, DEEP);
  tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.generateMipmaps = false;
  const bake: N = F(() => {
    const id: N = uvec3(instanceIndex.mod(uint(DEEP)), instanceIndex.div(uint(DEEP)).mod(uint(DEEP)), instanceIndex.div(uint(DEEP * DEEP)));
    const p: N = vec3(id).add(0.5).div(DEEP).toVar();
    const cells = (n: number): N => cells3(p.mul(n), float(n));
    let soft: N = float(0);
    for (let o = 0; o < 5; o++) soft = soft.add(value3(p.mul(4 * 2 ** o), float(4 * 2 ** o)).mul(0.55 ** o));
    const puffs: N = cells(4).mul(0.625).add(cells(8).mul(0.25)).add(cells(16).mul(0.125)).toVar();
    const swollen: N = soft.mul(0.6).add(0.5).clamp(0, 1).mul(puffs.mul(0.6).oneMinus()).add(puffs.mul(0.6));
    const fine: N = cells(12).mul(0.6).add(cells(24).mul(0.27)).add(cells(40).mul(0.13));
    textureStore(tex, id, vec4(swollen, fine, 0, 1)).toWriteOnly();
  })().compute(DEEP ** 3);
  renderer.compute(bake);
  return tex;
}

/** Sample a tiling volume at a position in tiles. */
export const block = (tex: Storage3DTexture, p: N): N => texture3D(tex, p, 0);

const CLUMPS = 32;

/** Two octaves of value noise that tiles in space, in red. */
export const clumps = (() => {
  const rnd = (x: number, y: number, z: number, n: number) => {
    const h = Math.sin((x % n) * 127.1 + (y % n) * 311.7 + (z % n) * 74.7 + n) * 43758.5453;
    return h - Math.floor(h);
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  const octave = (x: number, y: number, z: number, n: number) => {
    const [px, py, pz] = [(x / CLUMPS) * n, (y / CLUMPS) * n, (z / CLUMPS) * n];
    const [ix, iy, iz] = [Math.floor(px), Math.floor(py), Math.floor(pz)];
    const [fx, fy, fz] = [ease(px - ix), ease(py - iy), ease(pz - iz)];
    let v = 0;
    for (let c = 0; c < 8; c++) {
      const [i, j, k] = [c & 1, (c >> 1) & 1, c >> 2];
      v += rnd(ix + i, iy + j, iz + k, n) * (i ? fx : 1 - fx) * (j ? fy : 1 - fy) * (k ? fz : 1 - fz);
    }
    return v;
  };
  const data = new Uint8Array(CLUMPS ** 3);
  for (let z = 0, i = 0; z < CLUMPS; z++) for (let y = 0; y < CLUMPS; y++) for (let x = 0; x < CLUMPS; x++) data[i++] = 255 * (octave(x, y, z, 4) * 0.65 + octave(x, y, z, 8) * 0.35);
  const t = new Data3DTexture(data, CLUMPS, CLUMPS, CLUMPS);
  t.format = RedFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
})();
