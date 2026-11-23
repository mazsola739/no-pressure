import { loadSounds } from './audio';
import { assetUrl, resources } from './resources';

export interface Assets {
  sprites: HTMLImageElement;
  /** The picture on the "jumpscare" card. */
  kitten: HTMLImageElement;
}

let assetsPromise: Promise<Assets> | null = null;

/** Loads the font, images and sounds once; later calls share the same promise. */
export function loadAssets(): Promise<Assets> {
  assetsPromise ??= (async () => {
    const font = new FontFace(resources.font.name, `url(${assetUrl(resources.font.path)})`);
    document.fonts.add(await font.load());

    const [sprites, kitten] = await Promise.all([
      loadImage(assetUrl(resources.sprites)),
      loadImage(assetUrl(resources.kitten)),
      loadSounds(),
    ]);

    return { sprites, kitten };
  })();

  return assetsPromise;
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
