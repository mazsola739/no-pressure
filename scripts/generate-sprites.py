"""
Draws the whole sprite sheet for the button's screen (4 × 3 cells of 512 px): white shapes with a
soft glow on transparency, in the game's own style.

Cells: 0 rat (clockwork), 1 spider, 2 cat (kitten head), 3 skull, 4 square, 5 triangle,
6 pentagon, 7 hexagon, 8 anchor, 9 smile, 10 title logo (from generate-logo.py), 11 fish.

With --drawn DIR, a drawn icon DIR/icon-<name>.png (or .webp/.jpg; white ink on transparency,
square) replaces the code-drawn one, and DIR/title-logo.* replaces the title
(scripts/import-art.py does this).

Usage: python scripts/generate-sprites.py [--preview out.png] [--drawn art/drawn]
"""
import argparse
import importlib.util
import math
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

HERE = Path(__file__).resolve().parent
SHEET = HERE.parent / 'public' / 'images' / 'sprites.png'
CELL = 512
SS = 4

spec = importlib.util.spec_from_file_location('logo', HERE / 'generate-logo.py')
logo = importlib.util.module_from_spec(spec)
spec.loader.exec_module(logo)


def u(v: float) -> float:
    return v * SS


def canvas() -> tuple[Image.Image, ImageDraw.ImageDraw]:
    mask = Image.new('L', (CELL * SS, CELL * SS), 0)
    return mask, ImageDraw.Draw(mask)


def ellipse(d: ImageDraw.ImageDraw, cx: float, cy: float, rx: float, ry: float, fill: int = 255) -> None:
    d.ellipse((u(cx - rx), u(cy - ry), u(cx + rx), u(cy + ry)), fill=fill)


def poly(d: ImageDraw.ImageDraw, points: list[tuple[float, float]], fill: int = 255) -> None:
    d.polygon([(u(x), u(y)) for x, y in points], fill=fill)


def line(d: ImageDraw.ImageDraw, points: list[tuple[float, float]], width: float, fill: int = 255) -> None:
    d.line([(u(x), u(y)) for x, y in points], fill=fill, width=int(u(width)), joint='curve')
    for x, y in (points[0], points[-1]):
        ellipse(d, x, y, width / 2, width / 2, fill)


def regular(sides: int, r: float, rotation: float = -math.pi / 2) -> list[tuple[float, float]]:
    return [(256 + r * math.cos(rotation + k * 2 * math.pi / sides), 256 + r * math.sin(rotation + k * 2 * math.pi / sides)) for k in range(sides)]


def rat() -> Image.Image:
    m, d = canvas()
    # Beaded tail curling back.
    for k in range(11):
        x = 150 - k * 14
        y = 290 + k * k * 1.3
        ellipse(d, x, y, 13 - k * 0.7, 13 - k * 0.7)
    ellipse(d, 250, 270, 120, 72)  # body
    for x0, x1 in ((180, 160), (210, 225), (300, 290), (330, 345)):
        line(d, [(x0, 320), (x1, 372)], 16)
    ellipse(d, 360, 245, 52, 50)  # head
    poly(d, [(385, 215), (470, 262), (385, 290)])  # snout
    ellipse(d, 340, 190, 30, 38)  # ear
    ellipse(d, 375, 238, 11, 11, 0)  # eye hole
    line(d, [(232, 200), (232, 160)], 9)  # key shaft
    for side in (-1, 1):
        ellipse(d, 232 + side * 26, 145, 24, 17)
        ellipse(d, 232 + side * 26, 145, 12, 7, 0)
    ellipse(d, 268, 270, 8, 70, 0)  # seam band
    return m


def spider() -> Image.Image:
    m, d = canvas()
    line(d, [(256, 0), (256, 150)], 4)
    for side in (-1, 1):
        for k in range(4):
            hip = (256 + side * 30, 270 + k * 8)
            knee = (256 + side * (110 + k * 16), 150 + k * 42)
            ankle = (256 + side * (190 + k * 14), 290 + k * 36)
            foot = (256 + side * (210 + k * 10), 360 + k * 26)
            line(d, [hip, knee, ankle, foot], 13)
    ellipse(d, 256, 205, 78, 88)  # abdomen
    ellipse(d, 256, 292, 50, 42)  # head
    for x, y, r in ((244, 290, 9), (268, 290, 9), (236, 274, 6), (276, 274, 6), (226, 296, 5), (286, 296, 5)):
        ellipse(d, x, y, r, r, 0)
    poly(d, [(240, 325), (252, 325), (246, 360)])
    poly(d, [(260, 325), (272, 325), (266, 360)])
    d.rectangle((u(250), u(150), u(262), u(240)), fill=0)
    d.rectangle((u(222), u(180), u(290), u(192)), fill=0)
    return m


def cat() -> Image.Image:
    m, d = canvas()
    poly(d, [(120, 210), (130, 70), (230, 140)])
    poly(d, [(392, 210), (382, 70), (282, 140)])
    # A fluffy round head: a circle ringed with little tufts.
    ellipse(d, 256, 270, 170, 150)
    for k in range(40):
        a = k / 40 * 2 * math.pi
        x, y = 256 + 170 * math.cos(a), 270 + 150 * math.sin(a)
        tip = (256 + 192 * math.cos(a + 0.04), 270 + 172 * math.sin(a + 0.04))
        n = (-math.sin(a) * 12, math.cos(a) * 12)
        poly(d, [(x + n[0], y + n[1]), tip, (x - n[0], y - n[1])])
    poly(d, [(150, 190), (152, 110), (205, 150)], 0)
    poly(d, [(362, 190), (360, 110), (307, 150)], 0)
    for ex in (190, 322):
        ellipse(d, ex, 260, 46, 52, 0)
        ellipse(d, ex, 260, 26, 34)
        ellipse(d, ex - 12, 244, 10, 10, 0)
    poly(d, [(240, 318), (272, 318), (256, 336)], 0)
    for side in (-1, 1):
        d.arc((u(256 + (side - 1) * 14), u(328), u(256 + (side + 1) * 14), u(356)), 20, 160, fill=0, width=int(u(6)))
        for dy in (-10, 6):
            line(d, [(256 + side * 70, 330 + dy), (256 + side * 160, 318 + dy * 2.2)], 4, 0)
    return m


def skull() -> Image.Image:
    m, d = canvas()
    ellipse(d, 256, 220, 150, 140)
    d.rounded_rectangle((u(166), u(260), u(346), u(390)), radius=int(u(36)), fill=255)
    for ex in (196, 316):
        ellipse(d, ex, 245, 42, 46, 0)
    poly(d, [(256, 290), (236, 330), (276, 330)], 0)
    for k in range(5):
        x = 190 + k * 33
        d.rounded_rectangle((u(x), u(350), u(x + 24), u(400)), radius=int(u(6)), fill=0)
    return m


def shape(points: list[tuple[float, float]]) -> Image.Image:
    m, d = canvas()
    poly(d, points)
    return m


def anchor() -> Image.Image:
    m, d = canvas()
    ellipse(d, 256, 95, 42, 42)
    ellipse(d, 256, 95, 22, 22, 0)
    d.rectangle((u(240), u(130), u(272), u(420)), fill=255)
    d.rounded_rectangle((u(160), u(170), u(352), u(198)), radius=int(u(12)), fill=255)
    d.arc((u(116), u(250), u(396), u(440)), 0, 180, fill=255, width=int(u(30)))
    for side in (-1, 1):
        x = 256 + side * 140
        poly(d, [(x - side * 6, 360), (x + side * 46, 312), (x + side * 24, 380)])
    return m


def smile() -> Image.Image:
    m, d = canvas()
    ellipse(d, 256, 256, 200, 200)
    ellipse(d, 256, 256, 170, 170, 0)
    for k in range(8):
        a = (k + 0.5) / 8 * 2 * math.pi
        ellipse(d, 256 + 185 * math.cos(a), 256 + 185 * math.sin(a), 10, 10, 0)
    ellipse(d, 196, 210, 22, 30)
    ellipse(d, 316, 210, 22, 30)
    d.arc((u(156), u(190), u(356), u(350)), 25, 155, fill=255, width=int(u(22)))
    return m


def fish() -> Image.Image:
    m, d = canvas()
    ellipse(d, 236, 256, 150, 92)
    poly(d, [(360, 256), (460, 176), (440, 256), (460, 336)])
    poly(d, [(200, 170), (270, 120), (290, 175)])
    ellipse(d, 150, 236, 16, 16, 0)
    d.arc((u(170), u(180), u(290), u(332)), 300, 60, fill=0, width=int(u(8)))
    return m


def glow(mask: Image.Image) -> Image.Image:
    mask = mask.resize((CELL, CELL), Image.LANCZOS)
    halo = mask.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.55))
    out = Image.new('RGBA', mask.size, (255, 255, 255, 0))
    out.putalpha(ImageChops.lighter(mask, halo))
    return out


CELL_NAMES = {0: 'rat', 1: 'spider', 2: 'cat', 3: 'skull', 4: 'square', 5: 'triangle', 6: 'pentagon',
              7: 'hexagon', 8: 'anchor', 9: 'smile', 11: 'fish'}


DRAWN_EXTENSIONS = ('.png', '.webp', '.jpg', '.jpeg')


def find_drawn(folder: Path, stem: str) -> Path | None:
    """A drawn file by name, any accepted extension, any letter case."""
    for path in folder.iterdir():
        if path.stem.lower() == stem and path.suffix.lower() in DRAWN_EXTENSIONS:
            return path
    return None


def drawn_mask(path: Path) -> Image.Image:
    """A drawn icon as an ink mask: how white and how opaque each pixel is."""
    image = ImageOps.exif_transpose(Image.open(path))
    if image.mode.startswith('I'):
        image = image.convert('I').point(lambda v: v * (1 / 257)).convert('L')
    image = image.convert('RGBA')
    if image.width != image.height:
        raise SystemExit(f'{path.name}: icons must be square (it is {image.width}×{image.height})')
    luminance = image.convert('L')
    return ImageChops.multiply(luminance, image.getchannel('A'))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--preview', help='also write the sheet on a dark green background to this file')
    parser.add_argument('--drawn', help='folder with drawn icon-<name>.png / title-logo.png to use instead')
    args = parser.parse_args()
    drawn = Path(args.drawn) if args.drawn else None

    cells = {
        0: rat(), 1: spider(), 2: cat(), 3: skull(),
        4: shape(regular(4, 170, -math.pi / 4)), 5: shape(regular(3, 200)), 6: shape(regular(5, 190)), 7: shape(regular(6, 185)),
        8: anchor(), 9: smile(), 11: fish(),
    }
    if drawn is not None:
        for index, name in CELL_NAMES.items():
            path = find_drawn(drawn, f'icon-{name}')
            if path is not None:
                cells[index] = drawn_mask(path)
                print(f'  drawn icon: {path.name}')
    sheet = Image.new('RGBA', (CELL * 4, CELL * 3), (255, 255, 255, 0))
    for index, mask in cells.items():
        sheet.paste(glow(mask), ((index % 4) * CELL, (index // 4) * CELL))
    title_path = find_drawn(drawn, 'title-logo') if drawn is not None else None
    if title_path is not None:
        title = drawn_mask(title_path).resize((CELL, CELL), Image.LANCZOS)
        print(f'  drawn title: {title_path.name}')
    else:
        title = logo.logo_mask(CELL)
    halo = title.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.55))
    title_cell = Image.new('RGBA', (CELL, CELL), (255, 255, 255, 0))
    title_cell.putalpha(ImageChops.lighter(title, halo))
    sheet.paste(title_cell, (2 * CELL, 2 * CELL))
    sheet.save(SHEET, optimize=True)
    print(f'wrote {SHEET}')

    if args.preview:
        bg = Image.new('RGBA', sheet.size, (11, 58, 18, 255))
        bg.alpha_composite(sheet)
        bg.convert('RGB').resize((1024, 768)).save(args.preview)


if __name__ == '__main__':
    main()
