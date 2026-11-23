import { Actors } from './Actors';
import type { Assets } from './assets';
import * as audio from './audio';
import { Console, type ConsoleWorld, type GameEvents } from './Console';
import { config } from './resources';
import { Stage } from './Stage';
import { Time } from './time';

export type { GameEvents } from './Console';

/** Owns the 2D canvas, the clock and the update/draw loop. */
export class Game implements ConsoleWorld {
  readonly time = new Time();
  readonly actors = new Actors();
  readonly console: Console;

  private readonly stage: Stage;
  private blurAmount = 0;
  private blurFade = 0;
  private frame = 0;
  private lastTimestamp: number | null = null;
  private needsReset = true;

  constructor(private readonly canvas: HTMLCanvasElement, assets: Assets, readonly events: GameEvents) {
    this.stage = new Stage(canvas, assets.kitten, assets.art);
    this.console = new Console(assets.sprites, this);

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
    this.handleResize();
    this.frame = requestAnimationFrame(this.update);

    if (import.meta.env.DEV) {
      // Dev builds only: reach the running game from the browser console (e.g. game.actors.jumpscare()).
      (window as unknown as { game: Game }).game = this;
    }
  }

  /** Input from the UI: a pointer (mouse button, pen, finger) went down on the button. */
  pointerDown(id: number): void {
    this.console.pointerDown(id);
  }

  /** Input from the UI: that pointer let go. */
  pointerUp(id: number): void {
    this.console.pointerUp(id);
  }

  /** Input from the UI: let go of everything (focus lost, tab hidden). */
  releaseAll(): void {
    this.console.releaseAll();
  }

  /** One virtual pointer held or let go (handy from the dev console: `game.setHeld(true)`). */
  setHeld(held: boolean): void {
    this.console.setHeld(held);
  }

  /** Starts a run from the title screen: clears effects and blurs in. */
  reset(): void {
    this.actors.reset();
    this.console.reset();
    this.setUnderwater(false);
    this.setBlurAmount(0.3, 0.3);
  }

  /** Tints and blurs the view as if under water (the end of the fail ending). */
  setUnderwater(isUnderwater: boolean): void {
    this.stage.underwater = isUnderwater;
  }

  /** Blur that fades out over time at `fade` per second. */
  setBlurAmount(amount: number, fade: number): void {
    this.blurAmount = amount;
    this.blurFade = fade;
  }

  /** Stops the loop, listeners and sounds. */
  dispose(): void {
    cancelAnimationFrame(this.frame);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    audio.stopAll();
  }

  /** Advances the game by `seconds` and draws a frame. */
  step(seconds: number): void {
    this.time.addElapsedSeconds(Math.min(seconds, config.maxTimestep));

    // The cap's travel first, then the console reads the input and judges the step.
    this.actors.update(this.time.elapsedSeconds);
    this.console.update(this.time);

    if (this.needsReset) {
      this.needsReset = false;
      this.reset();
    }

    if (this.blurAmount > 0) {
      this.blurAmount = Math.max(0, this.blurAmount - this.time.elapsedSeconds * this.blurFade);
    }
    const blur = this.blurAmount * 60 + (this.stage.underwater ? 3 : 0);
    this.canvas.style.filter = blur > 0.05 ? `blur(${blur.toFixed(1)}px)` : '';

    this.stage.draw(this.console, this.actors, this.time.totalSeconds);
  }

  private readonly update = (timestamp: number): void => {
    const seconds = this.lastTimestamp === null ? 0 : (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    this.step(seconds);
    this.frame = requestAnimationFrame(this.update);
  };

  /** A hidden tab gets no frames, so the game stands still; the sound pauses with it. */
  private readonly handleVisibility = (): void => {
    audio.setPageHidden(document.hidden);
  };

  private readonly handleResize = (): void => {
    this.stage.resize(window.innerWidth, window.innerHeight, Math.min(window.devicePixelRatio || 1, 2));
  };
}
