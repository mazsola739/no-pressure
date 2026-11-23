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
  /** How many times the sound may overlap itself (rapid presses, countdown ticks). */
  count: number;
  /** Volume of this sound, 0–1. */
  baseVolume: number;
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
    music__ending: { path: 'music__ending.wav', count: 1, baseVolume: 0.6 },
    music__ingame: { path: 'music__ingame.mp3', count: 1, baseVolume: 0.9 },
    // Loaded but not played at the moment (the spider sound too, below).
    sound__alarm: { path: 'sound__alarm.wav', count: 1, baseVolume: 1 },
    sound__creak: { path: 'sound__creak.wav', count: 1, baseVolume: 0.5 },
    sound__button_press: { path: 'sound__button_press.wav', count: 3, baseVolume: 1 },
    sound__button_release: { path: 'sound__button_release.wav', count: 3, baseVolume: 1 },
    sound__correct: { path: 'sound__correct.wav', count: 1, baseVolume: 0.8 },
    sound__countdown: { path: 'sound__countdown.wav', count: 3, baseVolume: 0.3 },
    sound__flood: { path: 'sound__flood.mp3', count: 1, baseVolume: 0.6 },
    sound__surface: { path: 'sound__surface.wav', count: 1, baseVolume: 1 },
    sound__switch: { path: 'sound__switch.wav', count: 3, baseVolume: 0.7 },
    sound__underwater: { path: 'sound__underwater.wav', count: 1, baseVolume: 1 },
    sound__wrong: { path: 'sound__wrong.wav', count: 1, baseVolume: 1 },
    sound__spider: { path: 'sound__spider.wav', count: 1, baseVolume: 1 },
    sound__scare: { path: 'sound__scare.wav', count: 1, baseVolume: 1 },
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
