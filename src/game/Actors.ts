/**
 * Everything that moves around the button, as plain state that the stage draws:
 * the physical button travel, the clockwork rat, the spider, the kitten "jumpscare",
 * and the two endings (the room flooding, and the hatch opening onto the sea).
 */

export type RatAnimation = 'RatWalk' | 'RatStandButton' | 'RatLeaveButton' | 'RatEnding';
export type RatMode = 'walk' | 'stand' | 'leave' | 'ending';

const RAT_MODES: Record<RatAnimation, RatMode> = {
  RatWalk: 'walk',
  RatStandButton: 'stand',
  RatLeaveButton: 'leave',
  RatEnding: 'ending',
};

/** How long the one-shot rat scenes last, in seconds. */
export const RAT_WALK_SECONDS = 4.5;
export const RAT_LEAVE_SECONDS = 1.4;
export const KITTEN_SECONDS = 2;

export class Actors {
  /** 1 = fully up, 0 = fully pressed. */
  buttonHeight = 1;

  rat: { mode: RatMode; t: number } | null = null;
  /** The spider's drop: offset above its resting point (in units of the bezel radius) and speed. */
  spider: { t: number; drop: number; velocity: number; leaving: boolean } | null = null;
  /** Seconds left of the kitten pop-up. */
  kittenSeconds = 0;
  /** Seconds since the flooding started. */
  flood: number | null = null;
  /** Seconds since the hatch started opening, and since the view started climbing out. */
  hatch: number | null = null;
  climb: number | null = null;
  /** Screen shake, decaying. */
  shakeAmount = 0;

  private buttonPressed = false;
  private buttonLowering = false;
  private buttonFullyPressed = false;

  /** Back to the start of a run: button up, no creatures, no ending playing. */
  reset(): void {
    this.buttonPressed = false;
    this.buttonLowering = false;
    this.buttonFullyPressed = false;
    this.buttonHeight = 1;
    this.rat = null;
    this.spider = null;
    this.kittenSeconds = 0;
    this.flood = null;
    this.hatch = null;
    this.climb = null;
    this.shakeAmount = 0;
  }

  /** Advances the button travel, the creatures and the ending timers by `dt` seconds. */
  update(dt: number): void {
    // The button travels down while held and pops back up; a press only counts once it bottoms out.
    const lastHeight = this.buttonHeight;
    this.buttonHeight = Math.max(0, Math.min(1, this.buttonHeight + (this.buttonLowering ? -dt : dt) * 15));
    if (this.buttonHeight === 0 && lastHeight > 0) {
      this.buttonFullyPressed = true;
    }
    if (!this.buttonPressed && this.buttonHeight === 0) {
      this.buttonLowering = false;
    } else if (this.buttonPressed && this.buttonHeight === 1) {
      this.buttonLowering = true;
    }

    if (this.rat !== null) {
      this.rat.t += dt;
      const ends = { walk: RAT_WALK_SECONDS, leave: RAT_LEAVE_SECONDS, stand: Infinity, ending: Infinity }[this.rat.mode];
      if (this.rat.t > ends) {
        this.rat = null;
      }
    }

    if (this.spider !== null) {
      const spider = this.spider;
      spider.t += dt;
      // A damped spring pulls it to its resting point; when leaving it is reeled back up fast.
      const step = Math.min(dt, 1 / 30);
      if (spider.leaving) {
        spider.velocity += 6 * step;
        spider.drop += spider.velocity * step;
        if (spider.drop > 3) {
          this.spider = null;
        }
      } else {
        spider.velocity += (-70 * spider.drop - 5 * spider.velocity) * step;
        spider.drop += spider.velocity * step;
      }
    }

    this.kittenSeconds = Math.max(0, this.kittenSeconds - dt);
    if (this.flood !== null) this.flood += dt;
    if (this.hatch !== null) this.hatch += dt;
    if (this.climb !== null) this.climb += dt;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 0.8);
  }

  /** The player started holding the button. */
  buttonPress(): void {
    this.buttonPressed = true;
  }

  /** The player let go of the button. */
  buttonRelease(): void {
    this.buttonPressed = false;
  }

  /** True once per press that reached the bottom. */
  consumeFullPress(): boolean {
    const pressed = this.buttonFullyPressed;
    this.buttonFullyPressed = false;
    return pressed;
  }

  /** Current button travel: 1 = up, 0 = fully pressed. */
  getButtonHeight(): number {
    return this.buttonHeight;
  }

  /** Starts a rat scene (the stand scene repeats until the leave scene replaces it). */
  animateRat(animation: RatAnimation, _repeat = false): void {
    this.rat = { mode: RAT_MODES[animation], t: 0 };
  }

  /** Drops the spider in from above on its thread. */
  spiderScare(): void {
    this.spider = { t: 0, drop: 2.2, velocity: -6, leaving: false };
  }

  /** Reels the spider back up and away. */
  hideSpider(): void {
    if (this.spider !== null) {
      this.spider.leaving = true;
      this.spider.velocity = 1;
    }
  }

  /** Pops up the kitten card. */
  jumpscare(): void {
    this.kittenSeconds = KITTEN_SECONDS;
  }

  /** Shakes the view; `amount` around 0.1 (a nudge) to 1 (a hit). It decays by itself. */
  shake(amount: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, amount);
  }

  /** Starts the room flooding (the fail ending). */
  startFlood(): void {
    this.flood = 0;
  }

  /** Starts the hatch opening above (the escape ending). */
  openHatch(): void {
    this.hatch = 0;
  }

  /** Starts the climb out of the hatch into the sunrise. */
  climbOut(): void {
    this.climb = 0;
  }
}
