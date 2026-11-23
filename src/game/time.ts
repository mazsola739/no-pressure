/** Game clock with timeouts that advance in game time (so they freeze with the render loop). */

export interface GameTimeout {
  readonly func: () => void;
  ms: number;
  cleared: boolean;
}

export class Time {
  elapsedSeconds = 0;
  totalSeconds = 0;

  private timeouts: GameTimeout[] = [];

  /** Advances the clock and fires the timeouts that came due. */
  addElapsedSeconds(elapsedSeconds: number): void {
    this.elapsedSeconds = elapsedSeconds;
    this.totalSeconds += elapsedSeconds;

    if (this.timeouts.length === 0) {
      return;
    }

    // Timeouts added while firing are only processed from the next frame on.
    const length = this.timeouts.length;
    for (let i = 0; i < length; i++) {
      const timeout = this.timeouts[i];
      timeout.ms -= elapsedSeconds * 1000;

      if (!timeout.cleared && timeout.ms <= 0) {
        timeout.func();
        timeout.cleared = true;
      }
    }

    this.timeouts = this.timeouts.filter(timeout => !timeout.cleared);
  }

  /** Calls `func` after `ms` of game time. */
  setTimeout(func: () => void, ms: number): GameTimeout {
    const timeout: GameTimeout = { func, ms, cleared: false };
    this.timeouts.push(timeout);
    return timeout;
  }

  /** Cancels a timeout. */
  clearTimeout(timeout: GameTimeout): void {
    timeout.cleared = true;
  }
}
