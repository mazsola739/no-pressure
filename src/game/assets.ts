import { loadSounds } from './audio';
import { assetUrl, resources } from './resources';

/**
 * Hand-drawn art that can replace the code-drawn pictures (see docs/ART-BRIEF.md).
 * `scripts/import-art.py` copies the files from art/drawn/ into public/art/ and lists them in
 * public/art/manifest.json; whatever is missing keeps being drawn by code.
 */
export const ART_NAMES = [
  'porthole-ring', 'lamps', 'wall-landscape', 'wall-portrait', 'valve-wheel', 'gauge-face',
  'spider', 'rat-walk-0', 'rat-walk-1', 'rat-walk-2', 'rat-walk-3', 'rat-stand', 'rat-ending',
  'sunrise-landscape', 'sunrise-portrait',
] as const;

export type ArtName = (typeof ART_NAMES)[number];
export type Art = Partial<Record<ArtName, HTMLImageElement>>;

export interface Assets {
  sprites: HTMLImageElement;
  /** The picture on the "jumpscare" card. */
  kitten: HTMLImageElement;
  /** Drawn art that was found; may be empty. */
  art: Art;
}

let assetsPromise: Promise<Assets> | null = null;

/** Loads the font, images, drawn art and sounds once; later calls share the same promise. */
export function loadAssets(): Promise<Assets> {
  assetsPromise ??= (async () => {
    const font = new FontFace(resources.font.name, `url(${assetUrl(resources.font.path)})`);
    document.fonts.add(await font.load());

    const [sprites, kitten, art] = await Promise.all([
      loadImage(assetUrl(resources.sprites)),
      loadImage(assetUrl(resources.kitten)),
      loadArt(),
      loadSounds(),
    ]);

    return { sprites, kitten, art };
  })();

  return assetsPromise;
}

/**
 * Loads the drawn art listed in public/art/manifest.json. With no manifest the result is empty, and
 * a file that fails to load is skipped (with a warning), so the game always starts.
 */
async function loadArt(): Promise<Art> {
  let files: Partial<Record<string, string>>;
  try {
    const response = await fetch(assetUrl(resources.artManifest));
    if (!response.ok) {
      return {};
    }
    files = ((await response.json()) as { files?: Partial<Record<string, string>> }).files ?? {};
  } catch {
    return {};
  }

  const art: Art = {};
  await Promise.all(ART_NAMES.map(async name => {
    const file = files[name];
    if (file === undefined) {
      return;
    }
    try {
      art[name] = await loadImage(assetUrl(file));
    } catch (error) {
      console.warn(`Drawn art "${name}" could not be loaded; using the code-drawn version.`, error);
    }
  }));
  return art;
}

/** Loads an image element. */
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Error loading image "${url}"`));
    image.src = url;
  });
}
