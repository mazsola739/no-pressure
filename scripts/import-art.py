"""
Brings drawn art into the game.

Reads the pictures in art/drawn/ (named as in docs/ART-BRIEF.md, as .png, .jpg or .webp), checks
their proportions, converts them to WebP in public/art/ and writes public/art/manifest.json, which
the game reads at start-up. Anything not there keeps being drawn by code.

Screen icons (art/drawn/icon-<name>.png) and the title logo (art/drawn/title-logo.png) go into the
sprite sheet instead, by running scripts/generate-sprites.py.

Usage: python scripts/import-art.py [--from DIR]   (default DIR: art/drawn)
"""
import argparse
import io
import json
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageCms, ImageOps

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'art'
EXTENSIONS = ('.png', '.webp', '.jpg', '.jpeg')

# name: (full drawing size, has transparency, exact size required)
ASSETS: dict[str, tuple[tuple[int, int], bool, bool]] = {
    'porthole-ring': ((2048, 2048), True, False),
    'lamps': ((384, 128), True, True),  # the game cuts it into 128 px cells
    'wall-landscape': ((3840, 2160), False, False),
    'wall-portrait': ((2160, 3840), False, False),
    'valve-wheel': ((512, 512), True, False),
    'gauge-face': ((512, 512), True, False),
    'spider': ((2000, 1360), True, False),
    'rat-walk-0': ((1200, 600), True, False),
    'rat-walk-1': ((1200, 600), True, False),
    'rat-walk-2': ((1200, 600), True, False),
    'rat-walk-3': ((1200, 600), True, False),
    'rat-stand': ((640, 1120), True, False),
    'rat-ending': ((1000, 820), True, False),
    'sunrise-landscape': ((3840, 2160), False, False),
    'sunrise-portrait': ((2160, 3840), False, False),
}
SPRITE_INPUTS = ('icon-', 'title-logo')


def find(folder: Path, name: str) -> Path | None:
    """The drawn file for `name`, any of the accepted extensions, in any letter case."""
    if not folder.exists():
        return None
    for path in folder.iterdir():
        if path.stem.lower() == name and path.suffix.lower() in EXTENSIONS:
            return path
    return None


def load(path: Path) -> Image.Image:
    """Opens a picture the way a viewer shows it: EXIF rotation applied, 16-bit scaled to 8-bit,
    colours converted to sRGB from an embedded profile, as RGB or RGBA."""
    image = ImageOps.exif_transpose(Image.open(path))
    if image.mode.startswith('I'):
        image = image.convert('I').point(lambda v: v * (1 / 257)).convert('L')
    has_alpha = image.mode in ('RGBA', 'LA', 'PA') or 'transparency' in image.info
    target = 'RGBA' if has_alpha else 'RGB'
    icc = image.info.get('icc_profile')
    if icc and image.mode in ('RGB', 'RGBA', 'CMYK'):
        try:
            return ImageCms.profileToProfile(
                image, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile('sRGB'), outputMode=target,
            )
        except ImageCms.PyCMSError as error:
            print(f'  warning: {path.name}: could not read its colour profile ({error}); colours may be off')
    return image.convert(target)


def prepare(path: Path, size: tuple[int, int], transparent: bool, exact: bool) -> Image.Image:
    """Checks a drawn picture and returns it ready to save (exits with a message if it doesn't fit)."""
    image = load(path)
    w, h = image.size
    want = size[0] / size[1]
    if abs(w / h - want) > 0.015 * want:
        raise SystemExit(f'{path.name}: is {w}×{h}, but must have the proportions of {size[0]}×{size[1]} (see docs/ART-BRIEF.md)')
    if transparent and image.mode != 'RGBA':
        print(f'  warning: {path.name} has no transparency; it will cover what is behind it as a rectangle')
    if exact or w > size[0]:
        image = image.resize(size, Image.LANCZOS)
    elif w < size[0] / 2:
        print(f'  note: {path.name} is only {w}×{h}; it will look soft (drawing size is {size[0]}×{size[1]})')
    return image.convert('RGBA' if transparent else 'RGB')


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('--from', dest='source', default=str(ROOT / 'art' / 'drawn'))
    args = parser.parse_args()
    source = Path(args.source)

    # Check and convert everything first, so a bad file never leaves the game half-updated.
    prepared: dict[str, tuple[Path, Image.Image, bool]] = {}
    for name, (size, transparent, exact) in ASSETS.items():
        path = find(source, name)
        if path is not None:
            prepared[name] = (path, prepare(path, size, transparent, exact), exact)

    if OUT.exists():
        shutil.rmtree(OUT)
    files: dict[str, str] = {}
    if prepared:
        OUT.mkdir(parents=True)
        for name, (path, image, exact) in prepared.items():
            out = OUT / f'{name}.webp'
            image.save(out, 'WEBP', quality=90, method=6, lossless=exact)
            files[name] = f'art/{out.name}'
            print(f'  {name}: {path.name} -> public/{files[name]}')
        (OUT / 'manifest.json').write_text(json.dumps({'files': files}, indent=2) + '\n', encoding='utf-8')
        print(f'wrote public/art/manifest.json ({len(files)} pictures)')
    else:
        print('no drawn pictures found; the game keeps drawing them in code')

    # Always rebuild the sprite sheet, so removed icons go back to the code-drawn ones.
    command = [sys.executable, str(ROOT / 'scripts' / 'generate-sprites.py')]
    if source.exists() and any(p.stem.lower().startswith(SPRITE_INPUTS) for p in source.iterdir()):
        command += ['--drawn', str(source)]
    subprocess.run(command, check=True)


if __name__ == '__main__':
    main()
