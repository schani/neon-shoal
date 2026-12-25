"""Pictures as numpy arrays, by way of ffmpeg and avifenc."""
import os, struct, subprocess, zlib
import numpy as np


def read(path, channels=3, size=None):
    """0..1 floats, h × w × channels, resized to `size` (w, h) when given."""
    probe = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path], capture_output=True, text=True, check=True).stdout
    w, h = (int(v) for v in probe.strip().split(',')[:2])
    scale = []
    if size and size != (w, h):
        w, h = size
        scale = ['-vf', f'scale={w}:{h}:flags=area']
    fmt = {1: 'gray', 3: 'rgb24', 4: 'rgba'}[channels]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, *scale, '-f', 'rawvideo', '-pix_fmt', fmt, '-'], capture_output=True, check=True).stdout
    a = np.frombuffer(raw, np.uint8).reshape(h, w, channels).astype(np.float32) / 255
    return a[..., 0] if channels == 1 else a


def png(data):
    """8-bit PNG of an h × w × channels array."""
    h, w = data.shape[:2]
    c = 1 if data.ndim == 2 else data.shape[2]
    chunk = lambda kind, body: struct.pack('>I', len(body)) + kind + body + struct.pack('>I', zlib.crc32(kind + body))
    rows = np.concatenate([np.zeros((h, 1), np.uint8), data.reshape(h, w * c)], axis=1)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>2I5B', w, h, 8, {1: 0, 3: 2, 4: 6}[c], 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows.tobytes(), 1)) + chunk(b'IEND', b'')


def write(path, a, quality):
    """AVIF from an h × w × 3 or 4 array, or an h × w one for greyscale. Replaces the file in one step."""
    tmp = f'{path}.{os.getpid()}'
    with open(tmp + '.png', 'wb') as f:
        f.write(png((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)))
    subprocess.run(['avifenc', '-s', '5', '-j', '2', '-q', str(quality), '--qalpha', '60', '-y', '400' if a.ndim == 2 else '420', tmp + '.png', tmp], check=True, capture_output=True)
    os.replace(tmp, path)
    os.remove(tmp + '.png')


def shrink(a, n):
    """Box filter by a power of two."""
    h, w = a.shape[:2]
    return a.reshape(h // n, n, w // n, n, *a.shape[2:]).mean(axis=(1, 3))


def blur(a, sigma):
    """Gaussian blur that wraps around, sigma in pixels."""
    h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * sigma) ** 2 * (fx * fx + fy * fy)), s=(h, w)).astype(np.float32)


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055).astype(np.float32)


def lum(c):
    return c @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
