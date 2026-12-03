"""
Drawing templates for replacing the code-drawn art with hand-drawn (or AI-made) pictures.

For each asset it writes two PNGs into art/templates/:
  <name>.png         the template to look at: guides and labels on a dark or checker background
  <name>-guides.png  the same guides on transparency, to put on a layer above your drawing

Every measurement comes from the game code (src/game/Stage.ts, draw/scenery.ts,
draw/creatures.ts, puzzles.ts); see docs/ART-BRIEF.md for what each line means.
It also writes art/templates/overview.png, a contact sheet of all templates.

Usage: python scripts/generate-art-templates.py
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'art' / 'templates'
FONT_PATH = ROOT / 'public' / 'fonts' / 'Recursive-SemiBold.ttf'

GEOMETRY = (70, 212, 255, 255)   # shapes to follow
KEEP_OUT = (255, 79, 163, 255)   # leave empty / transparent / code draws here
ANCHOR = (255, 211, 77, 255)     # anchor and pivot points
LABEL = (240, 240, 240, 255)
DARK_BG = (27, 31, 34, 255)


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_PATH), size)


class Template:
    """A pair of images: guides on transparency, and a preview with a background."""

    def __init__(self, name: str, w: int, h: int, transparent_art: bool):
        self.name, self.w, self.h = name, w, h
        self.transparent_art = transparent_art
        self.guides = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.guides)
        self.unit = max(w, h) / 1000  # line widths and text scale with the canvas

    def lw(self, k: float = 1.0) -> int:
        return max(1, round(2.2 * self.unit * k))

    def circle(self, x, y, r, color=GEOMETRY, k=1.0, dashed=False):
        if dashed:
            steps = max(24, int(r / (6 * self.unit)))
            for i in range(0, steps, 2):
                a0, a1 = i / steps * 2 * math.pi, (i + 1) / steps * 2 * math.pi
                self.d.line([(x + r * math.cos(a0), y + r * math.sin(a0)), (x + r * math.cos(a1), y + r * math.sin(a1))], fill=color, width=self.lw(k))
        else:
            self.d.ellipse((x - r, y - r, x + r, y + r), outline=color, width=self.lw(k))

    def ellipse(self, x, y, rx, ry, color=GEOMETRY, k=1.0):
        self.d.ellipse((x - rx, y - ry, x + rx, y + ry), outline=color, width=self.lw(k))

    def line(self, pts, color=GEOMETRY, k=1.0):
        self.d.line(pts, fill=color, width=self.lw(k))

    def rect(self, x0, y0, x1, y1, color=KEEP_OUT, k=1.0, fill=None):
        self.d.rectangle((x0, y0, x1, y1), outline=color, width=self.lw(k), fill=fill)

    def cross(self, x, y, size=None, color=ANCHOR):
        s = size or 14 * self.unit
        self.line([(x - s, y), (x + s, y)], color, 1.3)
        self.line([(x, y - s), (x, y + s)], color, 1.3)
        self.circle(x, y, s * 0.45, color, 1.3)

    def text(self, x, y, s, size=1.0, color=LABEL, anchor='la'):
        f = font(max(10, round(15 * self.unit * size)))
        self.d.text((x, y), s, font=f, fill=color, anchor=anchor, stroke_width=max(1, round(self.unit * 1.2)), stroke_fill=(0, 0, 0, 255))

    def hatch(self, x0, y0, x1, y1, color=KEEP_OUT, step=None, clip_circle=None, invert=False):
        """Diagonal hatching inside a box (optionally only inside / outside a circle)."""
        step = step or 26 * self.unit
        layer = Image.new('RGBA', (self.w, self.h), (0, 0, 0, 0))
        ld = ImageDraw.Draw(layer)
        c = (color[0], color[1], color[2], 90)
        x = x0 - (y1 - y0)
        while x < x1:
            ld.line([(x, y1), (x + (y1 - y0), y0)], fill=c, width=self.lw(0.6))
            x += step
        mask = Image.new('L', (self.w, self.h), 0)
        md = ImageDraw.Draw(mask)
        md.rectangle((x0, y0, x1, y1), fill=255)
        if clip_circle is not None:
            cx, cy, r = clip_circle
            circle_mask = Image.new('L', (self.w, self.h), 255 if invert else 0)
            ImageDraw.Draw(circle_mask).ellipse((cx - r, cy - r, cx + r, cy + r), fill=0 if invert else 255)
            mask = Image.composite(mask, Image.new('L', mask.size, 0), circle_mask)
        self.guides.alpha_composite(Image.composite(layer, Image.new('RGBA', layer.size, (0, 0, 0, 0)), mask))

    def save(self) -> Image.Image:
        OUT.mkdir(parents=True, exist_ok=True)
        self.guides.save(OUT / f'{self.name}-guides.png', optimize=True)
        if self.transparent_art:
            tile = max(8, int(16 * self.unit))
            bg = Image.new('RGBA', (self.w, self.h), (40, 44, 48, 255))
            bd = ImageDraw.Draw(bg)
            for yy in range(0, self.h, tile):
                for xx in range((yy // tile) % 2 * tile, self.w, tile * 2):
                    bd.rectangle((xx, yy, xx + tile - 1, yy + tile - 1), fill=(52, 57, 62, 255))
        else:
            bg = Image.new('RGBA', (self.w, self.h), DARK_BG)
        bg.alpha_composite(self.guides)
        bg.convert('RGB').save(OUT / f'{self.name}.png', optimize=True)
        return bg


def legend(t: Template, x, y, lines, size=1.0):
    for i, (color, s) in enumerate(lines):
        yy = y + i * 24 * t.unit * size
        t.d.rectangle((x, yy + 4 * t.unit, x + 14 * t.unit * size, yy + 18 * t.unit * size), fill=color)
        t.text(x + 22 * t.unit * size, yy, s, size)


# ---------------------------------------------------------------- the templates

def porthole_ring() -> Template:
    """The bronze ring around the button. 2048 px canvas, ring outer edge = canvas edge (1 r = 1024 px)."""
    t = Template('porthole-ring_2048', 2048, 2048, True)
    c, r = 1024, 1024
    t.hatch(0, 0, 2048, 2048, clip_circle=(c, c, 0.57 * r))
    t.circle(c, c, r * 0.999, GEOMETRY, 1.6)
    t.circle(c, c, 0.57 * r, KEEP_OUT, 1.6)
    t.circle(c, c, 0.535 * r, KEEP_OUT, 1, dashed=True)
    t.circle(c, c, 0.725 * r, GEOMETRY, 0.6, dashed=True)
    for i in range(24):
        a = math.radians(i * 15)
        x, y = c - math.sin(a) * 0.725 * r, c - math.cos(a) * 0.725 * r
        t.circle(x, y, 0.05 * r, GEOMETRY, 0.9)
        t.circle(x, y, 0.032 * r, KEEP_OUT, 0.7, dashed=True)
        if i in (0, 1, 2, 6, 12, 18):
            t.text(x, y - 0.075 * r, str(i), 0.9, anchor='ms')
    for i in range(8):
        a = math.radians((i + 0.5) * 45)
        x, y = c + math.sin(a) * 0.86 * r, c - math.cos(a) * 0.86 * r
        pts = [(x + math.cos(a + k * math.pi / 3) * 0.038 * r, y + math.sin(a + k * math.pi / 3) * 0.038 * r) for k in range(7)]
        t.line(pts, ANCHOR, 1.0)
    t.cross(c, c, 30)
    t.text(c, c - 0.45 * r, 'CLEAR CENTRE', 2.0, KEEP_OUT, 'mm')
    t.text(c, c - 0.36 * r, '(the code draws the button and its screen)', 1.1, LABEL, 'mm')
    t.text(c, c + 0.40 * r, 'ring: from 0.57 r to 1.0 r, opaque', 1.3, GEOMETRY, 'mm')
    t.text(c, c + 0.47 * r, '24 lamp sockets on the 0.725 r circle (0 = top, counter-clockwise)', 1.0, LABEL, 'mm')
    t.text(c, c + 0.52 * r, '8 bolts on the 0.86 r circle, every 45° from 22.5°', 1.0, LABEL, 'mm')
    legend(t, 30, 30, [(GEOMETRY, 'draw to this'), (KEEP_OUT, 'leave empty / drawn by the code'), (ANCHOR, 'bolts, centre')], 1.4)
    t.text(2018, 2018, 'light from the top left • 1 r = 1024 px', 1.1, LABEL, 'rd')
    return t


def lamp_strip() -> Template:
    """Optional: the glass lamps in three states, 3 cells of 128 px."""
    t = Template('lamps_384x128', 384, 128, True)
    for i, label in enumerate(['OFF', 'ON (green)', 'ALARM (red)']):
        x = i * 128 + 64
        t.rect(i * 128, 0, i * 128 + 127, 127, GEOMETRY, 0.4)
        t.circle(x, 64, 62, GEOMETRY, 1.0)
        t.cross(x, 64, 8)
        t.text(x, 122, label, 1.0, LABEL, 'ms')
    return t


def wall(landscape: bool) -> Template:
    """The wall painting behind the button, for one screen shape."""
    w, h = (1920, 1080) if landscape else (1080, 1920)
    t = Template(f'wall-{"landscape" if landscape else "portrait"}_{w}x{h}', w, h, False)
    r = min(w * 0.42, h * 0.36)
    cx, cy = w / 2, h * 0.47
    thick = r * 0.13
    top_pipe = h * 0.09
    low_pipe = top_pipe + thick * 1.35
    vx = max(r * 0.35, w * 0.08)
    wheel_r = r * 0.2
    beside = vx + wheel_r * 1.3 < w / 2 - r * 1.05
    wheel_y = h * 0.52 if beside else min(h * 0.8, h * 0.47 + r * 1.2)
    # As wallFeatures() in src/game/layout.ts. Its extra rule for near-square screens (gauge
    # pushed clear of the ring) never applies at these two painting sizes.
    gx = w - max(r * 0.4, w * 0.1)
    gy = h * 0.3 if cx + r * 1.2 < gx else max(h * 0.2, cy - r * 1.35)
    floor = h * 0.88

    # The porthole and its shadow cover the middle.
    t.hatch(0, 0, w, h, clip_circle=(cx, cy, r))
    t.circle(cx, cy, r, KEEP_OUT, 1.6)
    t.circle(cx + 0.04 * r, cy + 0.08 * r, 1.28 * r, KEEP_OUT, 0.8, dashed=True)
    t.text(cx, cy - 0.1 * r, 'THE PORTHOLE GOES HERE', 1.8, KEEP_OUT, 'mm')
    t.text(cx, cy + 0.05 * r, 'keep plain plating under it (its shadow reaches the dashed circle)', 1.0, LABEL, 'mm')
    # Pipes and floor (painted into the wall).
    for y, th in ((top_pipe, thick), (low_pipe, thick * 0.6)):
        t.rect(0, y - th / 2, w, y + th / 2, GEOMETRY, 1.0)
    t.text(12, top_pipe - thick / 2 - 4, 'pipes (paint them into the wall)', 1.0, GEOMETRY, 'ls')
    drip_y = low_pipe + r * 0.045  # Stage.drawDrips: drops form just under the lower pipe
    t.line([(0, drip_y), (w, drip_y)], ANCHOR, 0.6)
    t.text(w - 12, drip_y + 6, 'water drips from here (drawn by the code)', 0.9, ANCHOR, 'ra')
    t.rect(vx - thick * 0.4, top_pipe, vx + thick * 0.4, floor, GEOMETRY, 1.0)
    t.line([(0, floor), (w, floor)], GEOMETRY, 1.4)
    t.text(12, floor + 8, 'floor (grating) from here down • the rat runs across here', 1.0, GEOMETRY, 'la')
    # Separate pieces the code places.
    t.circle(vx, wheel_y, r * 0.25, KEEP_OUT, 1.2)
    # Both pieces sit near the edges, so their labels hug the edges to stay on the canvas.
    lx, la = 12, 'la'
    t.text(lx, wheel_y + r * 0.3, 'valve wheel goes here', 1.0, KEEP_OUT, la)
    t.text(lx, wheel_y + r * 0.3 + 20 * t.unit, '(separate picture)', 0.9, LABEL, la)
    t.circle(gx, gy, r * 0.25, KEEP_OUT, 1.2)
    rx, ra = w - 12, 'ra'
    t.text(rx, gy + r * 0.3, 'pressure gauge goes here', 1.0, KEEP_OUT, ra)
    t.text(rx, gy + r * 0.3 + 20 * t.unit, '(separate picture)', 0.9, LABEL, ra)
    footer = [f'{w}×{h} (draw it at 2×: {2 * w}×{2 * h})', 'light from the top left • dark, rusty steel']
    if landscape:
        footer = [' • '.join(footer)]
    for i, line in enumerate(reversed(footer)):
        t.text(w / 2, h - 14 - i * 26 * t.unit, line, 1.0, LABEL, 'ms')
    return t


def gauge_face() -> Template:
    """The pressure gauge's rim and face (the needle is drawn by the code)."""
    t = Template('gauge-face_512', 512, 512, True)
    c, rg = 256, 230
    t.circle(c, c, rg, GEOMETRY, 1.4)
    t.circle(c, c, 0.82 * rg, GEOMETRY, 1.0)
    for k in range(11):
        a = math.radians(135 + k * 27)
        inner = 0.56 if k % 5 == 0 else 0.64
        t.line([(c + math.cos(a) * rg * inner, c + math.sin(a) * rg * inner), (c + math.cos(a) * rg * 0.74, c + math.sin(a) * rg * 0.74)], GEOMETRY, 1.0)
    # Red zone 0.8–1.0 of the scale.
    for k in range(20):
        a0 = math.radians(135 + 216 + k * 54 / 20)
        a1 = math.radians(135 + 216 + (k + 1) * 54 / 20)
        t.line([(c + math.cos(a0) * rg * 0.69, c + math.sin(a0) * rg * 0.69), (c + math.cos(a1) * rg * 0.69, c + math.sin(a1) * rg * 0.69)], (255, 60, 40, 255), 3.0)
    t.circle(c, c, 0.65 * rg, KEEP_OUT, 0.7, dashed=True)
    t.cross(c, c, 12)
    t.text(c, c + 0.35 * rg, 'needle: drawn by the code', 0.95, KEEP_OUT, 'mm')
    t.text(c, c + 0.47 * rg, 'scale from 135° to 405° • red: 0.8–1.0', 0.85, LABEL, 'mm')
    return t


def valve_wheel() -> Template:
    t = Template('valve-wheel_512', 512, 512, True)
    c = 256
    t.circle(c, c, 217.5, GEOMETRY, 1.0)
    t.circle(c, c, 182.5, GEOMETRY, 1.0)
    t.circle(c, c, 40, GEOMETRY, 1.0)
    for k in range(5):
        a = math.radians(k * 72)
        t.line([(c, c), (c + math.cos(a) * 200, c + math.sin(a) * 200)], GEOMETRY, 2.0)
    t.text(c, 24, 'EXACTLY 5 SPOKES!', 1.6, KEEP_OUT, 'ma')
    t.text(c, 488, '(a puzzle makes players count them)', 1.0, LABEL, 'ms')
    return t


def spider() -> Template:
    """The spider, front view, hanging. 800 px = s; anchor = body centre."""
    t = Template('spider_2000x1360', 2000, 1360, True)
    ax, ay, s = 1000, 680, 800
    t.rect(ax - 1.12 * s, ay - 0.68 * s, ax + 1.12 * s, ay + 0.68 * s, GEOMETRY, 0.6)
    t.ellipse(ax, ay - 0.32 * s, 0.32 * s, 0.36 * s, GEOMETRY, 1.0)
    t.ellipse(ax, ay + 0.02 * s, 0.2 * s, 0.17 * s, GEOMETRY, 1.0)
    t.line([(ax, ay - 0.5 * s), (ax, 0)], KEEP_OUT, 1.0)
    t.text(ax + 16, 30, 'thread: drawn by the code', 1.0, KEEP_OUT, 'la')
    for side in (-1, 1):
        for k in range(4):
            hip = (ax + side * 0.12 * s, ay + (-0.02 + k * 0.03) * s)
            knee = (ax + side * (0.42 + k * 0.06) * s, ay + (-0.62 + k * 0.16) * s)
            ankle = (ax + side * (0.78 + k * 0.08) * s, ay + (0.05 + k * 0.14) * s)
            foot = (ax + side * (0.88 + k * 0.08) * s, ay + (0.32 + k * 0.12) * s)
            t.line([hip, knee, ankle, foot], GEOMETRY, 0.8)
    t.cross(ax, ay, 26)
    t.text(ax + 40, ay + 30, 'body centre (anchor point)', 1.2, ANCHOR, 'la')
    t.text(1000, 1340, 'front view, symmetrical • 8 amber eyes • the code swings and lowers it', 1.1, LABEL, 'ms')
    return t


def rat_walk() -> Template:
    """One frame of the walking clockwork rat, side view facing right. 400 px = s."""
    t = Template('rat-walk-frame_1200x600', 1200, 600, True)
    ax, ay, s = 680, 460, 400
    t.line([(0, ay), (1200, ay)], ANCHOR, 1.0)
    t.text(10, ay + 8, 'ground (the middle of the feet touches it)', 0.9, ANCHOR, 'la')
    t.ellipse(ax, ay - 0.42 * s, 0.52 * s, 0.3 * s, GEOMETRY, 1.0)
    t.circle(ax + 0.52 * s, ay - 0.5 * s, 0.2 * s, GEOMETRY, 1.0)
    t.line([(ax + 0.6 * s, ay - 0.65 * s), (ax + 0.97 * s, ay - 0.45 * s), (ax + 0.6 * s, ay - 0.33 * s)], GEOMETRY, 1.0)
    for k in range(15):
        px, py = ax - 0.5 * s - k * 0.075 * s, ay - 0.3 * s + k * k * 0.0025 * s
        t.circle(px, py, (0.06 - k * 0.0032) * s, GEOMETRY, 0.6)
    t.line([(ax - 0.08 * s, ay - 0.7 * s), (ax - 0.08 * s, ay - 0.86 * s)], GEOMETRY, 1.0)
    t.ellipse(ax - 0.08 * s, ay - 0.92 * s, 0.11 * s, 0.07 * s, GEOMETRY, 0.8)
    t.cross(ax, ay, 14)
    t.cross(ax - 0.3 * s, ay, 10, KEEP_OUT)
    t.text(ax + 16, ay + 26, 'anchor point: under the middle of the body', 0.95, ANCHOR, 'la')
    t.text(ax - 0.3 * s - 10, ay + 26, 'hind foot', 0.9, KEEP_OUT, 'ra')
    t.text(600, 28, 'faces RIGHT • 4 walking frames (legs shifted) • the key may be a separate drawing', 1.0, LABEL, 'ma')
    return t


def rat_stand() -> Template:
    """The rat rearing on its hind legs (on the porthole rim), facing right. 400 px = s."""
    t = Template('rat-stand_640x1120', 640, 1120, True)
    ax, ay, s = 460, 620, 400
    # The code's rearing pose: the walking outline turned up by 0.85 × 1.05 rad about the hind feet.
    theta = -0.85 * 1.05
    px, py = ax - 0.3 * s, ay

    def turn(x, y):
        dx, dy = x - px, y - py
        return (px + dx * math.cos(theta) - dy * math.sin(theta), py + dx * math.sin(theta) + dy * math.cos(theta))

    def turned_ellipse(cx, cy, rx, ry, k=1.0):
        pts = [turn(cx + rx * math.cos(a / 40 * 2 * math.pi), cy + ry * math.sin(a / 40 * 2 * math.pi)) for a in range(41)]
        t.line(pts, GEOMETRY, k)

    turned_ellipse(ax, ay - 0.42 * s, 0.52 * s, 0.3 * s)
    turned_ellipse(ax + 0.52 * s, ay - 0.5 * s, 0.2 * s, 0.2 * s)
    t.line([turn(ax + 0.6 * s, ay - 0.65 * s), turn(ax + 0.97 * s, ay - 0.45 * s), turn(ax + 0.6 * s, ay - 0.33 * s)], GEOMETRY, 1.0)
    turned_ellipse(ax - 0.08 * s, ay - 0.92 * s, 0.11 * s, 0.07 * s, 0.8)
    for k in range(15):
        bx, by = turn(ax - 0.5 * s - k * 0.075 * s, ay - 0.3 * s + k * k * 0.0025 * s)
        t.circle(bx, by, (0.06 - k * 0.0032) * s, GEOMETRY, 0.6)
    t.line([(0, ay), (640, ay)], ANCHOR, 1.0)
    t.cross(ax, ay, 12)
    t.cross(ax - 0.3 * s, ay, 10, KEEP_OUT)
    t.text(ax - 0.3 * s, ay + 22, 'stands here (hind feet)', 0.95, KEEP_OUT, 'ma')
    t.rect(ax - 1.15 * s, ay - 1.55 * s, ax + 0.45 * s, ay + 1.25 * s, GEOMETRY, 0.6)
    t.text(320, 24, 'on its hind legs, sniffing • faces RIGHT', 1.0, LABEL, 'ma')
    t.text(320, 1100, '(the code mirrors it to face the button)', 0.9, LABEL, 'ms')
    return t


def outside(landscape: bool) -> Template:
    """The sunrise sea seen from the open hatch (the escape ending)."""
    w, h = (1920, 1080) if landscape else (1080, 1920)
    t = Template(f'sunrise-{"landscape" if landscape else "portrait"}_{w}x{h}', w, h, False)
    horizon = h * 0.6
    t.line([(0, horizon), (w, horizon)], GEOMETRY, 1.4)
    t.text(12, horizon - 8, 'horizon (0.6 h)', 1.0, GEOMETRY, 'ls')
    t.circle(w * 0.32, horizon - h * 0.06, h * 0.05, ANCHOR, 1.2)
    t.text(w * 0.32, horizon - h * 0.06 - h * 0.05 - 8, 'sun', 1.0, ANCHOR, 'ms')
    t.ellipse(w / 2, h * 1.25, w * 0.75, h * 0.45, GEOMETRY, 1.4)
    t.text(w / 2, h * 0.8 + 30 * t.unit, 'the bronze rim of the open hatch', 1.1, GEOMETRY, 'ma')
    seat_x = w * 0.66
    r = min(w * 0.42, h * 0.36)
    # Stage.drawOutside: the rat's anchor sits 0.05 r below the rim surface once it has climbed up.
    seat_y = h * 1.25 - h * 0.45 * math.sqrt(1 - ((seat_x - w / 2) / (w * 0.75)) ** 2) + r * 0.05
    t.cross(seat_x, seat_y, 14)
    t.text(seat_x + 18, seat_y - 18, 'the rat sits here', 1.0, ANCHOR, 'ls')
    t.rect(w * 0.18, h * 0.12, w * 0.82, h * 0.12 + (0.33 if landscape else 0.2) * h, KEEP_OUT, 1.0)
    t.text(w / 2, h * 0.12 + 10, '"THE END" goes here:', 1.0, KEEP_OUT, 'ma')
    t.text(w / 2, h * 0.12 + 10 + 26 * t.unit, 'keep it calm, no bright spots', 1.0, KEEP_OUT, 'ma')
    footer = [f'{w}×{h} (draw it at 2×)', 'the code adds the glitter and the moving clouds']
    if landscape:
        footer = [' • '.join(footer)]
    for i, line in enumerate(reversed(footer)):
        t.text(w / 2, h - 12 - i * 26 * t.unit, line, 1.0, LABEL, 'ms')
    return t


def screen_icon() -> Template:
    """One icon for the button's screen: white on transparent, 2048 px."""
    t = Template('screen-icon_2048', 2048, 2048, True)
    c = 1024
    t.circle(c, c, 820, GEOMETRY, 1.2)
    t.cross(c, c, 40)
    t.text(c, 120, 'WHITE silhouette, transparent background, centred', 2.0, LABEL, 'ma')
    t.text(c, 200, 'stay inside the circle • bold shapes (shown very small)', 1.2, LABEL, 'ma')
    t.text(c, 1930, 'icons: skull, kitten head, fish, anchor, smile, triangle, square, pentagon, hexagon, (rat, spider)', 1.0, LABEL, 'ms')
    return t


def title_logo() -> Template:
    """The title logo on the button's screen, with the spot the game writes "press" into."""
    t = Template('title-logo_2048', 2048, 2048, True)
    c = 1024
    t.circle(c, c, 1024 * 0.95, GEOMETRY, 1.0)
    t.rect(704, 1680, 1344, 1904, KEEP_OUT, 1.6)
    t.hatch(704, 1680, 1344, 1904)
    t.text(c, 1792, 'LEAVE EMPTY: the game writes PRESS here', 1.4, KEEP_OUT, 'mm')
    t.text(c, 140, 'NO PRESSURE • white, transparent background', 2.0, LABEL, 'ma')
    t.text(c, 220, '"it\'s just a button. what could go wrong?"', 1.3, LABEL, 'ma')
    return t


def main() -> None:
    builders = [
        porthole_ring, lamp_strip, lambda: wall(True), lambda: wall(False), gauge_face, valve_wheel,
        spider, rat_walk, rat_stand, lambda: outside(True), lambda: outside(False), screen_icon, title_logo,
    ]
    previews = []
    for build in builders:
        t = build()
        previews.append((t.name, t.save()))
        print('wrote', t.name)

    # Contact sheet.
    cell_w, cell_h, cols = 480, 340, 4
    rows = math.ceil(len(previews) / cols)
    sheet = Image.new('RGB', (cols * cell_w, rows * cell_h), (14, 16, 18))
    sd = ImageDraw.Draw(sheet)
    f = font(17)
    for i, (name, img) in enumerate(previews):
        x, y = (i % cols) * cell_w, (i // cols) * cell_h
        thumb = img.convert('RGB')
        thumb.thumbnail((cell_w - 20, cell_h - 50))
        sheet.paste(thumb, (x + (cell_w - thumb.width) // 2, y + 10))
        sd.text((x + cell_w / 2, y + cell_h - 14), name, font=f, fill=(220, 220, 220), anchor='ms')
    sheet.save(OUT / 'overview.png', optimize=True)
    print('wrote overview')


if __name__ == '__main__':
    main()
