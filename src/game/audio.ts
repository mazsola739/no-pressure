/**
 * Sound playback with the Web Audio API.
 *
 * Every sound is fetched and decoded once into an AudioBuffer. Each play starts a new buffer
 * source through its own gain (the sound's base volume × `volume`) into a master gain
 * (config.audio.volume). A sound overlaps itself at most `count` times (resources.ts); playing it
 * once more stops its oldest voice, like a pool of that size. A tag names one playing voice so it
 * can be stopped later (the music, the flood, the underwater drone).
 *
 * Why Web Audio and not <audio> elements: iOS unlocks <audio> one element at a time and only
 * inside a user gesture, while the game starts its sounds from the frame loop; and iOS ignores an
 * element's volume. An AudioContext is unlocked once, by the first gesture (unlockOnUserGesture),
 * and its gains work everywhere. Until then, and while it is paused, play() does nothing.
 */
import { assetUrl, config, resources, type SoundName } from './resources';

interface Voice {
  readonly name: SoundName;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

interface Sound {
  readonly buffer: AudioBuffer;
  /** This sound's voices that are still playing, oldest first. */
  readonly voices: Voice[];
  readonly count: number;
  readonly baseVolume: number;
}

/** Tags identify a single playing voice so it can be stopped later. */
export type AudioTag = 'music' | 'flood' | 'underwater';

const sounds = new Map<SoundName, Sound>();
const tagged = new Map<AudioTag, Voice>();
/** Looping sounds asked for while the context was paused, by tag or name: started once it runs. */
const waitingLoops = new Map<string, () => void>();

/** False where the browser has no Web Audio (or it is turned off): the game then runs silent. */
const supported = typeof AudioContext !== 'undefined' && typeof OfflineAudioContext !== 'undefined';

/** Created by the first user gesture; null until then. */
let context: AudioContext | null = null;
let master: GainNode | null = null;
/** The context has run at least once, so it may be resumed without a new gesture. */
let unlocked = false;

let loadPromise: Promise<void> | null = null;

/** Downloads and decodes every sound listed in resources.ts; runs once and is shared. */
export function loadSounds(): Promise<void> {
  loadPromise ??= decodeAll();
  return loadPromise;
}

function decodeAll(): Promise<void> {
  if (!supported) {
    console.warn('No Web Audio in this browser: the game runs without sound.');
    return Promise.resolve();
  }
  // An offline context decodes without needing a user gesture; the buffers play in any context.
  const decoder = new OfflineAudioContext(2, 1, 44100);
  return Promise.all(
    (Object.keys(resources.sounds) as SoundName[]).map(async name => {
      const info = resources.sounds[name];
      const url = assetUrl(`sounds/${info.path}`);

      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Error loading sound file "${url}": ${response.statusText}`);
      }
      let buffer: AudioBuffer;
      try {
        buffer = await decoder.decodeAudioData(await response.arrayBuffer());
      } catch (e) {
        throw new Error(`Error decoding sound file "${url}": ${e instanceof Error ? e.message : String(e)}`);
      }
      sounds.set(name, { buffer, voices: [], count: info.count, baseVolume: info.baseVolume });
    }),
  ).then(() => undefined);
}

export interface PlayOptions {
  /** Multiplied with the sound's base volume and the global volume. */
  volume?: number;
  loop?: boolean;
  /** Start again even if this tag is already playing this sound. */
  restart?: boolean;
  /** Remember this voice under a tag (stopping whatever played under it before). */
  tag?: AudioTag;
}

/** Plays a sound; see the top of the file for how voices, counts and tags work. */
export function play(name: SoundName, { volume = 1, loop = false, restart = true, tag }: PlayOptions = {}): void {
  const sound = sounds.get(name);
  if (sound === undefined) {
    if (!supported) {
      return;
    }
    throw new Error(`Sound "${name}" does not exist`);
  }
  if (config.audio.mute || context === null || master === null) {
    return;
  }
  // Paused (resuming after a gesture or a hidden page, an iOS interruption): drop a one-shot
  // rather than queue it, or every queued sound would start at once when the context runs again.
  // A looping sound (the music) is kept and started then, as nothing may ask for it again.
  if (context.state !== 'running') {
    if (loop) {
      waitingLoops.set(tag ?? name, () => play(name, { volume, loop, restart, tag }));
    }
    return;
  }

  if (tag !== undefined) {
    const current = tagged.get(tag);
    if (current !== undefined) {
      if (!restart && current.name === name && sound.voices.includes(current)) {
        current.gain.gain.value = Math.max(0, volume * sound.baseVolume);
        current.source.loop = loop;
        return;
      }
      stopVoice(current);
    }
  }

  while (sound.voices.length >= sound.count) {
    stopVoice(sound.voices[0]);
  }

  const source = context.createBufferSource();
  source.buffer = sound.buffer;
  source.loop = loop;
  const gain = context.createGain();
  gain.gain.value = Math.max(0, volume * sound.baseVolume);
  source.connect(gain).connect(master);

  const voice: Voice = { name, source, gain };
  sound.voices.push(voice);
  if (tag !== undefined) {
    tagged.set(tag, voice);
  }
  source.onended = () => forget(voice);
  source.start();
}

/** Stops the voice playing under `tag`, if any. */
export function stop(tag: AudioTag): void {
  waitingLoops.delete(tag);
  const voice = tagged.get(tag);
  if (voice !== undefined) {
    stopVoice(voice);
  }
}

/** Stops every sound (used when the game is torn down). */
export function stopAll(): void {
  sounds.forEach(sound => [...sound.voices].forEach(stopVoice));
  tagged.clear();
  waitingLoops.clear();
}

/** Pauses all sound while the page is hidden, and carries on when it is shown again. */
export function setPageHidden(hidden: boolean): void {
  if (context === null) {
    return;
  }
  if (hidden) {
    context.suspend().catch(() => {});
  } else if (unlocked) {
    context.resume().catch(() => {});
  }
}

/**
 * Browsers block audio until a user gesture: create and start the audio context on the first one.
 * The listeners stay for the whole session and resume the context whenever it is not running
 * (iOS stops it after a call, Siri or a trip to the background, and may not resume it itself).
 */
export function unlockOnUserGesture(): () => void {
  if (!supported) {
    return () => {};
  }
  const events = ['pointerdown', 'touchend', 'click', 'keydown'] as const;

  const unlock = (event: Event) => {
    // A touch's pointerdown is not a user activation; its touchend is (a mouse's pointerdown is).
    if (event.type === 'pointerdown' && (event as PointerEvent).pointerType !== 'mouse') {
      return;
    }
    if (document.hidden || context?.state === 'running') {
      return;
    }
    if (context === null) {
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = config.audio.volume;
      master.connect(context.destination);
      context.onstatechange = () => {
        if (context?.state === 'running') {
          const loops = [...waitingLoops.values()];
          waitingLoops.clear();
          loops.forEach(start => start());
        }
      };
      // Safari/iOS 16.4+: play even when the ring/silent switch is set to silent, as <audio>
      // elements do. (Older iOS keeps Web Audio silent while the switch is on.)
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session !== undefined) {
        session.type = 'playback';
      }
    }
    // Older iOS also wants a sound started inside the gesture itself.
    const blip = context.createBufferSource();
    blip.buffer = context.createBuffer(1, 1, context.sampleRate);
    blip.connect(context.destination);
    blip.start();

    const ctx = context;
    ctx.resume().then(() => {
      if (ctx.state === 'running') {
        unlocked = true;
      }
    }, () => {});
  };

  events.forEach(event => document.addEventListener(event, unlock, true));
  return () => events.forEach(event => document.removeEventListener(event, unlock, true));
}

/** Stops a voice now (it is forgotten straight away, not when the browser reports the end). */
function stopVoice(voice: Voice): void {
  forget(voice);
  try {
    voice.source.stop();
  } catch {
    // Already stopped.
  }
}

function forget(voice: Voice): void {
  const voices = sounds.get(voice.name)?.voices ?? [];
  const index = voices.indexOf(voice);
  if (index >= 0) {
    voices.splice(index, 1);
  }
  tagged.forEach((taggedVoice, tag) => {
    if (taggedVoice === voice) {
      tagged.delete(tag);
    }
  });
}
