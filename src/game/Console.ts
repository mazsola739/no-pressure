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
  jumpscareDone = false;
  gauge: number | null = null;

  // Read by the stage.
  theme: LightTheme = 'off';
  glowColor: GlowColor = 'green';
  /** Room light level, 0–1, easing towards its target. */
  glow = 0;

  private targetGlow = 0;
  private held = false;
  private puzzles: Puzzle[] = [];
  /** Dev builds only: the failed step and the rest of the run, replayed after the next reset. */
  private checkpoint: Puzzle[] | null = null;
  private puzzle: Puzzle | null = null;
  private firstUpdate = false;
  private presses = 0;
  private pressed = false;

  constructor(sprites: HTMLImageElement, private readonly world: ConsoleWorld) {
    this.screen = new ButtonScreen(sprites);
  }

  /** The creatures and effects, for puzzles (PuzzleHost). */
  get animations(): Actors {
    return this.world.actors;
  }

  /** The player's view, for puzzles: the spider scare shakes it. */
  get player(): { spiderScare(): void } {
    return { spiderScare: () => this.world.actors.shake(0.6) };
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

  /** Input from the UI. */
  setHeld(held: boolean): void {
    this.held = held;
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
      this.held = false;
    }

    if (this.held !== this.pressed) {
      this.pressed = this.held;
      pressChange = true;

      if (this.pressed) {
        audio.play('sound__button_press');
        actors.buttonPress();
      } else {
        audio.play('sound__button_release');
        actors.buttonRelease();
      }
    }

    if (actors.consumeFullPress()) {
      this.presses++;
      pressChange = true;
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

    this.theme = 'off';
    this.screen.clear();
    audio.play('sound__switch');
    actors.buttonRelease();
    // A step can end while its spider is still hanging there (an early press); send it away.
    actors.hideSpider();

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

    this.world.actors.consumeFullPress();
    this.screen.clear();

    const puzzle = this.puzzles.shift();
    if (puzzle === undefined) {
      throw new Error('Ran out of puzzles');
    }
    this.puzzle = puzzle;
    this.duration = 0;
    this.gauge = null;
    puzzle.setup();
    this.secondsLeft = this.duration;
    this.firstUpdate = true;

    this.held = false;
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
