import type { Actors } from './Actors';
import * as audio from './audio';
import { ButtonScreen, Sprite } from './ButtonScreen';
import { createPuzzles, type Puzzle, type PuzzleHost } from './puzzles';
import type { Time } from './time';

export interface ConsoleWorld {
  readonly time: Time;
  readonly actors: Actors;
  readonly events: GameEvents;
  setBlurAmount(amount: number, fade: number): void;
  setUnderwater(isUnderwater: boolean): void;
  reset(): void;
}

/** Callbacks from the game to the React UI. */
export interface GameEvents {
  /** The ending finished playing. */
  onTheEnd(): void;
}

export type LightTheme = 'off' | 'on' | 'info' | 'alarm';
/** Colour of the room light: the button's green, the alarm's red, or daylight through the hatch. */
export type GlowColor = 'green' | 'red' | 'day';

/** Lamps in the countdown ring around the button. */
export const LAMP_COUNT = 24;

const GAME_OVER_MESSAGES = ['hull breach', 'water inbound', 'sprung a leak', 'abandon hope', 'man overboard', 'all hands lost', 'sunk'];

/** The button and its console: reads input, runs the puzzle sequence, drives lights and both endings. */
export class Console implements PuzzleHost {
  readonly screen: ButtonScreen;

  // PuzzleHost state
  duration = 0;
  secondsLeft = 0;
  lastPuzzle: Puzzle | null = null;
  /** Never reset by a new run: the kitten comes once per session (until the page is reloaded). */
  jumpscareDone = false;
  gauge: number | null = null;
  /** Set by a step for a power cut; cleared when a step starts or is decided. Read by the stage. */
  blackout = false;

  // Read by the stage.
  theme: LightTheme = 'off';
  glowColor: GlowColor = 'green';
  /** Room light level, 0–1, easing towards its target. */
  glow = 0;

  private targetGlow = 0;
  /** The pointers (mouse, pen, fingers) on the button, by id. */
  private readonly pointers = new Set<number>();
  /**
   * Pointers that were already down when the current step started, or during an info screen:
   * they don't hold the button, so another finger can still press and let go.
   */
  private readonly stalePointers = new Set<number>();
  private puzzles: Puzzle[] = [];
  /** Dev builds only: the failed step and the rest of the run, replayed after the next reset. */
  private checkpoint: Puzzle[] | null = null;
  private puzzle: Puzzle | null = null;
  private firstUpdate = false;
  private presses = 0;
  private pressed = false;
  /** Presses that arrived since the last frame (kept even if they were let go before the frame). */
  private pendingDowns = 0;

  constructor(sprites: HTMLImageElement, private readonly world: ConsoleWorld) {
    this.screen = new ButtonScreen(sprites);
  }

  /** The creatures and effects, for puzzles (PuzzleHost). */
  get animations(): Actors {
    return this.world.actors;
  }

  /** The player's view, for puzzles: a jolt shakes it. */
  get player(): { jolt(): void } {
    return { jolt: () => this.world.actors.shake(0.6) };
  }

  /** Keep the cap's glow steady instead of pulsing with presses. */
  get steadyFlash(): boolean {
    return this.puzzle?.disableFlash ?? false;
  }

  /** Share of the countdown ring still lit, 0–1. */
  get lampFraction(): number {
    return this.theme === 'off' || this.secondsLeft <= 0 || this.duration <= 0 ? 0 : this.secondsLeft / this.duration;
  }

  /** Blurs the view; the blur fades at `fade` per second. */
  setBlurAmount(amount: number, fade: number): void {
    this.world.setBlurAmount(amount, fade);
  }

  /** Input from the UI: pointer `id` went down on the button. */
  pointerDown(id: number): void {
    if (!this.held) {
      this.pendingDowns++;
    }
    this.pointers.add(id);
    this.stalePointers.delete(id);
  }

  /** Input from the UI: pointer `id` let go (or was cancelled). */
  pointerUp(id: number): void {
    this.pointers.delete(id);
    this.stalePointers.delete(id);
  }

  /** Input from the UI: every pointer let go (the window lost focus, the tab was hidden). */
  releaseAll(): void {
    this.pointers.clear();
    this.stalePointers.clear();
  }

  /** One virtual pointer held or let go (for the dev console and tests). */
  setHeld(held: boolean): void {
    if (held) {
      this.pointerDown(-1);
    } else {
      this.pointerUp(-1);
    }
  }

  /** The button is held while a pointer that went down during this step is still down. */
  private get held(): boolean {
    return this.pointers.size > this.stalePointers.size;
  }

  /** Ignores the pointers that are down now, and any press not yet seen. */
  private dropInput(): void {
    this.pointers.forEach(id => this.stalePointers.add(id));
    this.pendingDowns = 0;
  }

  /** Starts a new run (or, in dev builds after a loss, resumes at the failed step). */
  reset(): void {
    // Dev builds only: after a loss, resume at the failed step instead of starting over.
    const checkpoint = this.checkpoint;
    this.checkpoint = null;
    this.puzzles = checkpoint ?? createPuzzles(this);

    this.glowColor = 'green';
    this.glow = 0;
    this.targetGlow = 0;
    this.theme = 'off';
    this.screen.clear();

    this.world.time.setTimeout(() => this.nextPuzzle(checkpoint === null), 2000);
  }

  /** Runs one frame of the current step: countdown, input, the puzzle, and the verdict. */
  update(time: Time): void {
    const dt = time.elapsedSeconds;
    this.glow = this.targetGlow < this.glow ? Math.max(this.targetGlow, this.glow - dt) : Math.min(this.targetGlow, this.glow + dt);

    const puzzle = this.puzzle;
    if (puzzle === null) {
      return;
    }

    // A tick each time a lamp of the countdown ring goes out, so the sound keeps time with the lights.
    const lastSeconds = this.secondsLeft;
    const lit0 = Math.floor((this.secondsLeft / this.duration) * LAMP_COUNT);
    this.secondsLeft -= dt;
    const lit1 = Math.floor((this.secondsLeft / this.duration) * LAMP_COUNT);
    if (this.secondsLeft > 0 && lit0 !== lit1) {
      audio.play('sound__countdown');
    }

    let pressChange = this.firstUpdate;
    const actors = this.world.actors;

    // Info screens ignore input.
    if (puzzle.getState === undefined) {
      this.dropInput();
    }

    // A press counts the moment it starts; the cap's travel is only for show. Presses that
    // started (and maybe ended) between two frames all count, shown as one press this frame. If
    // the button was down, they first show as a release now and the press next frame.
    let held = this.held;
    let downs = 1;
    if (this.pendingDowns > 0) {
      if (this.pressed) {
        held = false;
      } else {
        held = true;
        downs = this.pendingDowns;
        this.pendingDowns = 0;
      }
    }
    if (held !== this.pressed) {
      this.pressed = held;
      pressChange = true;

      if (this.pressed) {
        this.presses += downs;
        audio.play('sound__button_press');
        actors.buttonPress();
      } else {
        audio.play('sound__button_release');
        actors.buttonRelease();
      }
    }

    if (puzzle.update !== undefined) {
      puzzle.update(lastSeconds, this.secondsLeft, this.presses, this.pressed, pressChange);
      this.firstUpdate = false;
    }

    const timeout = this.secondsLeft <= 0;
    const state = puzzle.getState === undefined
      ? (timeout ? true : null)
      : puzzle.getState(timeout, this.presses, this.pressed);

    if (state === null) {
      return;
    }

    // The button goes dark a moment later, so the press that ended the step still sinks lit
    // (one stroke of the cap takes 1/15 s).
    time.setTimeout(() => {
      this.theme = 'off';
      this.screen.clear();
      audio.play('sound__switch');
    }, 80);
    actors.buttonRelease();
    // A step can end during its power cut (a press in the dark): the light comes back for the verdict.
    this.blackout = false;

    const delay = puzzle.getDelay?.() ?? 1000 + Math.random() * 1500;
    this.lastPuzzle = puzzle;
    this.puzzle = null;

    time.setTimeout(() => {
      if (puzzle.isFinal) {
        this.win();
      } else if (state) {
        audio.play('sound__correct');
        this.nextPuzzle();
      } else {
        this.lose();
      }
    }, delay);
  }

  /** Sets up the next step of the run and lights the button. */
  private nextPuzzle(first = false): void {
    if (!first) {
      audio.play('music__ingame', { loop: true, restart: false, tag: 'music' });
    }

    this.screen.clear();

    const puzzle = this.puzzles.shift();
    if (puzzle === undefined) {
      throw new Error('Ran out of puzzles');
    }
    this.puzzle = puzzle;
    this.duration = 0;
    this.gauge = null;
    this.blackout = false;
    puzzle.setup();
    this.secondsLeft = this.duration;
    this.firstUpdate = true;

    this.dropInput();
    this.presses = 0;
    this.pressed = false;

    this.targetGlow = 1;
    this.theme = puzzle.getState === undefined ? 'info' : 'on';
    audio.play('sound__switch');
  }

  /** Failing: the alarm, then the sea breaks in and the room floods. */
  private lose(): void {
    const { time, actors } = this.world;
    const at = (ms: number, action: () => void) => time.setTimeout(action, ms);

    audio.play('sound__wrong');
    audio.stop('music');
    this.theme = 'alarm';
    this.glowColor = 'red';
    this.targetGlow = 1;

    if (import.meta.env.DEV && this.lastPuzzle !== null) {
      this.checkpoint = [this.lastPuzzle, ...this.puzzles];
    }

    this.screen.clear();
    this.screen.text(GAME_OVER_MESSAGES[Math.floor(Math.random() * GAME_OVER_MESSAGES.length)], 0, -34);
    this.screen.sprite(Sprite.Skull, 0, 68);

    actors.shake(0.5);
    at(900, () => {
      actors.shake(1);
      actors.startFlood();
      audio.play('sound__flood', { tag: 'flood' });
    });
    at(5200, () => {
      audio.stop('flood');
      audio.play('sound__underwater', { tag: 'underwater' });
      this.world.setUnderwater(true);
    });
    at(7000, () => {
      this.targetGlow = 0;
    });
    at(11500, () => this.world.reset());
  }

  /** Winning: the vessel surfaces, the hatch opens and the player climbs out into the sunrise. */
  private win(): void {
    const { time, actors } = this.world;
    const at = (ms: number, action: () => void) => time.setTimeout(action, ms);

    audio.stop('music');
    this.duration = 0;
    this.secondsLeft = 0;
    at(1000, () => audio.play('sound__flood'));

    at(2000, () => {
      this.theme = 'info';
      actors.shake(0.4);
    });

    const steps = 14;
    for (let i = 0; i < steps; i++) {
      at(2000 + i * 500, () => {
        // The lamp ring fills up as the vessel rises.
        this.duration = steps;
        this.secondsLeft = i + 1;
        this.screen.clear();
        audio.play('sound__countdown');
        this.screen.text('surfacing', 0, -40);
        this.screen.text(`depth ${(steps - 1 - i) * 5} m`, 0, 40, 44);
        actors.shake(0.15);
      });
    }

    at(9500, () => {
      this.screen.clear();
      this.screen.text('you made it!', 0, -40);
      this.screen.sprite(Sprite.Smile, 0, 64);
    });

    at(13000, () => {
      this.screen.clear();
      this.screen.text('unlocking hatch', 0, 0, 44);
    });

    at(18000, () => {
      this.screen.clear();
      this.theme = 'off';
      this.targetGlow = 0;
    });

    at(21000, () => audio.play('sound__surface'));

    at(24000, () => {
      actors.openHatch();
      this.glowColor = 'day';
    });

    at(25000, () => {
      audio.play('sound__creak');
      this.world.setBlurAmount(0.05, 0.007);
    });

    at(28000, () => actors.climbOut());

    at(30000, () => audio.play('music__ending', { loop: true }));

    at(36000, () => actors.animateRat('RatEnding'));

    at(46000, () => this.world.events.onTheEnd());
  }
}
