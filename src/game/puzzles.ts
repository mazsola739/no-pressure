import { RAT_LEAVE_SECONDS, RAT_WALK_SECONDS, type Actors } from './Actors';
import * as audio from './audio';
import { Sprite, type ButtonScreen, type SpriteIndex } from './ButtonScreen';

/**
 * One step of the game. `getState` decides the outcome each frame:
 * `null` = undecided, `true` = passed, `false` = failed.
 * Steps without `getState` are info screens that ignore input and pass on timeout.
 */
export interface Puzzle {
  /** How many presses this step wanted (0 = hands off); read by "copy your last move". */
  presses?: number;
  setup(): void;
  update?(lastSeconds: number, seconds: number, presses: number, pressed: boolean, pressChange: boolean): void;
  getState?(timeout: boolean, presses: number, pressed: boolean): boolean | null;
  /** Milliseconds before the next step; defaults to a random 1–2.5 s. */
  getDelay?(): number;
  /** Keep the button glow steady instead of pulsing with presses. */
  disableFlash?: boolean;
  /** Passing this step wins the game. */
  isFinal?: boolean;
}

/** What puzzles may read and change on the console that runs them. */
export interface PuzzleHost {
  readonly screen: ButtonScreen;
  /** The creatures and effects around the button. */
  readonly animations: Pick<Actors, 'animateRat' | 'spiderScare' | 'hideSpider' | 'jumpscare'>;
  /** The player's view: a jolt shakes it. */
  readonly player: { jolt(): void };
  /** Time limit of the current step in seconds; 0 = no limit (times out immediately). */
  duration: number;
  /** Seconds left of the current step; negative once timed out. */
  secondsLeft: number;
  readonly lastPuzzle: Puzzle | null;
  /** The kitten has popped up in this session; it comes only once (kept across runs). */
  jumpscareDone: boolean;
  /** The wall gauge's needle, 0–1 (0.8 and up is the red zone); null lets it drift on its own. */
  gauge: number | null;
  /** The power is out: the room light, the lamp ring and the screen go dark (sound goes on). */
  blackout: boolean;
  setBlurAmount(amount: number, fade: number): void;
}

const DEFAULT_DURATION = 6;
/**
 * When the walking rat counts as having run by: its barrel body is past the right edge on every
 * screen shape by about 4.3 s, and its tail tip is gone at 4.43–4.47 s.
 */
const RAT_PASSED_SECONDS = RAT_WALK_SECONDS - 0.2;
/** The wall gauge's red zone starts here. */
const GAUGE_RED = 0.8;

/**
 * Which group to draw the next step from. Each group is shuffled once per run
 * and drawn in order, so a group listed N times shows N of its variants.
 */
const GROUP_ORDER = [
  0, 1, 1, 2, 3, 5, 6, 2, 9, 3, 4, 5, 10, 7, 12, 11, 5, 2, 14, 15, 17,
  3, 13, 16, 6, 8, 7, 18, 19, 4, 20, 5, 21, 22, 23, 24, 25, 26, 27,
];

const randomInt = (min: number, count: number) => min + Math.floor(Math.random() * count);

/** Builds a fresh, randomized run of puzzles. */
export function createPuzzles(host: PuzzleHost): Puzzle[] {
  const { screen, animations, player } = host;

  const fishCount = randomInt(2, 4);
  const anchorCount = randomInt(2, 3);
  const bubbleCount = randomInt(3, 5);
  const secretNumber = randomInt(2, 5);
  const pressesLeft = 10;
  let holdSeconds = 0;
  let ratAppearsIn: number | null = null;
  let ratSeenFor = 0;
  let isCaptain: boolean | null = null;
  /** Said yes to surprises, and the kitten hasn't been seen yet this session. */
  let kittenArmed = false;
  let gaugePeak = 0;
  let depth = 0;
  let readings: number[] = [];
  let readingShown = -1;

  /** Passed by pressing at least once; failed on timeout. */
  const pressToPass = (presses: number, timeout: boolean) => (presses === 0 && !timeout ? null : presses > 0);
  /** Passed by not pressing until timeout; failed by any press. */
  const dontPress = (presses: number, timeout: boolean) => (presses === 0 && !timeout ? null : presses === 0);
  /** Undecided until timeout, then checks the condition. */
  const atTimeout = (timeout: boolean, passed: () => boolean) => (!timeout ? null : passed());
  /** Two lines of text. */
  const lines = (a: string, b: string, size = 40) => {
    screen.text(a, 0, -32, size);
    screen.text(b, 0, 32, size);
  };
  /** `count` sprites in a row (two rows past four). */
  const row = (sprite: SpriteIndex, count: number, y = 70, size = 92) => {
    const perRow = count > 4 ? Math.ceil(count / 2) : count;
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / perRow);
      const inRow = Math.min(perRow, count - r * perRow);
      const x = (i % perRow - (inRow - 1) / 2) * size * 1.05;
      screen.sprite(sprite, x, y + r * size, size, size);
    }
  };

  const groups: Puzzle[][] = [
    // 0: title screen
    [{
      setup: () => screen.sprite(Sprite.Title, 0, 0, 500, 500),
      update: (lastSeconds, seconds) => {
        if (lastSeconds > -4 && seconds <= -4) {
          screen.text('press', 0, 185, 40);
        }
      },
      getState: (_timeout, presses) => (presses === 0 ? null : true),
    }],
    // 1: the basics
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('press');
      },
      getState: (timeout, presses) => pressToPass(presses, timeout),
    }, {
      presses: 0,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('hands off');
      },
      getState: (timeout, presses) => dontPress(presses, timeout),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('push it');
      },
      getState: (timeout, presses) => pressToPass(presses, timeout),
    }],
    // 2: counting
    [{
      presses: 5,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.5;
        lines('press once per spoke', 'of the red wheel', 36);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === 5),
    }, {
      presses: 3,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('press once per letter', 'in s.o.s.', 38);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === 3),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('press fewer than 3 times', 0, 0, 36);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses < 3),
    }, {
      presses: 6,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('press 6 times or more', 0, 0, 38);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses >= 6),
    }],
    // 3: shapes — one press per side
    ([[Sprite.Triangle, 3], [Sprite.Square, 4], [Sprite.Pentagon, 5], [Sprite.Hexagon, 6]] as const).map(([sprite, sides]): Puzzle => ({
      presses: sides,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        screen.text('press once per side', 0, -80, 40);
        screen.sprite(sprite, 0, 70, 220, 220);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === sides),
    })),
    // 4: the captain — the first answer is free, the second must agree with it
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('press if you are', 'the captain', 42);
      },
      getState: (timeout, presses) => {
        if (presses === 0 && !timeout) {
          return null;
        }
        if (isCaptain === null) {
          isCaptain = presses > 0;
          return true;
        }
        return isCaptain === presses > 0;
      },
    }, {
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('press if you are', 'just a deckhand', 42);
      },
      getState: (timeout, presses) => {
        if (presses === 0 && !timeout) {
          return null;
        }
        if (isCaptain === null) {
          isCaptain = presses === 0;
          return true;
        }
        return isCaptain === (presses === 0);
      },
    }],
    // 5: timing
    [{
      presses: 2,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('double tap');
      },
      getState: (timeout, presses) => (presses < 2 && !timeout ? null : presses === 2),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('hold it down until', 'the lamps run out', 38);
      },
      // The last lamp goes out at 1/24 of the time, before the time is quite up: judge the hold
      // then, so letting go as the ring goes dark is not a fail.
      getState: (timeout, _presses, pressed) => (timeout || host.secondsLeft < host.duration / 24 ? pressed : null),
      disableFlash: true,
    }, {
      presses: 0,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('do not even', 'think about it', 42);
      },
      getState: (timeout, presses) => dontPress(presses, timeout),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.5;
        lines('press while only', 'three lamps are lit', 38);
      },
      // Lamps lit = floor(timeLeft / duration × 24), so three or fewer are lit below 4/24 of the time.
      getState: (timeout, presses) => {
        if (presses > 0) {
          return host.secondsLeft < host.duration * (4 / 24);
        }
        return timeout ? false : null;
      },
    }, {
      presses: 3,
      setup: () => {
        host.duration = 2.5;
        screen.text('3 taps. quick!', 0, 0, 44);
      },
      getState: (timeout, presses) => (presses >= 3 ? true : timeout ? false : null),
    }],
    // 6: the gauge on the wall
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.6;
        gaugePeak = 0.35 + Math.random() * 0.4;
        host.gauge = 0.3;
        lines('press when the gauge', 'hits the red', 38);
      },
      update: (_lastSeconds, seconds) => {
        // The needle climbs into the red around `gaugePeak` of the way through, then falls back.
        const t = 1 - seconds / host.duration;
        // About 1.5 s in the red.
        host.gauge = 0.3 + 0.62 * Math.exp(-(((t - gaugePeak) / 0.17) ** 2));
      },
      getState: (timeout, presses) => (presses > 0 ? (host.gauge ?? 0) >= GAUGE_RED : timeout ? false : null),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.6;
        gaugePeak = 0.25 + Math.random() * 0.35;
        host.gauge = 0.95;
        lines('press once the gauge', 'leaves the red', 38);
      },
      update: (_lastSeconds, seconds) => {
        const t = 1 - seconds / host.duration;
        host.gauge = t < gaugePeak ? 0.95 - 0.02 * Math.sin(t * 40) : Math.max(0.35, 0.95 - (t - gaugePeak) * 3);
      },
      getState: (timeout, presses) => (presses > 0 ? (host.gauge ?? 1) < GAUGE_RED : timeout ? false : null),
    }],
    // 7: holding
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.5;
        holdSeconds = 0;
        lines('hold it down', 'for 3 seconds', 42);
      },
      update: (lastSeconds, seconds, _presses, pressed) => {
        if (pressed) {
          holdSeconds += lastSeconds - seconds;
        }
      },
      getState: (timeout, presses, pressed) => {
        if (holdSeconds >= 3) {
          return true;
        }
        if (presses > 0 && !pressed) {
          return false;
        }
        return timeout ? false : null;
      },
      disableFlash: true,
    }, {
      // The rat rule (always press for a rat, step 9) holds here too: keep holding while the rat
      // runs by, let go once it has passed. Letting go before it comes, or while it is still
      // crossing, fails. No time limit: the rat's timer only starts once the button is held.
      presses: 1,
      setup: () => {
        ratAppearsIn = null;
        ratSeenFor = 0;
        lines('hold until a rat', 'runs by. then let go', 36);
      },
      update: (lastSeconds, seconds, _presses, pressed) => {
        const dt = lastSeconds - seconds;
        if (ratAppearsIn === null) {
          if (pressed) {
            ratAppearsIn = 2 + Math.random() * 4;
          }
          return;
        }
        if (ratAppearsIn > 0) {
          ratAppearsIn -= dt;
          if (ratAppearsIn <= 0) {
            animations.animateRat('RatWalk');
          }
        } else {
          ratSeenFor += dt;
        }
      },
      getState: (_timeout, _presses, pressed) => {
        if (ratAppearsIn === null) {
          return null;
        }
        // Still holding: fine until a while after the rat has left (it is gone at about 4.4 s).
        if (pressed) {
          return ratSeenFor > RAT_WALK_SECONDS + 2.5 ? false : null;
        }
        // Let go: right once the rat has all but run by.
        return ratAppearsIn <= 0 && ratSeenFor >= RAT_PASSED_SECONDS;
      },
    }],
    // 8: copy your last move
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        lines('copy your', 'last move', 46);
      },
      getState: (timeout, presses) => {
        if (presses === 0 && !timeout) {
          return null;
        }
        return (host.lastPuzzle?.presses ?? 0) > 0 ? presses > 0 : presses === 0;
      },
    }],
    // 9: a rule for later, about the wind-up rat (the same one that walks the floor and climbs the
    // button). It holds for the rest of the run: the "do not press" rat, the rat-hold step, the
    // rat on the button.
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        screen.text('new rule: always', 0, -125, 40);
        screen.text('press for a rat', 0, -70, 40);
        screen.sprite(Sprite.Rat, 0, 75, 180, 180);
      },
    }],
    // 10: the rat rule beats the text
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('do not press', 0, -80);
        screen.sprite(Sprite.Rat, 0, 70, 200, 200);
      },
      getState: (timeout, presses) => pressToPass(presses, timeout),
    }],
    // 11: count the anchors
    [{
      presses: anchorCount,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        screen.text('press once per anchor', 0, -90, 38);
        row(Sprite.Anchor, anchorCount);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === anchorCount),
    }],
    // 12: remember the fish
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        screen.text('count the fish', 0, -100, 42);
        row(Sprite.Fish, fishCount, 40, 100);
      },
    }],
    // 13: a rule about cats
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        lines('new rule: never', 'press for a cat', 40);
      },
    }],
    // 14: a liar
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        lines('the next order', 'is a lie', 46);
      },
    }],
    // 15: the order that lies
    [{
      presses: 0,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('press');
      },
      getState: (timeout, presses) => dontPress(presses, timeout),
    }, {
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('do not press');
      },
      getState: (timeout, presses) => pressToPass(presses, timeout),
    }],
    // 16: the cat rule beats the text
    [{
      presses: 0,
      setup: () => {
        host.duration = DEFAULT_DURATION;
        screen.text('press now!', 0, -80);
        screen.sprite(Sprite.Cat, 0, 70, 210, 210);
      },
      getState: (timeout, presses) => dontPress(presses, timeout),
    }],
    // 17: a rat on the button
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        lines('a rat is on', 'the button. shoo it', 38);
        animations.animateRat('RatStandButton', true);
      },
      getState: (timeout, presses) => {
        const state = pressToPass(presses, timeout);
        if (state) {
          animations.animateRat('RatLeaveButton');
        }
        return state;
      },
      // Long enough for the rat to have run off before the next step lights up: under the rat
      // rule, a rat still on the floor there would invite a press.
      getDelay: () => RAT_LEAVE_SECONDS * 1000 + 100 + Math.random() * 1000,
    }],
    // 18: the power fails while you wait for half the lamps
    [{
      presses: 1,
      setup: () => {
        host.duration = 20;
        lines('wait for half', 'the lamps, then press', 36);
      },
      update: (lastSeconds, seconds) => {
        // From 7 s to 12 s of the 20 the room, the lamps and the screen go dark, with a stutter
        // each way. The countdown keeps ticking, so the lamps can still be counted by ear: half
        // of them are out on the third tick in the dark. Or wait for the light to come back.
        const elapsed = host.duration - seconds;
        const flickering = Math.sin(elapsed * 45) > -0.2;
        host.blackout = elapsed >= 7 && elapsed < 12 && (elapsed < 7.4 ? flickering : elapsed < 11.75 || flickering);
        const crossed = (mark: number) => seconds < mark && lastSeconds >= mark;
        if (crossed(13)) {
          audio.play('sound__switch');
          player.jolt();
        }
        if (crossed(8)) {
          audio.play('sound__switch');
        }
      },
      // Lamps lit = floor(timeLeft / duration × 24), so half of them (12) or fewer are lit below 13/24 of the time.
      getState: (timeout, presses) => (presses > 0 ? host.secondsLeft < host.duration * (13 / 24) : timeout ? false : null),
    }],
    // 19: the depth gauge on the screen
    [{
      presses: 1,
      setup: () => {
        host.duration = DEFAULT_DURATION * 2;
        readings = depthReadings(host.duration * 2 + 1);
        readingShown = -1;
      },
      update: (_lastSeconds, seconds) => {
        // A new reading every half second.
        const reading = Math.min(readings.length - 1, Math.floor((host.duration - seconds) * 2));
        if (reading === readingShown) {
          return;
        }
        readingShown = reading;
        depth = readings[reading];
        screen.clear();
        lines('press when the depth', 'is under 10 m', 38);
        screen.text(`${depth} m`, 0, 130, 80);
      },
      getState: (timeout, presses) => (presses > 0 ? depth < 10 : timeout ? false : null),
    }],
    // 20: count the bubbles
    [{
      presses: bubbleCount,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        screen.text('press once per bubble', 0, -120, 38);
        for (let i = 0; i < bubbleCount; i++) {
          const a = (i / bubbleCount) * Math.PI * 2 + Math.random() * 0.4;
          screen.circle(Math.cos(a) * 110, 60 + Math.sin(a) * 70, 22 + Math.random() * 18, 6);
        }
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === bubbleCount),
    }],
    // 21: opt-in "jumpscare"; always passes. The kitten comes once per session: once it has been
    // seen, a yes here arms nothing (and the music keeps playing).
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION;
        lines('press if you like', 'surprises', 42);
      },
      getState: (timeout, presses) => {
        if (presses === 0 && !timeout) {
          return null;
        }
        kittenArmed = presses > 0 && !host.jumpscareDone;
        if (kittenArmed) {
          audio.stop('music');
        }
        return true;
      },
      getDelay: () => (kittenArmed ? 8000 : 2000),
    }],
    // 22: the surprise comes on the 8th press, if asked for (and not seen yet this session)
    [{
      presses: pressesLeft,
      setup: () => {
        host.duration = DEFAULT_DURATION * 2;
      },
      update: (_lastSeconds, _seconds, presses, _pressed, pressChange) => {
        if (pressChange) {
          screen.clear();
          screen.text(`${pressesLeft - presses} presses left`, 0, 0, 42);
        }
      },
      getState: (timeout, presses) => {
        if (kittenArmed && presses > 7) {
          audio.play('sound__scare');
          animations.jumpscare();
          host.setBlurAmount(0.05, 0.5);
          host.jumpscareDone = true;
          return true;
        }
        return atTimeout(timeout, () => presses === pressesLeft);
      },
      getDelay: () => (kittenArmed ? 5000 : 2000),
    }],
    // 23: remember a number
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        screen.text('remember', 0, -70, 46);
        screen.text(String(secretNumber), 0, 60, 140);
      },
    }],
    // 24: how many fish were there?
    [{
      presses: fishCount,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        lines('press once per fish', 'you counted', 40);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === fishCount),
    }],
    // 25: and the number?
    [{
      presses: secretNumber,
      setup: () => {
        host.duration = DEFAULT_DURATION * 1.25;
        lines('press as many times', 'as you remember', 38);
      },
      getState: (timeout, presses) => atTimeout(timeout, () => presses === secretNumber),
    }],
    // 26: well done so far
    [{
      setup: () => {
        host.duration = DEFAULT_DURATION * 0.75;
        screen.text('steady hands', 0, -70, 44);
        screen.sprite(Sprite.Smile, 0, 70, 170, 170);
      },
    }],
    // 27: the way out
    [{
      presses: 1,
      setup: () => {
        host.duration = 0;
        lines('press to', 'surface', 54);
      },
      getState: (_timeout, presses) => (presses > 0 ? true : null),
      isFinal: true,
    }],
  ];

  const shuffled = groups.map(shuffle);
  const drawn = shuffled.map(() => 0);

  return GROUP_ORDER.map(group => shuffled[group][drawn[group]++]);
}

/**
 * The depth step's readings, one per half second: a random walk down from 36–45 m with the odd
 * jump back up. It is redrawn until it gets under 10 m by the 17th reading (8 s), and once under
 * 10 it only sinks, so the step can always be won and a reading under 10 never bounces back.
 */
function depthReadings(count: number): number[] {
  for (;;) {
    const readings: number[] = [];
    let depth = randomInt(36, 10);
    let under = -1;
    for (let i = 0; i < count; i++) {
      readings.push(depth);
      if (under < 0 && depth < 10) {
        under = i;
      }
      depth = under >= 0
        ? Math.max(0, depth - randomInt(0, 3))
        : Math.max(0, depth - randomInt(1, 5) + (depth >= 14 && Math.random() < 0.2 ? 4 : 0));
    }
    if (under >= 0 && under <= 16) {
      return readings;
    }
  }
}

/** Returns the items in random order. */
function shuffle<T>(items: readonly T[]): T[] {
  const remaining = [...items];
  const result: T[] = [];
  while (remaining.length > 0) {
    result.push(remaining.splice(Math.floor(Math.random() * remaining.length), 1)[0]);
  }
  return result;
}
