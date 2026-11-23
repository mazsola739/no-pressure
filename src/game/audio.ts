/**
 * Sound playback with plain HTMLAudioElements.
 *
 * Every sound is fetched once into a blob URL. Each sound gets a small pool of audio elements
 * (`count` in resources.ts), used round robin, so a sound can overlap itself (rapid presses,
 * countdown ticks). A tag names one playing instance, so it can be stopped later (the music, the
 * flood, the underwater drone).
 */
import { assetUrl, config, resources, type SoundName } from './resources';

interface Sound {
  /** The pool of elements that play this sound. */
  instances: HTMLAudioElement[];
  /** Which element of the pool plays next. */
  nextInstance: number;
  baseVolume: number;
}

/** Tags identify a single playing instance so it can be stopped later. */
export type AudioTag = 'music' | 'flood' | 'underwater';

const sounds = new Map<SoundName, Sound>();
const tagInstance = new Map<AudioTag, HTMLAudioElement>();

let loadPromise: Promise<void> | null = null;

/** Downloads every sound listed in resources.ts and prepares its pool; runs once and is shared. */
export function loadSounds(): Promise<void> {
  loadPromise ??= Promise.all(
    (Object.keys(resources.sounds) as SoundName[]).map(async name => {
      const info = resources.sounds[name];
      const url = assetUrl(`sounds/${info.path}`);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Error loading sound file "${url}": ${response.statusText}`);
      }
      const objectUrl = URL.createObjectURL(await response.blob());

      sounds.set(name, {
        instances: Array.from({ length: info.count }, () => {
          const source = document.createElement('source');
          source.src = objectUrl;
          source.type = info.type;

          const audio = new Audio();
          audio.appendChild(source);
          audio.load();
          return audio;
        }),
        nextInstance: 0,
        baseVolume: info.baseVolume,
      });
    }),
  ).then(() => undefined);

  return loadPromise;
}

export interface PlayOptions {
  /** Multiplied with the sound's base volume and the global volume. */
  volume?: number;
  loop?: boolean;
  /** Restart the instance if it is already playing. */
  restart?: boolean;
  /** Remember this instance under a tag (stopping whatever played under it before). */
  tag?: AudioTag;
}

/** Plays a sound on the next element of its pool. */
export function play(name: SoundName, { volume = 1, loop = false, restart = true, tag }: PlayOptions = {}): void {
  if (config.audio.mute) {
    return;
  }

  const sound = sounds.get(name);
  if (sound === undefined) {
    throw new Error(`Sound "${name}" does not exist`);
  }

  const instance = sound.instances[sound.nextInstance];
  sound.nextInstance = (sound.nextInstance + 1) % sound.instances.length;

  if (tag !== undefined) {
    const oldInstance = tagInstance.get(tag);
    if (oldInstance !== undefined && oldInstance !== instance) {
      oldInstance.pause();
    }
    tagInstance.set(tag, instance);
  }

  instance.volume = Math.max(0, Math.min(1, volume * sound.baseVolume * config.audio.volume));
  instance.loop = loop;

  if (instance.paused || restart) {
    if (instance.currentTime !== 0) {
      instance.currentTime = 0;
    }
    // Rejects if the browser has not been unlocked by a user gesture yet; that is fine to ignore.
    instance.play().catch(() => {});
  }
}

/** Stops the instance playing under `tag`, if any. */
export function stop(tag: AudioTag): void {
  tagInstance.get(tag)?.pause();
  tagInstance.delete(tag);
}

/** Stops every sound (used when the game is torn down). */
export function stopAll(): void {
  sounds.forEach(sound => sound.instances.forEach(instance => instance.pause()));
  tagInstance.clear();
}

/** Browsers block audio until a user gesture; play a silent clip on the first one. */
export function unlockOnUserGesture(): () => void {
  // https://gist.github.com/novwhisky/8a1a0168b94f3b6abfaa
  const silence = new Audio('data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA');
  const events = ['click', 'touchend', 'keydown'] as const;

  const remove = () => events.forEach(event => document.removeEventListener(event, unlock, true));
  const unlock = () => {
    silence.play().then(remove, () => {});
  };

  events.forEach(event => document.addEventListener(event, unlock, true));
  return remove;
}
