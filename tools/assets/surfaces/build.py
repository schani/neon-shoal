#!/usr/bin/env python3
"""
Turn raw scans into the city's texture files.  build.py <raw dir> <public/assets/surfaces> <src/engine/materials/surfaceSets.ts> [names...]

Per set, each with a small first tier `*.s.webp`:
  name.c.webp  colour; where paint covers the surface, grey, with 0.5 (linear) for the paint's typical brightness
  name.n.webp  tangent normal at 1K, two greyscale planes: x, y
  name.m.webp  four greyscale planes at half size: roughness, occlusion, paint (or metal, on bare metals), height
What the shader has to know about a set is measured here and written to surfaceSets.ts.
Needs numpy 2.3 or newer: older ones corrupt their input on Python 3.14.
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pictures import blur, linear, lum, read, shrink, smoothstep, srgb, write
from sets import SETS


def paint_mask(color, rule):
    """1 where the scan shows paint, 0 where the wall, rust or dirt comes through."""
    level = lum(color)
    if 'light' in rule:
        return smoothstep(*rule['light'], level)
    chroma = color / (color.sum(axis=2, keepdims=True) + 0.02)
    if 'hue' in rule:
        ref = np.array(rule['hue'], np.float32)
        ref = ref / (ref.sum() + 0.02)
    else:
        ref = np.median(chroma.reshape(-1, 3)[::7], axis=0)
    far = np.linalg.norm(chroma - ref, axis=2)
    typical = np.median(level[::3, ::3])
    return smoothstep(rule['soft'], rule['soft'] * 0.4, far) * smoothstep(typical * 0.3, typical * 0.55, level)


def prepare(job):
    name, spec, raw, out = job
    d = os.path.join(raw, 'src', spec['src'])
    size = 2048 if spec.get('hi') else 1024
    box = (size, size)
    has = lambda k: os.path.exists(f'{d}/{k}.jpg')
    color = linear(read(f'{d}/color.jpg', 3, box))
    normal = read(f'{d}/normal.jpg', 3, box)[..., :2] * 2 - 1
    height = read(f'{d}/height.jpg', 1, box)
    arm = read(f'{d}/arm.jpg', 3, box) if has('arm') else None
    rough = arm[..., 1] if arm is not None else read(f'{d}/rough.jpg', 1, box)
    ao = arm[..., 0] if arm is not None else read(f'{d}/ao.jpg', 1, box) if has('ao') else None
    metal = read(f'{d}/metal.jpg', 1, box) if has('metal') else np.zeros(box, np.float32)
    lo, hi = np.percentile(height[::2, ::2], [0.3, 99.7])
    height = np.clip((height - lo) / max(hi - lo, 1e-3), 0, 1)
    if ao is None or spec.get('ao') == 'height':
        ao = np.clip(1 + 1.6 * np.minimum(height - blur(height, size / 90), 0), 0, 1)
    for _ in range(spec.get('turn', 0)):
        color, height, rough, ao, metal, normal = (np.rot90(a).copy() for a in (color, height, rough, ao, metal, normal))
        normal = np.stack([-normal[..., 1], normal[..., 0]], axis=2)

    level = lum(color)
    patch = size * spec.get('patch', 0.11)
    even = blur(np.log(level + 0.004), patch)
    color *= np.exp((even.mean() - even) * spec.get('flatten', 0))[..., None]
    even = blur(rough, patch)
    rough = rough + (even.mean() - even) * spec.get('calm', 0)
    mean = color.mean(axis=(0, 1))
    color *= (1 + (lum(mean) / np.maximum(mean, 1e-4) - 1) * spec.get('neutral', 0)) * spec.get('gain', 1)

    painted = 'paint' in spec
    mask = metal
    if painted:
        mask = paint_mask(srgb(color), spec['paint'])
        level = lum(color)
        typical = np.median(level[mask > 0.9])
        color = color + (np.clip(level / typical * 0.5, 0, 1)[..., None] - color) * mask[..., None]
    bare = color[mask < 0.3] if painted and (mask < 0.3).mean() > 0.01 else color.reshape(-1, 3)
    # Slope variance that disappears into roughness once a pixel covers more than the bumps.
    slope = normal / np.sqrt(np.clip(1 - (normal ** 2).sum(axis=2, keepdims=True), 0.05, 1))
    total = float((slope ** 2).sum(axis=2).mean())
    lost = [total - float((shrink(slope, 1 << k) ** 2).sum(axis=2).mean()) for k in range(1, 9)]
    half = next((k + 1 for k, v in enumerate(lost) if v > lost[-1] / 2), 8)

    q = lambda a: np.clip(a, 0, 1)
    planes = [q(rough), q(ao), q(mask), q(height)]
    n01 = normal * 0.5 + 0.5
    for suffix, shrunk, (qc, qn, qm) in (('', 1, (62, 52, 60)), ('.s', size // 512, (50, 45, 50))):
        write(f'{out}/{name}.c{suffix}.webp', srgb(shrink(color, shrunk)), qc)
        write(f'{out}/{name}.n{suffix}.webp', np.concatenate([shrink(n01[..., i], max(shrunk, size // 1024)) for i in (0, 1)], axis=1), qn)
        write(f'{out}/{name}.m{suffix}.webp', np.concatenate([shrink(p, shrunk * 2) for p in planes], axis=1), qm)
    return name, dict(
        hi=bool(spec.get('hi')), size=spec['m'], grid=spec.get('grid', (-1, -1)), relief=spec['relief'], painted=painted, metal=float(metal.mean()) > 0.4,
        mean=[round(float(v), 4) for v in np.median(bare[::11], axis=0)], rough=round(float(rough.mean()), 3), spread=round(lost[-1], 4), blend=half, cover=round(float(mask.mean()), 3),
    )


def main():
    raw, out, ts, *names = sys.argv[1:]
    os.makedirs(out, exist_ok=True)
    jobs = [(n, s, raw, out) for n, s in SETS.items() if not names or n in names]
    with ProcessPoolExecutor(6) as pool:
        facts = dict(pool.map(prepare, jobs))
    old = {}
    if names and os.path.exists(ts):
        for line in open(ts):
            if line.startswith('  ') and ': {' in line:
                old[line.split(':')[0].strip()] = line
    num = lambda v: f'{v:g}'
    arr = lambda v: '[' + ', '.join(num(x) for x in v) + ']'
    lines = []
    for n in SETS:
        if n not in facts:
            lines.append(old.get(n, ''))
            continue
        f = facts[n]
        b = lambda v: 'true' if v else 'false'
        lines.append(f"  {n}: {{ hi: {b(f['hi'])}, size: {arr(f['size'])}, grid: {arr(f['grid'])}, relief: {num(f['relief'])}, painted: {b(f['painted'])}, metal: {b(f['metal'])}, mean: {arr(f['mean'])}, rough: {num(f['rough'])}, spread: {num(f['spread'])}, blend: {f['blend']} }},\n")
        print(n, f)
    with open(ts, 'w') as f:
        f.write('''/** Measured by tools/assets/surfaces/build.py from the scans in sets.py. Do not edit. */
export interface SurfaceSet {
  /** 2K, otherwise 1K. */
  hi: boolean;
  /** Metres one tile covers. */
  size: readonly [number, number];
  /** Cells per tile that a shifted copy keeps to: 0 locks the axis, −1 leaves it free. */
  grid: readonly [number, number];
  /** Depth of the height map, metres. */
  relief: number;
  /** The third mask channel marks paint; otherwise it marks bare metal. */
  painted: boolean;
  metal: boolean;
  /** Typical linear colour outside the paint. */
  mean: readonly [number, number, number];
  rough: number;
  /** Slope variance of the whole tile, and the mip level at which half of it is averaged away. */
  spread: number;
  blend: number;
}

export const SURFACE_SETS = {
''' + ''.join(lines) + '} as const satisfies Record<string, SurfaceSet>;\nexport type SurfaceSetName = keyof typeof SURFACE_SETS;\n')


if __name__ == '__main__':
    main()
