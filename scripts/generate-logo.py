"""
Draws the "No Pressure" title logo into the sprite sheet (cell 10) and makes a matching favicon.

The logo follows the other sprites: white shapes on transparency with a soft glow,
tinted green by the button's screen.
  - "NO" in large letters,
  - "PRESSURE" knocked out of a white plate,
  - the subtitle "it's just a button. / what could go wrong?",
  - a water line and an arrow; the game writes "press" under it (the title screen waits for a press).

Usage: python scripts/generate-logo.py [--preview out.png]
"""
import argparse
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent / 'public'
SHEET = ROOT / 'images' / 'sprites.png'
FAVICON = ROOT / 'images' / 'favicon.png'
FONT = ROOT / 'fonts' / 'Recursive-SemiBold.ttf'

CELL = 512
TITLE_CELL = 10  # Sprite.Title in ButtonScreen.ts (4 columns)
SS = 4  # supersampling factor


def font(size: float) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT), int(size * SS))


def centered_text(draw: ImageDraw.ImageDraw, y: float, text: str, size: float, fill: int, spacing: float = 0) -> None:
    f = font(size)
    widths = [draw.textlength(ch, font=f) for ch in text]
    total = sum(widths) + spacing * SS * (len(text) - 1)
    x = (CELL * SS - total) / 2
    for ch, w in zip(text, widths):
        draw.text((x, y * SS), ch, font=f, fill=fill, anchor='lm')
        x += w + spacing * SS


def logo_mask(size: int = CELL) -> Image.Image:
    """The logo as an alpha mask, size×size (designed on a 512 grid)."""
    s = CELL * SS
    mask = Image.new('L', (s, s), 0)
    d = ImageDraw.Draw(mask)
    u = lambda v: v * SS  # noqa: E731

    # "NO"
    centered_text(d, 112, 'NO', 160, 255, spacing=6)

    # White plate with "PRESSURE" knocked out.
    d.rounded_rectangle((u(28), u(194), u(484), u(286)), radius=u(18), fill=255)
    centered_text(d, 242, 'PRESSURE', 72, 0, spacing=2)

    # Two-line subtitle.
    centered_text(d, 314, "it's just a button.", 31, 255, spacing=1)
    centered_text(d, 348, 'what could go wrong?', 31, 255, spacing=1)

    # Calm water line: a gentle wave.
    import math
    points = [(u(x), u(378 + 6 * math.sin((x - 96) / 320 * 2 * math.pi * 2))) for x in range(96, 417, 2)]
    d.line(points, fill=255, width=u(7), joint='curve')

    # Arrow; the game itself writes "press" under it after a few seconds (puzzles.ts, title screen).
    d.polygon([(u(256 - 20), u(398)), (u(256 + 20), u(398)), (u(256), u(418))], fill=255)
    d.rectangle((u(256 - 6), u(390), u(256 + 6), u(400)), fill=255)

    return mask.resize((size, size), Image.LANCZOS)


def with_glow(mask: Image.Image) -> Image.Image:
    glow = mask.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.55))
    alpha = ImageChops.lighter(mask, glow)
    out = Image.new('RGBA', mask.size, (255, 255, 255, 0))
    out.putalpha(alpha)
    return out


def favicon() -> Image.Image:
    s = 24 * 16
    img = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((8, 8, s - 8, s - 8), fill=(10, 40, 12, 255))
    d.ellipse((40, 40, s - 40, s - 40), fill=(24, 150, 40, 255))
    f = ImageFont.truetype(str(FONT), 170)
    d.text((s / 2, s / 2 + 6), 'NO', font=f, fill=(235, 255, 235, 255), anchor='mm')
    return img.resize((24, 24), Image.LANCZOS)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', help='also write the logo on a dark green background to this file')
    args = parser.parse_args()

    logo = with_glow(logo_mask())
    sheet = Image.open(SHEET).convert('RGBA')
    x, y = (TITLE_CELL % 4) * CELL, (TITLE_CELL // 4) * CELL
    sheet.paste(Image.new('RGBA', (CELL, CELL), (255, 255, 255, 0)), (x, y))
    sheet.paste(logo, (x, y))
    sheet.save(SHEET, optimize=True)
    favicon().save(FAVICON)
    print(f'wrote logo into {SHEET.name} cell {TITLE_CELL} and {FAVICON.name}')

    if args.preview:
        bg = Image.new('RGBA', (CELL, CELL), (11, 58, 18, 255))
        bg.alpha_composite(logo)
        bg.save(args.preview)


if __name__ == '__main__':
    main()
