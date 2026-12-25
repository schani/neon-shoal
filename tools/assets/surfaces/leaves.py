#!/usr/bin/env python3
"""
Arrange scanned leaves into the twelve foliage cards.  leaves.py <raw dir> <public/assets/surfaces> [numbers...]

leaf.<n>.c[.s].webp  colour with a cut-out in alpha; petals are grey and take the tint
leaf.<n>.m[.s].webp  four grey planes at half size: normal x and y, petal, openness to the light
Three species each of cluster, grass, frond and blossom, stem at the bottom edge. Needs numpy 2.3 or newer.
"""
import os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pictures import blur, linear, lum, read, shrink, srgb, write

S = 1024
RAW = os.path.join(sys.argv[1], 'decals') if len(sys.argv) > 1 else ''


def cut(name, turn=0):
    """Single leaves of an atlas, cropped, tip up, in reading order: colour, normal, alpha."""
    d = f'{RAW}/{name}'
    a = read(f'{d}/opacity.png', 1, (2048, 2048))
    whole = np.concatenate([linear(read(f'{d}/color.png', 3, (2048, 2048))), read(f'{d}/normal.png', 3, (2048, 2048))[..., :2] * 2 - 1, a[..., None]], axis=2)
    # Islands of the cut-out, found on a coarse grid.
    coarse = shrink(a, 8) > 0.02
    island = np.where(coarse, np.arange(coarse.size).reshape(coarse.shape) + 1, 0)
    while True:
        p = np.pad(island, 1)
        grown = np.where(coarse, np.maximum.reduce([p[1 + y:257 + y, 1 + x:257 + x] for y in (-1, 0, 1) for x in (-1, 0, 1)]), 0)
        if (grown == island).all():
            break
        island = grown
    boxes = []
    for k in np.unique(island)[1:]:
        on = np.argwhere(island == k)
        if len(on) > 40:
            (y0, x0), (y1, x1) = on.min(axis=0), on.max(axis=0) + 1
            boxes.append((round(y0 / 60), x0, k, np.s_[y0 * 8:y1 * 8, x0 * 8:x1 * 8], np.s_[y0:y1, x0:x1]))
    out = []
    for _, _, k, box, small in sorted(boxes, key=lambda b: b[:2]):
        leaf = whole[box].copy()
        leaf[..., 5] *= np.kron(island[small] == k, np.ones((8, 8)))
        leaf[..., :3] *= leaf[..., 5:]
        for _ in range(turn):
            leaf = np.rot90(leaf).copy()
            leaf[..., 3:5] = np.stack([-leaf[..., 4], leaf[..., 3]], axis=2)
        out.append(np.pad(leaf, ((2, 2), (2, 2), (0, 0))))
    return out


class Card:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)
        self.c = np.zeros((S, S, 3), np.float32)
        self.n = np.zeros((S, S, 2), np.float32)
        self.a, self.petal, self.open = (np.zeros((S, S), np.float32) for _ in range(3))

    def leaf(self, img, x, y, angle, length, width=1.0, light=1.0, petal=0.0, tint=(1, 1, 1), fold=0.35):
        """Stem at x, y (0..1, y up), pointing along `angle` from straight up, clockwise."""
        while img.shape[0] > length * S * 2.2 and img.shape[0] > 64:
            img = shrink(img[:img.shape[0] // 2 * 2, :img.shape[1] // 2 * 2], 2)
        h, w = img.shape[:2]
        k = h / (length * S)
        s, c = np.sin(angle), np.cos(angle)
        px, py = x * S, (1 - y) * S
        reach = np.hypot(length * S, w / k * width)
        x0, x1 = (int(np.clip(px + d * reach, 0, S)) for d in (-1, 1))
        y0, y1 = (int(np.clip(py + d * reach, 0, S)) for d in (-1, 1))
        if x1 <= x0 or y1 <= y0:
            return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        dx, dy = (xx - px) * k, (yy - py) * k
        along, across = dx * s - dy * c, (dx * c + dy * s) / width
        u, v = across + w / 2, h - 1 - along
        ok = (u >= 0) & (u < w - 1) & (v >= 0) & (v < h - 1)
        ui, vi = np.clip(u, 0, w - 2).astype(int), np.clip(v, 0, h - 2).astype(int)
        fu, fv = (np.clip(u - ui, 0, 1))[..., None], (np.clip(v - vi, 0, 1))[..., None]
        t = ((img[vi, ui] * (1 - fu) + img[vi, ui + 1] * fu) * (1 - fv) + (img[vi + 1, ui] * (1 - fu) + img[vi + 1, ui + 1] * fu) * fv) * ok[..., None]
        a = np.clip((t[..., 5] - 0.4) * 5, 0, 1)
        col = t[..., :3] / np.maximum(t[..., 5:], 0.05)
        if petal:
            col = np.repeat((0.45 + 0.9 * lum(col) / max(float(lum(col)[a > 0.5].mean()) if (a > 0.5).any() else 1, 0.02) * 0.35)[..., None], 3, axis=2)
        box = np.s_[y0:y1, x0:x1]
        # Leaves cast soft shade on those beneath.
        shade = np.clip(blur(np.pad(a, 8), 7)[8:-8, 8:-8], 0, 1)
        self.c[box] *= (1 - 0.4 * shade * (1 - a))[..., None]
        self.open[box] *= 1 - 0.45 * shade * (1 - a)
        side = np.sign(across) * fold * np.clip(np.abs(across) / (w * 0.2), 0, 1)
        nx, ny = t[..., 3] + side + self.rng.normal(0, 0.2), t[..., 4] + self.rng.normal(0, 0.2)
        n = np.stack([nx * c + ny * s, -nx * s + ny * c], axis=2)
        m = a[..., None]
        self.c[box] = self.c[box] * (1 - m) + col * np.array(tint, np.float32) * light * m
        self.n[box] = self.n[box] * (1 - m) + n * m
        self.petal[box] = self.petal[box] * (1 - a) + petal * a
        self.open[box] = self.open[box] * (1 - a) + light * a
        self.a[box] = np.maximum(self.a[box], a)

    def stem(self, points, wide, color=(0.05, 0.045, 0.02)):
        for (xa, ya), (xb, yb) in zip(points, points[1:]):
            n = max(2, int(np.hypot(xb - xa, yb - ya) * S))
            for t in np.linspace(0, 1, n):
                x, y, r = (xa + (xb - xa) * t) * S, (1 - ya - (yb - ya) * t) * S, wide * S / 2
                b = np.s_[max(0, int(y - r)):int(y + r + 1), max(0, int(x - r)):int(x + r + 1)]
                self.c[b], self.a[b], self.open[b], self.petal[b] = color, 1, 0.6, 0

    def mixed(self):
        """Every leaf a little older or younger than the next."""
        r = self.rng
        return tuple(np.array([1, 1, 1]) * r.uniform(0.75, 1.15) * np.array([r.uniform(0.85, 1.35), 1, r.uniform(0.7, 1.1)]))


def cluster(card, leaves, n, size, spread=0.4, drop=0.0):
    r = card.rng
    card.stem([(0.5, 0), (0.49, 0.3), (0.52, 0.55)], 0.014)
    for i in range(n):
        depth = i / n
        an, ra = r.uniform(0, 2 * np.pi), np.sqrt(r.random()) * (spread - 0.08 * depth)
        x, y = 0.5 + np.cos(an) * ra, 0.52 + np.sin(an) * ra
        out = np.arctan2(x - 0.5, y - 0.24) + r.normal(0, 0.45) + drop * np.sign(x - 0.5)
        l = size * r.uniform(0.7, 1.2)
        x, y = x - np.sin(out) * l * 0.5, y - np.cos(out) * l * 0.5
        x, y = np.clip(x, 0.06, 0.94), np.clip(y, 0.03, 0.9)
        l = min(l, *(d / max(e, 1e-3) for d, e in ((0.97 - x, np.sin(out)), (x - 0.03, -np.sin(out)), (0.98 - y, np.cos(out)), (y - 0.01, -np.cos(out))) if e > 0))
        card.leaf(leaves[r.integers(len(leaves))], x, y, out, l, r.uniform(0.7, 1), 0.45 + 0.55 * depth, tint=card.mixed())


def grass(card, blades, n, wide, lean, tall=(0.5, 0.97)):
    r = card.rng
    for i in range(n):
        x = 0.5 + r.uniform(-1, 1) * (0.42 if lean > 0.15 else 0.36)
        a = (x - 0.5) * 0.9 + r.normal(0, lean)
        l = r.uniform(*tall)
        l = min(l, (0.97 - x) / max(np.sin(a), 1e-3), (x - 0.03) / max(-np.sin(a), 1e-3))
        card.leaf(blades[r.integers(len(blades))], x, 0, a, l, wide * r.uniform(0.8, 1.3), 0.5 + 0.5 * i / n, tint=card.mixed())


def frond(card, leaflets, n, reach, wide):
    r = card.rng
    card.stem([(0.5, 0), (0.505, 0.5), (0.5, 0.93)], 0.012, (0.06, 0.08, 0.02))
    for i in range(n):
        t = (i + 0.5) / n
        l = reach * np.sin(np.pi * (t * 0.92 + 0.06) ** 0.72) ** 0.7
        for side in (-1, 1):
            card.leaf(leaflets[r.integers(len(leaflets))], 0.5, 0.06 + 0.86 * t, side * (1.15 - 0.5 * t) + r.normal(0, 0.05), l * r.uniform(0.9, 1.08), wide, 0.7 + 0.3 * r.random(), tint=card.mixed())
    card.leaf(leaflets[0], 0.5, 0.9, 0, 0.09, wide)


def vine(card, leaves, n, size, petals=None, blossoms=0, bloom=0.05, hanging=False):
    r = card.rng
    at = lambda v, y: 0.5 + (v - 1) * 0.27 * y + np.sin(y * 9 + v * 2.1) * 0.05
    for v in range(3):
        card.stem([(at(v, y), y) for y in np.linspace(0, 0.94, 24)], 0.007)
    for i in range(n):
        y, v = r.uniform(0.02, 0.92), i % 3
        a, l = r.choice([-1, 1]) * r.uniform(0.7, 1.9), size * r.uniform(0.6, 1.2)
        x = at(v, y)
        l = min(l, (0.97 - x) / max(np.sin(a), 1e-3), (x - 0.03) / max(-np.sin(a), 1e-3), (0.98 - y) / max(np.cos(a), 1e-3), (y - 0.005) / max(-np.cos(a), 1e-3))
        if l > 0.04:
            card.leaf(leaves[r.integers(len(leaves))], x, y, a, l, r.uniform(0.75, 1), 0.5 + 0.5 * i / n, tint=card.mixed())
    for i in range(blossoms):
        if hanging:
            g, t = i % 4, r.random()
            x, y, b = 0.16 + g * 0.225 + r.normal(0, 0.03) * (0.3 + t), 0.12 + 0.66 * t + 0.03 * g, bloom * (0.5 + 0.6 * t)
        else:
            x, y, b = r.uniform(0.12, 0.88), r.uniform(0.12, 0.88), bloom * r.uniform(0.7, 1.3)
        spin, count = r.uniform(0, 6.28), 3 if hanging else 5
        for k in range(count):
            card.leaf(petals[r.integers(len(petals))], x, y, spin + k * 6.283 / count + r.normal(0, 0.1), b, 1.1, r.uniform(0.75, 1), petal=1.0, fold=0.2)


def make(job):
    i, out = job
    card = Card(40 + i)
    oval = lambda: cut('LeafSet024')
    heart = lambda: cut('LeafSet023', 1)
    ivy = lambda: cut('LeafSet017')
    lobed = lambda: cut('LeafSet026', 1)
    palm = lambda: cut('LeafSet025')
    blades = lambda: cut('Foliage001')
    short = lambda: sorted(cut('Foliage006'), key=lambda leaf: -(leaf[..., 5] > 0.5).mean() * leaf.shape[1])[:4]
    [
        lambda: cluster(card, oval(), 95, 0.2),
        lambda: cluster(card, heart(), 46, 0.3, 0.36, 0.5),
        lambda: cluster(card, palm() + oval(), 150, 0.13, 0.42),
        lambda: grass(card, blades(), 46, 1.0, 0.2),
        lambda: grass(card, blades()[:4], 30, 0.6, 0.07, (0.7, 0.98)),
        lambda: grass(card, blades()[:6], 15, 2.6, 0.16, (0.55, 0.95)),
        lambda: frond(card, short(), 21, 0.44, 1.6),
        lambda: frond(card, lobed(), 15, 0.36, 0.7),
        lambda: card.leaf(heart()[1], 0.5, 0.01, 0, 0.97, 0.95),
        lambda: vine(card, ivy(), 66, 0.18),
        lambda: vine(card, heart(), 48, 0.15, oval(), 20, 0.05),
        lambda: vine(card, oval(), 30, 0.13, oval(), 110, 0.034, True),
    ][i]()
    # Colour bleeds into the empty parts, so that filtered edges do not turn black.
    c, a = card.c, card.a
    fill = np.stack([blur(c[..., k] * a, 24) / np.maximum(blur(a, 24), 1e-3) for k in range(3)], axis=2)
    c = c * a[..., None] + fill * (1 - a[..., None])
    planes = [np.clip(p, 0, 1) for p in (card.n[..., 0] * 0.5 + 0.5, card.n[..., 1] * 0.5 + 0.5, card.petal, card.open)]
    for suffix, k, q in (('', 1, 66), ('.s', 4, 55)):
        write(f'{out}/leaf.{i}.c{suffix}.webp', np.concatenate([srgb(shrink(c, k)), shrink(a, k)[..., None]], axis=2), q, 80)
        write(f'{out}/leaf.{i}.m{suffix}.webp', np.concatenate([shrink(p, k * 2) for p in planes], axis=1), q)
    return i


if __name__ == '__main__':
    with ProcessPoolExecutor(6) as pool:
        print(*pool.map(make, [(i, sys.argv[2]) for i in map(int, sys.argv[3:] or range(12))]))
