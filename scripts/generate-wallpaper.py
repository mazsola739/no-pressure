"""
"No Pressure" wallpapers: the glowing green button with the logo, in a dark room with water creeping in.

Writes wallpapers/no-pressure-desktop.png (3840x2160) and wallpapers/no-pressure-phone.png (1170x2532).
Usage: python scripts/generate-wallpaper.py
"""
import importlib.util
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / 'wallpapers'

spec = importlib.util.spec_from_file_location('logo', HERE / 'generate-logo.py')
logo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(logo)


def radial(w: int, h: int, cx: float, cy: float, r: float) -> np.ndarray:
    y, x = np.mgrid[0:h, 0:w]
    return np.hypot(x - cx, y - cy) / r


def wallpaper(w: int, h: int, cx: float, cy: float, radius: float, water_y: float, seed: int) -> Image.Image:
    rng = np.random.default_rng(seed)

    # Room: almost black, a green haze around the button.
    d = radial(w, h, cx, cy, radius)
    haze = np.exp(-0.5 * (d / 1.6) ** 2)
    img = np.zeros((h, w, 3))
    img += np.array([4, 7, 5]) / 255
    img += haze[..., None] * np.array([10, 70, 20]) / 255

    y, x = np.mgrid[0:h, 0:w]

    # Button: dark metal rim, glowing green face, halo.
    rim = (d >= 1.0) & (d < 1.14)
    face = d < 1.0
    halo = np.exp(-((np.maximum(d - 1.14, 0)) / 0.25)) * (d >= 1.14)
    img += halo[..., None] * np.array([20, 140, 40]) / 255 * 0.55
    shade = 0.35 + 0.65 * np.clip(1 - (y - (cy - radius)) / (2.3 * radius), 0, 1)
    img = np.where(rim[..., None], np.array([12, 18, 14]) / 255 * shade[..., None] * 2.2, img)
    glow = np.clip(1 - d ** 2 * 0.55, 0, 1)
    img = np.where(face[..., None], (np.array([8, 95, 22]) + glow[..., None] * np.array([18, 120, 30])) / 255, img)

    base = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGB')

    # Logo on the face, with the "press" line the game shows under the arrow.
    size = int(radius * 2 * 500 / 512)
    mask = logo.logo_mask(size)
    draw = ImageDraw.Draw(mask)
    font = ImageFont.truetype(str(logo.FONT), int(size * 40 / 500))
    draw.text((size / 2, size * (256 + 185) / 512), 'press', font=font, fill=255, anchor='mm')
    glow_mask = mask.filter(ImageFilter.GaussianBlur(size / 60)).point(lambda v: int(v * 0.6))
    top = (int(cx - size / 2), int(cy - size / 2))
    base.paste(Image.new('RGB', mask.size, (150, 255, 160)), top, glow_mask)
    base.paste(Image.new('RGB', mask.size, (240, 255, 240)), top, mask)

    out = add_water(np.asarray(base).astype(np.float64) / 255, water_y, cx, rng)
    out += rng.normal(0, 0.008, out.shape)  # film grain
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGB')


def smooth_noise(rng: np.random.Generator, h: int, w: int, cell_y: float, cell_x: float) -> np.ndarray:
    """Smooth random field in -1..1, with features about cell_y × cell_x pixels (wide cells = horizontal ripples)."""
    small = rng.uniform(0, 255, (max(2, int(h / cell_y) + 2), max(2, int(w / cell_x) + 2))).astype(np.uint8)
    big = Image.fromarray(small).resize((w, h), Image.BICUBIC)
    return np.asarray(big).astype(np.float64) / 127.5 - 1


def add_water(img: np.ndarray, water_y: float, cx: float, rng: np.random.Generator) -> np.ndarray:
    """A still, dark water surface below water_y that mirrors the scene, broken up by ripples and glints."""
    h, w, _ = img.shape
    top = int(water_y)
    rows = h - top
    s = h / 2160
    dist = np.arange(rows)[:, None].astype(np.float64)  # distance below the waterline
    near = dist / rows  # 0 at the horizon, 1 at the bottom edge (closer to the viewer: bigger ripples)

    # Ripples: horizontal streaks that grow toward the viewer, distorting the reflection sideways.
    ripples = (smooth_noise(rng, rows, w, 7 * s, 120 * s) * 0.65
               + smooth_noise(rng, rows, w, 3 * s, 45 * s) * 0.35)
    dx = ripples * (3 + 38 * near) * s
    dy = ripples * (1 + 6 * near) * s
    xs = np.arange(w)[None, :]
    src_x = np.clip(np.round(xs + dx), 0, w - 1).astype(int)
    src_y = np.clip(np.round(top - dist - dy), 0, h - 1).astype(int)
    reflection = img[src_y, src_x]

    # Water absorbs light: darker and more teal with distance from the waterline.
    fade = 0.85 * np.exp(-near / 0.8)
    tint = np.array([0.55, 1.0, 0.85])
    water = reflection * tint * fade[..., None] + np.array([2, 10, 10]) / 255

    # Glints: thin bright dashes where the ripples catch the glow.
    lum = reflection.mean(axis=2)
    crest = smooth_noise(rng, rows, w, 2.2 * s, 70 * s)
    glint = np.clip((crest - 0.55) / 0.45, 0, 1) ** 2 * (0.15 + 2.2 * lum) * (1 - 0.6 * near)
    water += glint[..., None] * np.array([0.35, 0.95, 0.5]) * 0.5

    # A soft bright line where the water meets the air, strongest under the button.
    centre = np.exp(-0.5 * ((xs - cx) / (0.35 * w)) ** 2)
    edge = np.exp(-dist / (2.5 * s)) * (0.08 + 0.35 * centre)
    water += edge[..., None] * np.array([0.3, 0.9, 0.45])

    out = img.copy()
    out[top:] = water
    return out


def main() -> None:
    OUT.mkdir(exist_ok=True)
    desktop = wallpaper(3840, 2160, 1920, 960, 640, 1700, seed=1)
    desktop.save(OUT / 'no-pressure-desktop.png', optimize=True)
    phone = wallpaper(1170, 2532, 585, 1100, 430, 1700, seed=2)
    phone.save(OUT / 'no-pressure-phone.png', optimize=True)
    print('wrote', ', '.join(p.name for p in OUT.iterdir()))


if __name__ == '__main__':
    main()
