"""Pictures as numpy arrays, by way of ffmpeg and cwebp."""
import os, subprocess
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


def write(path, a, quality, alpha_quality=None):
    """WebP from an h × w × 3 or 4 array, or an h × w one for greyscale. Replaces the file in one step."""
    if a.ndim == 2:
        a = np.repeat(a[..., None], 3, axis=2)
    data = (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    h, w, c = data.shape
    pam = f'{path}.{os.getpid()}.pam'
    with open(pam, 'wb') as f:
        f.write(f'P7\nWIDTH {w}\nHEIGHT {h}\nDEPTH {c}\nMAXVAL 255\nTUPLTYPE {"RGB_ALPHA" if c == 4 else "RGB"}\nENDHDR\n'.encode())
        f.write(data.tobytes())
    extra = ['-alpha_q', str(alpha_quality)] if alpha_quality is not None else []
    subprocess.run(['cwebp', '-quiet', '-m', '6', '-q', str(quality), '-sharp_yuv', *extra, pam, '-o', pam + '.webp'], check=True)
    os.replace(pam + '.webp', path)
    os.remove(pam)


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
