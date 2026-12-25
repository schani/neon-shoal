#!/usr/bin/env python3
"""
Everything stuck, painted, leaked or spilt on the city.  marks.py <raw dir> <public/assets/surfaces> <src/engine/materials/markSets.ts> [kinds...]

Writes mark.<n>[.s].webp: 1024 px squares, colour with opacity in alpha. Some hold 2 × 2 variants. Which kind of decal lives
where goes to markSets.ts. Wants the scans of fetch.py and the prints of prints.mjs. Needs numpy 2.3 or newer.
"""
import os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pictures import linear, lum, read, shrink, smoothstep, srgb, write

S = 1024
RAW = os.path.join(sys.argv[1], 'decals')
SCANS = os.path.join(sys.argv[1], 'src')
PRINTS = os.path.join(sys.argv[1], 'prints')
rng = np.random.default_rng(7)
V, U = np.mgrid[0:S, 0:S].astype(np.float32) / S  # v runs down the picture


def noise(n=S, slope=1.7, stretch=(1, 1), low=1.0):
    """Tileable fractal noise, 0..1 with an even spread. `stretch` > 1 draws it out along that axis (v, u)."""
    fy, fx = np.fft.fftfreq(n)[:, None] * n * stretch[0], np.fft.rfftfreq(n)[None, :] * n * stretch[1]
    r = np.sqrt(fx * fx + fy * fy)
    amp = np.where(r > low * 0.5, 1 / np.maximum(r, low) ** slope, 0)
    a = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((n, n))) * amp, s=(n, n))
    return smoothstep(-2.1, 2.1, (a - a.mean()) / a.std()).astype(np.float32)


def sample(img, y, x):
    """Bilinear, empty outside."""
    h, w = img.shape[:2]
    inside = (y >= 0) & (y < h - 1) & (x >= 0) & (x < w - 1)
    y0, x0 = np.clip(y, 0, h - 2).astype(int), np.clip(x, 0, w - 2).astype(int)
    fy, fx = (np.clip(y, 0, h - 1) - y0)[..., None], (np.clip(x, 0, w - 1) - x0)[..., None]
    out = (img[y0, x0] * (1 - fx) + img[y0, x0 + 1] * fx) * (1 - fy) + (img[y0 + 1, x0] * (1 - fx) + img[y0 + 1, x0 + 1] * fx) * fy
    return out * inside[..., None]


def solid(color, alpha):
    c = np.empty((*alpha.shape, 4), np.float32)
    c[..., :3] = color
    c[..., 3] = np.clip(alpha, 0, 1)
    return c


def over(top, under):
    a = top[..., 3:] + under[..., 3:] * (1 - top[..., 3:])
    c = (top[..., :3] * top[..., 3:] + under[..., :3] * under[..., 3:] * (1 - top[..., 3:])) / np.maximum(a, 1e-4)
    return np.concatenate([c, a], axis=2)


def scan(name, box=(S, S)):
    d = f'{RAW}/{name}'
    return np.concatenate([linear(read(f'{d}/color.png', 3, box)), read(f'{d}/opacity.png', 1, box)[..., None]], axis=2)


def quad(cells):
    """Four 512 px variants on one sheet, each with an empty rim."""
    out = np.zeros((S, S, 4), np.float32)
    for i, c in enumerate(cells):
        c = c.copy()
        rim = np.minimum(np.minimum(np.arange(512), np.arange(512)[::-1])[:, None], np.minimum(np.arange(512), np.arange(512)[::-1])[None, :])
        c[..., 3] *= np.clip((rim - 3) / 2, 0, 1)
        y, x = divmod(i, 2)
        out[y * 512:y * 512 + 512, x * 512:x * 512 + 512] = c
    return out


# Water, rust, dirt


def leak(i):
    m = scan(f'Leaking00{i}')
    m[..., :3] = m[..., :3] * 0.7
    return m


def rust(i):
    if i == 0:
        m = scan('Leaking006')
        m[..., :3] *= (0.75, 0.6, 0.5)
        return m
    streaks = noise(stretch=(14, 1), slope=1.3)
    wide = 0.07 + 0.3 * V ** 0.6 + 0.05 * noise(stretch=(2, 1))
    body = smoothstep(1.15, 0.2, np.abs(U - 0.5) / wide) * smoothstep(1, 0.35, V + 0.25 * streaks) * smoothstep(0, 0.02, V)
    a = np.clip(body * (0.35 + 1.1 * smoothstep(0.3, 0.75, streaks)), 0, 1)
    t = np.clip(a * 1.1 + (noise(slope=1.1) - 0.5) * 0.5, 0, 1)[..., None]
    return solid(np.array([0.24, 0.1, 0.035]) * (1 - t) + np.array([0.085, 0.028, 0.012]) * t, a * 0.92)


def crack(i):
    ink = np.zeros((S, S), np.float32)
    walks = [(rng.uniform(0.2, 0.8) * S, 6.0, 0.0, 1.0, 1100)] if i < 2 else [(S / 2, S / 2, k * 2.1 + rng.uniform(-0.4, 0.4), 0.8, 620) for k in range(3)]
    while walks:
        y, x, turn, wide, left = walks.pop()
        head = turn
        for k in range(int(left)):
            head += rng.normal(0, 0.16) + (turn - head) * 0.03
            y, x = y + np.sin(head), x + np.cos(head)
            if not (3 < y < S - 4 and 3 < x < S - 4):
                break
            w = wide * (1.1 + 0.9 * np.sin(k * 0.05 + y * 0.03) ** 2) * min(1, (left - k) / 160)
            yy, xx = int(y), int(x)
            d2 = (np.arange(yy - 3, yy + 4)[:, None] - y) ** 2 + (np.arange(xx - 3, xx + 4)[None, :] - x) ** 2
            ink[yy - 3:yy + 4, xx - 3:xx + 4] = np.maximum(ink[yy - 3:yy + 4, xx - 3:xx + 4], np.exp(-d2 / (2 * max(w, 0.35) ** 2)) * min(1, 0.4 + w))
            if rng.random() < 0.006 and wide > 0.3 and left - k > 120:
                walks.append((y, x, head + rng.choice([-1, 1]) * rng.uniform(0.5, 1.2), wide * 0.65, (left - k) * rng.uniform(0.3, 0.7)))
    halo = np.fft.irfft2(np.fft.rfft2(ink) * np.exp(-2 * (np.pi * 5) ** 2 * (np.fft.fftfreq(S)[:, None] ** 2 + np.fft.rfftfreq(S)[None, :] ** 2)), s=(S, S))
    return solid((0.012, 0.011, 0.01), np.clip(ink * 0.95 + halo * 0.8, 0, 1))


def patch(i):
    bend = (noise() - 0.5) * 0.09
    box = np.maximum(np.abs(U - 0.5), np.abs(V - 0.5)) * 0.8 + np.hypot(U - 0.5, V - 0.5) * 0.22 + bend + (noise(slope=0.9) - 0.5) * 0.02
    a = smoothstep(0.475, 0.462, box)
    if i == 0:  # mortar on a wall
        c = linear(read(f'{SCANS}/concrete_wall_007/color.jpg', 3, (S, S)))
        c = c * 1.15 * (0.85 + 0.3 * noise(stretch=(1, 3)))[..., None]
    else:  # fresh bitumen, its seam sealed with tar
        c = linear(read(f'{SCANS}/asphalt_pit_lane/color.jpg', 3, (S, S))) * 0.55
    seam = smoothstep(0.03, 0.004, np.abs(box - (0.452 if i else 0.468)) + (noise(slope=1) - 0.5) * 0.02)[..., None]
    c = c * (1 - seam) + np.array([0.008, 0.008, 0.009] if i else [0.05, 0.046, 0.04]) * seam
    return np.concatenate([c, a[..., None]], axis=2)


def oil(i):
    r = np.hypot(U - 0.5, V - 0.5) + (noise(slope=1.9) - 0.5) * 0.42
    a = smoothstep(0.36, 0.1, r) * (0.55 + 0.45 * noise(slope=1.5))
    for _ in range(26 if i else 9):
        y, x = 0.5 + rng.normal(0, 0.17, 2)
        a = np.maximum(a, smoothstep(1.2, 0.5, np.hypot(U - x, V - y) / rng.uniform(0.004, 0.024)) * rng.uniform(0.4, 0.95))
    return solid((0.012, 0.0105, 0.009), a * 0.9)


def tyre(_):
    a = np.zeros((S, S), np.float32)
    drag = noise(stretch=(25, 1), slope=1.0)
    for c in (0.14, 0.86):
        x = (U - c - 0.006 * np.sin(V * 5)) / 0.085
        a += smoothstep(1.05, 0.85, np.abs(x)) * (0.35 + 0.65 * smoothstep(0.25, 0.7, drag)) * (0.55 + 0.45 * smoothstep(0.1, 0.25, np.abs((x * 2.5) % 1 - 0.5)))
    return solid((0.011, 0.011, 0.011), a * smoothstep(0, 0.35, V) * smoothstep(1, 0.6, V) * (0.4 + 0.6 * noise()) * 0.95)


def grime(i):
    m = scan(f'Leaking00{7 + i}')
    m[..., :3] = m[..., :3] * 0.6
    m[..., 3] = np.clip(m[..., 3] * 1.25, 0, 1)
    return m


def hands(_):
    prints = scan('Fingerprints001')[..., 3]
    cells = []
    for k in range(4):
        y, x = np.mgrid[0:512, 0:512].astype(np.float32) / 512
        r = np.hypot((x - 0.5) * (1.5 if k % 2 else 1.1), (y - 0.5) * (0.9 if k % 2 else 1.3))
        n = noise(512, slope=1.5)
        a = smoothstep(0.48, 0.05, r + (n - 0.5) * 0.3) * (0.3 + 0.35 * noise(512, slope=1.1) + 0.5 * prints[k * 128:k * 128 + 512, :512])
        cells.append(solid((0.03, 0.024, 0.018), a * 0.8))
    return quad(cells)


def moss(_):
    c = linear(read(f'{SCANS}/Moss001/color.jpg', 3, (512, 512)))
    c = np.tile(c, (2, 2, 1)) * (0.3, 0.27, 0.27) * (0.5 + noise())[..., None]
    a = smoothstep(0.5, 0.62, noise(slope=1.4) * 0.8 + 0.5 * smoothstep(0.55, 0.0, np.hypot(U - 0.5, V - 0.5)))
    return np.concatenate([c, (a * smoothstep(0.5, 0.36, np.maximum(np.abs(U - 0.5), np.abs(V - 0.5))))[..., None]], axis=2)


def puddle(_):
    """Alpha is the depth of the hollow; the shader fills it as far as it has rained."""
    r = np.hypot(U - 0.5, V - 0.5) * 2
    return solid((0.012, 0.011, 0.01), np.clip(1.15 - r * 1.15 + (noise(slope=2.1) - 0.5) * 0.9, 0, 1) * smoothstep(1.0, 0.8, r))


# Paint and paper


def worn(n=S):
    """How much road paint is left: rubbed off the tips of the stones, cracked, gone in patches."""
    grain = noise(n, slope=0.55, low=30)
    return smoothstep(0.36, 0.48, grain * 0.55 + noise(n, slope=1.5) * 0.5 + 0.04) * (0.86 + 0.14 * noise(n, slope=1.2))


def paint_color():
    return np.array([0.5, 0.49, 0.45]) * (0.7 + 0.45 * noise(slope=1.4))[..., None]


def line(_):
    return np.concatenate([paint_color(), worn()[..., None]], axis=2)


def arrow(_):
    d = f'{RAW}/RoadLines013'
    a = read(f'{d}/opacity.png', 1)
    on = np.argwhere(a > 0.5)
    (y0, x0), (y1, x1) = on.min(axis=0) - 6, on.max(axis=0) + 6
    y, x = y0 + V * (y1 - y0), x0 + U * (x1 - x0)
    return np.concatenate([paint_color(), (sample(a[..., None], y, x)[..., 0] * worn())[..., None]], axis=2)


def stop(_):
    a = read(f'{PRINTS}/road.png', 4)[:S, :S, 3]
    return np.concatenate([paint_color(), (a * worn())[..., None]], axis=2)


def tag(i):
    """Sixteen tags, four to a sheet, with the mist of the can around the strokes."""
    d = f'{RAW}/GraffitiSet001'
    c, a = linear(read(f'{d}/color.png', 3, (2048, 2048))), read(f'{d}/opacity.png', 1, (2048, 2048))
    cells = []
    for k in range(i * 4, i * 4 + 4):
        y, x = divmod(k, 4)
        box = np.s_[y * 512:y * 512 + 512, x * 512:x * 512 + 512]
        ink = a[box] * (0.72 + 0.28 * noise(512, slope=0.8))
        f = np.fft.fftfreq(512)[:, None] ** 2 + np.fft.rfftfreq(512)[None, :] ** 2
        mist = np.fft.irfft2(np.fft.rfft2(a[box]) * np.exp(-2 * (np.pi * 9) ** 2 * f), s=(512, 512)) * (noise(512, slope=0.3) > 0.55) * 0.5
        tone = (c[box] * a[box][..., None]).sum(axis=(0, 1)) / max(a[box].sum(), 1)
        cells.append(solid(tone * 0.5 + lum(tone) * 0.12, np.maximum(ink, mist)))
    return quad(cells)


def aged(img, tear=0.5):
    """Sun, rain and fingernails: fading, stains, wrinkles, torn edges with white fibres."""
    h, w = img.shape[:2]
    n = max(h, w) + (-max(h, w)) % 64
    cut = lambda a: a[:h, :w]
    c = img[..., :3]
    c = c * 0.72 + lum(c)[..., None] * 0.2 + 0.03
    c = c * (np.array([0.62, 0.52, 0.4]) + np.array([0.38, 0.48, 0.6]) * smoothstep(0.2, 0.6, cut(noise(n, slope=1.6)))[..., None])
    fold = cut(noise(n, slope=1.9))
    gy, gx = np.gradient(fold)
    c = c * np.clip(1 + (gx + gy) * 26 + (cut(noise(n, slope=1.0)) - 0.5) * 0.25, 0.4, 1.5)[..., None]
    runs = smoothstep(0.62, 0.9, cut(noise(n, stretch=(12, 1), slope=1.3)))[..., None]
    c = c * (1 - runs * 0.45)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    edge = np.minimum(np.minimum(x, w - x) / w, np.minimum(y, h - y) / h * 1.2)
    corner = np.minimum.reduce([np.hypot(x - a * w, y - b * h) / w * s for a, b, s in ((0, 0, rng.uniform(0.6, 2)), (1, 0, rng.uniform(0.5, 2)), (0, 1, rng.uniform(0.6, 2)), (1, 1, rng.uniform(0.5, 2)))])
    keep = np.minimum(edge * 1.6 + 0.07, corner * 0.8) + (cut(noise(n, slope=1.45)) - 0.5) * 0.24 * tear + 0.16 * (1 - tear)
    gone = cut(noise(n, slope=1.7)) + (1 - tear) * 0.3
    keep = np.minimum(keep, (gone - 0.2) * 0.8)
    ply = smoothstep(0.075, 0.068, keep)[..., None]
    c = c * (1 - ply) + 0.42 * (0.8 + 0.4 * cut(noise(n, slope=0.8)))[..., None] * ply
    return np.concatenate([c, (img[..., 3] * smoothstep(0.05, 0.056, keep))[..., None]], axis=2)


def printed(name):
    a = read(f'{PRINTS}/{name}.png', 4)
    a[..., :3] = linear(a[..., :3])
    return a


def poster(i):
    sheet = printed('posters')
    cells = []
    for k in range(i * 4, i * 4 + 4):
        y, x = divmod(k, 4)
        p = aged(sheet[y * 724:y * 724 + 724, x * 512:x * 512 + 512], rng.uniform(0.35, 1))
        yy, xx = np.mgrid[0:512, 0:512].astype(np.float32)
        cells.append(sample(p, yy * 723 / 511, xx))
    return quad(cells)


def pasted(items, spots):
    """Lay pictures on one another: `spots` = centre v, u, height of the item in pixels, angle."""
    out = np.zeros((S, S, 4), np.float32)
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    for item, (cy, cx, tall, angle) in zip(items, spots):
        h, w = item.shape[:2]
        k = h / tall
        dy, dx = (yy - cy * S) * k, (xx - cx * S) * k
        c, s = np.cos(angle), np.sin(angle)
        out = over(sample(item, dy * c - dx * s + h / 2, dx * c + dy * s + w / 2), out)
    return out


def flyers(i):
    sheet = printed('flyers')
    items, spots = [], []
    for k in range(17):
        n = int(rng.integers(0, 10))
        y, x = divmod(n, 8)
        items.append(aged(sheet[y * 362:y * 362 + 362, x * 256:x * 256 + 256], 1.1 if k < 8 else rng.uniform(0.3, 0.9)))
        spots.append((rng.uniform(0.2, 0.8), rng.uniform(0.14, 0.86), 330, rng.normal(0, 0.07)))
    return pasted(items, spots)


def stickers(_):
    sheet = printed('stickers')
    boxes, x = [], 0
    for w, h in ((256, 128), (192, 192), (256, 128), (192, 192), (256, 128), (192, 128), (256, 160), (160, 160)):
        boxes.append(sheet[:h, x:x + w])
        x += w
    cells = []
    for _ in range(4):
        picks = rng.permutation(8)[:5]
        items = [np.concatenate([aged(boxes[p], 0.25)[..., :3], boxes[p][..., 3:] * (smoothstep(0.12, 0.2, noise(256, slope=1.2))[:boxes[p].shape[0], :boxes[p].shape[1], None])], axis=2) for p in picks]
        spots = [(rng.uniform(0.24, 0.76), rng.uniform(0.27, 0.73), items[k].shape[0] * 2.0, rng.normal(0, 0.22)) for k in range(5)]
        cells.append(shrink(pasted(items, spots), 2))
    return quad(cells)


# kind: (how it is made, sheets, variants per side of a sheet, metres the sheet covers across when it repeats sideways)
MARKS = {
    'leak': (leak, range(1, 6), 1, 2.6), 'rust': (rust, range(4), 1, 0), 'crack': (crack, range(3), 1, 0), 'patch': (patch, range(2), 1, 0), 'oil': (oil, range(2), 1, 0),
    'tyre': (tyre, range(1), 1, 0), 'poster': (poster, range(3), 2, 0), 'flyers': (flyers, range(2), 1, 0), 'stickers': (stickers, range(1), 2, 0), 'tag': (tag, range(4), 2, 0),
    'line': (line, range(1), 1, 1.6), 'arrow': (arrow, range(1), 1, 0), 'stop': (stop, range(1), 1, 0), 'grime': (grime, range(3), 1, 2.6), 'hands': (hands, range(1), 2, 0),
    'moss': (moss, range(2), 1, 0), 'puddle': (puddle, range(2), 1, 0),
}


def main():
    out, ts, *kinds = sys.argv[2:]
    n, lines = 0, []
    for kind, (make, sheets, side, across) in MARKS.items():
        lines.append(f'  {kind}: {{ first: {n}, sheets: {len(sheets)}, side: {side}, across: {across} }},\n')
        if kinds and kind not in kinds:
            n += len(sheets)
            continue
        for i in sheets:
            m = make(i).astype(np.float32)
            # Colour under the empty parts, so that filtering does not drag in black.
            a = m[..., 3:]
            m[..., :3] = np.where(a > 0.02, m[..., :3], (m[..., :3] * a).sum(axis=(0, 1)) / max(a.sum(), 1))
            for suffix, k, q in (('', 1, 60), ('.s', 4, 50)):
                s = shrink(m, k)
                write(f'{out}/mark.{n}{suffix}.webp', np.concatenate([srgb(s[..., :3]), s[..., 3:]], axis=2), q, 85)
            n += 1
        print(kind, flush=True)
    with open(ts, 'w') as f:
        f.write('/** Written by tools/assets/surfaces/marks.py: sheets of each decal kind, variants along each side of a sheet, and the metres across one if it repeats sideways. */\nexport const MARK_SETS = {\n' + ''.join(lines) + f'}} as const;\nexport const MARK_SHEETS = {n};\n')


if __name__ == '__main__':
    main()
