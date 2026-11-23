"""
Prepares the jumpscare picture from art/kitten-source.webp (the furry kitten with a transparent
background): centres it on black with a soft glow, in the proportions of the card it is shown on,
and writes art/kitten.jpg. Put it into the model with
    python scripts/replace-model-image.py cat art/kitten.jpg

Usage: python scripts/prepare-kitten.py
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ART = Path(__file__).resolve().parent.parent / 'art'
SOURCE = ART / 'kitten-source.webp'
OUT = ART / 'kitten.jpg'
W, H = 1024, 1112  # the card's proportions (512 × 556)
MARGIN = 0.05


def main() -> None:
    kitten = Image.open(SOURCE).convert('RGBA')
    # Crop to the clearly visible part; the source has faint, almost transparent specks further out.
    kitten = kitten.crop(kitten.getchannel('A').point(lambda v: 255 if v > 40 else 0).getbbox())

    scale = min(W * (1 - 2 * MARGIN) / kitten.width, H * (1 - 2 * MARGIN) / kitten.height)
    kitten = kitten.resize((round(kitten.width * scale), round(kitten.height * scale)), Image.LANCZOS)
    offset = ((W - kitten.width) // 2, H - kitten.height - round(H * MARGIN * 0.4))

    alpha = Image.new('L', (W, H), 0)
    alpha.paste(kitten.getchannel('A'), offset)

    # A soft pinkish-white halo around the silhouette, on black.
    glow = alpha.filter(ImageFilter.GaussianBlur(28)).point(lambda v: int(v * 0.65))
    out = Image.new('RGB', (W, H), (0, 0, 0))
    out.paste(Image.new('RGB', (W, H), (250, 232, 245)), (0, 0), ImageChops.subtract(glow, alpha))
    out.paste(kitten.convert('RGB'), offset, kitten.getchannel('A'))
    out.save(OUT, quality=90, optimize=True)
    print(f'wrote {OUT} ({W}x{H})')


if __name__ == '__main__':
    main()
