/**
 * Game settings and the list of files to load.
 */

export const config = {
  audio: {
    mute: false,
    /** Global volume, multiplied with each sound's base volume. */
    volume: 1,
  },
  /** Longest step the game takes in one frame (s), so a stalled tab doesn't skip whole steps. */
  maxTimestep: 0.1,
} as const;

/**
 * Shown under "THE END": the author's link (hidden while `url` is empty) and a short about text.
 * The game's inspiration is credited in README.md.
 */
export const credits = {
  label: 'made by',
  name: 'mazsola739',
  url: 'https://mazsola739.github.io/mazsola739/',
  about: 'A one-button puzzle game about keeping your nerve while the sea comes in.',
};

export interface SoundInfo {
  /** File name under public/sounds/. */
  path: string;
  /** Number of parallel instances, so rapid presses can overlap. */
  count: number;
  /** Volume of this sound, 0–1 (the browser can't go above 1). */
  baseVolume: number;
  /** MIME type. */
  type: string;
}

/** Everything loaded before the game starts (paths are relative to public/). */
export const resources = {
  /** Recursive (SIL Open Font License), used on the button's screen and in the UI. */
  font: {
    name: 'DefaultFont',
    path: 'fonts/Recursive-SemiBold.ttf',
  },
  sprites: 'images/sprites.png',
  kitten: 'images/kitten.jpg',
  /** Written by scripts/import-art.py; lists the drawn art in public/art/. Missing = no drawn art. */
  artManifest: 'art/manifest.json',
  sounds: {
    music__ending: { path: 'music__ending.wav', count: 1, baseVolume: 0.6, type: 'audio/wav' },
    music__ingame: { path: 'music__ingame.mp3', count: 1, baseVolume: 0.9, type: 'audio/mp3' },
    // Loaded but not played at the moment.
    sound__alarm: { path: 'sound__alarm.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
    sound__creak: { path: 'sound__creak.wav', count: 1, baseVolume: 0.5, type: 'audio/wav' },
    sound__button_press: { path: 'sound__button_press.wav', count: 3, baseVolume: 1, type: 'audio/wav' },
    sound__button_release: { path: 'sound__button_release.wav', count: 3, baseVolume: 1, type: 'audio/wav' },
    sound__correct: { path: 'sound__correct.wav', count: 1, baseVolume: 0.8, type: 'audio/wav' },
    sound__countdown: { path: 'sound__countdown.wav', count: 3, baseVolume: 0.3, type: 'audio/wav' },
    sound__flood: { path: 'sound__flood.mp3', count: 1, baseVolume: 0.6, type: 'audio/mp3' },
    sound__surface: { path: 'sound__surface.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
    sound__switch: { path: 'sound__switch.wav', count: 3, baseVolume: 0.7, type: 'audio/wav' },
    sound__underwater: { path: 'sound__underwater.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
    sound__wrong: { path: 'sound__wrong.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
    sound__spider: { path: 'sound__spider.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
    sound__scare: { path: 'sound__scare.wav', count: 1, baseVolume: 1, type: 'audio/wav' },
  },
} satisfies {
  font: { name: string; path: string };
  sprites: string;
  kitten: string;
  artManifest: string;
  sounds: Record<string, SoundInfo>;
};

export type SoundName = keyof typeof resources.sounds;

export const assetUrl = (path: string): string => `${import.meta.env.BASE_URL}${path}`;
