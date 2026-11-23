"""
Draws the "jumpscare" kitten: a big-eyed, fluffy cartoon kitten on black with a soft glow
(the joke is that the jumpscare is adorable). Writes art/kitten-drawn.png.

This was the first version of the design. The game now uses the furry repaint of it,
art/kitten-source.webp, prepared by scripts/prepare-kitten.py.

Usage: python scripts/generate-kitten.py [--seed N]
"""
import argparse
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent.parent / 'art' / 'kitten-drawn.png'
W, H = 512, 556  # same proportions as the quad it is shown on
SS = 3  # supersampling

FUR_LIGHT = (246, 242, 248)
FUR_MID = (214, 208, 222)
FUR_SHADE = (168, 160, 182)
PINK = (244, 160, 178)
IRIS_OUT = (40, 120, 112)
IRIS_IN = (120, 214, 190)


def s(v: float) -> int:
    return int(round(v * SS))


def fluffy_blob(draw: ImageDraw.ImageDraw, cx: float, cy: float, rx: float, ry: float, rng, tuft: float, fill=255) -> None:
    """An ellipse whose outline is broken up into small pointed fur tufts."""
    draw.ellipse((s(cx - rx), s(cy - ry), s(cx + rx), s(cy + ry)), fill=fill)
    count = int((rx + ry) * 0.55)
    for i in range(count):
        a = (i + rng.uniform(-0.3, 0.3)) / count * 2 * math.pi
        ex, ey = cx + rx * math.cos(a), cy + ry * math.sin(a)
        length = tuft * rng.uniform(0.45, 1.0)
        width = tuft * rng.uniform(0.55, 0.85)
        tip_a = a + rng.uniform(-0.35, 0.35)
        tx, ty = ex + length * math.cos(tip_a), ey + length * math.sin(tip_a)
        nx, ny = -math.sin(a) * width, math.cos(a) * width
        draw.polygon([(s(ex + nx), s(ey + ny)), (s(tx), s(ty)), (s(ex - nx), s(ey - ny))], fill=fill)


def silhouette(rng) -> Image.Image:
    mask = Image.new('L', (W * SS, H * SS), 0)
    d = ImageDraw.Draw(mask)
    # Body and front paws.
    fluffy_blob(d, 256, 452, 168, 128, rng, 20)
    fluffy_blob(d, 196, 528, 46, 30, rng, 8)
    fluffy_blob(d, 316, 528, 46, 30, rng, 8)
    # Ears.
    d.polygon([(s(110), s(170)), (s(118), s(38)), (s(214), s(108))], fill=255)
    d.polygon([(s(402), s(170)), (s(394), s(38)), (s(298), s(108))], fill=255)
    # Head with fluffy cheeks.
    fluffy_blob(d, 256, 228, 168, 142, rng, 22)
    fluffy_blob(d, 140, 270, 70, 56, rng, 18)
    fluffy_blob(d, 372, 270, 70, 56, rng, 18)
    return mask


def fur_shading(mask: Image.Image) -> Image.Image:
    """Light from the top left; darker towards the bottom and the edges."""
    w, h = mask.size
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    edge = np.asarray(mask.filter(ImageFilter.GaussianBlur(s(26)))).astype(np.float64) / 255
    t = np.clip(0.15 + 0.55 * y + 0.15 * x - 0.55 * (edge - 0.5), 0, 1)
    light, mid, shade = (np.array(c, dtype=np.float64) for c in (FUR_LIGHT, FUR_MID, FUR_SHADE))
    rgb = np.where(t[..., None] < 0.5, light + (mid - light) * (t[..., None] / 0.5), mid + (shade - mid) * ((t[..., None] - 0.5) / 0.5))
    return Image.fromarray(rgb.astype(np.uint8), 'RGB')


def fur_strokes(img: Image.Image, mask: Image.Image, rng) -> None:
    """Thousands of short strokes that follow the fur: outwards on the head, downwards on the body."""
    d = ImageDraw.Draw(img)
    m = np.asarray(mask)
    for _ in range(9000):
        x, y = rng.uniform(20, W - 20), rng.uniform(20, H - 10)
        if m[s(y) - 1, s(x) - 1] < 128:
            continue
        if y < 360:
            a = math.atan2(y - 250, x - 256) + rng.uniform(-0.4, 0.4)
        else:
            a = math.pi / 2 + (x - 256) / 400 + rng.uniform(-0.35, 0.35)
        length = rng.uniform(5, 12)
        shade = int(rng.uniform(-22, 18))
        base = img.getpixel((s(x), s(y)))
        color = tuple(int(np.clip(c + shade, 0, 255)) for c in base)
        d.line([(s(x), s(y)), (s(x + length * math.cos(a)), s(y + length * math.sin(a)))], fill=color, width=s(1.2))


def face(img: Image.Image) -> None:
    d = ImageDraw.Draw(img)
    # Inner ears.
    d.polygon([(s(128), s(150)), (s(130), s(66)), (s(196), s(114))], fill=PINK)
    d.polygon([(s(384), s(150)), (s(382), s(66)), (s(316), s(114))], fill=PINK)

    for ex in (188, 324):
        ey = 236
        d.ellipse((s(ex - 50), s(ey - 56), s(ex + 50), s(ey + 56)), fill=(30, 30, 38))
        # Iris: a vertical gradient from dark rim to bright centre.
        for k in range(24, 0, -1):
            t = k / 24
            c = tuple(int(IRIS_IN[i] + (IRIS_OUT[i] - IRIS_IN[i]) * t) for i in range(3))
            d.ellipse((s(ex - 44 * t), s(ey - 50 * t + 4 * (1 - t)), s(ex + 44 * t), s(ey + 50 * t + 4 * (1 - t))), fill=c)
        d.ellipse((s(ex - 22), s(ey - 30), s(ex + 22), s(ey + 34)), fill=(10, 12, 16))
        d.ellipse((s(ex - 26), s(ey - 38), s(ex - 4), s(ey - 16)), fill=(255, 255, 255))
        d.ellipse((s(ex + 12), s(ey + 14), s(ex + 22), s(ey + 24)), fill=(235, 245, 255))

    # Nose and mouth.
    d.polygon([(s(242), s(300)), (s(270), s(300)), (s(256), s(316))], fill=(232, 120, 146))
    d.line([(s(256), s(316)), (s(256), s(326))], fill=(120, 80, 96), width=s(2.5))
    d.arc((s(232), s(312), s(256), s(338)), 20, 160, fill=(120, 80, 96), width=s(2.5))
    d.arc((s(256), s(312), s(280), s(338)), 20, 160, fill=(120, 80, 96), width=s(2.5))
    # Blush.
    for bx in (150, 362):
        d.ellipse((s(bx - 26), s(300), s(bx + 26), s(322)), fill=(250, 196, 208))

    # Whiskers.
    for side in (-1, 1):
        for k, (dy, slope) in enumerate([(-6, -0.12), (4, 0.02), (14, 0.16)]):
            x0 = 256 + side * 70
            x1 = 256 + side * (214 + 8 * k)
            d.line([(s(x0), s(318 + dy)), (s(x1), s(318 + dy + slope * (x1 - x0) * side))], fill=(250, 250, 255), width=s(1.6))

    # Paws: a soft outline and toes.
    for px in (196, 316):
        d.arc((s(px - 46), s(500), s(px + 46), s(560)), 190, 350, fill=FUR_SHADE, width=s(2.5))
        for tx in (-16, 0, 16):
            d.line([(s(px + tx), s(522)), (s(px + tx), s(540))], fill=(150, 142, 164), width=s(2))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--seed', type=int, default=4)
    args = parser.parse_args()
    rng = np.random.default_rng(args.seed)

    mask = silhouette(rng)
    fur = fur_shading(mask)
    fur_strokes(fur, mask, rng)
    fur = fur.filter(ImageFilter.GaussianBlur(SS * 0.7))  # soften the strokes into fluff
    face(fur)

    # Compose on black with a soft halo around the silhouette, then scale down.
    glow = mask.filter(ImageFilter.GaussianBlur(s(14))).point(lambda v: int(v * 0.7))
    halo = Image.new('RGB', mask.size, (250, 230, 245))
    out = Image.new('RGB', mask.size, (0, 0, 0))
    out.paste(halo, (0, 0), ImageChops.subtract(glow, mask))
    out.paste(fur, (0, 0), mask.filter(ImageFilter.GaussianBlur(SS * 0.6)))
    out = out.resize((W, H), Image.LANCZOS)
    OUT.parent.mkdir(exist_ok=True)
    out.save(OUT, optimize=True)
    print(f'wrote {OUT}')


if __name__ == '__main__':
    main()
