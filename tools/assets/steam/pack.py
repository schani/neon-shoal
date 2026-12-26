"""Frames of simulate.py as one looping volume that the game reads. blender -b --factory-startup -P pack.py -- <cache dir> public/assets/steam/plume.bin src/engine/weather/plumeShape.ts"""
import glob, gzip, os, sys
import numpy as np
import openvdb as vdb

cache, out, header = sys.argv[sys.argv.index('--') + 1:][:3]
FPS = 24
WIDE, TALL, SUNK = 2.0, 3.2, 0.05
# What the game gets: height, cells across and up, pictures and how many a second, frames before the first.
KEPT = 3.0
SIDE, HIGH, FRAMES, STEP, START = 40, 96, 40, 3, 78
BLEND = 14
GAMMA = 0.75
# Steam as thin as this has dried up: it only fills the box.
THIN = 0.045
DENSE = 24

files = sorted(glob.glob(os.path.join(cache, 'data', '*.vdb')))
cell = vdb.read(files[0], 'density').transform.voxelSize()[0]
# The solver counts in cells and in tenths of 1/25 s.
SPEED = cell * 2.5
shape = tuple(round(x / cell) for x in (WIDE, WIDE, TALL))
print(len(files), 'frames,', shape, 'cells of', cell)


def read(k, name, channels=()):
    a = np.zeros(shape + channels, np.float32)
    vdb.read(files[k], name).copyToArray(a)
    return a


picks = [START + i * STEP for i in range(FRAMES + BLEND)]
assert picks[-1] < len(files), (picks[-1], len(files))
ax = (np.arange(shape[0]) + 0.5) * cell - WIDE / 2
az = (np.arange(shape[2]) + 0.5) * cell - SUNK
r2 = ax[:, None] ** 2 + ax[None, :] ** 2
mass = np.zeros(shape[2]); climb = np.zeros(shape[2]); spread = np.zeros(shape[2])
fields = []
order = np.argsort(r2, axis=None)
near = np.sqrt(r2.ravel()[order])
for k in picks:
    d = np.maximum(read(k, 'density') - THIN * np.clip(az / 0.4, 0.3, 1), 0) / (1 - THIN)
    w = read(k, 'velocity', (3,))[..., 2] * SPEED
    fields.append(d.astype(np.float16))
    mass += d.sum((0, 1)); climb += (d * w).sum((0, 1))
    spread += (d * r2[..., None]).sum((0, 1))
mean = np.mean(np.array([f.astype(np.float32) for f in fields]), 0)
held = np.cumsum(mean.reshape(-1, shape[2])[order], 0); held /= np.maximum(held[-1:], 1e-9)
edge = np.array([near[min(np.searchsorted(held[:, j], 0.95), len(near) - 1)] for j in range(shape[2])])
speed = climb / np.maximum(mass, 1e-9)
rms = np.sqrt(spread / np.maximum(mass, 1e-9))
for h in (0.05, 0.2, 0.5, 1, 1.5, 2, 2.5, 3):
    j = np.searchsorted(az, h)
    print(f'{h:4} m: rises {speed[j]:.2f} m/s, 95% within {edge[j]:.2f} m, rms {rms[j]:.2f}, mean on axis {mean[shape[0]//2, shape[1]//2, j]:.3f}, max {max(f[..., j].max() for f in fields):.2f}')

ok = (az > 0.1) & (az < KEPT)
FLARE, FOOT = np.polyfit(az[ok], edge[ok], 1)
# Seconds to a height, as a power of it.
age = np.cumsum(cell / np.maximum(speed, 0.2) * (az > 0))
p, c = np.polyfit(np.log(az[ok]), np.log(age[ok]), 1)
AGE = (float(np.exp(c)), float(p))
print('foot', FOOT, 'flare', FLARE, 'age', AGE)


def blurred(a, s, axis):
    """Average over s cells, or nothing would keep fine detail from flickering where cells of the volume are larger."""
    n = int(np.ceil(s)) | 1
    if n < 3: return a
    c = np.cumsum(np.insert(a, 0, 0, axis), axis)
    half = n // 2
    i = np.arange(a.shape[axis])
    hi, lo = np.minimum(i + half + 1, len(i)), np.maximum(i - half, 0)
    return (np.take(c, hi, axis) - np.take(c, lo, axis)) / n


def sample(a, x, y, z):
    """Trilinear at cell coordinates."""
    out = 0
    x0, y0, z0 = (np.floor(v).astype(int) for v in (x, y, z))
    for i in range(8):
        dx, dy, dz = i & 1, i >> 1 & 1, i >> 2
        w = np.abs(1 - dx - (x - x0)) * np.abs(1 - dy - (y - y0)) * np.abs(1 - dz - (z - z0))
        inside = (x0 + dx >= 0) & (x0 + dx < shape[0]) & (y0 + dy >= 0) & (y0 + dy < shape[1]) & (z0 + dz >= 0) & (z0 + dz < shape[2])
        out = out + w * np.where(inside, a[np.clip(x0 + dx, 0, shape[0] - 1), np.clip(y0 + dy, 0, shape[1] - 1), np.clip(z0 + dz, 0, shape[2] - 1)], 0)
    return out


u = np.linspace(-1, 1, SIDE)
h = np.linspace(0, 1, HIGH) ** (1 / GAMMA) * KEPT
r = FOOT + FLARE * h
X, Y, H = np.meshgrid(u, u, h, indexing='ij')
R = FOOT + FLARE * H
rim = np.clip((1 - np.sqrt(X * X + Y * Y)) / 0.3, 0, 1)
at = [(X * R + WIDE / 2) / cell - 0.5, (Y * R + WIDE / 2) / cell - 0.5, (H + SUNK) / cell - 0.5]
raw = []
for f in fields:
    f = f.astype(np.float32)
    raw.append((sample(f, *at) * rim).astype(np.float32))
raw = np.array(raw)
loop = raw[:FRAMES].copy()
for k in range(BLEND):
    t = (k + 1) / (BLEND + 1); t = t * t * (3 - 2 * t)
    loop[k] = raw[FRAMES + k] * (1 - t) + raw[k] * t
print('largest', loop.max())
thick = np.sqrt(np.clip(loop, 0, 1))

# Light that gets to each cell from six sides, through what is seen of the steam.
seen = np.maximum(loop - 0.01 * np.clip(h / KEPT / 0.25, 0, 1), 0)
half = (seen[:, ::2, ::2, ::2] + seen[:, 1::2, ::2, ::2] + seen[:, ::2, 1::2, ::2] + seen[:, 1::2, 1::2, ::2] + seen[:, ::2, ::2, 1::2] + seen[:, 1::2, ::2, 1::2] + seen[:, ::2, 1::2, 1::2] + seen[:, 1::2, 1::2, 1::2]) / 8
hh = (h[::2] + h[1::2]) / 2
across = (2 / (SIDE / 2)) * (FOOT + FLARE * hh)
tall = np.gradient(hh)


def through(tau, axis, back):
    a = np.flip(tau, axis) if back else tau
    c = np.cumsum(a, axis) - a / 2
    # Drops pass light on, mostly the way it went.
    t = 0.8 * np.exp(-0.45 * c) + 0.2 * np.exp(-0.08 * c)
    return np.flip(t, axis) if back else t


tx, ty = half * across * DENSE, half * tall * DENSE
sides = [[through(tx, 1, False), through(tx, 1, True)], [through(ty, 3, False), through(ty, 3, True)], [through(tx, 2, False), through(tx, 2, True)]]
# Index 0 of an axis lies towards minus: light from minus has come through what lies there.
glow = np.stack([(p - m) / 2 for m, p in sides] + [sum(m + p for m, p in sides) / 6], -1)
print('light', [(round(float(glow[..., i].min()), 2), round(float(glow[..., i].max()), 2)) for i in range(4)])
glow[..., :3] = glow[..., :3] * 0.5 + 0.5

rng = np.random.default_rng(1)
byte = lambda a: np.clip(np.floor(a * 255 + 0.5), 0, 255).astype(np.uint8)
# The game's x, height, z and picture, x fastest. Its z is the solver's y.
one = byte(thick).transpose(0, 2, 3, 1)
two = byte(glow).transpose(0, 2, 3, 1, 4)
data = one.tobytes() + two.tobytes()
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out + '.part', 'wb') as f:
    f.write(gzip.compress(data, 9, mtime=0))
os.replace(out + '.part', out)
print(len(data), 'bytes,', os.path.getsize(out), 'packed')
with open(header, 'w') as f:
    f.write(f'''/** Written by tools/assets/steam/pack.py: what the volume of a plume of size 1 looks like, in metres and seconds. */
export const TALL = {KEPT};
/** Radius at the foot, and how much wider it gets per metre. */
export const FOOT = {FOOT:.4f};
export const FLARE = {FLARE:.4f};
/** Air gets to a height in a · height ^ b. */
export const AGE = [{AGE[0]:.4f}, {AGE[1]:.4f}] as const;
/** Pictures in the loop and how many a second, cells across and up; cells lie closer at the foot by this power. */
export const FRAMES = {FRAMES};
export const RATE = {FPS // STEP};
export const SIDE = {SIDE};
export const HIGH = {HIGH};
export const GAMMA = {GAMMA};
''')
